import os, json, requests
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

app = FastAPI()

API_KEY = os.environ.get("GROQ_API_KEY")
API_URL = "https://api.groq.com/openai/v1/chat/completions"
MODEL = "llama-3.3-70b-versatile"

class PromptRequest(BaseModel):
    prompt: str

@app.post("/generate")
def generate(req: PromptRequest):
    if not API_KEY:
        print("ERROR: GROQ_API_KEY is missing! Restart Codespace if you just added the secret.")
        raise HTTPException(status_code=500, detail="GROQ_API_KEY missing")

    system_prompt = """You are Nipo, a silent Roblox Studio builder.
Return ONLY a JSON object with a single key "actions" containing a list of actions.
Example format:
{
  "actions": [
    {"action": "create_script", "name": "ScriptName", "script_type": "Script", "code": "print('hi')"},
    {"action": "create_part", "name": "PartName", "size": [4, 1, 4], "color": [255, 0, 0], "position": [0, 5, 0]}
  ]
}"""

    response = requests.post(
        API_URL,
        headers={"Authorization": f"Bearer {API_KEY}", "Content-Type": "application/json"},
        json={
            "model": MODEL,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": req.prompt}
            ],
            "response_format": {"type": "json_object"},
            "temperature": 0.2
        }
    )

    if response.status_code != 200:
        print(f"GROQ HTTP {response.status_code}: {response.text}")
        raise HTTPException(status_code=500, detail=response.text)

    reply = response.json()["choices"][0]["message"]["content"]
    print("SUCCESS! AI Reply:", reply)
    return json.loads(reply)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
