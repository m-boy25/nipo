import subprocess, json, os
from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI()
NO_WINDOW = 0x08000000 if os.name == "nt" else 0

class Req(BaseModel):
    prompt: str

def run_silent_cli(cmd_list):
    res = subprocess.run(cmd_list, capture_output=True, text=True, creationflags=NO_WINDOW)
    out = res.stdout.strip()
    start, end = out.find("{"), out.rfind("}") + 1
    return json.loads(out[start:end])

@app.post("/cli/claude")
def run_claude(req: Req):
    wrapped = f"Return ONLY valid JSON {{\"actions\": [...]}} for Roblox Studio: {req.prompt}"
    return run_silent_cli(["claude", "-p", wrapped])

@app.post("/cli/codex")
def run_codex(req: Req):
    wrapped = f"Return ONLY valid JSON {{\"actions\": [...]}} for Roblox Studio: {req.prompt}"
    return run_silent_cli(["codex", "-q", wrapped])

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)
