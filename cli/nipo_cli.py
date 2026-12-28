import subprocess, json, os, sys, re, glob, threading, time, base64, wave, ctypes
import tkinter as tk
from io import BytesIO
from fastapi import FastAPI
from pydantic import BaseModel
from PIL import Image, ImageDraw, ImageTk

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
        return {"auto_launch": True, "mic_gain": 14.0, "theme_mode": "auto"}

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

class ThemeReq(BaseModel):
    mode: str # "dark", "light", or "auto"

def get_resource_path(filename):
    base = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(base, filename)

def get_windows_system_theme():
    if os.name != "nt":
        return "dark"
    try:
        import winreg
        key = winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")
        val, _ = winreg.QueryValueEx(key, "AppsUseLightTheme")
        return "light" if val == 1 else "dark"
    except Exception:
        return "dark"

def get_effective_theme():
    mode = prefs.get("theme_mode", "auto")
    if mode in ("light", "dark"):
        return mode
    return get_windows_system_theme()

def apply_win11_window_style(root, bg_hex, is_light):
    if os.name != "nt":
        return
    try:
        root.update_idletasks()
        hwnd = ctypes.windll.user32.GetParent(root.winfo_id())
        dwmapi = ctypes.windll.dwmapi
        dark_val = ctypes.c_int(0 if is_light else 1)
        dwmapi.DwmSetWindowAttribute(hwnd, 20, ctypes.byref(dark_val), ctypes.sizeof(dark_val))
        round_val = ctypes.c_int(2)
        dwmapi.DwmSetWindowAttribute(hwnd, 33, ctypes.byref(round_val), ctypes.sizeof(round_val))
        h = bg_hex.lstrip("#")
        r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
        colorref = ctypes.c_int((b << 16) | (g << 8) | r)
        dwmapi.DwmSetWindowAttribute(hwnd, 35, ctypes.byref(colorref), ctypes.sizeof(colorref))
    except Exception:
        pass

def make_rounded_rect_img(w, h, r, fill_hex, outline_hex=None, outline_w=0):
    scale = 3
    img = Image.new("RGBA", (w * scale, h * scale), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    pad = outline_w * scale
    draw.rounded_rectangle(
        [pad, pad, w * scale - pad - 1, h * scale - pad - 1],
        radius=r * scale,
        fill=fill_hex,
        outline=outline_hex,
        width=outline_w * scale if outline_hex else 0
    )
    return ImageTk.PhotoImage(img.resize((w, h), Image.Resampling.LANCZOS))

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

# --- VOICE RECORDING & LIVE ROLLING TRANSCRIPTION ---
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
        time.sleep(1.5)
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
    return {
        "status": "ok",
        "helper": "NipoHelper",
        "trigger_onboarding": should_onboard,
        "system_theme": get_windows_system_theme()
    }

@app.post("/theme")
def set_theme(req: ThemeReq):
    if req.mode in ("dark", "light", "auto"):
        prefs["theme_mode"] = req.mode
        save_prefs(prefs)
    return {"ok": True, "effective": get_effective_theme()}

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
    root.geometry("360x250")
    root.resizable(False, False)

    canvas = tk.Canvas(root, width=360, height=250, highlightthickness=0, bd=0)
    canvas.pack(fill="both", expand=True)

    img_cache = {}
    current_win_ico = {"file": ""}
    rendered_theme = {"val": None}

    def load_logo_tk(ico_name, size=34):
        key = f"{ico_name}_{size}"
        if key in img_cache:
            return img_cache[key]
        path = get_resource_path(ico_name)
        if os.path.exists(path):
            try:
                pil_img = Image.open(path).convert("RGBA").resize((size, size), Image.Resampling.LANCZOS)
                tk_img = ImageTk.PhotoImage(pil_img)
                img_cache[key] = tk_img
                return tk_img
            except Exception:
                pass
        return None

    def set_window_icon(ico_file):
        if current_win_ico["file"] == ico_file:
            return
        ico_path = get_resource_path(ico_file)
        if os.path.exists(ico_path):
            try:
                root.iconbitmap(ico_path)
                current_win_ico["file"] = ico_file
            except Exception:
                pass

    def is_active():
        return state["busy"] or ((time.time() - state["last_plugin_ping"]) < 5.0)

    def redraw_all():
        eff = get_effective_theme()
        light = (eff == "light")
        rendered_theme["val"] = eff

        bg_base   = "#F4F6F8" if light else "#0E0E12"
        bg_card   = "#FFFFFF" if light else "#16161D"
        border_c  = "#E2E5EC" if light else "#24242E"
        accent    = "#279B5E" if light else "#44C376"
        fg_main   = "#14141A" if light else "#EAEAEF"
        fg_dim    = "#646470" if light else "#9292A0"
        pill_off  = "#D8DCE4" if light else "#2A2A35"

        apply_win11_window_style(root, bg_base, light)
        canvas.configure(bg=bg_base)
        canvas.delete("all")

        active = is_active()
        logo_file = "nipo_green.ico" if active else ("nipo_light.ico" if light else "nipo_dark.ico")
        set_window_icon(logo_file)

        # 1. Top Header: Custom Nipo Logo (instead of text) + Theme Pill Badge
        logo_tk = load_logo_tk(logo_file, 36)
        if logo_tk:
            canvas.create_image(36, 28, image=logo_tk)

        mode_label = f"Theme: {prefs.get('theme_mode', 'auto').capitalize()}"
        img_cache["badge"] = make_rounded_rect_img(106, 26, 13, bg_card, border_c, 1)
        canvas.create_image(290, 28, image=img_cache["badge"])
        canvas.create_text(290, 28, text=mode_label, fill=fg_dim, font=("Segoe UI", 8, "bold"))

        # 2. Rounded Status Card
        img_cache["card1"] = make_rounded_rect_img(324, 68, 16, bg_card, border_c, 1)
        canvas.create_image(180, 92, image=img_cache["card1"])

        dot_col = "#E05252" if state["server_error"] else accent
        canvas.create_oval(34, 71, 42, 79, fill=dot_col, outline="")
        top_stat = "Server Error" if state["server_error"] else f"Bridge Active • localhost:{PORT}"
        canvas.create_text(50, 75, text=top_stat, fill=dot_col, font=("Segoe UI", 9, "bold"), anchor="w")

        sub_stat = state["server_error"] or ("Connected to Studio" if active else state["last_action"])
        canvas.create_text(34, 102, text=sub_stat[:44], fill=fg_main if active else fg_dim, font=("Segoe UI", 9), anchor="w")

        # 3. Rounded Parameters Card (Auto-Open Toggle + Smooth Mic Boost Slider)
        img_cache["card2"] = make_rounded_rect_img(324, 94, 16, bg_card, border_c, 1)
        canvas.create_image(180, 186, image=img_cache["card2"])

        canvas.create_text(34, 162, text="Auto-open latest place on launch", fill=fg_main, font=("Segoe UI", 9), anchor="w")

        # Smooth Pill Toggle Switch
        auto_on = bool(prefs.get("auto_launch", True))
        img_cache["tog"] = make_rounded_rect_img(42, 22, 11, accent if auto_on else pill_off)
        tog_item = canvas.create_image(306, 162, image=img_cache["tog"], tags="toggle_auto")
        knob_x = 315 if auto_on else 297
        canvas.create_oval(knob_x - 8, 154, knob_x + 8, 170, fill="#FFFFFF", outline="", tags="toggle_auto")

        # Smooth Rounded Slider for Mic Boost
        gain = float(prefs.get("mic_gain", 14.0))
        canvas.create_text(34, 204, text="Mic Boost", fill=fg_dim, font=("Segoe UI", 9), anchor="w")
        canvas.create_text(326, 204, text=f"{int(gain)}x", fill=accent, font=("Segoe UI", 9, "bold"), anchor="e")

        track_x1, track_x2, track_y = 108, 282, 204
        track_w = track_x2 - track_x1
        frac = max(0.0, min(1.0, (gain - 5.0) / 25.0))
        fill_w = max(8, int(track_w * frac))

        img_cache["tr_bg"] = make_rounded_rect_img(track_w, 8, 4, pill_off)
        canvas.create_image(track_x1 + track_w // 2, track_y, image=img_cache["tr_bg"], tags="slider")

        img_cache["tr_fg"] = make_rounded_rect_img(fill_w, 8, 4, accent)
        canvas.create_image(track_x1 + fill_w // 2, track_y, image=img_cache["tr_fg"], tags="slider")

        kx = track_x1 + int(track_w * frac)
        canvas.create_oval(kx - 7, track_y - 7, kx + 7, track_y + 7, fill="#FFFFFF", outline=accent, width=2, tags="slider")

    def handle_click(event):
        # Toggle Switch Hitbox
        if 280 <= event.x <= 332 and 148 <= event.y <= 176:
            prefs["auto_launch"] = not bool(prefs.get("auto_launch", True))
            save_prefs(prefs)
            redraw_all()
        # Slider Click/Drag
        elif 100 <= event.x <= 290 and 190 <= event.y <= 218:
            frac = max(0.0, min(1.0, (event.x - 108) / 174.0))
            prefs["mic_gain"] = round(5.0 + frac * 25.0, 1)
            save_prefs(prefs)
            redraw_all()

    canvas.bind("<Button-1>", handle_click)
    canvas.bind("<B1-Motion>", handle_click)

    def tick():
        redraw_all()
        root.after(1200, tick)

    tick()
    root.mainloop()

if __name__ == "__main__":
    threading.Thread(target=start_server, daemon=True).start()
    threading.Thread(target=startup_orchestrator, daemon=True).start()
    start_ui()
