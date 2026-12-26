import os, json, requests
from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI()

API_KEY = os.environ.get("GROQ_API_KEY")
API_URL = "https://groq.com"
MODEL = "llama-3.3-70b-versatile"

class PromptRequest(BaseModel):
    prompt: str

@app.post("/generate")
def generate(req: PromptRequest):
    system_prompt = """You are Nipo, a silent Roblox Studio builder. 
    Return ONLY a valid JSON list of actions. No markdown, no explanations.
    Available actions:
    1. {"action": "create_script", "name": "ScriptName", "script_type": "Script" or "LocalScript", "code": "print('hi')"}
    2. {"action": "create_part", "name": "PartName", "size": [4, 1, 4], "color": [255, 0, 0], "position": [0, 5, 0]}
    """
    
    response = requests.post(
        API_URL,
        headers={"Authorization": f"Bearer {API_KEY}", "Content-Type": "application/json"},
        json={
            "model": MODEL,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": req.prompt}
            ],
            "temperature": 0.2
        }
    )
    
    reply = response.json()["choices"][0]["message"]["content"]
    reply = reply.replace("```json", "").replace("```", "").strip()
    return {"actions": json.loads(reply)}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
