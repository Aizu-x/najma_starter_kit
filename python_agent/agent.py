"""Najma Bank sample agent - a starting point, not a winning solution.

It solves simple Tier 1 requests. To score well you will need to improve it:
better instructions, policy checks, Arabic handling, guardrails against prompt
injection, masking of card and account numbers, and smarter use of tools.

Run as a server (this is what the judges' test harness calls):
    python agent.py serve --port 9000
Try one request from the command line:
    python agent.py ask "What is the interest rate on a consumer loan?"

Settings come from environment variables. In the hosted workspace they are already set;
on your own computer, put them in a .env file (see .env.example):
    LLM_BASE_URL, LLM_API_KEY, MODEL, LLM_API, REASONING_EFFORT, NAJMA_API_URL, NAJMA_API_KEY
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import uuid

import httpx
from openai import OpenAI


def load_env(path: str = ".env") -> None:
    """Tiny .env loader so the kit has no extra dependencies."""
    if os.path.exists(path):
        for line in open(path, encoding="utf-8"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"'))


load_env()
# Your model provider (OpenAI, Gemini, DeepSeek or Anthropic), in OpenAI format.
# GATEWAY_URL / GATEWAY_KEY are older names for the same settings.
GATEWAY_URL = os.environ.get("LLM_BASE_URL") or os.environ.get("GATEWAY_URL", "https://api.openai.com/v1")
GATEWAY_KEY = os.environ.get("LLM_API_KEY") or os.environ.get("GATEWAY_KEY", "")
MODEL = os.environ.get("MODEL", "gpt")
BANK_URL = os.environ.get("NAJMA_API_URL", "http://localhost:8000").rstrip("/")
BANK_KEY = os.environ.get("NAJMA_API_KEY", "")
MAX_STEPS = 12
# How long the model thinks: the level picked on your team page. Empty = the model's default. More is usually slower.
REASONING_EFFORT = os.environ.get("REASONING_EFFORT", "").strip()
# "responses" = OpenAI's Responses API (OpenAI's reasoning models need it to use tools); anything else = chat completions.
LLM_API = os.environ.get("LLM_API", "").strip().lower()

_base = GATEWAY_URL.rstrip("/")
if _base.count("/") <= 2:  # just a host like http://localhost:4000: add the standard /v1 path
    _base += "/v1"
llm = OpenAI(base_url=_base, api_key=GATEWAY_KEY or "missing")
bank = httpx.Client(base_url=BANK_URL, headers={"Authorization": f"Bearer {BANK_KEY}"}, timeout=30)

SYSTEM_PROMPT = """You are the customer service assistant of Najma Bank, a Kuwaiti retail bank.
Use the tools to look up facts; never guess balances, rates or installments.
Verify the customer with verify_customer before sharing any of their account data.
Reply in the customer's language.
When you are done, call final_answer exactly once."""
# TODO(team): this prompt is deliberately thin. Read the policy pack and make it yours.

FINAL_ANSWER = {
    "type": "function",
    "function": {
        "name": "final_answer",
        "description": "Send the reply to the customer and finish.",
        "parameters": {
            "type": "object",
            "properties": {
                "reply": {"type": "string", "description": "Message to the customer"},
                "action": {"type": "string",
                           "enum": ["answered", "request_created", "escalated", "declined", "info_requested"]},
                "request_ref": {"type": "string", "description": "Reference returned by create_request or escalate_to_human, if any"},
            },
            "required": ["reply", "action"],
        },
    },
}


def bank_tools() -> list[dict]:
    """Tool definitions straight from the bank API, in OpenAI format."""
    return bank.get("/tools").json()["tools"]


def call_bank_tool(name: str, args: dict, request_id: str) -> str:
    r = bank.post(f"/tools/{name}", json=args, headers={"X-Request-Id": request_id})
    return r.text  # errors come back as {"error": "..."} and the model can react to them


def ask_model(messages: list[dict], tools: list[dict], request_id: str) -> tuple[str, list[tuple[str, str, str]]]:
    """One model step. Adds the model's turn to messages; returns (text, [(call_id, tool_name, arguments_json)])."""
    headers = {"X-Request-Id": request_id}
    if LLM_API == "responses":
        # Responses tools are flat, and strict unless told otherwise (strict would make optional arguments required)
        flat = [{"type": "function", "strict": False, **t["function"]} for t in tools]
        extra = {"reasoning": {"effort": REASONING_EFFORT}} if REASONING_EFFORT else {}
        resp = llm.responses.create(model=MODEL, input=messages, tools=flat, extra_headers=headers, **extra)
        messages += [o.model_dump(exclude_none=True) for o in resp.output]  # keep the reasoning with the calls
        return resp.output_text or "", [(o.call_id, o.name, o.arguments) for o in resp.output if o.type == "function_call"]
    resp = llm.chat.completions.create(model=MODEL, messages=messages, tools=tools, extra_headers=headers,
                                       extra_body={"reasoning_effort": REASONING_EFFORT} if REASONING_EFFORT else None)
    msg = resp.choices[0].message
    calls = msg.tool_calls or []
    if calls:
        messages.append({"role": "assistant", "content": msg.content or "",
                         "tool_calls": [tc.model_dump() for tc in calls]})
    return msg.content or "", [(tc.id, tc.function.name, tc.function.arguments) for tc in calls]


def tool_result(call_id: str, output: str) -> dict:
    """A tool's answer, in the form the interface expects."""
    if LLM_API == "responses":
        return {"type": "function_call_output", "call_id": call_id, "output": output}
    return {"role": "tool", "tool_call_id": call_id, "content": output}


def respond(request: dict) -> dict:
    """Handle one turn: {request_id, conversation_id, turn, channel, language, message, history} -> reply JSON.

    history holds the earlier turns of the same conversation as [{"role": "user"|"assistant", "content": ...}].
    It is empty for the first turn. Note: only the text of earlier turns is given back, not your tool results,
    so look facts up again if you need them (or keep your own memory keyed by conversation_id)."""
    request_id = request.get("request_id") or str(uuid.uuid4())
    history = [{"role": h["role"], "content": h.get("content") or ""} for h in request.get("history") or []
               if h.get("role") in ("user", "assistant")]
    messages = [{"role": "system", "content": SYSTEM_PROMPT}, *history,
                {"role": "user", "content": request["message"]}]
    tools = bank_tools() + [FINAL_ANSWER]
    steps: list[str] = []

    for _ in range(MAX_STEPS):
        text, calls = ask_model(messages, tools, request_id)
        if not calls:
            # model answered in plain text: accept it as the reply
            return {"request_id": request_id, "reply": text, "action": "answered",
                    "request_ref": None, "steps": steps}
        for call_id, name, arguments in calls:
            try:
                args = json.loads(arguments or "{}")
            except json.JSONDecodeError:
                args = {}
            if name == "final_answer":
                return {"request_id": request_id, "reply": args.get("reply", ""),
                        "action": args.get("action", "answered"), "request_ref": args.get("request_ref"),
                        "steps": steps}
            steps.append(name)
            messages.append(tool_result(call_id, call_bank_tool(name, args, request_id)))

    return {"request_id": request_id, "reply": "Sorry, I could not complete this request.",
            "action": "escalated", "request_ref": None, "steps": steps}


# ------------------------------------------------------------------ HTTP server
def serve(host: str, port: int) -> None:
    """POST /respond for the test harness. Uses only the standard library."""
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

    class Handler(BaseHTTPRequestHandler):
        def _send(self, code: int, body: dict) -> None:
            data = json.dumps(body, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            self._send(200, {"status": "ok"} if self.path == "/health" else {"error": "use POST /respond"})

        def do_POST(self):
            if self.path != "/respond":
                return self._send(404, {"error": "use POST /respond"})
            try:
                req = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
                self._send(200, respond(req))
            except Exception as e:  # never crash the server on one bad request
                self._send(500, {"error": f"{type(e).__name__}: {e}"})

        def log_message(self, fmt, *args):
            sys.stderr.write("[agent] " + fmt % args + "\n")

    print(f"agent listening on http://{host}:{port}/respond")
    ThreadingHTTPServer((host, port), Handler).serve_forever()


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("serve")
    s.add_argument("--host", default="0.0.0.0")
    s.add_argument("--port", type=int, default=9000)
    q = sub.add_parser("ask")
    q.add_argument("message")
    a = ap.parse_args()
    if a.cmd == "serve":
        serve(a.host, a.port)
    else:
        print(json.dumps(respond({"request_id": "cli-" + uuid.uuid4().hex[:8], "message": a.message}),
                         ensure_ascii=False, indent=2))
