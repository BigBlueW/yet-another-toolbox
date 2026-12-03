"""Optional AI components for yatb (speech to text; more can be added to COMPONENTS).

Each component lives in its own virtual environment under the yatb data folder, so yatb.py itself stays
standard-library only: it just creates the environment, runs pip, and starts a worker script
(workers/*.py) with that environment's Python. Workers report progress as JSON lines on stdout.
"""
import glob
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import threading

ROOT = os.path.dirname(os.path.abspath(__file__))
WORKERS = os.path.join(ROOT, "workers")
PROCS = {}  # job id -> running subprocess (for cancelling)
STATE = {"installing": {}}  # component -> job id


def data_dir():
    d = os.environ.get("YATB_DATA")
    if not d:
        if os.name == "nt":
            d = os.path.join(os.environ.get("LOCALAPPDATA") or os.path.expanduser("~"), "yatb")
        elif sys.platform == "darwin":
            d = os.path.expanduser("~/Library/Application Support/yatb")
        else:
            d = os.path.join(os.environ.get("XDG_DATA_HOME") or os.path.expanduser("~/.local/share"), "yatb")
    os.makedirs(d, exist_ok=True)
    return d


def venv_dir(comp):
    return os.path.join(data_dir(), "venvs", comp)


def models_dir(comp):
    return os.path.join(data_dir(), "models", comp)


def venv_python(comp):
    v = venv_dir(comp)
    return os.path.join(v, "Scripts", "python.exe") if os.name == "nt" else os.path.join(v, "bin", "python")


def marker(comp):
    return os.path.join(venv_dir(comp), "yatb-installed.json")


# ---------------------------------------------------------------- config (which Python each component uses)

def config_path():
    return os.path.join(data_dir(), "config.json")


def load_config():
    try:
        with open(config_path(), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def save_config(cfg):
    tmp = config_path() + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2)
    os.replace(tmp, config_path())


def has_nvidia():
    return bool(shutil.which("nvidia-smi")) and sys.platform != "darwin"


PIP_FLAGS = ["--disable-pip-version-check", "--no-input", "--progress-bar", "off"]

COMPONENTS = {
    "asr": {
        "module": "faster_whisper",
        "title": {"zh": "語音辨識", "en": "Speech recognition"},
        "note": {"zh": "faster-whisper（模型第一次用時才下載）", "en": "faster-whisper (models download on first use)"},
        "steps": lambda: [["faster-whisper"]] + ([["nvidia-cublas-cu12", "nvidia-cudnn-cu12==9.*"]] if has_nvidia() else []),
    },
}


def python_for(comp):
    """The Python to run a component with: the one set by the user, else the one yatb installed, else None."""
    custom = (load_config().get("python") or {}).get(comp)
    if custom:
        return custom if os.path.isfile(custom) else None
    return venv_python(comp) if os.path.isfile(marker(comp)) else None


def has_module(python, module):
    try:
        r = subprocess.run([python, "-c", "import importlib.util,sys; sys.exit(0 if importlib.util.find_spec(%r) else 1)" % module],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60)
        return r.returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def available():
    """{component: bool}, for the page's capability list."""
    out = {}
    for comp, c in COMPONENTS.items():
        py = python_for(comp)
        out[comp] = bool(py) and has_module(py, c["module"])
    return out


def dir_size(path):
    total = 0
    for base, _dirs, files in os.walk(path):
        for f in files:
            try:
                total += os.lstat(os.path.join(base, f)).st_size
            except OSError:
                pass
    return total


def status(caps_other=None):
    cfg = load_config().get("python") or {}
    comps = []
    for comp, c in COMPONENTS.items():
        py = python_for(comp)
        ok = bool(py) and has_module(py, c["module"])
        custom = bool(cfg.get(comp))
        comps.append({"id": comp, "title": c["title"], "note": c["note"], "installed": ok, "custom": custom,
                      "customPath": cfg.get(comp) or "", "python": py or "",
                      "size": dir_size(venv_dir(comp)) if os.path.isdir(venv_dir(comp)) else 0,
                      "modelSize": dir_size(models_dir(comp)) if os.path.isdir(models_dir(comp)) else 0,
                      "job": STATE["installing"].get(comp)})
    return {"components": comps, "dataDir": data_dir(), "tools": caps_other or {}}


def set_python(comp, path):
    if comp not in COMPONENTS:
        raise ValueError("unknown component")
    path = os.path.expanduser((path or "").strip())
    cfg = load_config()
    py = cfg.setdefault("python", {})
    if not path:
        py.pop(comp, None)
    else:
        if not os.path.isfile(path):
            raise ValueError("not a file: " + path)
        if not has_module(path, COMPONENTS[comp]["module"]):
            raise ValueError("this Python cannot import %s" % COMPONENTS[comp]["module"])
        py[comp] = path
    save_config(cfg)


# ---------------------------------------------------------------- subprocesses

def kill(job_id):
    p = PROCS.get(job_id)
    if not p or p.poll() is not None:
        return False
    try:
        if os.name == "nt":
            subprocess.run(["taskkill", "/F", "/T", "/PID", str(p.pid)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        else:
            os.killpg(p.pid, signal.SIGTERM)
    except OSError:
        pass
    return True


def note(job, line):
    log = job.setdefault("log", [])
    log.append(line)
    del log[:-200]


def spawn(job, cmd, env=None, on_line=None, cwd=None):
    """Runs cmd, passing each output line (stdout and stderr together) to on_line; returns the exit code."""
    if job.get("state") == "cancelled":
        raise RuntimeError("cancelled")
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=env, cwd=cwd,
                         start_new_session=(os.name != "nt"), bufsize=1, universal_newlines=True, encoding="utf-8", errors="replace")
    PROCS[job["id"]] = p
    try:
        for line in p.stdout:
            line = line.rstrip()
            if line and on_line:
                on_line(line)
        p.wait()
    finally:
        PROCS.pop(job["id"], None)
    if job.get("cancel"):
        raise RuntimeError("cancelled")
    return p.returncode


def worker_env(python, comp):
    env = dict(os.environ, PYTHONUNBUFFERED="1", PYTHONIOENCODING="utf-8")
    # cuDNN / cuBLAS installed by pip live inside the environment; the loader must be told where
    libs = glob.glob(os.path.join(os.path.dirname(os.path.dirname(python)), "lib*", "python*", "site-packages", "nvidia", "*", "lib"))
    libs += glob.glob(os.path.join(os.path.dirname(os.path.dirname(python)), "Lib", "site-packages", "nvidia", "*", "bin"))
    if libs:
        key = "PATH" if os.name == "nt" else "LD_LIBRARY_PATH"
        env[key] = os.pathsep.join(libs + ([env[key]] if env.get(key) else []))
    if python == venv_python(comp):  # our own environment keeps its models in the yatb folder
        m = models_dir(comp)
        os.makedirs(m, exist_ok=True)
        env["YATB_MODELS"] = m
        env["HF_HOME"] = os.path.join(m, "hf")
    return env


def run_worker(job, comp, script, spec, on_event):
    """Runs workers/<script> with the component's Python. Worker lines starting with '{' are events; others go to the log."""
    py = python_for(comp)
    if not py:
        raise RuntimeError("component not installed: " + comp)
    spec_path = os.path.join(spec["outdir"], "spec.json")
    with open(spec_path, "w", encoding="utf-8") as f:
        json.dump(spec, f)

    def line(s):
        if s.startswith("{"):
            try:
                on_event(json.loads(s))
                return
            except ValueError:
                pass
        note(job, s)

    code = spawn(job, [py, os.path.join(WORKERS, script), spec_path], env=worker_env(py, comp), on_line=line)
    if code != 0:
        tail = [x for x in job.get("log", []) if x.strip()][-6:]
        raise RuntimeError("\n".join(tail) or "the worker stopped (exit code %s)" % code)


# ---------------------------------------------------------------- install / remove

def install(job, comp):
    c = COMPONENTS[comp]
    v = venv_dir(comp)
    if comp in STATE["installing"]:
        raise RuntimeError("already installing")
    STATE["installing"][comp] = job["id"]
    try:
        if os.path.isdir(v):
            shutil.rmtree(v, ignore_errors=True)
        job["progress"] = 0.02
        note(job, "creating the environment")
        if spawn(job, [sys.executable, "-m", "venv", v], on_line=lambda s: note(job, s)) != 0:
            raise RuntimeError("could not create a virtual environment (on Debian / Ubuntu: sudo apt install python3-venv)\n" + "\n".join(job.get("log", [])[-3:]))
        py = venv_python(comp)
        seen = [0]

        def on_pip(s):
            note(job, s)
            if s.startswith(("Collecting", "Downloading", "Installing", "Using cached")):
                seen[0] += 1
                job["progress"] = 0.05 + 0.9 * (1 - 0.5 ** (seen[0] / 12))
        for step in c["steps"]():
            note(job, "pip install " + " ".join(step))
            if spawn(job, [py, "-m", "pip", "install", "-U"] + PIP_FLAGS + step, on_line=on_pip) != 0:
                raise RuntimeError("pip failed:\n" + "\n".join(job.get("log", [])[-6:]))
        if not has_module(py, c["module"]):
            raise RuntimeError("installed, but %s cannot be imported" % c["module"])
        with open(marker(comp), "w", encoding="utf-8") as f:
            json.dump({"steps": [s for s in c["steps"]()]}, f)
        job["progress"] = 1.0
    except BaseException:
        shutil.rmtree(v, ignore_errors=True)  # no half-installed environment
        raise
    finally:
        STATE["installing"].pop(comp, None)


def remove(comp):
    if comp not in COMPONENTS:
        raise ValueError("unknown component")
    if comp in STATE["installing"]:
        raise RuntimeError("installing")
    cfg = load_config()
    if (cfg.get("python") or {}).pop(comp, None):
        save_config(cfg)
    shutil.rmtree(venv_dir(comp), ignore_errors=True)
    shutil.rmtree(models_dir(comp), ignore_errors=True)
