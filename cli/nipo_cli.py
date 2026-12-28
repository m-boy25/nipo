import subprocess, json, os, sys, re, glob, threading, time, base64, wave, ctypes
import tkinter as tk
from tkinter import ttk
from io import BytesIO
from fastapi import FastAPI
from pydantic import BaseModel

if sys.stdout is None:
    sys.stdout = open(os.devnull, "w")
if sys.stderr is None:
    sys.stderr = open(os.devnull, "w")

app = FastAPI()
NO_WINDOW = 0x08000000 if os.name == "nt" else 0
PORT = 8765

CONFIG_DIR = os.path.join(os.environ.get("LOCALAPPDATA", os.path.expanduser("~")), "NipoHelper")
os.makedirs(CONFIG_DIR, exist_ok=True)
CONFIG_FILE = os.path.join(CONFIG_DIR, "settings.json")

def load_prefs():
    try:
        with open(CONFIG_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {"auto_launch": True, "mic_gain": 14.0, "light_mode": None}

def save_prefs(prefs):
    try:
        with open(CONFIG_FILE, "w", encoding="utf-8") as f:
            json.dump(prefs, f, indent=2)
    except Exception:
        pass

prefs = load_prefs()

state = {
    "last_plugin_ping": 0.0,
    "pending_onboarding": True,
    "last_action": "Waiting for Roblox Studio...",
    "server_error": None,
    "busy": False,
    "recording": False,
    "audio_level": 0.0,
    "live_transcript": "",
    "audio_frames": []
}

class Req(BaseModel):
    prompt: str
    image_b64: str | None = None

def get_resource_path(filename):
    base = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(base, filename)

def is_windows_light_mode():
    if prefs.get("light_mode") is not None:
        return bool(prefs["light_mode"])
    if os.name != "nt":
        return False
    try:
        import winreg
        key = winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")
        val, _ = winreg.QueryValueEx(key, "AppsUseLightTheme")
        return val == 1
    except Exception:
        return False

def apply_win11_window_style(root, bg_hex, is_light):
    if os.name != "nt":
        return
    try:
        root.update_idletasks()
        hwnd = ctypes.windll.user32.GetParent(root.winfo_id())
        dwmapi = ctypes.windll.dwmapi
        # 20 = DWMWA_USE_IMMERSIVE_DARK_MODE
        dark_val = ctypes.c_int(0 if is_light else 1)
        dwmapi.DwmSetWindowAttribute(hwnd, 20, ctypes.byref(dark_val), ctypes.sizeof(dark_val))
        # 33 = DWMWA_WINDOW_CORNER_PREFERENCE (2 = DWMWCP_ROUND)
        round_val = ctypes.c_int(2)
        dwmapi.DwmSetWindowAttribute(hwnd, 33, ctypes.byref(round_val), ctypes.sizeof(round_val))
        # 35 = DWMWA_CAPTION_COLOR (COLORREF is 0x00BBGGRR)
        h = bg_hex.lstrip("#")
        r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
        colorref = ctypes.c_int((b << 16) | (g << 8) | r)
        dwmapi.DwmSetWindowAttribute(hwnd, 35, ctypes.byref(colorref), ctypes.sizeof(colorref))
    except Exception:
        pass

def is_studio_process_running():
    if os.name != "nt":
        return False
    try:
        out = subprocess.run(["tasklist"], capture_output=True, text=True, creationflags=NO_WINDOW).stdout.lower()
        return ("robloxstudiobeta.exe" in out) or ("robloxstudio.exe" in out)
    except Exception:
        return False

def get_latest_experience_target():
    local_app = os.environ.get("LOCALAPPDATA", "")
    logs_dir = os.path.join(local_app, "Roblox", "logs")
    if not os.path.exists(logs_dir):
        return None, None
    log_files = sorted(glob.glob(os.path.join(logs_dir, "*Studio*.log")), key=os.path.getmtime, reverse=True)
    for log_path in log_files[:5]:
        try:
            with open(log_path, "r", encoding="utf-8", errors="ignore") as f:
                text = f.read()
            local_match = re.findall(r'([A-Za-z]:\\[^"\r\n]+?\.(?:rbxlx|rbxl))', text)
            for path in reversed(local_match):
                if os.path.exists(path) and "AutoSaves" not in path:
                    return "file", path
            place_match = re.findall(r'placeId[=:\s]+(\d{6,15})', text)
            for pid in reversed(place_match):
                if pid not in ("0", "95206881"):
                    return "place", pid
        except Exception:
            pass
    return None, None

def launch_latest_experience():
    if os.name != "nt":
        return
    kind, target = get_latest_experience_target()
    if kind == "file" and target:
        state["last_action"] = f"Opening {os.path.basename(target)}..."
        os.startfile(target)
    elif kind == "place" and target:
        state["last_action"] = f"Opening Place {target}..."
        os.startfile(f"roblox-studio:1+task:EditPlace+placeId:{target}")
    else:
        state["last_action"] = "Opening Roblox Studio..."
        os.startfile("roblox-studio:")

def startup_orchestrator():
    time.sleep(1.0)
    state["pending_onboarding"] = True
    if os.name != "nt" or not prefs.get("auto_launch", True):
        return
    if not is_studio_process_running():
        launch_latest_experience()
    else:
        state["last_action"] = "Studio detected! Waiting for plugin..."

# --- VOICE RECORDING, FLOAT32 RMS WAVEFORM & LIVE ROLLING TRANSCRIPTION ---
def transcribe_frames(frames_copy):
    if not frames_copy:
        return ""
    try:
        import numpy as np
        import speech_recognition as sr
        audio_np = np.concatenate(frames_copy, axis=0)
        buf = BytesIO()
        with wave.open(buf, "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(16000)
            wf.writeframes(audio_np.tobytes())
        buf.seek(0)
        r = sr.Recognizer()
        with sr.AudioFile(buf) as source:
            audio_data = r.record(source)
        return r.recognize_google(audio_data)
    except Exception:
        return ""

def live_preview_worker():
    while state["recording"]:
        time.sleep(1.6)
        if not state["recording"] or len(state["audio_frames"]) < 8:
            continue
        snippet = transcribe_frames(list(state["audio_frames"]))
        if snippet:
            state["live_transcript"] = snippet

def record_audio_worker():
    try:
        import sounddevice as sd
        import numpy as np
        samplerate = 16000

        def callback(indata, frames, time_info, status):
            if not state["recording"]:
                raise sd.CallbackStop()
            state["audio_frames"].append(indata.copy())
            # Cast int16 -> float32 [-1.0, 1.0] to prevent int16 overflow!
            samples = indata.astype(np.float32) / 32768.0
            rms = float(np.sqrt(np.mean(samples ** 2)))
            gain = float(prefs.get("mic_gain", 14.0))
            state["audio_level"] = min(1.0, rms * gain)

        threading.Thread(target=live_preview_worker, daemon=True).start()
        with sd.InputStream(samplerate=samplerate, channels=1, dtype="int16", callback=callback):
            while state["recording"]:
                time.sleep(0.05)
    except Exception as e:
        state["last_action"] = f"Mic error: {e}"
        state["recording"] = False

@app.post("/voice/start")
def voice_start():
    if state["recording"]:
        return {"ok": True}
    state["recording"] = True
    state["busy"] = True
    state["audio_frames"] = []
    state["audio_level"] = 0.0
    state["live_transcript"] = ""
    state["last_action"] = "Listening to microphone..."
    threading.Thread(target=record_audio_worker, daemon=True).start()
    return {"ok": True}

@app.get("/voice/level")
def voice_level():
    return {
        "recording": state["recording"],
        "level": state["audio_level"],
        "partial_text": state["live_transcript"]
    }

@app.post("/voice/stop")
def voice_stop(cancel: bool = False):
    state["recording"] = False
    time.sleep(0.15)
    try:
        if cancel or not state["audio_frames"]:
            return {"ok": True, "text": ""}
        final_text = transcribe_frames(list(state["audio_frames"])) or state["live_transcript"]
        state["last_action"] = "Transcribed voice prompt!"
        return {"ok": True, "text": final_text}
    except Exception as e:
        return {"ok": False, "text": state["live_transcript"], "error": str(e)}
    finally:
        state["audio_frames"] = []
        state["audio_level"] = 0.0
        state["live_transcript"] = ""
        state["busy"] = False

def run_silent_cli(cmd_list):
    state["busy"] = True
    try:
        res = subprocess.run(cmd_list, capture_output=True, text=True, timeout=45, creationflags=NO_WINDOW)
        out = res.stdout.strip()
        start, end = out.find("{"), out.rfind("}") + 1
        if start == -1 or end == 0:
            return {"actions": []}
        return json.loads(out[start:end])
    except Exception:
        return {"actions": []}
    finally:
        state["busy"] = False

@app.get("/health")
def health():
    state["last_plugin_ping"] = time.time()
    should_onboard = state["pending_onboarding"]
    if should_onboard:
        state["pending_onboarding"] = False
    return {"status": "ok", "helper": "NipoHelper", "trigger_onboarding": should_onboard}

@app.get("/canvex-capture")
def canvex_capture():
    state["busy"] = True
    state["last_action"] = "Captured Canvex viewport!"
    try:
        from PIL import ImageGrab
        img = ImageGrab.grab()
        img.thumbnail((1280, 720))
        buf = BytesIO()
        img.save(buf, format="JPEG", quality=75)
        b64 = base64.b64encode(buf.getvalue()).decode("utf-8")
        return {"ok": True, "image_b64": b64}
    except Exception as e:
        return {"ok": False, "error": str(e)}
    finally:
        state["busy"] = False

@app.post("/cli/opencode")
def run_opencode(req: Req):
    state["last_action"] = "Running OpenCode CLI..."
    wrapped = f"Return ONLY valid JSON {{\"actions\": [...]}} with no tool calls for Roblox Studio: {req.prompt}"
    return run_silent_cli(["opencode", "run", "-m", "opencode/deepseek-v4-flash-free", wrapped])

@app.post("/cli/claude")
def run_claude(req: Req):
    state["last_action"] = "Running Claude Code CLI..."
    wrapped = f"Return ONLY valid JSON {{\"actions\": [...]}} for Roblox Studio: {req.prompt}"
    return run_silent_cli(["claude", "-p", "--tools", "", wrapped])

@app.post("/cli/codex")
def run_codex(req: Req):
    state["last_action"] = "Running Codex CLI..."
    wrapped = f"Return ONLY valid JSON {{\"actions\": [...]}} for Roblox Studio: {req.prompt}"
    return run_silent_cli(["codex", "-q", wrapped])

@app.get("/migrate-assistant")
def migrate_assistant():
    state["busy"] = True
    state["last_action"] = "Scanning Roblox Assistant chats..."
    try:
        local_app = os.environ.get("LOCALAPPDATA", "")
        roblox_dir = os.path.join(local_app, "Roblox")
        messages = []
        if os.path.exists(roblox_dir):
            search_patterns = [
                os.path.join(roblox_dir, "**", "*IndexedDB*", "**", "*"),
                os.path.join(roblox_dir, "**", "*Local Storage*", "**", "*")
            ]
            found_texts = []
            for pattern in search_patterns:
                for filepath in glob.glob(pattern, recursive=True):
                    if os.path.isfile(filepath) and os.path.getsize(filepath) < 5_000_000:
                        try:
                            with open(filepath, "rb") as f:
                                raw = f.read().decode("utf-8", errors="ignore")
                            matches = re.findall(r'"(?:text|content|message)"\s*:\s*"([^"]{8,600})"', raw)
                            for m in matches:
                                clean = m.replace("\\n", "\n").strip()
                                if clean and clean not in found_texts and not clean.startswith("http"):
                                    found_texts.append(clean)
                        except Exception:
                            pass
            for idx, txt in enumerate(found_texts[-20:]):
                messages.append({"role": "user" if idx % 2 == 0 else "assistant", "text": txt})
        return {"count": len(messages), "messages": messages}
    finally:
        state["busy"] = False

def start_server():
    try:
        import uvicorn
        uvicorn.run(app, host="localhost", port=PORT, log_config=None)
    except Exception as e:
        state["server_error"] = str(e)

def start_ui():
    root = tk.Tk()
    root.title("NipoHelper")
    root.geometry("380x295")
    root.resizable(False, False)

    theme_state = {"light": is_windows_light_mode()}
    current_ico = {"file": ""}

    main_wrap = tk.Frame(root, padx=16, pady=12)
    main_wrap.pack(fill="both", expand=True)

    # Top Header Row
    top_row = tk.Frame(main_wrap)
    top_row.pack(fill="x", pady=(0, 8))

    title_lbl = tk.Label(top_row, text="nipo helper", font=("Segoe UI", 14, "bold"))
    title_lbl.pack(side="left")

    theme_btn = tk.Button(top_row, text="Theme", font=("Segoe UI", 8, "bold"), relief="flat", padx=10, pady=3, cursor="hand2")
    theme_btn.pack(side="right")

    # Status Card
    status_card = tk.Frame(main_wrap, padx=12, pady=10)
    status_card.pack(fill="x", pady=(0, 10))

    status_lbl = tk.Label(status_card, text=f"● Bridge Ready • localhost:{PORT}", font=("Segoe UI", 9, "bold"))
    status_lbl.pack(anchor="w")

    studio_lbl = tk.Label(status_card, text="Studio: Waiting for plugin ping...", font=("Segoe UI", 9), wraplength=320, justify="left")
    studio_lbl.pack(anchor="w", pady=(3, 0))

    # Useful Parameters Card
    params_card = tk.Frame(main_wrap, padx=12, pady=10)
    params_card.pack(fill="x", pady=(0, 12))

    auto_var = tk.BooleanVar(value=prefs.get("auto_launch", True))
    def on_toggle_auto():
        prefs["auto_launch"] = bool(auto_var.get())
        save_prefs(prefs)

    auto_chk = tk.Checkbutton(
        params_card, text="Auto-open latest Roblox experience on startup",
        variable=auto_var, command=on_toggle_auto, font=("Segoe UI", 9),
        relief="flat", highlightthickness=0, cursor="hand2"
    )
    auto_chk.pack(anchor="w")

    gain_row = tk.Frame(params_card)
    gain_row.pack(fill="x", pady=(6, 0))
    gain_lbl = tk.Label(gain_row, text="Mic Boost:", font=("Segoe UI", 9))
    gain_lbl.pack(side="left")

    gain_val_lbl = tk.Label(gain_row, text=f"{int(prefs.get('mic_gain', 14))}x", font=("Segoe UI", 9, "bold"))
    gain_val_lbl.pack(side="right")

    def on_gain_change(val):
        v = float(val)
        prefs["mic_gain"] = v
        gain_val_lbl.config(text=f"{int(v)}x")
        save_prefs(prefs)

    gain_slider = tk.Scale(
        gain_row, from_=5, to=30, orient="horizontal", showvalue=False,
        command=on_gain_change, sliderlength=14, width=8, bd=0, highlightthickness=0
    )
    gain_slider.set(prefs.get("mic_gain", 14))
    gain_slider.pack(side="right", fill="x", expand=True, padx=(8, 8))

    # Bottom Action Buttons
    btn_row = tk.Frame(main_wrap)
    btn_row.pack(fill="x")

    open_btn = tk.Button(
        btn_row, text="Open Latest Place", font=("Segoe UI", 9, "bold"),
        relief="flat", padx=12, pady=6, cursor="hand2",
        command=lambda: threading.Thread(target=launch_latest_experience, daemon=True).start()
    )
    open_btn.pack(side="left")

    quit_btn = tk.Button(
        btn_row, text="Quit", font=("Segoe UI", 9, "bold"),
        fg="#E05252", relief="flat", padx=12, pady=6, cursor="hand2",
        command=lambda: os._exit(0)
    )
    quit_btn.pack(side="right")

    def set_window_icon(ico_file):
        if current_ico["file"] == ico_file:
            return
        ico_path = get_resource_path(ico_file)
        if os.path.exists(ico_path):
            try:
                root.iconbitmap(ico_path)
                current_ico["file"] = ico_file
            except Exception:
                pass

    def is_active():
        return state["busy"] or ((time.time() - state["last_plugin_ping"]) < 5.0)

    def apply_theme():
        light = theme_state["light"]
        bg_base  = "#F5F6F8" if light else "#0E0E12"
        bg_card  = "#FFFFFF" if light else "#16161C"
        accent   = "#279B5E" if light else "#44C376"  # Eye-saver mint-emerald!
        fg_main  = "#141418" if light else "#EAEAEF"
        fg_dim   = "#60606C" if light else "#9494A0"
        btn_sec  = "#E6E8EC" if light else "#202028"

        apply_win11_window_style(root, bg_base, light)

        root.configure(bg=bg_base)
        main_wrap.configure(bg=bg_base)
        top_row.configure(bg=bg_base)
        btn_row.configure(bg=bg_base)

        status_card.configure(bg=bg_card)
        params_card.configure(bg=bg_card)
        gain_row.configure(bg=bg_card)

        title_lbl.configure(fg=accent, bg=bg_base)
        status_lbl.configure(fg=accent, bg=bg_card)
        studio_lbl.configure(fg=fg_dim, bg=bg_card)

        auto_chk.configure(bg=bg_card, fg=fg_main, selectcolor=bg_card, activebackground=bg_card, activeforeground=fg_main)
        gain_lbl.configure(bg=bg_card, fg=fg_dim)
        gain_val_lbl.configure(bg=bg_card, fg=accent)
        gain_slider.configure(bg=bg_card, troughcolor=btn_sec, activebackground=accent)

        theme_btn.configure(text="Dark" if light else "Light", bg=btn_sec, fg=fg_main)
        open_btn.configure(bg=accent, fg="#FFFFFF" if light else "#0A0A0C")
        quit_btn.configure(bg=btn_sec)

        set_window_icon("nipo_green.ico" if is_active() else ("nipo_light.ico" if light else "nipo_dark.ico"))

    def toggle_theme():
        theme_state["light"] = not theme_state["light"]
        prefs["light_mode"] = theme_state["light"]
        save_prefs(prefs)
        apply_theme()

    theme_btn.configure(command=toggle_theme)
    apply_theme()

    def refresh_status():
        if state["server_error"]:
            status_lbl.config(text="✖ Server Error", fg="#E05252")
            studio_lbl.config(text=f"{state['server_error']}", fg="#E05252")
            return
        active = is_active()
        fg_main = "#141418" if theme_state["light"] else "#EAEAEF"
        fg_dim  = "#60606C" if theme_state["light"] else "#9494A0"
        if active:
            studio_lbl.config(text=f"Studio: ✔ {state['last_action']}" if state["busy"] else "Studio: ✔ Connected / Active", fg=fg_main)
            set_window_icon("nipo_green.ico")
        else:
            studio_lbl.config(text=f"Studio: {state['last_action']}", fg=fg_dim)
            set_window_icon("nipo_light.ico" if theme_state["light"] else "nipo_dark.ico")
        root.after(1200, refresh_status)

    refresh_status()
    root.mainloop()

if __name__ == "__main__":
    threading.Thread(target=start_server, daemon=True).start()
    threading.Thread(target=startup_orchestrator, daemon=True).start()
    start_ui()
