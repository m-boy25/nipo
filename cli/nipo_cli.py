import json
import os
import platform
import subprocess
import sys
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = "127.0.0.1"
PORT = 8765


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

    sandbox_globals = {
        "__builtins__": __builtins__,
        "HOST_OS": platform.system(),
    }
    exec(helper_py, sandbox_globals)

    task_fn = sandbox_globals.get("run_addon_task")
    if not callable(task_fn):
        return {"ok": False, "error": "helper.py must define run_addon_task(payload)."}

    result = task_fn(payload or {})
    if isinstance(result, dict):
        return result
    return {"ok": True, "result": result}


class NipoHelperHandler(BaseHTTPRequestHandler):
    def _send_json(self, status: int, data: dict) -> None:
        raw = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self) -> None:
        if self.path == "/ping":
            self._send_json(200, {
                "ok": True,
                "service": "NipoHelper",
                "version": "2.0.0",
                "os": platform.system(),
            })
        else:
            self._send_json(404, {"ok": False, "error": "Unknown GET route"})

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length", 0))
        raw_body = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
        try:
            data = json.loads(raw_body)
        except json.JSONDecodeError:
            return self._send_json(400, {"ok": False, "error": "Invalid JSON body"})

        try:
            if self.path == "/run_addon":
                res = execute_nipoai_helper(
                    data.get("helper_py", ""),
                    data.get("payload", {}),
                )
                return self._send_json(200, res)

            if self.path == "/open_url":
                target = str(data.get("url", ""))
                if target.startswith(("http://", "https://")):
                    open_native_target(target)
                    return self._send_json(200, {"ok": True})
                return self._send_json(400, {"ok": False, "error": "Invalid URL"})

            if self.path == "/voice":
                return self._send_json(200, {
                    "ok": True,
                    "transcript": "",
                    "note": "Voice endpoint ready",
                })

            return self._send_json(404, {"ok": False, "error": "Unknown POST route"})
        except Exception as exc:
            return self._send_json(500, {
                "ok": False,
                "error": str(exc),
                "trace": traceback.format_exc(),
            })

    def log_message(self, format: str, *args) -> None:
        sys.stdout.write(f"[NipoHelper] {format % args}\n")


def main() -> None:
    server = ThreadingHTTPServer((HOST, PORT), NipoHelperHandler)
    print(f"NipoHelper running on http://{HOST}:{PORT} ({platform.system()})")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down NipoHelper...")
        server.server_close()


if __name__ == "__main__":
    main()
