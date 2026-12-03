#!/usr/bin/env python3
"""Yet Another Toolbox: a local web toolbox for PDFs, images and videos.

Run this file, and it opens the toolbox in your browser. Everything stays on this computer: the page talks only
to this small server on 127.0.0.1, which runs Ghostscript and ffmpeg for the jobs a browser cannot do itself.
Only the Python standard library is used.
"""
import argparse
import array
import http.server
import json
import mimetypes
import os
import re
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import uuid
import webbrowser
import zipfile

ROOT = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(ROOT, "web")
TOKEN = secrets.token_urlsafe(24)
WORK = tempfile.mkdtemp(prefix="yatb-")
FILES = {}  # id -> {"path", "name"}
JOBS = {}  # id -> {"state", "progress", "outputs", "error"}
LOCK = threading.Lock()
LAST_PING = [0.0]  # when a page last said it is open (0 = no page yet)
IDLE_STOP = 180  # seconds without any open page before the server stops by itself
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("image/svg+xml", ".svg")


def which(*names):
    for n in names:
        p = shutil.which(n)
        if p:
            return p
    return None


GS = which("gs", "gswin64c", "gswin32c")
FFMPEG = which("ffmpeg")
FFPROBE = which("ffprobe")
QPDF = which("qpdf")
MAGICK = which("magick") or (which("convert") if os.name != "nt" else None)  # Windows has its own convert.exe


# ---------------------------------------------------------------- files

def new_dir():
    d = os.path.join(WORK, uuid.uuid4().hex[:12])
    os.makedirs(d)
    return d


def safe_name(name):
    name = os.path.basename(name.replace("\\", "/")) or "file"
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", name)
    return name[:180]


def register(path, name=None):
    fid = uuid.uuid4().hex
    with LOCK:
        FILES[fid] = {"path": path, "name": name or os.path.basename(path)}
    return {"id": fid, "name": FILES[fid]["name"], "size": os.path.getsize(path)}


def file_path(fid):
    f = FILES.get(fid)
    if not f:
        raise ValueError("unknown file")
    return f["path"]


def stem(fid):
    return os.path.splitext(FILES[fid]["name"])[0]


# ---------------------------------------------------------------- helpers

def run(cmd, cwd=None):
    p = subprocess.run(cmd, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if p.returncode != 0:
        err = p.stderr.decode("utf-8", "replace").strip().splitlines()
        raise RuntimeError("\n".join(err[-8:]) or "command failed")
    return p.stdout


def num(v, lo, hi, default):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return default
    return max(lo, min(hi, x))


def need(tool, name):
    if not tool:
        raise RuntimeError(f"{name} is not installed")


def probe(path):
    need(FFPROBE, "ffprobe")
    out = run([FFPROBE, "-v", "error", "-print_format", "json", "-show_format", "-show_streams", path])
    info = json.loads(out)
    v = next((s for s in info.get("streams", []) if s.get("codec_type") == "video"
              and not s.get("disposition", {}).get("attached_pic")), None)
    a = next((s for s in info.get("streams", []) if s.get("codec_type") == "audio"), None)
    dur = float(info.get("format", {}).get("duration") or 0)
    fps = 0
    if v and v.get("avg_frame_rate", "0/0") != "0/0":
        n, d = v["avg_frame_rate"].split("/")
        fps = float(n) / float(d) if float(d) else 0
    return {"duration": dur, "hasVideo": v is not None, "hasAudio": a is not None,
            "width": v.get("width", 0) if v else 0, "height": v.get("height", 0) if v else 0,
            "fps": fps, "vcodec": v.get("codec_name") if v else None, "acodec": a.get("codec_name") if a else None}


def ffmpeg(job, args, duration, cwd=None):
    """Runs ffmpeg with progress reports (duration: expected output length in seconds)."""
    need(FFMPEG, "ffmpeg")
    cmd = [FFMPEG, "-hide_banner", "-nostdin", "-y", "-progress", "pipe:1", "-nostats", "-loglevel", "error"] + args
    p = subprocess.Popen(cmd, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    err = []
    t = threading.Thread(target=lambda: err.extend(p.stderr.read().decode("utf-8", "replace").splitlines()))
    t.start()
    for line in p.stdout:
        line = line.decode("utf-8", "replace").strip()
        if line.startswith("out_time_us=") and duration > 0:
            try:
                job["progress"] = max(0.0, min(0.99, int(line.split("=")[1]) / 1e6 / duration))
            except ValueError:
                pass
    p.wait()
    t.join()
    if p.returncode != 0:
        raise RuntimeError("\n".join(err[-8:]) or "ffmpeg failed")


def zip_outputs(paths, name):
    d = os.path.dirname(paths[0])
    z = os.path.join(d, name)
    with zipfile.ZipFile(z, "w", zipfile.ZIP_DEFLATED) as f:
        for p in paths:
            f.write(p, os.path.basename(p))
    return z


def srt_time(t):
    ms = int(round(max(0, t) * 1000))
    return "%02d:%02d:%02d,%03d" % (ms // 3600000, ms // 60000 % 60, ms // 1000 % 60, ms % 1000)


def write_srt(subs, path):
    with open(path, "w", encoding="utf-8") as f:
        for i, s in enumerate(subs, 1):
            f.write(f"{i}\n{srt_time(s['start'])} --> {srt_time(s['end'])}\n{s['text'].strip()}\n\n")


# ---------------------------------------------------------------- tools

def t_pdf_compress(job, inp, o):
    need(GS, "Ghostscript")
    level = o.get("level") if o.get("level") in ("screen", "ebook", "printer", "prepress") else "ebook"
    outs = []
    for fid in inp:
        out = os.path.join(new_dir(), stem(fid) + "_compressed.pdf")
        run([GS, "-sDEVICE=pdfwrite", "-dCompatibilityLevel=1.5", f"-dPDFSETTINGS=/{level}", "-dNOPAUSE",
             "-dBATCH", "-dQUIET", "-dDetectDuplicateImages=true", f"-sOutputFile={out}", file_path(fid)])
        # Ghostscript sometimes makes a file bigger (already well compressed): keep the original then
        if os.path.getsize(out) >= os.path.getsize(file_path(fid)):
            shutil.copyfile(file_path(fid), out)
        outs.append(out)
    return outs


def t_pdf_images(job, inp, o):
    need(GS, "Ghostscript")
    dpi = int(num(o.get("dpi"), 30, 600, 150))
    fmt = "jpg" if o.get("format") == "jpg" else "png"
    dev = ["-sDEVICE=jpeg", "-dJPEGQ=90"] if fmt == "jpg" else ["-sDEVICE=png16m"]
    outs = []
    for fid in inp:
        d = new_dir()
        run([GS] + dev + [f"-r{dpi}", "-dTextAlphaBits=4", "-dGraphicsAlphaBits=4", "-dNOPAUSE", "-dBATCH",
                          "-dQUIET", f"-sOutputFile={os.path.join(d, stem(fid) + '_%03d.' + fmt)}", file_path(fid)])
        pages = sorted(os.path.join(d, f) for f in os.listdir(d))
        outs.append(pages[0] if len(pages) == 1 else zip_outputs(pages, stem(fid) + "_images.zip"))
    return outs


def t_pdf_protect(job, inp, o):
    pw = str(o.get("password") or "")
    if not pw:
        raise RuntimeError("empty password")
    outs = []
    for fid in inp:
        out = os.path.join(new_dir(), stem(fid) + "_protected.pdf")
        if QPDF:
            run([QPDF, "--encrypt", pw, pw, "256", "--", file_path(fid), out])
        else:
            need(GS, "Ghostscript")
            run([GS, "-sDEVICE=pdfwrite", f"-sOwnerPassword={pw}", f"-sUserPassword={pw}", "-dEncryptionR=3",
                 "-dKeyLength=128", "-dPermissions=-4", "-dNOPAUSE", "-dBATCH", "-dQUIET", f"-sOutputFile={out}",
                 file_path(fid)])
        outs.append(out)
    return outs


def t_pdf_unlock(job, inp, o):
    pw = str(o.get("password") or "")
    outs = []
    for fid in inp:
        out = os.path.join(new_dir(), stem(fid) + "_unlocked.pdf")
        if QPDF:
            run([QPDF, f"--password={pw}", "--decrypt", file_path(fid), out])
        else:
            need(GS, "Ghostscript")
            run([GS, "-sDEVICE=pdfwrite", f"-sPDFPassword={pw}", "-dNOPAUSE", "-dBATCH", "-dQUIET",
                 f"-sOutputFile={out}", file_path(fid)])
        outs.append(out)
    return outs


def t_img_convert(job, inp, o):
    fmt = o.get("format") if o.get("format") in ("jpg", "png", "webp") else "jpg"
    q = int(num(o.get("quality"), 1, 100, 85))
    mw, mh = int(num(o.get("maxWidth"), 0, 20000, 0)), int(num(o.get("maxHeight"), 0, 20000, 0))
    d = new_dir()
    outs = []
    for i, fid in enumerate(inp):
        out = os.path.join(d, stem(fid) + "." + fmt)
        if os.path.exists(out):
            out = os.path.join(d, f"{stem(fid)}_{i}.{fmt}")
        if MAGICK:
            cmd = [MAGICK, file_path(fid) + "[0]", "-auto-orient"]
            if mw or mh:
                cmd += ["-resize", f"{mw or ''}x{mh or ''}>"]
            if fmt == "jpg":
                cmd += ["-background", "white", "-flatten"]
            cmd += ["-strip", "-quality", str(q), out]
            run(cmd)
        else:
            vf = []
            if mw or mh:
                vf.append(f"scale='min({mw or 'iw'},iw)':'min({mh or 'ih'},ih)':force_original_aspect_ratio=decrease")
            args = ["-i", file_path(fid)] + (["-vf", ",".join(vf)] if vf else []) + ["-frames:v", "1"]
            if fmt == "jpg":
                args += ["-q:v", str(max(2, round(31 - q * 0.29)))]
            elif fmt == "webp":
                args += ["-quality", str(q)]
            ffmpeg(job, args + [out], 0)
        outs.append(out)
        job["progress"] = (i + 1) / len(inp) * 0.99
    return outs if len(outs) <= 3 else [zip_outputs(outs, "images.zip")]


def t_gif_images(job, inp, o):
    if not inp:
        raise RuntimeError("no images")
    sec = num(o.get("seconds"), 0.02, 60, 0.5)
    first = probe(file_path(inp[0]))
    w = int(num(o.get("width"), 0, 4000, 480)) or first["width"] or 480
    h = round(w * (first["height"] / first["width"]) / 2) * 2 if first["width"] else w
    w -= w % 2
    d = new_dir()
    lst = os.path.join(d, "list.txt")
    with open(lst, "w", encoding="utf-8") as f:
        for fid in inp:
            p = file_path(fid).replace("'", "'\\''")
            f.write(f"file '{p}'\nduration {sec}\n")
        f.write(f"file '{file_path(inp[-1])}'\n")  # the last duration only counts if the file is listed again
    fmt = "mp4" if o.get("format") == "mp4" else "gif"
    out = os.path.join(d, "animation." + fmt)
    fit = (f"scale={w}:{h}:force_original_aspect_ratio=decrease:flags=lanczos,"
           f"pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color=white,setsar=1")
    if fmt == "gif":
        vf = fit + ",split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=sierra2_4a"
        loop = "0" if o.get("loop", True) else "-1"
        args = ["-f", "concat", "-safe", "0", "-i", lst, "-vf", vf, "-fps_mode", "vfr", "-loop", loop, out]
    else:
        args = ["-f", "concat", "-safe", "0", "-i", lst, "-vf", fit + ",fps=30,format=yuv420p",
                "-c:v", "libx264", "-crf", "20", out]
    ffmpeg(job, args, sec * len(inp))
    return [out]


def t_gif_video(job, inp, o):
    fid = inp[0]
    start = num(o.get("start"), 0, 1e7, 0)
    dur = num(o.get("duration"), 0.1, 600, 5)
    fps = num(o.get("fps"), 1, 50, 12)
    w = int(num(o.get("width"), 16, 4000, 480))
    out = os.path.join(new_dir(), stem(fid) + ".gif")
    vf = (f"fps={fps},scale={w}:-2:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];"
          f"[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle")
    ffmpeg(job, ["-ss", str(start), "-t", str(dur), "-i", file_path(fid), "-vf", vf, "-loop", "0", out], dur)
    return [out]


def t_video_compress(job, inp, o):
    outs = []
    for fid in inp:
        info = probe(file_path(fid))
        out = os.path.join(new_dir(), stem(fid) + "_small.mp4")
        h = int(num(o.get("height"), 0, 4320, 0))
        vf = ["-vf", f"scale=-2:'min({h},ih)'"] if h else []
        args = ["-i", file_path(fid)] + vf + ["-c:v", "libx264", "-preset", "medium", "-pix_fmt", "yuv420p",
                                              "-movflags", "+faststart"]
        target = num(o.get("targetMB"), 0, 1e6, 0)
        if target * 1024 * 1024 >= os.path.getsize(file_path(fid)):
            target = 0  # already smaller than the target: just re-encode at a sensible quality
        if target and info["duration"] > 0:
            abr = 96 if info["hasAudio"] else 0
            vbr = max(50, target * 8 * 1024 / info["duration"] * 0.95 - abr)  # kbit/s, 5% for the container
            args += ["-b:v", f"{int(vbr)}k", "-maxrate", f"{int(vbr * 1.5)}k", "-bufsize", f"{int(vbr * 2)}k"]
        else:
            args += ["-crf", str(int(num(o.get("crf"), 15, 40, 26)))]
        args += (["-c:a", "aac", "-b:a", "96k"] if info["hasAudio"] else ["-an"]) + [out]
        ffmpeg(job, args, info["duration"])
        outs.append(out)
    return outs


def t_video_audio(job, inp, o):
    fmt = o.get("format") if o.get("format") in ("mp3", "wav", "m4a") else "mp3"
    codec = {"mp3": ["-c:a", "libmp3lame", "-q:a", "2"], "wav": ["-c:a", "pcm_s16le"],
             "m4a": ["-c:a", "aac", "-b:a", "192k"]}[fmt]
    outs = []
    for fid in inp:
        info = probe(file_path(fid))
        if not info["hasAudio"]:
            raise RuntimeError(FILES[fid]["name"] + ": no audio")
        out = os.path.join(new_dir(), stem(fid) + "." + fmt)
        ffmpeg(job, ["-i", file_path(fid), "-vn"] + codec + [out], info["duration"])
        outs.append(out)
    return outs


def atempo_chain(speed):
    parts = []
    while speed > 2.0:
        parts.append("atempo=2.0")
        speed /= 2.0
    while speed < 0.5:
        parts.append("atempo=0.5")
        speed /= 0.5
    parts.append(f"atempo={speed:.6f}")
    return ",".join(parts)


def t_video_speed(job, inp, o):
    sp = num(o.get("speed"), 0.1, 16, 2)
    outs = []
    for fid in inp:
        info = probe(file_path(fid))
        out = os.path.join(new_dir(), f"{stem(fid)}_x{sp:g}.mp4")
        args = ["-i", file_path(fid), "-filter:v", f"setpts=PTS/{sp}", "-c:v", "libx264", "-crf", "20",
                "-pix_fmt", "yuv420p"]
        args += (["-filter:a", atempo_chain(sp), "-c:a", "aac"] if info["hasAudio"] else ["-an"]) + [out]
        ffmpeg(job, args, info["duration"] / sp)
        outs.append(out)
    return outs


def t_video_proxy(job, inp, o):
    """A small H.264 copy for previewing videos the browser cannot play (the export still uses the original)."""
    fid = inp[0]
    info = probe(file_path(fid))
    out = os.path.join(new_dir(), stem(fid) + "_preview.mp4")
    args = ["-i", file_path(fid), "-vf", "scale=-2:'min(540,ih)'", "-c:v", "libx264", "-preset", "veryfast",
            "-crf", "28", "-pix_fmt", "yuv420p", "-g", "15"]
    args += (["-c:a", "aac", "-b:a", "128k"] if info["hasAudio"] else ["-an"]) + [out]
    ffmpeg(job, args, info["duration"])
    return [out]


def t_editor_export(job, inp, o):
    """Cuts the kept segments out of one video, sets their volume, joins them and adds subtitles.

    o.segments: [{start, end, volume}] in source time, in order; o.subs: [{start, end, text}] in output time;
    o.subtitles: burn | soft | none; o.format: mp4 | mp3.
    """
    fid = inp[0]
    info = probe(file_path(fid))
    segs = [s for s in o.get("segments", []) if float(s["end"]) - float(s["start"]) > 0.01]
    if not segs:
        raise RuntimeError("nothing left to export")
    audio_only = o.get("format") == "mp3" or not info["hasVideo"]
    d = new_dir()
    parts, labels = [], []
    for i, s in enumerate(segs):
        a, b = float(s["start"]), float(s["end"])
        vol = num(s.get("volume"), 0, 4, 1)
        lab = ""
        if not audio_only:
            parts.append(f"[0:v]trim=start={a:.6f}:end={b:.6f},setpts=PTS-STARTPTS[v{i}]")
            lab += f"[v{i}]"
        if info["hasAudio"]:
            fade = min(0.01, (b - a) / 4)
            parts.append(f"[0:a]atrim=start={a:.6f}:end={b:.6f},asetpts=PTS-STARTPTS,volume={vol:.4f},"
                         f"afade=t=in:d={fade:.4f},afade=t=out:st={b - a - fade:.6f}:d={fade:.4f}[a{i}]")
            lab += f"[a{i}]"
        labels.append(lab)
    nv, na = (0 if audio_only else 1), (1 if info["hasAudio"] else 0)
    if na == 0 and nv == 0:
        raise RuntimeError("no audio to export")
    outs_l = ("[vc]" if nv else "") + ("[ac]" if na else "")
    parts.append("".join(labels) + f"concat=n={len(segs)}:v={nv}:a={na}{outs_l}")
    subs = [s for s in o.get("subs", []) if str(s.get("text", "")).strip() and s["end"] > s["start"]]
    mode = o.get("subtitles", "none") if subs and not audio_only else "none"
    args = ["-i", file_path(fid)]
    vmap = "[vc]"
    if mode == "burn":
        write_srt(subs, os.path.join(d, "subs.srt"))
        size = int(num(o.get("fontSize"), 8, 200, 24))
        font = re.sub(r"[^\w \-]", "", str(o.get("font") or "Noto Sans CJK TC"))
        parts.append(f"[vc]subtitles=filename=subs.srt:charenc=UTF-8:force_style='FontName={font},FontSize={size},"
                     f"Outline=1.5,Shadow=0,MarginV=24'[vs]")
        vmap = "[vs]"
    elif mode == "soft":
        write_srt(subs, os.path.join(d, "subs.srt"))
        args += ["-i", "subs.srt"]
    total = sum(float(s["end"]) - float(s["start"]) for s in segs)
    base = stem(fid) + "_edit"
    if audio_only:
        out = base + ".mp3"
        args += ["-filter_complex", ";".join(parts), "-map", "[ac]", "-c:a", "libmp3lame", "-q:a", "2", out]
    else:
        out = base + ".mp4"
        args += ["-filter_complex", ";".join(parts), "-map", vmap]
        if na:
            args += ["-map", "[ac]", "-c:a", "aac", "-b:a", "192k"]
        if mode == "soft":
            args += ["-map", "1:0", "-c:s", "mov_text", "-metadata:s:s:0", "language=chi"]
        crf = int(num(o.get("crf"), 14, 35, 20))
        args += ["-c:v", "libx264", "-preset", "medium", "-crf", str(crf), "-pix_fmt", "yuv420p",
                 "-movflags", "+faststart", out]
    ffmpeg(job, args, total, cwd=d)
    return [os.path.join(d, out)]


TOOLS = {
    "pdf.compress": t_pdf_compress, "pdf.images": t_pdf_images, "pdf.protect": t_pdf_protect,
    "pdf.unlock": t_pdf_unlock, "img.convert": t_img_convert, "gif.images": t_gif_images,
    "gif.video": t_gif_video, "video.compress": t_video_compress, "video.audio": t_video_audio,
    "video.speed": t_video_speed, "video.proxy": t_video_proxy, "editor.export": t_editor_export,
}


def start_job(tool, inputs, opts):
    jid = uuid.uuid4().hex
    job = {"state": "running", "progress": 0.0, "outputs": [], "error": None}
    JOBS[jid] = job

    def work():
        try:
            outs = TOOLS[tool](job, inputs, opts)
            job["outputs"] = [register(p) for p in outs]
            job["progress"] = 1.0
            job["state"] = "done"
        except Exception as e:  # reported to the page
            job["error"] = str(e)
            job["state"] = "error"

    threading.Thread(target=work, daemon=True).start()
    return jid


# ---------------------------------------------------------------- small synchronous helpers

def peaks(fid, per_second=50):
    """Loudness envelope for the editor's waveform: per_second values per second, 0..255."""
    need(FFMPEG, "ffmpeg")
    rate = 8000
    raw = run([FFMPEG, "-v", "error", "-i", file_path(fid), "-vn", "-ac", "1", "-ar", str(rate), "-f", "s16le", "-"])
    a = array.array("h")
    a.frombytes(raw[: len(raw) // 2 * 2])
    if sys.byteorder == "big":
        a.byteswap()
    step = rate // per_second
    out = []
    for i in range(0, len(a), step):
        chunk = a[i:i + step]
        out.append(min(255, max(max(chunk), -min(chunk)) * 255 // 32768) if chunk else 0)
    return {"perSecond": per_second, "peaks": out}


def thumbs(fid, dpi):
    need(GS, "Ghostscript")
    d = new_dir()
    run([GS, "-sDEVICE=jpeg", "-dJPEGQ=80", f"-r{dpi}", "-dNOPAUSE", "-dBATCH", "-dQUIET",
         f"-sOutputFile={os.path.join(d, 'p%04d.jpg')}", file_path(fid)])
    return [register(os.path.join(d, f))["id"] for f in sorted(os.listdir(d))]


# ---------------------------------------------------------------- HTTP

class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "yatb"

    def log_message(self, fmt, *args):
        pass

    def host_ok(self):
        host = (self.headers.get("Host") or "").split(":")[0]
        return host in ("127.0.0.1", "localhost")

    def send_json(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def send_bytes(self, body, ctype):
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if not self.host_ok():
            return self.send_error(403)
        url = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(url.query)
        if url.path.startswith("/api/"):
            if q.get("t", [""])[0] != TOKEN:
                return self.send_error(403)
            if url.path == "/api/caps":
                return self.send_json({"gs": bool(GS), "ffmpeg": bool(FFMPEG), "qpdf": bool(QPDF),
                                       "magick": bool(MAGICK)})
            m = re.fullmatch(r"/api/job/(\w+)", url.path)
            if m:
                job = JOBS.get(m.group(1))
                return self.send_json(job) if job else self.send_error(404)
            m = re.fullmatch(r"/api/file/(\w+)", url.path)
            if m:
                return self.serve_file(m.group(1), q.get("dl", ["0"])[0] == "1")
            return self.send_error(404)
        path = "index.html" if url.path in ("/", "") else url.path.lstrip("/")
        full = os.path.normpath(os.path.join(WEB, path))
        if not full.startswith(WEB + os.sep) or not os.path.isfile(full):
            return self.send_error(404)
        with open(full, "rb") as f:
            body = f.read()
        if path == "index.html":
            body = body.replace(b"__TOKEN__", TOKEN.encode())
        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype.endswith("javascript"):
            ctype += "; charset=utf-8"
        self.send_bytes(body, ctype)

    def serve_file(self, fid, download):
        f = FILES.get(fid)
        if not f or not os.path.isfile(f["path"]):
            return self.send_error(404)
        size = os.path.getsize(f["path"])
        start, end = 0, size - 1
        rng = self.headers.get("Range")
        m = re.fullmatch(r"bytes=(\d*)-(\d*)", rng or "")
        if m and (m.group(1) or m.group(2)):
            if m.group(1):
                start = int(m.group(1))
                end = min(int(m.group(2)), size - 1) if m.group(2) else size - 1
            else:
                start = max(0, size - int(m.group(2)))
            if start > end:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            self.send_response(206)
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        else:
            self.send_response(200)
        self.send_header("Content-Type", mimetypes.guess_type(f["name"])[0] or "application/octet-stream")
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(end - start + 1))
        if download:
            self.send_header("Content-Disposition", "attachment; filename*=UTF-8''" + urllib.parse.quote(f["name"]))
        self.end_headers()
        try:
            with open(f["path"], "rb") as fh:
                fh.seek(start)
                left = end - start + 1
                while left > 0:
                    chunk = fh.read(min(1 << 20, left))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    left -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_POST(self):
        if not self.host_ok() or self.headers.get("X-Token") != TOKEN:
            return self.send_error(403)
        url = urllib.parse.urlparse(self.path)
        length = int(self.headers.get("Content-Length") or 0)
        try:
            if url.path == "/api/upload":
                name = safe_name(urllib.parse.unquote(self.headers.get("X-Filename") or "file"))
                path = os.path.join(new_dir(), name)
                with open(path, "wb") as f:
                    left = length
                    while left > 0:
                        chunk = self.rfile.read(min(1 << 20, left))
                        if not chunk:
                            break
                        f.write(chunk)
                        left -= len(chunk)
                return self.send_json(register(path, name))
            body = json.loads(self.rfile.read(length) or b"{}")
            if url.path == "/api/job":
                if body.get("tool") not in TOOLS:
                    return self.send_json({"error": "unknown tool"}, 400)
                for fid in body.get("inputs", []):
                    file_path(fid)
                return self.send_json({"job": start_job(body["tool"], body.get("inputs", []),
                                                        body.get("options", {}))})
            if url.path == "/api/probe":
                return self.send_json(probe(file_path(body["id"])))
            if url.path == "/api/peaks":
                return self.send_json(peaks(body["id"]))
            if url.path == "/api/thumbs":
                return self.send_json({"pages": thumbs(body["id"], int(num(body.get("dpi"), 10, 150, 40)))})
            if url.path == "/api/ping":
                LAST_PING[0] = time.time()
                return self.send_json({"ok": True})
            if url.path == "/api/quit":
                self.send_json({"ok": True})
                threading.Thread(target=self.server.shutdown, daemon=True).start()
                return
            return self.send_error(404)
        except Exception as e:
            return self.send_json({"error": str(e)}, 500)


def free_port(start):
    for p in range(start, start + 50):
        with socket.socket() as s:
            try:
                s.bind(("127.0.0.1", p))
                return p
            except OSError:
                continue
    raise SystemExit("no free port")


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--no-browser", action="store_true", help="do not open the browser")
    ap.add_argument("--keep", action="store_true", help="keep running after the last page is closed")
    args = ap.parse_args()
    port = free_port(args.port)
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler)
    srv.daemon_threads = True
    url = f"http://127.0.0.1:{port}/"
    missing = [n for n, t in (("Ghostscript", GS), ("ffmpeg", FFMPEG)) if not t]
    print(f"Yet Another Toolbox: {url}", flush=True)
    if missing:
        print("Not found (some tools will not work): " + ", ".join(missing))
    print("Press Ctrl+C to quit." + ("" if args.keep else " It also stops a few minutes after the page is closed."))
    if not args.keep:
        def watch():
            while True:
                time.sleep(15)
                busy = any(j["state"] == "running" for j in JOBS.values())
                if LAST_PING[0] and not busy and time.time() - LAST_PING[0] > IDLE_STOP:
                    print("The page was closed; stopping.")
                    srv.shutdown()
                    return
        threading.Thread(target=watch, daemon=True).start()
    if not args.no_browser:
        threading.Timer(0.5, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()
        shutil.rmtree(WORK, ignore_errors=True)
        print("Bye.")


if __name__ == "__main__":
    main()
