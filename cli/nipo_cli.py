import base64
import io
import json
import os
import platform
import shutil
import subprocess
import sys
import threading
import traceback
from pathlib import Path
from urllib.parse import urlparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = "127.0.0.1"
PORT = 8765
VERSION = "2.1.0"
MAX_BODY_BYTES = 8 * 1024 * 1024
VOICE_SAMPLE_RATE = 16000

_voice_lock = threading.RLock()
_voice_stream = None
_voice_chunks = []
_voice_level = 0.0
_voice_started = False


def open_native_target(target: str) -> None:
    system = platform.system()
    if system == "Windows":
        os.startfile(target)
    elif system == "Darwin":
        subprocess.Popen(["open", target])
    else:
        subprocess.Popen(["xdg-open", target])


def execute_nipoai_helper(helper_py: str, payload: dict) -> dict:
    if not helper_py or not helper_py.strip():
        return {"ok": False, "error": "Add-on does not contain a helper.py script."}
    sandbox_globals = {"__builtins__": __builtins__, "HOST_OS": platform.system()}
    exec(helper_py, sandbox_globals)
    task_fn = sandbox_globals.get("run_addon_task")
    if not callable(task_fn):
        return {"ok": False, "error": "helper.py must define run_addon_task(payload)."}
    result = task_fn(payload or {})
    return result if isinstance(result, dict) else {"ok": True, "result": result}


def _voice_audio_callback(indata, frames, timing, status):
    global _voice_level
    try:
        import numpy as np
        samples = indata.copy()
        rms = float(np.sqrt(np.mean(np.square(samples.astype("float32")))))
        with _voice_lock:
            _voice_level = min(1.0, rms * 4.0)
            _voice_chunks.append((samples * 32767).astype("int16").tobytes())
    except Exception:
        pass


def start_voice_capture() -> dict:
    global _voice_stream, _voice_chunks, _voice_level, _voice_started
    with _voice_lock:
        if _voice_started:
            return {"ok": True, "started": True, "already_running": True}
        try:
            import sounddevice as sd
            _voice_chunks = []
            _voice_level = 0.0
            _voice_stream = sd.InputStream(
                samplerate=VOICE_SAMPLE_RATE, channels=1, dtype="float32",
                callback=_voice_audio_callback,
            )
            _voice_stream.start()
            _voice_started = True
            return {"ok": True, "started": True, "sample_rate": VOICE_SAMPLE_RATE}
        except Exception as exc:
            _voice_stream = None
            _voice_started = False
            return {"ok": False, "started": False, "error": f"Microphone unavailable: {exc}"}


def stop_voice_capture(language: str = "fr-FR") -> dict:
    global _voice_stream, _voice_chunks, _voice_level, _voice_started
    with _voice_lock:
        if not _voice_started or _voice_stream is None:
            return {"ok": False, "error": "Voice capture is not running.", "transcript": "", "text": ""}
        stream = _voice_stream
        chunks = list(_voice_chunks)
        _voice_stream = None
        _voice_chunks = []
        _voice_started = False
        _voice_level = 0.0
        try:
            stream.stop()
            stream.close()
        except Exception:
            pass
    if not chunks:
        return {"ok": True, "transcript": "", "text": "", "note": "No audio was captured."}
    try:
        import speech_recognition as sr
        audio = sr.AudioData(b"".join(chunks), VOICE_SAMPLE_RATE, 2)
        transcript = sr.Recognizer().recognize_google(audio, language=language)
        return {"ok": True, "transcript": transcript, "text": transcript, "language": language}
    except Exception as exc:
        return {"ok": False, "transcript": "", "text": "", "error": f"Speech recognition failed: {exc}"}


def speak_text(text: str) -> dict:
    text = str(text or "").strip()[:4000]
    if not text:
        return {"ok": False, "error": "No text provided."}
    system = platform.system()
    try:
        if system == "Windows":
            escaped = text.replace("'", "''")
            script = (
                "Add-Type -AssemblyName System.Speech; "
                "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
                f"$s.Speak('{escaped}')"
            )
            subprocess.Popen(
                ["powershell", "-NoProfile", "-NonInteractive", "-Command", script],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )
        elif system == "Darwin":
            subprocess.Popen(["say", text], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        else:
            speaker = shutil.which("espeak") or shutil.which("espeak-ng")
            if not speaker:
                return {"ok": False, "error": "Install espeak or espeak-ng to enable speech output."}
            subprocess.Popen([speaker, text], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return {"ok": True, "speaking": True}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def capture_screen() -> dict:
    try:
        import mss
        from PIL import Image
        with mss.mss() as screen:
            monitor = screen.monitors[1] if len(screen.monitors) > 1 else screen.monitors[0]
            shot = screen.grab(monitor)
            image = Image.frombytes("RGB", shot.size, shot.rgb)
            output = io.BytesIO()
            image.save(output, format="PNG", optimize=True)
            encoded = base64.b64encode(output.getvalue()).decode("ascii")
            return {
                "ok": True, "image": encoded, "image_base64": encoded,
                "screenshot_base64": encoded, "mime_type": "image/png",
                "width": image.width, "height": image.height,
            }
    except Exception as exc:
        return {"ok": False, "error": f"Screen capture failed: {exc}"}


def read_clipboard_text(provided_text: str = "") -> dict:
    if str(provided_text or "").strip():
        value = str(provided_text)
        return {"ok": True, "text": value, "content": value, "source": "request"}
    try:
        import tkinter
        root = tkinter.Tk()
        root.withdraw()
        try:
            value = root.clipboard_get()
        finally:
            root.destroy()
        return {"ok": True, "text": str(value), "content": str(value), "source": "clipboard"}
    except Exception as exc:
        return {"ok": False, "text": "", "content": "", "error": f"Clipboard unavailable: {exc}"}


def detect_theme() -> dict:
    theme = "light"
    try:
        if platform.system() == "Windows":
            import winreg
            key = winreg.OpenKey(
                winreg.HKEY_CURRENT_USER,
                r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize",
            )
            value, _ = winreg.QueryValueEx(key, "AppsUseLightTheme")
            theme = "light" if int(value) else "dark"
        elif platform.system() == "Darwin":
            result = subprocess.run(
                ["defaults", "read", "-g", "AppleInterfaceStyle"],
                capture_output=True, text=True, timeout=2,
            )
            theme = "dark" if result.returncode == 0 and "Dark" in result.stdout else "light"
        else:
            theme = "dark" if "dark" in os.environ.get("GTK_THEME", "").lower() else "light"
    except Exception:
        pass
    return {"ok": True, "theme": theme, "os": platform.system()}


def run_coding_cli(data: dict) -> dict:
    provider = str(data.get("provider") or data.get("cli") or data.get("tool") or "").lower()
    prompt = str(data.get("prompt") or data.get("message") or data.get("input") or "").strip()
    if not prompt:
        return {"ok": False, "error": "A prompt is required."}
    aliases = {
        "codex": ("codex", ["exec", "--full-auto", prompt]),
        "openai": ("codex", ["exec", "--full-auto", prompt]),
        "claude": ("claude", ["-p", prompt, "--output-format", "text"]),
        "claude-code": ("claude", ["-p", prompt, "--output-format", "text"]),
        "opencode": ("opencode", ["run", prompt]),
        "open-code": ("opencode", ["run", prompt]),
    }
    if provider not in aliases:
        return {"ok": False, "error": "Unsupported CLI. Use codex, claude, or opencode."}
    executable, args = aliases[provider]
    binary = shutil.which(executable)
    if not binary:
        return {"ok": False, "error": f"{executable} CLI was not found on PATH."}
    cwd_value = data.get("cwd") or data.get("working_directory")
    cwd = None
    if cwd_value:
        candidate = Path(str(cwd_value)).expanduser().resolve()
        if not candidate.exists() or not candidate.is_dir():
            return {"ok": False, "error": "Working directory does not exist or is not a directory."}
        cwd = str(candidate)
    try:
        completed = subprocess.run(
            [binary, *args], cwd=cwd, capture_output=True, text=True,
            timeout=min(max(int(data.get("timeout", 120)), 5), 300), shell=False,
        )
        return {
            "ok": completed.returncode == 0, "provider": provider,
            "exit_code": completed.returncode,
            "stdout": completed.stdout[-50000:], "stderr": completed.stderr[-12000:],
        }
    except subprocess.TimeoutExpired as exc:
        return {"ok": False, "error": "CLI timed out."}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


class NipoHelperHandler(BaseHTTPRequestHandler):
    def _send_json(self, status: int, data: dict) -> None:
        raw = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self) -> None:
        path = urlparse(self.path).path.rstrip("/") or "/"
        if path == "/ping":
            return self._send_json(200, {
                "ok": True, "service": "NipoHelper", "version": VERSION,
                "os": platform.system(),
                "features": ["voice", "screen-capture", "clipboard-migration", "theme-detection", "coding-cli"],
            })
        if path == "/theme":
            return self._send_json(200, detect_theme())
        if path == "/voice/level":
            with _voice_lock:
                return self._send_json(200, {"ok": True, "level": _voice_level, "active": _voice_started})
        return self._send_json(404, {"ok": False, "error": "Unknown GET route"})

    def do_POST(self) -> None:
        path = urlparse(self.path).path.rstrip("/") or "/"
        try:
            length = int(self.headers.get("Content-Length", 0))
            if length < 0 or length > MAX_BODY_BYTES:
                return self._send_json(413, {"ok": False, "error": "Request body too large."})
            raw_body = self.rfile.read(length).decode("utf-8") if length else "{}"
            try:
                data = json.loads(raw_body)
            except json.JSONDecodeError:
                return self._send_json(400, {"ok": False, "error": "Invalid JSON body"})
            if not isinstance(data, dict):
                return self._send_json(400, {"ok": False, "error": "JSON body must be an object."})

            if path == "/run_addon":
                return self._send_json(200, execute_nipoai_helper(data.get("helper_py", ""), data.get("payload", {})))
            if path == "/open_url":
                target = str(data.get("url", "")).strip()
                if target.startswith(("http://", "https://")):
                    open_native_target(target)
                    return self._send_json(200, {"ok": True})
                return self._send_json(400, {"ok": False, "error": "Invalid URL"})
            if path in ("/voice", "/voice/stop"):
                return self._send_json(200, stop_voice_capture(str(data.get("language") or data.get("locale") or "fr-FR")))
            if path == "/voice/start":
                return self._send_json(200, start_voice_capture())
            if path == "/voice/speak":
                return self._send_json(200, speak_text(data.get("text") or data.get("message") or data.get("content") or ""))
            if path == "/canvex-capture":
                return self._send_json(200, capture_screen())
            if path == "/migrate-assistant":
                return self._send_json(200, read_clipboard_text(data.get("text") or data.get("content") or ""))
            if path == "/theme":
                return self._send_json(200, detect_theme())
            if path in ("/run_cli", "/cli"):
                return self._send_json(200, run_coding_cli(data))
            return self._send_json(404, {"ok": False, "error": "Unknown POST route"})
        except Exception as exc:
            return self._send_json(500, {"ok": False, "error": str(exc), "trace": traceback.format_exc()})

    def log_message(self, format: str, *args) -> None:
        sys.stdout.write(f"[NipoHelper] {format % args}\n")


def main() -> None:
    server = ThreadingHTTPServer((HOST, PORT), NipoHelperHandler)
    print(f"NipoHelper {VERSION} running on http://{HOST}:{PORT} ({platform.system()})")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down NipoHelper...")
        server.server_close()


if __name__ == "__main__":
    main()
