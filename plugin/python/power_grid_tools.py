"""
power-grid-library tools for Python agents (LangChain, LlamaIndex, AutoGen, your own loop).

The tools run in Node through the power-grid CLI, so you need Node 18+ and a
built checkout:

    git clone https://github.com/oceanszoo/power-grid-mode-library-plugin power-grid-library
    cd power-grid-library && npm install && npm run build

Usage:

    from power_grid_tools import PowerGridTools
    pg = PowerGridTools("/path/to/power-grid-library", out_dir="out")
    pg.openai_tools()        # function definitions, OpenAI style
    pg.anthropic_tools()     # tool definitions, Claude API
    result = pg.run("pgl_build_lecture", {"text": "20 MW / 40 MWh, 138 kV"})
    print(result["file"])

Layouts are kept between calls (layout_id) because one Node process runs
for the life of the object: it is the MCP server, spoken to over stdio.

Check, then ask the user (enforced). Every tool that writes a lecture or an intro
page checks the file and closes a permission gate: until the user has answered,
tools that write, design or export return {"blocked": true, ...}. Three ways to
pass on the user's answer, strongest first:

    pg = PowerGridTools(repo, ask_user=my_ask)   # the wrapper asks the user itself right
                                                 # after each build: my_ask(message, options)
                                                 # returns their answer (default: none)
    pg.user_replied(text)                        # your loop got the user's next message
    # the model calls pgl_user_reply with the user's words (not offered with gate="strict")

    pg = PowerGridTools(repo, ask_user=PowerGridTools.terminal_ask)   # ask in the terminal
"""
import json
import os
import subprocess
import threading


class PowerGridTools:
    def __init__(self, repo, out_dir="power-grid-out", node="node", ask_user=None, gate=None):
        """ask_user(message, options) -> str or None: asks the human after a build.
        gate: "on" (default), "strict" (only user_replied / ask_user open it) or "off"."""
        self.repo = os.path.abspath(repo)
        self.ask_user = ask_user
        env = dict(os.environ, PGL_OUT=os.path.abspath(out_dir))
        if gate:
            env["PGL_PERMISSION_GATE"] = gate
        self._proc = subprocess.Popen(
            [node, os.path.join(self.repo, "bin", "power-grid-mcp.js")],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=env, text=True, encoding="utf-8",
        )
        self._lock = threading.Lock()
        self._id = 0
        caps = {"elicitation": {"form": {}}} if ask_user else {}
        self._call("initialize", {"protocolVersion": "2025-06-18", "capabilities": caps, "clientInfo": {"name": "power_grid_tools.py", "version": "2"}})
        self._send({"jsonrpc": "2.0", "method": "notifications/initialized"})

    def _send(self, msg):
        self._proc.stdin.write(json.dumps(msg) + "\n")
        self._proc.stdin.flush()

    def _call(self, method, params=None):
        with self._lock:
            self._id += 1
            self._send({"jsonrpc": "2.0", "id": self._id, "method": method, "params": params or {}})
            while True:
                line = self._proc.stdout.readline()
                if not line:
                    raise RuntimeError("power-grid MCP server stopped")
                msg = json.loads(line)
                if "method" in msg and "id" in msg:  # the server asks something (elicitation)
                    self._answer(msg)
                    continue
                if msg.get("id") == self._id:
                    if "error" in msg:
                        raise RuntimeError(msg["error"]["message"])
                    return msg["result"]

    def _answer(self, msg):
        """Answers a request from the server: the user's answer after a build."""
        if msg["method"] != "elicitation/create" or not self.ask_user:
            self._send({"jsonrpc": "2.0", "id": msg["id"], "result": {"action": "decline"}})
            return
        p = msg.get("params", {})
        options = p.get("requestedSchema", {}).get("properties", {}).get("next", {}).get("enum", [])
        try:
            answer = self.ask_user(p.get("message", ""), options)
        except Exception:
            answer = None
        if answer:
            if answer in options or not options:
                content = {"next": answer}
            else:  # free words: "change something", with the words as the note
                change = [o for o in options if o.lower().startswith("change")]
                content = {"next": change[0] if change else options[0], "note": answer}
            self._send({"jsonrpc": "2.0", "id": msg["id"], "result": {"action": "accept", "content": content}})
        else:
            self._send({"jsonrpc": "2.0", "id": msg["id"], "result": {"action": "cancel"}})

    @staticmethod
    def terminal_ask(message, options):
        """ask_user for scripts run in a terminal: shows the check result and reads the answer."""
        print("\n" + message)
        for i, o in enumerate(options, 1):
            print(f"  {i}. {o}")
        a = input("Your answer (number or words, empty = no answer): ").strip()
        return options[int(a) - 1] if a.isdigit() and 0 < int(a) <= len(options) else a or None

    def user_replied(self, text):
        """Your program got the user's next message: opens the permission gate (the model cannot fake this)."""
        return self._call("pgl/userReplied", {"reply": text})

    def permission(self):
        """{"mode": ..., "waiting": null or what was built and waits for the user}."""
        return self._call("pgl/permission")

    def _defs(self):
        return self._call("tools/list")["tools"]

    def anthropic_tools(self):
        return [{"name": t["name"], "description": t["description"], "input_schema": t["inputSchema"]} for t in self._defs()]

    def openai_tools(self):
        return [{"type": "function", "function": {"name": t["name"], "description": t["description"], "parameters": t["inputSchema"]}} for t in self._defs()]

    def run(self, name, args=None):
        """Runs a tool. Returns the result as a dict; raises RuntimeError on tool errors.
        A call blocked by the permission gate returns {"blocked": True, "error": ..., "permission": ...}."""
        res = self._call("tools/call", {"name": name, "arguments": args or {}})
        text = res["content"][0]["text"]
        if res.get("isError"):
            try:
                out = json.loads(text)
                if out.get("blocked"):
                    return out
            except ValueError:
                pass
            raise RuntimeError(text)
        return json.loads(text)

    def run_json(self, name, args_json):
        """Same as run, for frameworks that pass arguments as a JSON string. Errors come back as text."""
        try:
            return json.dumps(self.run(name, json.loads(args_json or "{}")))
        except Exception as e:  # report to the model instead of crashing the loop
            return "Error: " + str(e)

    def close(self):
        if self._proc.poll() is None:
            self._proc.stdin.close()
            self._proc.terminate()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


if __name__ == "__main__":
    import sys
    here = os.path.dirname(os.path.abspath(__file__))
    with PowerGridTools(os.path.join(here, "..", ".."), out_dir="power-grid-out") as pg:
        text = " ".join(sys.argv[1:]) or "20 MW / 40 MWh storage station, 138 kV grid, with a 5 Mvar STATCOM"
        r = pg.run("pgl_build_lecture", {"text": text})
        print(r["file"], r["slides"], "slides")
