import subprocess, json, os, re, glob, threading, time
from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI()
NO_WINDOW = 0x08000000 if os.name == "nt" else 0

# Tracks whether Studio's Nipo plugin is already active & whether to open the Setup Wizard
state = {
    "last_plugin_ping": 0.0,
    "pending_onboarding": True
}

class Req(BaseModel):
    prompt: str

def get_latest_place_id():
    local_app = os.environ.get("LOCALAPPDATA", "")
    roblox_dir = os.path.join(local_app, "Roblox")
    if not os.path.exists(roblox_dir):
        return None

    xml_files = glob.glob(os.path.join(roblox_dir, "*.xml"))
    for path in sorted(xml_files, key=os.path.getmtime, reverse=True):
        try:
            with open(path, "r", encoding="utf-8", errors="ignore") as f:
                content = f.read()
            ids = re.findall(r"(?:placeId|PlaceId|lastPlaceId)[^0-9]{1,10}(\d{6,15})", content)
            for pid in ids:
                if pid != "95206881":
                    return pid
        except Exception:
            pass
    return None

def launch_latest_experience():
    if os.name != "nt":
        return
    place_id = get_latest_place_id()
    if place_id:
        os.startfile(f"roblox-studio:1+task:EditPlace+placeId:{place_id}")
    else:
        os.startfile("roblox-studio:")

def startup_orchestrator():
    time.sleep(1.0)
    state["pending_onboarding"] = True

    if os.name != "nt":
        return

    tasks = subprocess.run(["tasklist"], capture_output=True, text=True, creationflags=NO_WINDOW).stdout
    studio_running = "RobloxStudioBeta.exe" in tasks

    if not studio_running:
        # Studio is closed -> launch Studio directly into latest experience
        launch_latest_experience()
    else:
        # Studio is open -> wait 2.5s to see if an active place with Nipo plugin pings us
        time.sleep(2.5)
        plugin_is_in_place = (time.time() - state["last_plugin_ping"]) < 4.0
        if not plugin_is_in_place:
            # Studio is sitting on the Home screen -> open the latest experience
            launch_latest_experience()
        # If plugin_is_in_place IS True, the plugin will automatically receive pending_onboarding=True!

def run_silent_cli(cmd_list):
    try:
        res = subprocess.run(
            cmd_list,
            capture_output=True,
            text=True,
            timeout=45,
            creationflags=NO_WINDOW
        )
        out = res.stdout.strip()
        start, end = out.find("{"), out.rfind("}") + 1
        if start == -1 or end == 0:
            return {"actions": []}
        return json.loads(out[start:end])
    except Exception:
        return {"actions": []}

@app.get("/health")
def health():
    state["last_plugin_ping"] = time.time()
    should_onboard = state["pending_onboarding"]
    if should_onboard:
        state["pending_onboarding"] = False  # Consume the trigger once
    return {
        "status": "ok",
        "helper": "NipoHelper",
        "trigger_onboarding": should_onboard
    }

@app.post("/cli/opencode")
def run_opencode(req: Req):
    wrapped = f"Return ONLY valid JSON {{\"actions\": [...]}} with no tool calls for Roblox Studio: {req.prompt}"
    return run_silent_cli(["opencode", "run", "-m", "opencode/deepseek-v4-flash-free", wrapped])

@app.post("/cli/claude")
def run_claude(req: Req):
    wrapped = f"Return ONLY valid JSON {{\"actions\": [...]}} for Roblox Studio: {req.prompt}"
    return run_silent_cli(["claude", "-p", "--tools", "", wrapped])

@app.post("/cli/codex")
def run_codex(req: Req):
    wrapped = f"Return ONLY valid JSON {{\"actions\": [...]}} for Roblox Studio: {req.prompt}"
    return run_silent_cli(["codex", "-q", wrapped])

@app.get("/migrate-assistant")
def migrate_assistant():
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
            role = "user" if idx % 2 == 0 else "assistant"
            messages.append({"role": role, "text": txt})

    return {"count": len(messages), "messages": messages}

if __name__ == "__main__":
    import uvicorn
    threading.Thread(target=startup_orchestrator, daemon=True).start()
    uvicorn.run(app, host="127.0.0.1", port=8000)
