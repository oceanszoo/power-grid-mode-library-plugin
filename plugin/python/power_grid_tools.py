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
    result = pg.run("pgl_build_lecture", {"text": "20 MW / 40 MWh, 110 kV"})
    print(result["file"])

Layouts are kept between calls (layout_id) because one Node process runs
for the life of the object: it is the MCP server, spoken to over stdio.
"""
import json
import os
import subprocess
import threading


class PowerGridTools:
    def __init__(self, repo, out_dir="power-grid-out", node="node"):
        self.repo = os.path.abspath(repo)
        env = dict(os.environ, PGL_OUT=os.path.abspath(out_dir))
        self._proc = subprocess.Popen(
            [node, os.path.join(self.repo, "bin", "power-grid-mcp.js")],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=env, text=True, encoding="utf-8",
        )
        self._lock = threading.Lock()
        self._id = 0
        self._call("initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "power_grid_tools.py", "version": "1"}})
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
                if msg.get("id") == self._id:
                    if "error" in msg:
                        raise RuntimeError(msg["error"]["message"])
                    return msg["result"]

    def _defs(self):
        return self._call("tools/list")["tools"]

    def anthropic_tools(self):
        return [{"name": t["name"], "description": t["description"], "input_schema": t["inputSchema"]} for t in self._defs()]

    def openai_tools(self):
        return [{"type": "function", "function": {"name": t["name"], "description": t["description"], "parameters": t["inputSchema"]}} for t in self._defs()]

    def run(self, name, args=None):
        """Runs a tool. Returns the result as a dict; raises RuntimeError on tool errors."""
        res = self._call("tools/call", {"name": name, "arguments": args or {}})
        text = res["content"][0]["text"]
        if res.get("isError"):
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
        text = " ".join(sys.argv[1:]) or "20 MW / 40 MWh storage station, 110 kV grid, with a 5 Mvar SVG"
        r = pg.run("pgl_build_lecture", {"text": text})
        print(r["file"], r["slides"], "slides")
