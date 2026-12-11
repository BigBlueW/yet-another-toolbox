#!/usr/bin/env python3
"""Yet Another Toolbox: a local web toolbox for PDFs, images and videos.

Run this file and open the address it prints (it offers to open the browser for you). Everything stays on this
computer: the page talks only to this small server on 127.0.0.1, which runs Ghostscript and ffmpeg for the jobs a
browser cannot do itself.
With --host it can also serve other devices on your network (see --allow). Only the Python standard library is used.
"""
import argparse
import array
import http.server
import ipaddress
import json
import mimetypes
import os
import re
import secrets
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import urllib.parse
import urllib.request
import uuid
import webbrowser
import zipfile

import yatb_ai

ROOT = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(ROOT, "web")
TOKEN = secrets.token_urlsafe(24)
WORK = tempfile.mkdtemp(prefix="yatb-")
FILES = {}  # id -> {"path", "name"}
JOBS = {}  # id -> {"state", "progress", "outputs", "error"}
LOCK = threading.Lock()
STATIC = [False]  # --static: serve the page like a static site
# --host / --allow: who may use this server. Loopback is always allowed. Other devices ("remote") may use the tools,
# but not what reaches beyond the uploaded files: reading a path on this computer, installing or choosing programs
# for the AI part, or stopping the server.
NET = {"host": "127.0.0.1", "allow": [], "names": set()}
PRIVATE_NETS = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10", "fc00::/7", "fe80::/10"]
LOCAL_ONLY = {"/api/ai/install", "/api/ai/remove", "/api/ai/python", "/api/quit"}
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
MAGICK = which("magick") or (which("convert") if os.name != "nt" else None)  # Windows has its own convert.exe
MUTOOL = which("mutool")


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


GRAB_MAX = 4 << 30  # largest file a pasted link may download (4 GB)


def ip_of(text):
    try:
        ip = ipaddress.ip_address(text.split("%")[0])
    except ValueError:
        return None
    return ip.ipv4_mapped or ip if ip.version == 6 else ip


def public_url(url):
    """Refuse links whose host is this computer or another private address (asked by a device on the network)."""
    host = urllib.parse.urlparse(url).hostname or ""
    try:
        addrs = {a[4][0] for a in socket.getaddrinfo(host, None)}
    except OSError:
        raise ValueError("cannot find " + host)
    if not addrs or not all(ip_of(a) and ip_of(a).is_global for a in addrs):
        raise ValueError("links to this computer or the local network only work on the computer running yatb")


class PublicRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        public_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def open_url(req, remote):
    if not remote:
        return urllib.request.urlopen(req, timeout=30)
    public_url(req.full_url)
    return urllib.request.build_opener(PublicRedirect).open(req, timeout=30)


def grab(src, remote=False):
    """A pasted link or file path -> a registered file (links are downloaded here, so other sites' rules do not matter)."""
    src = src.strip().strip('"').strip("'")
    if remote and not re.match(r"https?://", src, re.I):
        raise ValueError("file paths only work on the computer running yatb; drop the file instead")
    if src.startswith("file://"):
        src = urllib.parse.unquote(urllib.parse.urlparse(src).path)
        if os.name == "nt" and re.match(r"/[A-Za-z]:", src):
            src = src[1:]
    if not re.match(r"https?://", src, re.I):
        path = os.path.expanduser(src)
        if not os.path.isfile(path):
            raise ValueError("not a file: " + src)
        return register(os.path.abspath(path), os.path.basename(path))
    req = urllib.request.Request(src, headers={"User-Agent": "Mozilla/5.0 (yet-another-toolbox)"})
    with open_url(req, remote) as r:
        name = ""
        m = re.search(r"filename\*=UTF-8''([^;]+)|filename=\"?([^\";]+)", r.headers.get("Content-Disposition") or "", re.I)
        if m:
            name = urllib.parse.unquote(m.group(1) or m.group(2))
        if not name:
            name = urllib.parse.unquote(os.path.basename(urllib.parse.urlparse(r.geturl()).path))
        ctype = (r.headers.get("Content-Type") or "").split(";")[0].strip()
        name = safe_name(name or "download")
        if not os.path.splitext(name)[1] and ctype:
            name += mimetypes.guess_extension(ctype) or ""
        if ctype == "text/html":
            raise ValueError("this link is a web page, not a file")
        path = os.path.join(new_dir(), name)
        got = 0
        with open(path, "wb") as f:
            while True:
                chunk = r.read(1 << 20)
                if not chunk:
                    break
                got += len(chunk)
                if got > GRAB_MAX:
                    raise ValueError("file too large")
                f.write(chunk)
    return register(path, name)


PAGE_MAX = 30 << 20  # largest web page /api/page reads (30 MB)


def fetch_page(src, remote=False):
    """A web page link -> {url, html}: downloaded here (other sites' CORS rules do not matter) and decoded with its own charset."""
    src = src.strip().strip('"').strip("'")
    if not re.match(r"https?://", src, re.I):
        raise ValueError("not a web link: " + src)
    req = urllib.request.Request(src, headers={"User-Agent": "Mozilla/5.0 (yet-another-toolbox)", "Accept": "text/html,*/*;q=0.8"})
    with open_url(req, remote) as r:
        raw = r.read(PAGE_MAX + 1)
        if len(raw) > PAGE_MAX:
            raise ValueError("page too large")
        charset = r.headers.get_content_charset()
        final = r.geturl()
    if not charset:
        m = re.search(rb"<meta[^>]+charset=[\"']?\s*([\w-]+)", raw[:4096], re.I)
        charset = m.group(1).decode("ascii") if m else "utf-8"
    try:
        html = raw.decode(charset, "replace")
    except LookupError:
        html = raw.decode("utf-8", "replace")
    return {"url": final, "html": html}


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


# H.264 in yuv420p needs even width and height (screen recordings are often odd, e.g. 1641x927)
EVEN = "scale=trunc(iw/2)*2:trunc(ih/2)*2"


def keyframe_gap(path, span=120.0):
    """The longest stretch without a keyframe in the first `span` seconds: a seek has to decode from the keyframe
    before it, so files with one keyframe per minute (screen recordings) seek slowly in the browser."""
    out = run([FFPROBE, "-v", "error", "-select_streams", "v:0", "-skip_frame", "nokey", "-read_intervals", f"%+{span:g}",
               "-show_entries", "frame=pts_time", "-of", "csv=p=0", path])
    ts = sorted(float(x) for x in out.decode("utf-8", "replace").split() if x.replace(".", "", 1).isdigit())
    if not ts:
        return 0.0
    end = min(span, float(probe(path)["duration"] or 0))
    return max([b - a for a, b in zip(ts, ts[1:])] + [end - ts[-1]])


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
        # MuPDF only changes the encryption; Ghostscript writes the whole file anew
        if MUTOOL:
            run([MUTOOL, "clean", "-m", "-E", "aes-256", "-O", pw, "-U", pw, file_path(fid), out])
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
        if MUTOOL:
            p = subprocess.run([MUTOOL, "clean", "-m", "-p", pw, "-D", file_path(fid), out], stdout=subprocess.PIPE,
                               stderr=subprocess.STDOUT)
            if p.returncode != 0:
                msg = p.stdout.decode("utf-8", "replace")
                raise RuntimeError(FILES[fid]["name"] + (": wrong password" if "password" in msg else ": " + msg.strip()[-300:]))
        else:
            need(GS, "Ghostscript")
            # Ghostscript reports a wrong password but still finishes, with an empty file: check its messages
            r = subprocess.run([GS, "-sDEVICE=pdfwrite", f"-sPDFPassword={pw}", "-dNOPAUSE", "-dBATCH",
                                f"-sOutputFile={out}", file_path(fid)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
            msg = r.stdout.decode("utf-8", "replace")
            if "Password did not work" in msg or "Cannot decrypt" in msg:
                raise RuntimeError(FILES[fid]["name"] + ": wrong password")
            if r.returncode != 0:
                raise RuntimeError("\n".join(msg.strip().splitlines()[-8:]) or "Ghostscript failed")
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
        vf = ["-vf", f"scale=-2:'trunc(min({h},ih)/2)*2'" if h else EVEN]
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
        args = ["-i", file_path(fid), "-filter:v", f"setpts=PTS/{sp},{EVEN}", "-c:v", "libx264", "-crf", "20",
                "-pix_fmt", "yuv420p"]
        args += (["-filter:a", atempo_chain(sp), "-c:a", "aac"] if info["hasAudio"] else ["-an"]) + [out]
        ffmpeg(job, args, info["duration"] / sp)
        outs.append(out)
    return outs


def t_video_proxy(job, inp, o):
    """An H.264 copy for the editor's preview, for videos the browser cannot play or seeks slowly in (few keyframes);
    a keyframe every second, so jumping around is quick. The export still uses the original."""
    fid = inp[0]
    info = probe(file_path(fid))
    out = os.path.join(new_dir(), stem(fid) + "_preview.mp4")
    g = str(max(1, round(info["fps"] or 30)))
    args = ["-i", file_path(fid), "-vf", "scale=-2:'trunc(min(720,ih)/2)*2'", "-c:v", "libx264", "-preset", "veryfast",
            "-crf", "26", "-pix_fmt", "yuv420p", "-g", g]
    args += (["-c:a", "aac", "-b:a", "128k"] if info["hasAudio"] else ["-an"]) + [out]
    ffmpeg(job, args, info["duration"])
    return [out]


def ass_colour(hex_rgb, alpha=0.0):
    """#rrggbb -> ASS &HAABBGGRR (alpha 0 = opaque)."""
    h = re.sub(r"[^0-9a-fA-F]", "", str(hex_rgb or ""))[:6].ljust(6, "0")
    return "&H%02X%s%s%s" % (int(max(0, min(1, alpha)) * 255), h[4:6], h[2:4], h[0:2])


def ass_time(t):
    cs = int(round(max(0, t) * 100))
    return "%d:%02d:%02d.%02d" % (cs // 360000, cs // 6000 % 60, cs // 100 % 60, cs % 100)


# characters drawn with the Chinese font: CJK ideographs, kana, hangul, full-width forms and CJK punctuation
CJK_RE = re.compile("[\u2e80-\u9fff\ua000-\ua4cf\uac00-\ud7af\uf900-\ufaff\ufe30-\ufe4f\uff00-\uffef\U00020000-\U0003ffff]")


def ass_font(name, default):
    """A font name safe to put in an ASS file (no commas, braces or backslashes)."""
    name = re.sub(r"[,{}\\\x00-\x1f]", "", str(name or "")).strip()
    return name[:80] or default


def ass_runs(text, latin, cjk):
    """Text with {\\fn..} overrides: runs of CJK characters in one font, everything else in the other.
    Spaces and digits stay with the run they are in."""
    if latin == cjk:
        return text
    out, cur = [], None
    for ch in text:
        if CJK_RE.match(ch):
            want = cjk
        elif ch.isspace() and cur is not None:
            want = cur
        else:
            want = latin
        if want != cur:
            out.append("{\\fn%s}" % want)
            cur = want
        out.append(ch)
    return "".join(out)


def write_ass(subs, style, w, h, path):
    """Subtitles in a w x h frame (sizes and margins are pixels of the output video).
    style: the shared settings (fontLatin / fontCjk, the font pair: each line is split into runs that use one or the
    other; marginV / marginH, the shared place; and the look of subtitles without one of their own).
    Each sub may have st (its look: size, color, bold, outline, outlineColor, box, boxColor, align left|center|right),
    pos {x, y} (its own place, fractions of the frame: the middle of its left edge, centre or right edge, by align)
    and layer (higher is on top)."""
    cjk = ass_font(style.get("fontCjk"), "Noto Sans CJK TC")
    latin = ass_font(style.get("fontLatin"), cjk)
    margin_v = round(num(style.get("marginV"), 0, h, 60))
    margin_h = round(num(style.get("marginH"), 0, w / 3, 40))
    styles, events = {}, []

    def style_name(st):
        size = num(st.get("size"), 8, 600, 54)
        box = bool(st.get("box"))
        outline = num(st.get("outline"), 0, 20, 3)
        align = {"left": 1, "right": 3}.get(st.get("align"), 2)
        fields = [latin, round(size), ass_colour(st.get("color", "#ffffff")), ass_colour(st.get("color", "#ffffff")),
                  ass_colour(st.get("boxColor", "#000000"), 0.4) if box else ass_colour(st.get("outlineColor", "#000000")),
                  ass_colour(st.get("boxColor", "#000000"), 0.4) if box else ass_colour("#000000", 0.5),
                  -1 if st.get("bold") else 0, 0, 0, 0, 100, 100, 0, 0, 3 if box else 1,
                  round(size * 0.18) if box else outline, 0, align, margin_h, margin_h, margin_v, 1]
        key = tuple(fields)
        if key not in styles:
            styles[key] = "S%d" % len(styles)
        return styles[key]

    for sub in subs:
        st = {**style, **(sub.get("st") if isinstance(sub.get("st"), dict) else {})}
        name = style_name(st)
        text = str(sub["text"]).strip().replace("{", "｛").replace("}", "｝").replace("\r", "")
        text = "\\N".join(ass_runs(part, latin, cjk) for part in text.split("\n"))
        pos = sub.get("pos")
        if isinstance(pos, dict):
            an = {"left": 4, "right": 6}.get(st.get("align"), 5)
            text = "{\\an%d\\pos(%.1f,%.1f)}" % (an, num(pos.get("x"), -1, 2, 0.5) * w, num(pos.get("y"), -1, 2, 0.5) * h) + text
        layer = int(num(sub.get("layer"), 0, 99, 0))
        events.append(f"Dialogue: {layer},{ass_time(sub['start'])},{ass_time(sub['end'])},{name},,0,0,0,,{text}\n")
    with open(path, "w", encoding="utf-8") as f:
        f.write(f"[Script Info]\nScriptType: v4.00+\nPlayResX: {w}\nPlayResY: {h}\nWrapStyle: 0\nScaledBorderAndShadow: yes\n\n")
        f.write("[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, "
                "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, "
                "Alignment, MarginL, MarginR, MarginV, Encoding\n")
        for key, name in styles.items():
            f.write("Style: " + ",".join(str(x) for x in (name,) + key) + "\n")
        f.write("\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n")
        f.writelines(events)


def t_timeline_export(job, inp, o):
    """Renders the editor's timeline.

    inp: the media files; clips refer to them by index (clip.media).
    o.canvas {w, h, fps}; o.total (seconds); o.video [{media, in, out, start, crop}] (one track, no overlaps;
    crop {x, y, w, h}: the part of the picture kept, as fractions of it);
    o.audio [{media, in, out, start, volume}]; o.stickers [{media, start, end, x, y, scale, rot, opacity}]
    (x, y: centre as a fraction of the frame, scale: width as a fraction of the frame width);
    o.subs [{start, end, text}] with o.style; o.format mp4 | mp3; o.crf.
    """
    cw = int(num(o.get("canvas", {}).get("w"), 16, 7680, 1920)) // 2 * 2
    ch = int(num(o.get("canvas", {}).get("h"), 16, 4320, 1080)) // 2 * 2
    fps = num(o.get("canvas", {}).get("fps"), 1, 120, 30)
    total = num(o.get("total"), 0.05, 36000, 0)
    if total <= 0:
        raise RuntimeError("the timeline is empty")
    infos = [probe(file_path(fid)) for fid in inp]
    audio_only = o.get("format") == "mp3"
    d = new_dir()
    args, parts = [], []
    input_of = {}  # media index -> ffmpeg input index

    def media_input(m):
        if m not in input_of:
            input_of[m] = len(input_of)
            args.extend(["-i", file_path(inp[m])])
        return input_of[m]

    def fval(c, k, lo=0.0, hi=1e7, default=0.0):
        return num(c.get(k), lo, hi, default)

    # ---- the video track: clips and black gaps joined in order
    vlabel = None
    if not audio_only:
        clips = sorted((c for c in o.get("video", []) if 0 <= int(c["media"]) < len(inp)
                        and infos[int(c["media"])]["hasVideo"]), key=lambda c: float(c["start"]))
        segs, cursor = [], 0.0
        fit = (f"scale={cw}:{ch}:force_original_aspect_ratio=decrease,pad={cw}:{ch}:(ow-iw)/2:(oh-ih)/2:color=black,"
               f"setsar=1,fps={fps},format=yuv420p")
        for c in clips:
            start = max(cursor, fval(c, "start"))
            a, b, sp = fval(c, "in"), fval(c, "out"), num(c.get("speed"), 0.1, 16, 1)
            b = min(b, a + (total - start) * sp)
            if b - a < 0.02:
                continue
            if start - cursor > 0.01:
                segs.append(f"color=c=black:s={cw}x{ch}:r={fps}:d={start - cursor:.6f},format=yuv420p,setsar=1")
            # crop: the part of the picture kept, as fractions of its width and height
            cr, crop = c.get("crop"), ""
            if isinstance(cr, dict):
                x, y = num(cr.get("x"), 0, 0.99, 0), num(cr.get("y"), 0, 0.99, 0)
                w, h = num(cr.get("w"), 0.01, 1 - x, 1 - x), num(cr.get("h"), 0.01, 1 - y, 1 - y)
                if w < 0.999 or h < 0.999:
                    crop = f"crop=iw*{w:.6f}:ih*{h:.6f}:iw*{x:.6f}:ih*{y:.6f},"
            segs.append(f"[{media_input(int(c['media']))}:v]trim=start={a:.6f}:end={b:.6f},"
                        f"setpts=(PTS-STARTPTS)/{sp:.6f},{crop}{fit}")
            cursor = start + (b - a) / sp
        if total - cursor > 0.01:
            segs.append(f"color=c=black:s={cw}x{ch}:r={fps}:d={total - cursor:.6f},format=yuv420p,setsar=1")
        for i, sg in enumerate(segs):
            parts.append(f"{sg}[s{i}]")
        parts.append("".join(f"[s{i}]" for i in range(len(segs))) + f"concat=n={len(segs)}:v=1:a=0[vb0]")
        vlabel = "vb0"
        # ---- stickers, each its own looping image input
        for k, st in enumerate(o.get("stickers", [])):
            m = int(st["media"])
            if not 0 <= m < len(inp):
                continue
            s0, s1 = fval(st, "start"), min(total, fval(st, "end"))
            if s1 - s0 < 0.02:
                continue
            # every input (media file or sticker) is registered in input_of when it is added to args,
            # so the next input's index is len(input_of)
            idx = len(input_of)
            input_of[("sticker", k)] = idx
            path = file_path(inp[m])
            if path.lower().endswith(".gif"):
                args.extend(["-ignore_loop", "0", "-t", f"{s1 - s0:.3f}", "-i", path])
            else:
                args.extend(["-loop", "1", "-t", f"{s1 - s0:.3f}", "-i", path])
            sw = max(2, int(round(num(st.get("scale"), 0.01, 4, 0.25) * cw)))
            rot = num(st.get("rot"), -3600, 3600, 0) * 3.141592653589793 / 180
            op = num(st.get("opacity"), 0, 1, 1)
            chain = f"[{idx}:v]format=rgba,scale={sw}:-2"
            if abs(rot) > 1e-4:
                chain += f",rotate={rot:.6f}:c=0x00000000:ow=rotw({rot:.6f}):oh=roth({rot:.6f})"
            if op < 0.999:
                chain += f",colorchannelmixer=aa={op:.3f}"
            chain += f",setpts=PTS+{s0:.6f}/TB[st{k}]"
            parts.append(chain)
            x, y = num(st.get("x"), -1, 2, 0.5), num(st.get("y"), -1, 2, 0.5)
            parts.append(f"[{vlabel}][st{k}]overlay=x={x * cw:.2f}-overlay_w/2:y={y * ch:.2f}-overlay_h/2:"
                         f"eof_action=pass:enable='between(t,{s0:.6f},{s1:.6f})'[vb{k + 1}]")
            vlabel = f"vb{k + 1}"
        subs = [s for s in o.get("subs", []) if str(s.get("text", "")).strip() and float(s["end"]) > float(s["start"])]
        if subs:
            write_ass(subs, o.get("style") or {}, cw, ch, os.path.join(d, "subs.ass"))
            # fonts the user uploaded in the settings: copied next to the subtitles, where libass looks for them
            fdir = os.path.join(d, "fonts")
            os.makedirs(fdir, exist_ok=True)
            for fid in o.get("fontFiles", [])[:4]:
                shutil.copy(file_path(fid), os.path.join(fdir, safe_name(os.path.basename(file_path(fid)))))
            parts.append(f"[{vlabel}]ass=filename=subs.ass:fontsdir=fonts[vsub]")
            vlabel = "vsub"
        parts.append(f"[{vlabel}]format=yuv420p[vout]")

    # ---- audio: every clip delayed to its place, then mixed
    alabels = []
    for k, c in enumerate(o.get("audio", [])):
        m = int(c["media"])
        if not 0 <= m < len(inp) or not infos[m]["hasAudio"]:
            continue
        start, a, b = fval(c, "start"), fval(c, "in"), fval(c, "out")
        sp = num(c.get("speed"), 0.1, 16, 1)
        b = min(b, a + (total - start) * sp)
        if b - a < 0.02:
            continue
        vol = num(c.get("volume"), 0, 4, 1)
        length = (b - a) / sp  # on the timeline
        fade = min(0.01, length / 4)
        tempo = "" if abs(sp - 1) < 1e-6 else atempo_chain(sp) + ","
        parts.append(f"[{media_input(m)}:a]atrim=start={a:.6f}:end={b:.6f},asetpts=PTS-STARTPTS,{tempo}"
                     f"aformat=sample_rates=48000:channel_layouts=stereo,volume={vol:.4f},"
                     f"afade=t=in:d={fade:.4f},afade=t=out:st={length - fade:.6f}:d={fade:.4f},"
                     f"adelay=delays={int(round(start * 1000))}:all=1[a{k}]")
        alabels.append(f"[a{k}]")
    if alabels:
        parts.append("".join(alabels) + f"amix=inputs={len(alabels)}:normalize=0:duration=longest,"
                     f"apad=whole_dur={total:.6f},atrim=end={total:.6f}[aout]")
    elif audio_only:
        raise RuntimeError("there is no sound on the timeline")

    out = ("timeline" if not inp else stem(inp[0]) + "_edit") + (".mp3" if audio_only else ".mp4")
    cmd = args + ["-filter_complex", ";".join(parts)]
    if audio_only:
        cmd += ["-map", "[aout]", "-c:a", "libmp3lame", "-q:a", "2"]
    else:
        cmd += ["-map", "[vout]"]
        if alabels:
            cmd += ["-map", "[aout]", "-c:a", "aac", "-b:a", "192k"]
        crf = int(num(o.get("crf"), 14, 35, 20))
        cmd += ["-c:v", "libx264", "-preset", "medium", "-crf", str(crf), "-pix_fmt", "yuv420p", "-r", f"{fps:g}",
                "-movflags", "+faststart"]
    cmd += ["-t", f"{total:.6f}", out]
    ffmpeg(job, cmd, total, cwd=d)
    return [os.path.join(d, out)]


# ---------------------------------------------------------------- any file: convert, remove hidden information

IMG_OUT = ("jpg", "png", "webp", "avif", "bmp", "tiff", "gif", "ico", "pdf")
VID_OUT = ("mp4", "webm", "mov", "mkv", "gif")
AUD_OUT = ("mp3", "m4a", "wav", "ogg", "flac", "opus")
AUDIO_CODEC = {"mp3": ["-c:a", "libmp3lame", "-q:a", "2"], "m4a": ["-c:a", "aac", "-b:a", "192k"],
               "wav": ["-c:a", "pcm_s16le"], "ogg": ["-c:a", "libvorbis", "-q:a", "5"], "flac": ["-c:a", "flac"],
               "opus": ["-c:a", "libopus", "-b:a", "128k"]}


def video_args(info, fmt):
    """ffmpeg output options for a video container: copy the streams when the container takes them as they are."""
    v, a = info["vcodec"], info["acodec"]
    if fmt in ("mp4", "mov") and v in ("h264", "hevc") and a in (None, "aac", "mp3", "alac"):
        return ["-map", "0:v:0", "-map", "0:a?", "-c", "copy", "-movflags", "+faststart"] + (
            ["-tag:v", "hvc1"] if v == "hevc" else [])
    if fmt == "mkv":
        return ["-map", "0:v?", "-map", "0:a?", "-c", "copy"]
    if fmt == "webm":
        if v in ("vp8", "vp9", "av1") and a in (None, "opus", "vorbis"):
            return ["-map", "0:v:0", "-map", "0:a?", "-c", "copy"]
        return ["-map", "0:v:0", "-map", "0:a?", "-c:v", "libvpx-vp9", "-crf", "32", "-b:v", "0", "-row-mt", "1",
                "-pix_fmt", "yuv420p", "-c:a", "libopus", "-b:a", "128k"]
    return ["-map", "0:v:0", "-map", "0:a?", "-c:v", "libx264", "-crf", "20", "-preset", "medium", "-pix_fmt", "yuv420p",
            "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart"]


def t_convert(job, inp, o):
    fmt = str(o.get("format", "")).lower()
    kinds = o.get("kinds") or []
    q = int(num(o.get("quality"), 1, 100, 90))
    outs = []
    for i, fid in enumerate(inp):
        kind = kinds[i] if i < len(kinds) else ""
        src = file_path(fid)
        out = os.path.join(new_dir(), stem(fid) + "." + fmt)
        if kind in ("image", "gif") and fmt in IMG_OUT and not (kind == "gif" and fmt == "gif"):
            if MAGICK:
                cmd = [MAGICK, src + "[0]", "-auto-orient"]
                if fmt in ("jpg", "bmp", "pdf"):
                    cmd += ["-background", "white", "-flatten"]
                if fmt == "ico":
                    cmd += ["-resize", "256x256>"]
                run(cmd + ["-quality", str(q), out])
            elif fmt == "pdf":
                raise RuntimeError("ImageMagick is not installed")
            else:
                ffmpeg(job, ["-i", src, "-frames:v", "1", "-update", "1"] + (["-q:v", "2"] if fmt == "jpg" else []) + [out], 0)
        elif kind == "gif" and fmt in ("mp4", "webm", "mov", "mkv"):
            info = probe(src)
            enc = (["-c:v", "libvpx-vp9", "-crf", "32", "-b:v", "0"] if fmt == "webm" else
                   ["-c:v", "libx264", "-crf", "20", "-movflags", "+faststart"])
            ffmpeg(job, ["-i", src, "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-pix_fmt", "yuv420p", "-an"] + enc + [out],
                   info["duration"])
        elif kind == "video" and fmt == "gif":
            info = probe(src)
            vf = ("fps=12,scale='min(640,iw)':-2:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];"
                  "[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle")
            ffmpeg(job, ["-i", src, "-vf", vf, "-loop", "0", out], info["duration"])
        elif kind == "video" and fmt in VID_OUT:
            info = probe(src)
            ffmpeg(job, ["-i", src] + video_args(info, fmt) + [out], info["duration"])
        elif kind in ("video", "audio") and fmt in AUD_OUT:
            info = probe(src)
            if not info["hasAudio"]:
                raise RuntimeError(FILES[fid]["name"] + ": no audio")
            ffmpeg(job, ["-i", src, "-vn", "-map", "0:a:0"] + AUDIO_CODEC[fmt] + [out], info["duration"])
        else:
            raise RuntimeError(f"{FILES[fid]['name']}: cannot convert to {fmt}")
        outs.append(out)
        job["progress"] = (i + 1) / len(inp) * 0.99
    return outs if len(outs) <= 6 else [zip_outputs(outs, "converted.zip")]


# tags that say where, when or with what a video or a recording was made
TAG_KINDS = (("location", "location"), ("iso6709", "location"), ("gps", "location"), ("make", "device"),
             ("model", "device"), ("creation_time", "time"), ("date", "time"), ("artist", "author"),
             ("author", "author"), ("encoder", "software"), ("software", "software"), ("comment", "other"),
             ("title", "other"), ("description", "other"))


def found_tags(path):
    out = run([FFPROBE, "-v", "error", "-print_format", "json", "-show_format", "-show_streams", "-show_chapters", path])
    info = json.loads(out)
    found = set()
    tags = [info.get("format", {}).get("tags", {})] + [st.get("tags", {}) for st in info.get("streams", [])]
    for t in tags:
        for k in t:
            k = k.lower()
            if k in ("language", "handler_name", "vendor_id", "major_brand", "minor_version", "compatible_brands"):
                continue
            found.add(next((kind for pat, kind in TAG_KINDS if pat in k), "other"))
    if info.get("chapters"):
        found.add("other")
    return found


def media_tags(path):
    """The tags of a video or a recording, as [[where, name, value]] (format, stream n, chapter n)."""
    need(FFPROBE, "ffprobe")
    info = json.loads(run([FFPROBE, "-v", "error", "-print_format", "json", "-show_format", "-show_streams",
                           "-show_chapters", path]))
    out = [["file", k, str(v)] for k, v in info.get("format", {}).get("tags", {}).items()]
    for st in info.get("streams", []):
        out += [[f"{st.get('codec_type', 'stream')} {st.get('index', '')}", k, str(v)] for k, v in st.get("tags", {}).items()]
    for ch in info.get("chapters", []):
        out += [["chapter", k, str(v)] for k, v in ch.get("tags", {}).items()]
    return out


def t_meta_strip(job, inp, o):
    """Copies a video or a recording without its metadata (the picture and the sound are not re-encoded)."""
    need(FFPROBE, "ffprobe")
    outs = []
    for i, fid in enumerate(inp):
        src = file_path(fid)
        found = found_tags(src)
        ext = os.path.splitext(FILES[fid]["name"])[1].lower() or ".mp4"
        out = os.path.join(new_dir(), stem(fid) + "_clean" + ext)
        ffmpeg(job, ["-i", src, "-map", "0", "-map_metadata", "-1", "-map_metadata:s", "-1", "-map_chapters", "-1",
                     "-c", "copy", "-fflags", "+bitexact", "-flags:v", "+bitexact", "-flags:a", "+bitexact", out],
               probe(src)["duration"])
        outs.append((out, sorted(found)))
        job["progress"] = (i + 1) / len(inp) * 0.99
    return outs


def t_video_frame(job, inp, o):
    fid = inp[0]
    fmt = "jpg" if o.get("format") == "jpg" else "png"
    tm = num(o.get("time"), 0, 1e7, 0)
    out = os.path.join(new_dir(), f"{stem(fid)}_{tm:.2f}s.{fmt}")
    ffmpeg(job, ["-ss", f"{tm:.3f}", "-i", file_path(fid), "-frames:v", "1", "-update", "1"] + (
        ["-q:v", "2"] if fmt == "jpg" else []) + [out], 0)
    return [out]


# One pass of MuPDF can miss text that a PDF draws several times on the same spot (one text command that moves back
# and draws the words again, e.g. for fake bold): passes repeat until the page text stops changing.
REDACT_JS = r"""
var doc = Document.openDocument(scriptArgs[0]);
var boxes = JSON.parse(read(scriptArgs[1]));
function text(page) { return page.toStructuredText().copy([0, 0], [100000, 100000]); }
for (var p in boxes) {
  var page = doc.loadPage(parseInt(p, 10));
  var list = boxes[p];
  for (var pass = 0; pass < 8; pass++) {
    var before = text(page);
    for (var i = 0; i < list.length; i++) {
      var a = page.createAnnotation("Redact");
      a.setRect(list[i]);
      a.update();
    }
    page.applyRedactions(pass === 0, 2);
    if (pass > 0 && text(page) === before) break;
  }
}
doc.save(scriptArgs[2], "garbage=compact,compress");
"""


def t_pdf_redact(job, inp, o):
    """Removes the text, pictures and drawings under the boxes (MuPDF) and paints the boxes black."""
    need(MUTOOL, "mutool (MuPDF)")
    boxes = {}
    for k, rects in (o.get("boxes") or {}).items():
        good = []
        for r in rects:
            if isinstance(r, list) and len(r) == 4:
                good.append([num(x, -1e5, 1e5, 0) for x in r])
        if good:
            boxes[str(int(num(k, 0, 1e6, 0)))] = good
    d = new_dir()
    script, spec = os.path.join(d, "redact.js"), os.path.join(d, "boxes.json")
    with open(script, "w", encoding="utf-8") as f:
        f.write(REDACT_JS)
    with open(spec, "w", encoding="utf-8") as f:
        json.dump(boxes, f)
    out = os.path.join(d, stem(inp[0]) + "_redacted.pdf")
    run([MUTOOL, "run", script, file_path(inp[0]), spec, out])
    return [out]



def t_asr(job, inp, o):
    """Speech to text: faster-whisper in its own environment (see yatb_ai.py and workers/asr_worker.py)."""
    need(FFMPEG, "ffmpeg")
    d = new_dir()
    ins = [{"path": file_path(fid), "name": FILES[fid]["name"]} for fid in inp]
    fmts = [f for f in ("txt", "srt", "vtt") if o.get(f, f != "vtt")] or ["txt"]
    lang = str(o.get("language") or "")
    spec = {"inputs": ins, "outdir": d, "model": str(o.get("model") or "large-v3-turbo"), "language": lang if lang != "auto" else "",
            "vad": bool(o.get("vad", True)), "formats": fmts, "traditional": bool(o.get("traditional", True)), "device": "auto", "ffmpeg": FFMPEG}
    result = []

    def event(e):
        if e.get("type") == "progress":
            job["progress"] = max(0.0, min(0.99, float(e.get("p", 0))))
            job["label"] = e.get("msg", "")
        elif e.get("type") == "result":
            result.extend(e["files"])
    yatb_ai.run_worker(job, "asr", "asr_worker.py", spec, event)
    if not result:
        raise RuntimeError("no output")
    return result[0:1] if len(result) == 1 else result if len(inp) == 1 else [zip_outputs(result, "transcripts.zip")]


TOOLS = {
    "asr": t_asr,
    "pdf.compress": t_pdf_compress, "pdf.images": t_pdf_images, "pdf.protect": t_pdf_protect,
    "pdf.unlock": t_pdf_unlock, "img.convert": t_img_convert, "gif.images": t_gif_images,
    "gif.video": t_gif_video, "video.compress": t_video_compress,
    "video.speed": t_video_speed, "video.proxy": t_video_proxy, "timeline.export": t_timeline_export,
    "convert": t_convert, "meta.strip": t_meta_strip, "video.frame": t_video_frame, "pdf.redact": t_pdf_redact,
}


def start_job(tool, inputs, opts):
    jid = uuid.uuid4().hex
    job = {"id": jid, "state": "running", "progress": 0.0, "outputs": [], "error": None}
    JOBS[jid] = job

    def work():
        try:
            outs = tool(job, inputs, opts) if callable(tool) else TOOLS[tool](job, inputs, opts)
            # a tool may return (path, note) to say something about an output
            job["outputs"] = [dict(register(p[0]), note=p[1]) if isinstance(p, tuple) else register(p) for p in outs]
            job["progress"] = 1.0
            job["state"] = "done"
        except Exception as e:  # reported to the page
            job["error"] = str(e)
            job["state"] = "cancelled" if job.get("cancel") else "error"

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

    def client_ip(self):
        return ip_of(self.client_address[0])

    def remote(self):
        ip = self.client_ip()
        return not (ip and ip.is_loopback)

    def host_ok(self):
        """Who is asking (loopback or an allowed network) and under which name (stops DNS-rebinding pages)."""
        ip = self.client_ip()
        if not ip or not (ip.is_loopback or any(ip in n for n in NET["allow"])):
            return False
        host = (self.headers.get("Host") or "").strip()
        host = host[1:host.index("]")] if host.startswith("[") and "]" in host else host.rsplit(":", 1)[0] if host.count(":") == 1 else host
        if host in ("127.0.0.1", "localhost"):
            return True
        return bool(NET["allow"]) and (ip_of(host) is not None or host.lower() in NET["names"])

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
                return self.send_json(dict({"gs": bool(GS), "ffmpeg": bool(FFMPEG),
                                            "magick": bool(MAGICK), "mutool": bool(MUTOOL),
                                            "pdfcrypt": bool(MUTOOL or GS), "remote": self.remote()}, **yatb_ai.available()))
            if url.path == "/api/ai/status":
                return self.send_json(yatb_ai.status({"gs": GS, "ffmpeg": FFMPEG, "mutool": MUTOOL}))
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
        if path == "index.html" and not STATIC[0]:  # without the key the page behaves like the web version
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
        remote = self.remote()
        if remote and url.path in LOCAL_ONLY:
            return self.send_json({"error": "only on the computer running yatb"}, 403)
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
            if url.path == "/api/ai/install":
                if body.get("id") not in yatb_ai.COMPONENTS:
                    return self.send_json({"error": "unknown component"}, 400)
                return self.send_json({"job": start_job(lambda job, _i, _o: yatb_ai.install(job, body["id"]) or [], [], {})})
            if url.path == "/api/ai/remove":
                yatb_ai.remove(str(body.get("id")))
                return self.send_json({"ok": True})
            if url.path == "/api/ai/python":
                yatb_ai.set_python(str(body.get("id")), str(body.get("path") or ""))
                return self.send_json({"ok": True})
            if url.path == "/api/cancel":
                job = JOBS.get(str(body.get("job")))
                if job and job["state"] == "running":
                    job["cancel"] = True
                    yatb_ai.kill(job["id"])
                return self.send_json({"ok": True})
            if url.path == "/api/grab":
                return self.send_json(grab(str(body.get("src", "")), remote))
            if url.path == "/api/page":
                return self.send_json(fetch_page(str(body.get("src", "")), remote))
            if url.path == "/api/probe":
                info = probe(file_path(body["id"]))
                if body.get("keyframes") and info["hasVideo"]:
                    info["keyframeGap"] = keyframe_gap(file_path(body["id"]))
                return self.send_json(info)
            if url.path == "/api/tags":
                return self.send_json({"tags": media_tags(file_path(body["id"]))})
            if url.path == "/api/peaks":
                return self.send_json(peaks(body["id"]))
            if url.path == "/api/thumbs":
                return self.send_json({"pages": thumbs(body["id"], int(num(body.get("dpi"), 10, 150, 40)))})
            if url.path == "/api/quit":
                self.send_json({"ok": True})
                threading.Thread(target=self.server.shutdown, daemon=True).start()
                return
            return self.send_error(404)
        except Exception as e:
            return self.send_json({"error": str(e)}, 500)


def free_port(start, host="127.0.0.1"):
    for p in range(start, start + 50):
        with socket.socket(socket.AF_INET6 if ":" in host else socket.AF_INET) as s:
            if os.name != "nt":  # like the server itself: a port still in TIME_WAIT after the last run counts as free
                s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                s.bind((host, p))
                return p
            except OSError:
                continue
    raise SystemExit("no free port")


def own_addresses():
    """This computer's addresses that other devices may reach (best effort, standard library only)."""
    found = []
    for probe in ("192.0.2.1", "100.100.100.100"):  # routes only, nothing is sent
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
                s.connect((probe, 9))
                found.append(s.getsockname()[0])
        except OSError:
            pass
    try:
        found += [a[4][0] for a in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET)]
    except OSError:
        pass
    out = []
    for a in found:
        ip = ip_of(a)
        if ip and not ip.is_loopback and not ip.is_unspecified and a not in out:
            out.append(a)
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--port", type=int, default=8765)
    for old in ("--no-browser", "--keep"):  # no longer needed (it always keeps running and asks about the browser)
        ap.add_argument(old, action="store_true", help=argparse.SUPPRESS)
    ap.add_argument("--static", action="store_true",
                    help="show the page as the web version (GitHub Pages) would: tools that need this server are locked")
    ap.add_argument("--host", default="127.0.0.1",
                    help="address to listen on: 0.0.0.0 for every network of this computer, or one of its addresses "
                         "(e.g. its LAN address); default 127.0.0.1 = this computer only")
    ap.add_argument("--allow", default="",
                    help="with --host: comma-separated networks that may connect, e.g. 192.168.1.0/24,10.0.0.0/8 "
                         "(default: private networks: " + ", ".join(PRIVATE_NETS) + ")")
    args = ap.parse_args()
    STATIC[0] = args.static
    host = args.host.strip("[]")
    shared = not (ip_of(host) and ip_of(host).is_loopback) and host != "localhost"
    if shared:
        try:
            NET["allow"] = [ipaddress.ip_network(n.strip(), strict=False) for n in (args.allow or ",".join(PRIVATE_NETS)).split(",") if n.strip()]
        except ValueError as e:
            raise SystemExit("--allow: " + str(e))
        name = socket.gethostname().lower()
        NET["names"] = {name, name + ".local", socket.getfqdn().lower()}
    elif args.allow:
        raise SystemExit("--allow needs --host (e.g. --host 0.0.0.0)")
    port = free_port(args.port, host)
    if port != args.port:
        print(f"Port {args.port} is in use (is the toolbox already running?), so this one uses {port}. "
              "Favourites, fonts, signatures and stickers are kept per address, so they do not carry over.", flush=True)
    class Server(http.server.ThreadingHTTPServer):
        address_family = socket.AF_INET6 if ":" in host else socket.AF_INET

        def handle_error(self, request, client_address):
            if not isinstance(sys.exc_info()[1], (BrokenPipeError, ConnectionResetError)):  # the browser dropped a video load
                super().handle_error(request, client_address)

    srv = Server((host, port), Handler)
    srv.daemon_threads = True
    wildcard = host in ("0.0.0.0", "::")
    url = f"http://127.0.0.1:{port}/" if wildcard or not shared else f"http://{'[' + host + ']' if ':' in host else host}:{port}/"
    missing = [n for n, t in (("Ghostscript", GS), ("ffmpeg", FFMPEG)) if not t]
    print(f"Yet Another Toolbox: {url}", flush=True)
    if shared:
        addrs = own_addresses() if wildcard else [host]
        for a in addrs:
            print(f"  from other devices: http://{'[' + a + ']' if ':' in a else a}:{port}/", flush=True)
        if wildcard:
            print("  (or any other address of this computer)")
        print("  allowed: " + ", ".join(str(n) for n in NET["allow"]) + " (and this computer)")
        print("  Devices on those networks can use the tools; reading paths on this computer, the AI install buttons "
              "and Quit work only here.")
    if missing:
        print("Not found (some tools will not work): " + ", ".join(missing))
    print("Runs until you press Ctrl+C or close this terminal.", flush=True)

    def stop(*_):
        raise KeyboardInterrupt
    for name in ("SIGHUP", "SIGTERM"):  # closing the terminal: still clean up the working files
        if hasattr(signal, name):
            signal.signal(getattr(signal, name), stop)

    asking = [False]

    def ask():
        asking[0] = True
        try:
            answer = input("Open it in the browser? [y/N] ")
            asking[0] = False
            if answer.strip().lower() in ("y", "yes"):
                webbrowser.open(url)
        except (EOFError, OSError):
            pass
    if sys.stdin and sys.stdin.isatty():
        threading.Thread(target=ask, daemon=True).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()
        shutil.rmtree(WORK, ignore_errors=True)
        try:
            print(("\n" if asking[0] else "") + "Bye.", flush=True)
        except OSError:  # the terminal is already gone
            pass
        os._exit(0)  # do not wait for the browser question still reading the terminal


if __name__ == "__main__":
    main()
