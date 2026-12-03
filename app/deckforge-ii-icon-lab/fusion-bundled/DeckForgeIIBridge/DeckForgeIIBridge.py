"""DeckForge II independent local Fusion bridge.
Autodesk API: Application.fireCustomEvent; UserInterface.commandDefinitions;
CommandDefinition.execute. Only fireCustomEvent is used from HTTP threads.
"""
import adsk.core
import os
import re
import json
import hmac
import secrets
import queue
import threading
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qs

_EVENT = "net.homedisk.deckforge.ii.fusion"
_VERSION = "0.1.0"
_app = _server = _thread = _event = _handler = _endpoint = None
_token = ""
_jobs = queue.Queue()

def valid_id(value):
    return isinstance(value, str) and re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.-]{0,179}", value) and not value.endswith(".")

def command_def(command_id):
    if not valid_id(command_id):
        raise ValueError("Invalid command ID")
    definition = _app.userInterface.commandDefinitions.itemById(command_id)
    if not definition or not definition.isValid:
        raise LookupError("Command not registered")
    return definition

def perform(operation, command_id):
    if operation == "health":
        return {"ok": True, "fusionVersion": str(_app.version), "addinVersion": _VERSION}
    if operation == "commands":
        definitions = _app.userInterface.commandDefinitions
        rows = []
        for i in range(definitions.count):
            try:
                d = definitions.item(i)
                if d and valid_id(d.id):
                    rows.append({"id": d.id, "name": d.name or d.id, "tooltip": d.tooltip or ""})
            except Exception:
                continue
        return {"ok": True, "commands": rows}
    if operation == "command":
        d = command_def(command_id)
        if not d.execute():
            raise RuntimeError("Fusion refused command")
        return {"ok": True, "executed": command_id}
    if operation == "icon":
        d = command_def(command_id)
        folder = d.resourceFolder
        if not folder or not Path(folder).is_absolute():
            raise LookupError("Icon resource unavailable")
        for name in ("32x32.png", "16x16.png"):
            file = Path(folder) / name
            if file.is_file() and file.stat().st_size <= 768 * 1024:
                data = file.read_bytes()
                if data.startswith(b"\x89PNG\r\n\x1a\n"):
                    return data
        raise LookupError("PNG resource unavailable")
    raise ValueError("Unsupported operation")

class Job:
    def __init__(self, operation, command_id):
        self.operation, self.command_id = operation, command_id
        self.done = threading.Event()
        self.lock = threading.Lock()
        self.cancelled = False
        self.result = None
        self.status = 500

class Dispatch(adsk.core.CustomEventHandler):
    def __init__(self):
        super().__init__()
    def notify(self, args):
        while True:
            try:
                job = _jobs.get_nowait()
            except queue.Empty:
                return
            with job.lock:
                if job.cancelled:
                    job.done.set()
                    continue
                try:
                    job.result = perform(job.operation, job.command_id)
                    job.status = 200
                except LookupError as error:
                    job.result, job.status = {"ok": False, "error": str(error)}, 404
                except Exception as error:
                    job.result, job.status = {"ok": False, "error": str(error)}, 400
                finally:
                    job.done.set()

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass
    def reply(self, status, result):
        data = result if isinstance(result, bytes) else json.dumps(result, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "image/png" if isinstance(result, bytes) else "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            self.wfile.write(data)
        except OSError:
            pass
    def dispatch(self, method):
        if not hmac.compare_digest(self.headers.get("Authorization", ""), "Bearer " + _token):
            return self.reply(401, {"ok": False})
        if self.headers.get("Origin"):
            return self.reply(403, {"ok": False})
        parsed = urlsplit(self.path)
        command_id = None
        if method == "GET" and parsed.path in ("/health", "/commands", "/icon"):
            operation = parsed.path[1:]
            if operation == "icon":
                command_id = parse_qs(parsed.query).get("commandId", [None])[0]
        elif method == "POST" and parsed.path == "/command":
            operation = "command"
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if length <= 0 or length > 8192:
                    raise ValueError()
                self.connection.settimeout(3)
                command_id = json.loads(self.rfile.read(length))["commandId"]
            except Exception:
                return self.reply(400, {"ok": False})
        else:
            return self.reply(404, {"ok": False})
        if operation in ("icon", "command") and not valid_id(command_id):
            return self.reply(400, {"ok": False})
        job = Job(operation, command_id)
        _jobs.put(job)
        try:
            fired = _app.fireCustomEvent(_EVENT)
            if not fired:
                raise RuntimeError("Fusion event rejected")
        except Exception:
            job.cancelled = True
            return self.reply(503, {"ok": False})
        if not job.done.wait(8):
            # No automatic retry; a command that already started may complete.
            # Do not wait for the UI thread's lock from this HTTP thread.
            job.cancelled = True
            return self.reply(504, {"ok": False, "error": "Fusion result unconfirmed"})
        return self.reply(job.status, job.result)
    def do_GET(self):
        self.dispatch("GET")
    def do_POST(self):
        self.dispatch("POST")

def run(context):
    global _app, _server, _thread, _event, _handler, _endpoint, _token
    if _server is not None:
        return
    _app = adsk.core.Application.get()
    _token = secrets.token_hex(32)
    try:
        _event = _app.registerCustomEvent(_EVENT)
        _handler = Dispatch()
        _event.add(_handler)
        _server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        _server.daemon_threads = True
        _thread = threading.Thread(target=_server.serve_forever, daemon=True)
        _thread.start()
        directory = Path(os.environ["LOCALAPPDATA"]) / "DeckForge-II-Fusion"
        directory.mkdir(parents=True, exist_ok=True)
        _endpoint = directory / "endpoint.json"
        tmp = directory / ("endpoint-" + secrets.token_hex(8) + ".tmp")
        tmp.write_text(json.dumps({"protocol": 1, "pid": os.getpid(), "port": _server.server_port, "token": _token}), encoding="utf-8")
        os.replace(tmp, _endpoint)
    except Exception:
        stop(context)
        raise

def stop(context):
    global _app, _server, _thread, _event, _handler, _endpoint, _token
    if _server is not None:
        _server.shutdown()
        _server.server_close()
    if _endpoint is not None:
        try:
            if json.loads(_endpoint.read_text(encoding="utf-8")).get("token") == _token:
                _endpoint.unlink()
        except (OSError, ValueError):
            pass
    if _event is not None:
        _event.remove(_handler)
        _app.unregisterCustomEvent(_EVENT)
    while True:
        try:
            job = _jobs.get_nowait()
            job.cancelled = True
            job.done.set()
        except queue.Empty:
            break
    _app = _server = _thread = _event = _handler = _endpoint = None
    _token = ""
