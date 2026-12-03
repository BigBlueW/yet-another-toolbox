"""Speech-to-text worker. Run by yatb with the speech-recognition environment's Python.

usage: asr_worker.py spec.json
spec: {inputs: [{path, name}], outdir, model, language, vad, formats: [txt, srt, vtt], traditional, device}
Prints JSON lines: {"type": "progress", "p": 0..1, "msg": ...}, {"type": "result", "files": [paths]}.
To add another engine (for example Qwen3-ASR) write a function that yields (start, end, text) segments and
register it in ENGINES; the model list the page offers comes from MODELS below.
"""
import json
import os
import sys

# model id -> (engine, repository or local name)
MODELS = {
    "large-v3-turbo": ("whisper", "deepdml/faster-whisper-large-v3-turbo-ct2"),
    "large-v3": ("whisper", "Systran/faster-whisper-large-v3"),
    "medium": ("whisper", "Systran/faster-whisper-medium"),
    "small": ("whisper", "Systran/faster-whisper-small"),
    "breeze-asr-25": ("whisper", "shdennlin/breeze-asr-25-ct2"),  # Taiwanese Mandarin, Traditional characters
}
TRADITIONAL_PROMPT = "以下是繁體中文的句子，請加上標點符號。"


def emit(**kw):
    print(json.dumps(kw, ensure_ascii=False), flush=True)


def gb(n):
    return "%.1f GB" % (n / 1e9) if n >= 1e8 else "%d MB" % (n / 1e6)


class DownloadWatch:
    """The first use of a model downloads it (0.5-3 GB) before anything else happens: show how far that has got by
    watching the size of the model's folder in the Hugging Face cache."""

    def __init__(self, repo):
        import threading
        self.done = threading.Event()
        self.total = 0
        try:
            from huggingface_hub import constants
            self.dir = os.path.join(constants.HF_HUB_CACHE, "models--" + repo.replace("/", "--"))
        except Exception:
            self.dir = None
        emit(type="progress", p=0, msg={"zh": "載入模型", "en": "Loading the model"})
        if self.dir:
            threading.Thread(target=self.run, args=(repo,), daemon=True).start()

    def size(self):
        n = 0
        for root, _, names in os.walk(self.dir):
            for f in names:
                fp = os.path.join(root, f)
                if not os.path.islink(fp):
                    try:
                        n += os.path.getsize(fp)
                    except OSError:
                        pass
        return n

    def run(self, repo):
        start = self.size() if os.path.isdir(self.dir) else 0
        try:  # the expected size, so the message can say "x of y"; skipped when offline
            from huggingface_hub import HfApi
            info = HfApi().model_info(repo, files_metadata=True)
            sub = "float16/" if repo.startswith("shdennlin/breeze") else ""
            self.total = sum(f.size or 0 for f in info.siblings if f.rfilename.startswith(sub))
        except Exception:
            pass
        last = start
        while not self.done.wait(1.5):
            n = self.size() if os.path.isdir(self.dir) else 0
            if n > last and n - start > 5e6:  # something is being downloaded
                last = n
                of = (" / " + gb(self.total)) if self.total else ""
                emit(type="progress", p=0, msg={"zh": "第一次使用，下載模型中 %s%s" % (gb(n), of),
                                                "en": "First use: downloading the model %s%s" % (gb(n), of)})

    def stop(self):
        self.done.set()


def fmt_time(t, sep):
    ms = int(round(max(0, t) * 1000))
    return "%02d:%02d:%02d%s%03d" % (ms // 3600000, ms // 60000 % 60, ms // 1000 % 60, sep, ms % 1000)


def load_whisper(repo, device, models):
    from faster_whisper import WhisperModel
    path = repo
    sub = "float16" if repo.startswith("shdennlin/breeze") else None  # that repository keeps its models in sub-folders
    if sub:
        from huggingface_hub import snapshot_download
        path = os.path.join(snapshot_download(repo, allow_patterns=[sub + "/*"]), sub)
    cuda = False
    if device != "cpu":
        try:
            import ctranslate2
            cuda = ctranslate2.get_cuda_device_count() > 0
        except Exception:
            cuda = False
    if cuda:
        try:
            return WhisperModel(path, device="cuda", compute_type="float16"), "cuda"
        except Exception as e:  # missing cuDNN / not enough memory: use the processor instead
            print("GPU not usable (%s); using the CPU" % str(e).splitlines()[0], file=sys.stderr, flush=True)
    return WhisperModel(path, device="cpu", compute_type="int8", cpu_threads=os.cpu_count() or 4), "cpu"


def decode(path, ffmpeg):
    """Audio of any file as 16 kHz mono float32. ffmpeg does the decoding (the av package that faster-whisper uses
    changes its interface between versions and then fails on every file)."""
    import subprocess
    import numpy as np
    p = subprocess.run([ffmpeg or "ffmpeg", "-nostdin", "-v", "error", "-i", path, "-vn", "-ac", "1", "-ar", "16000", "-f", "s16le", "-"],
                       stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if p.returncode != 0 or not p.stdout:
        raise RuntimeError((p.stderr.decode("utf-8", "replace").strip().splitlines() or ["no audio in this file"])[-1])
    return np.frombuffer(p.stdout, dtype=np.int16).astype(np.float32) / 32768.0


def whisper_segments(model, path, o, on_info):
    lang = o.get("language") or None
    prompt = TRADITIONAL_PROMPT if o.get("traditional") and (lang in (None, "zh")) else None
    audio = decode(path, o.get("ffmpeg"))
    segs, info = model.transcribe(
        audio, language=lang, vad_filter=bool(o.get("vad", True)), vad_parameters={"min_silence_duration_ms": 500},
        initial_prompt=prompt, condition_on_previous_text=False, beam_size=5)
    on_info(info.duration, info.language)
    for s in segs:
        yield s.start, s.end, s.text.strip()


ENGINES = {"whisper": (load_whisper, whisper_segments)}


def main():
    spec = json.load(open(sys.argv[1], encoding="utf-8"))
    engine, repo = MODELS[spec.get("model") or "large-v3-turbo"]
    load, segments = ENGINES[engine]
    watch = DownloadWatch(repo)
    model, dev = load(repo, spec.get("device") or "auto", os.environ.get("YATB_MODELS", ""))
    watch.stop()
    emit(type="progress", p=0.01, msg={"zh": "模型準備好了（%s）" % dev, "en": "Model ready (%s)" % dev})
    files, n = [], len(spec["inputs"])
    for i, inp in enumerate(spec["inputs"]):
        segs, dur = [], [0.0]
        base = os.path.splitext(inp["name"])[0]

        def info(d, lang):
            dur[0] = d
            emit(type="info", name=inp["name"], language=lang, duration=d)
        for a, b, text in segments(model, inp["path"], spec, info):
            if not text:
                continue
            segs.append((a, b, text))
            emit(type="progress", p=(i + min(1.0, b / dur[0] if dur[0] else 0)) / n, msg="%s %s / %s" % (inp["name"], fmt_time(b, ".")[:8], fmt_time(dur[0], ".")[:8]))
        for f in spec.get("formats") or ["txt", "srt"]:
            out = os.path.join(spec["outdir"], "%s.%s" % (base, f))
            with open(out, "w", encoding="utf-8") as fh:
                if f == "txt":
                    fh.write("\n".join(t for _, _, t in segs) + "\n")
                elif f == "srt":
                    for k, (a, b, t) in enumerate(segs, 1):
                        fh.write("%d\n%s --> %s\n%s\n\n" % (k, fmt_time(a, ","), fmt_time(b, ","), t))
                elif f == "vtt":
                    fh.write("WEBVTT\n\n")
                    for a, b, t in segs:
                        fh.write("%s --> %s\n%s\n\n" % (fmt_time(a, "."), fmt_time(b, "."), t))
            files.append(out)
    emit(type="result", files=files)


if __name__ == "__main__":
    main()
