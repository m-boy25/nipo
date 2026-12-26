import subprocess, json, os, re, glob
from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI()
NO_WINDOW = 0x08000000 if os.name == "nt" else 0

class Req(BaseModel):
    prompt: str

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
    return {"status": "ok", "helper": "NipoHelper"}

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
    uvicorn.run(app, host="127.0.0.1", port=8000)
