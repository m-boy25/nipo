import base64
import ctypes
import io
import json
import os
import platform
import shutil
import socket
import subprocess
import sys
import threading
import traceback
import logging
import tkinter as tk
from tkinter import messagebox
from pathlib import Path
from urllib.parse import urlparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = "127.0.0.1"
PORT = 8765
VERSION = "2.2.0"
APP_NAME = "NipoHelper"
LOG_DIR = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "NipoHelper"
LOG_FILE = LOG_DIR / "nipo-helper.log"
LOG_DIR.mkdir(parents=True, exist_ok=True)
logging.basicConfig(
    filename=str(LOG_FILE), level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s", encoding="utf-8",
)
_SERVERS = []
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


def find_roblox_studio_window():
    """Find the Roblox Studio top-level window without activating it."""
    if platform.system() != "Windows":
        return None, "Background viewport capture is currently supported on Windows only."
    try:
        import psutil
        import win32gui
        import win32process
        matches = []

        def inspect(hwnd, _):
            if not win32gui.IsWindow(hwnd) or not win32gui.IsWindowVisible(hwnd):
                return
            try:
                _, pid = win32process.GetWindowThreadProcessId(hwnd)
                process_name = psutil.Process(pid).name().lower()
                title = win32gui.GetWindowText(hwnd)
                if process_name in ("robloxstudiobeta.exe", "robloxstudio.exe"):
                    matches.append((hwnd, title))
            except (psutil.Error, win32gui.error):
                return

        win32gui.EnumWindows(inspect, None)
        if not matches:
            return None, "Roblox Studio is not running or its window could not be found."
        # Prefer the main window with the largest client area.
        def area(item):
            rect = win32gui.GetClientRect(item[0])
            return max(0, rect[2] - rect[0]) * max(0, rect[3] - rect[1])
        hwnd, title = max(matches, key=area)
        return (hwnd, title), None
    except ImportError as exc:
        return None, f"Missing Windows capture dependency: {exc}"
    except Exception as exc:
        return None, f"Could not locate Roblox Studio: {exc}"


def get_roblox_studio_viewport_info() -> dict:
    found, error = find_roblox_studio_window()
    if error:
        return {"ok": False, "error": error}
    hwnd, title = found
    import win32gui
    client = win32gui.GetClientRect(hwnd)
    origin = win32gui.ClientToScreen(hwnd, (0, 0))
    outer = win32gui.GetWindowRect(hwnd)

    # Expose child-window geometry so the plugin/helper integration can identify
    # the actual 3D viewport instead of capturing the entire Studio window.
    children = []
    def inspect_child(child, _):
        if len(children) >= 120 or not win32gui.IsWindowVisible(child):
            return
        try:
            rect = win32gui.GetWindowRect(child)
            left = max(rect[0], origin[0])
            top = max(rect[1], origin[1])
            right = min(rect[2], origin[0] + client[2] - client[0])
            bottom = min(rect[3], origin[1] + client[3] - client[1])
            width, height = max(0, right - left), max(0, bottom - top)
            if width < 80 or height < 80:
                return
            children.append({
                "class_name": win32gui.GetClassName(child)[:128],
                "title": win32gui.GetWindowText(child)[:128],
                "x": left - origin[0],
                "y": top - origin[1],
                "width": width,
                "height": height,
            })
        except Exception:
            pass

    win32gui.EnumChildWindows(hwnd, inspect_child, None)
    children.sort(key=lambda item: item["width"] * item["height"], reverse=True)
    return {
        "ok": True,
        "title": title,
        "client_width": client[2] - client[0],
        "client_height": client[3] - client[1],
        "client_screen_x": origin[0],
        "client_screen_y": origin[1],
        "window_x": outer[0],
        "window_y": outer[1],
        "capture_method": "PrintWindow",
        "background_capture": True,
        "viewport_candidates": children[:30],
    }


def capture_roblox_viewport(viewport_rect) -> dict:
    """Capture only a viewport rectangle inside Roblox Studio's client area.

    viewport_rect is {x, y, width, height}, relative to the Studio client area.
    The function never falls back to capturing the desktop or another window.
    """
    if platform.system() != "Windows":
        return {"ok": False, "error": "Roblox Studio background capture is currently Windows-only."}
    if not isinstance(viewport_rect, dict):
        return {
            "ok": False,
            "error": "viewport_rect is required; expected x, y, width and height relative to the Roblox Studio client area.",
            "hint": "Call GET /canvex-window first to obtain the Roblox Studio client dimensions.",
        }
    try:
        import win32gui
        import win32ui
        import win32con
        from PIL import Image

        values = {key: int(viewport_rect[key]) for key in ("x", "y", "width", "height")}
        x, y, width, height = values["x"], values["y"], values["width"], values["height"]
        if x < 0 or y < 0 or width <= 0 or height <= 0:
            return {"ok": False, "error": "Invalid viewport_rect values."}

        found, error = find_roblox_studio_window()
        if error:
            return {"ok": False, "error": error}
        hwnd, _title = found
        client = win32gui.GetClientRect(hwnd)
        client_width, client_height = client[2] - client[0], client[3] - client[1]
        if x + width > client_width or y + height > client_height:
            return {
                "ok": False,
                "error": "viewport_rect exceeds the Roblox Studio client area.",
                "client_width": client_width,
                "client_height": client_height,
            }

        window_left, window_top, window_right, window_bottom = win32gui.GetWindowRect(hwnd)
        window_width, window_height = window_right - window_left, window_bottom - window_top
        client_screen_x, client_screen_y = win32gui.ClientToScreen(hwnd, (0, 0))
        crop_left = client_screen_x - window_left + x
        crop_top = client_screen_y - window_top + y

        window_dc = win32gui.GetWindowDC(hwnd)
        source_dc = win32ui.CreateDCFromHandle(window_dc)
        memory_dc = source_dc.CreateCompatibleDC()
        bitmap = win32ui.CreateBitmap()
        bitmap.CreateCompatibleBitmap(source_dc, window_width, window_height)
        memory_dc.SelectObject(bitmap)

        # PW_RENDERFULLCONTENT asks DWM to render the window even when obscured.
        result = ctypes.windll.user32.PrintWindow(hwnd, memory_dc.GetSafeHdc(), 2)
        if result != 1:
            result = ctypes.windll.user32.PrintWindow(hwnd, memory_dc.GetSafeHdc(), 0)
        if result != 1:
            raise RuntimeError("Windows could not render Roblox Studio in the background.")

        bits = bitmap.GetBitmapBits(True)
        image = Image.frombuffer(
            "RGB", (window_width, window_height), bits, "raw", "BGRX", 0, 1
        ).copy()
        image = image.crop((crop_left, crop_top, crop_left + width, crop_top + height))

        memory_dc.DeleteDC()
        source_dc.DeleteDC()
        win32gui.ReleaseDC(hwnd, window_dc)
        win32gui.DeleteObject(bitmap.GetHandle())

        output = io.BytesIO()
        image.save(output, format="PNG", optimize=True)
        encoded = base64.b64encode(output.getvalue()).decode("ascii")
        return {
            "ok": True,
            "image": encoded,
            "image_base64": encoded,
            "image_b64": encoded,
            "mime_type": "image/png",
            "width": image.width,
            "height": image.height,
            "source": "roblox-studio-viewport",
            "background_capture": True,
        }
    except KeyError as exc:
        return {"ok": False, "error": f"Missing viewport_rect field: {exc}"}
    except Exception as exc:
        return {"ok": False, "error": f"Roblox Studio viewport capture failed: {exc}"}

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
                "ok": True, "ready": True, "service": "NipoHelper",
                "version": VERSION, "os": platform.system(),
                "host": "localhost", "port": PORT,
                "features": ["voice", "roblox-studio-viewport-capture", "clipboard-migration", "theme-detection", "coding-cli"],
            })
        if path == "/canvex-window":
            return self._send_json(200, get_roblox_studio_viewport_info())
        if path == "/canvex-capture":
            # Legacy GET compatibility: viewport coordinates may be sent as query parameters.
            from urllib.parse import parse_qs
            query = parse_qs(urlparse(self.path).query)
            try:
                rect = {key: int(query[key][0]) for key in ("x", "y", "width", "height")}
            except (KeyError, ValueError, IndexError):
                return self._send_json(400, {
                    "ok": False,
                    "error": "GET capture requires x, y, width and height query parameters. Use POST with {viewport_rect:{...}} for larger requests."
                })
            return self._send_json(200, capture_roblox_viewport(rect))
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
                return self._send_json(200, capture_roblox_viewport(data.get("viewport_rect")))
            if path == "/canvex-window":
                return self._send_json(200, get_roblox_studio_viewport_info())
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


class IPv6LoopbackHTTPServer(ThreadingHTTPServer):
    address_family = socket.AF_INET6

    def server_bind(self):
        # Keep the IPv6 listener loopback-only; IPv4 has its own 127.0.0.1 listener.
        self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 1)
        super().server_bind()


def start_http_servers():
    """Listen on both loopback families so localhost works whether it resolves to ::1 or 127.0.0.1."""
    servers = []
    errors = []
    for server_type, address in (
        (ThreadingHTTPServer, (HOST, PORT)),
        (IPv6LoopbackHTTPServer, ("::1", PORT)),
    ):
        try:
            server = server_type(address, NipoHelperHandler)
            server.daemon_threads = True
            thread = threading.Thread(
                target=server.serve_forever,
                name=f"NipoHelperHTTP-{address[0]}",
                daemon=True,
            )
            thread.start()
            servers.append(server)
            logging.info("HTTP server listening on %s:%s", address[0], PORT)
        except OSError as exc:
            errors.append(f"{address[0]}: {exc}")
            logging.warning("Could not bind %s:%s: %s", address[0], PORT, exc)
    if not servers:
        raise RuntimeError(
            f"Could not start NipoHelper on localhost:{PORT}. "
            + " | ".join(errors)
            + f" | Log: {LOG_FILE}"
        )
    return servers


def open_ping_page():
    import webbrowser
    webbrowser.open(f"http://localhost:{PORT}/ping")


def run_desktop_app():
    """Visible status window; the HTTP service stays alive while this window is open."""
    root = tk.Tk()
    root.title("NipoHelper")
    root.geometry("430x285")
    root.minsize(390, 260)
    root.configure(bg="#111318")
    root.resizable(False, False)

    title = tk.Label(
        root, text="NipoHelper", bg="#111318", fg="#f4f4f5",
        font=("Segoe UI", 19, "bold"),
    )
    title.pack(anchor="w", padx=24, pady=(22, 2))
    subtitle = tk.Label(
        root, text="Compagnon local de Nipo pour Roblox Studio",
        bg="#111318", fg="#a1a1aa", font=("Segoe UI", 9),
    )
    subtitle.pack(anchor="w", padx=25, pady=(0, 18))

    status = tk.Frame(root, bg="#17251f", highlightthickness=1, highlightbackground="#28543d")
    status.pack(fill="x", padx=22, pady=(0, 13))
    tk.Label(
        status, text="●  SERVICE ACTIF", bg="#17251f", fg="#65d995",
        font=("Segoe UI", 10, "bold"),
    ).pack(anchor="w", padx=14, pady=(11, 2))
    tk.Label(
        status, text=f"http://localhost:{PORT}", bg="#17251f", fg="#d4d4d8",
        font=("Consolas", 10),
    ).pack(anchor="w", padx=14, pady=(0, 11))

    info = tk.Label(
        root,
        text="Le plugin Nipo doit interroger cette adresse.\n"
             "NipoHelper ne contacte jamais le plugin de lui-même.",
        bg="#111318", fg="#a1a1aa", justify="left",
        font=("Segoe UI", 9),
    )
    info.pack(anchor="w", padx=24, pady=(2, 14))

    buttons = tk.Frame(root, bg="#111318")
    buttons.pack(fill="x", padx=22)
    tk.Button(
        buttons, text="Tester la connexion", command=open_ping_page,
        bg="#285c43", fg="white", activebackground="#347653",
        activeforeground="white", relief="flat", padx=12, pady=8,
        font=("Segoe UI", 9, "bold"), cursor="hand2",
    ).pack(side="left")
    tk.Button(
        buttons, text="Ouvrir le journal", command=lambda: open_native_target(str(LOG_FILE)),
        bg="#292d36", fg="#e4e4e7", activebackground="#3a404c",
        activeforeground="white", relief="flat", padx=12, pady=8,
        font=("Segoe UI", 9), cursor="hand2",
    ).pack(side="right")

    def close_app():
        if messagebox.askyesno("Quitter NipoHelper", "Arrêter le service local et fermer NipoHelper ?"):
            for server in _SERVERS:
                try:
                    server.shutdown()
                    server.server_close()
                except Exception:
                    logging.exception("Error while shutting down HTTP server")
            root.destroy()

    root.protocol("WM_DELETE_WINDOW", close_app)
    root.mainloop()


def main() -> None:
    global _SERVERS
    try:
        _SERVERS = start_http_servers()
        logging.info("NipoHelper %s started on localhost:%s", VERSION, PORT)
        # A visible window prevents the silent background-only startup confusion.
        run_desktop_app()
    except Exception as exc:
        logging.exception("NipoHelper startup failed")
        try:
            messagebox.showerror(
                "NipoHelper — erreur de démarrage",
                f"{exc}\n\nJournal : {LOG_FILE}",
            )
        except Exception:
            pass
        raise


if __name__ == "__main__":
    main()
