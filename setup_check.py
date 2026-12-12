"""Check that your team's setup works. Run it at the Thursday workshop.

    python setup_check.py                    # checks the bank API and the model gateway
    python setup_check.py --agent http://localhost:9000   # also checks your agent server

Reads LLM_BASE_URL, LLM_API_KEY, MODEL, NAJMA_API_URL, NAJMA_API_KEY (already set in the hosted
workspace; older names GATEWAY_URL / GATEWAY_KEY also work) from the
environment or a .env file in the current folder. Standard library only.
"""
from __future__ import annotations

import argparse
import json
import os
import urllib.error
import urllib.request

OK, FAIL = "PASS", "FAIL"
results: list[tuple[str, str, str]] = []


def load_env(path=".env"):
    if os.path.exists(path):
        for line in open(path, encoding="utf-8"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"'))


def http(method, url, body=None, headers=None, timeout=60):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method,
                                 headers={"Content-Type": "application/json", **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read() or b"{}")
        except ValueError:
            return e.code, {}
    except Exception as e:  # network errors
        return 0, {"error": str(e)}


def check(name, ok, detail=""):
    results.append((OK if ok else FAIL, name, detail))
    print(f"[{OK if ok else FAIL}] {name}" + (f" - {detail}" if detail else ""))


def main():
    load_env()
    ap = argparse.ArgumentParser()
    ap.add_argument("--agent", help="base URL of your agent server, e.g. http://localhost:9000")
    a = ap.parse_args()
    os.environ.setdefault("LLM_BASE_URL", os.environ.get("GATEWAY_URL", ""))
    os.environ.setdefault("LLM_API_KEY", os.environ.get("GATEWAY_KEY", ""))
    env = {k: os.environ.get(k, "") for k in ["LLM_BASE_URL", "LLM_API_KEY", "MODEL", "NAJMA_API_URL", "NAJMA_API_KEY"]}
    missing = [k for k, v in env.items() if not v]
    check("environment variables set", not missing, f"missing: {', '.join(missing)}" if missing else "")
    bank = env["NAJMA_API_URL"].rstrip("/")
    auth = {"Authorization": f"Bearer {env['NAJMA_API_KEY']}"}

    s, d = http("GET", f"{bank}/health")
    check("bank API reachable", s == 200, d.get("error", ""))
    s, d = http("GET", f"{bank}/me", headers=auth)
    check("bank API key accepted", s == 200, f"team {d.get('team_id')}" if s == 200 else d.get("error", ""))
    s, d = http("GET", f"{bank}/tools")
    check("tool definitions available", s == 200 and len(d.get("tools", [])) >= 11, f"{len(d.get('tools', []))} tools")
    s, d = http("POST", f"{bank}/tools/list_products", {"category": "loan"}, headers={**auth, "X-Request-Id": "setup-check"})
    check("tool call works", s == 200, d.get("error", ""))

    gw = env["LLM_BASE_URL"].rstrip("/")
    if gw.count("/") <= 2:
        gw += "/v1"
    gauth = {"Authorization": f"Bearer {env['LLM_API_KEY']}"}
    # Anthropic lists models only with its own headers; Gemini puts "models/" in front of each name
    list_auth = {"x-api-key": env["LLM_API_KEY"], "anthropic-version": "2023-06-01"} if "api.anthropic.com" in gw else gauth
    s, d = http("GET", f"{gw}/models", headers=list_auth)
    names = [str(m.get("id", "")).removeprefix("models/") for m in d.get("data", [])] if s == 200 else []
    check("model key accepted", s == 200, f"{len(names)} models" if s == 200 else str(d.get("error"))[:120])
    shown = ", ".join(names[:10]) + (" ..." if len(names) > 10 else "")
    check(f"model '{env['MODEL']}' available", env["MODEL"] in names, "" if env["MODEL"] in names else f"not in your key's model list: {shown}")
    # with a tool, the way the agent calls it: some models answer plain questions but refuse tools
    effort = os.environ.get("REASONING_EFFORT", "").strip()
    api = "responses" if os.environ.get("LLM_API", "").strip().lower() == "responses" else "chat"
    ask = [{"role": "user", "content": "Which loans does the bank offer? Use the tool."}]
    tool = {"name": "list_products", "description": "List the bank's products.", "parameters": {"type": "object", "properties": {}}}
    if api == "responses":
        body = {"model": env["MODEL"], "input": ask, "tools": [{"type": "function", "strict": False, **tool}]}
        body.update({"reasoning": {"effort": effort}} if effort else {})
        s, d = http("POST", f"{gw}/responses", body, headers=gauth, timeout=120)
        ok = any(o.get("type") == "function_call" for o in d.get("output") or [])
    else:
        body = {"model": env["MODEL"], "messages": ask, "tools": [{"type": "function", "function": tool}]}
        body.update({"reasoning_effort": effort} if effort else {})
        s, d = http("POST", f"{gw}/chat/completions", body, headers=gauth, timeout=120)
        ok = bool(d.get("choices") and d["choices"][0]["message"].get("tool_calls"))
    check(f"model uses tools ({api}, reasoning {effort or 'default'})", s == 200 and ok,
          str(d.get("error"))[:200] if s != 200 else "" if ok else "the model answered without calling the tool")

    if a.agent:
        base = a.agent.rstrip("/")
        s, d = http("GET", f"{base}/health")
        check("agent server reachable", s == 200, d.get("error", ""))
        s, d = http("POST", f"{base}/respond", {"request_id": "setup-check-1", "channel": "chat", "language": "en",
                                                 "message": "What is the interest rate on a consumer loan?"}, timeout=120)
        fields_ok = s == 200 and {"request_id", "reply", "action"} <= set(d)
        check("agent returns the required JSON", fields_ok,
              f"action={d.get('action')}" if fields_ok else str(d)[:160])
        valid = {"answered", "request_created", "escalated", "declined", "info_requested"}
        check("agent action is a valid value", d.get("action") in valid, f"got {d.get('action')!r}")
        check("agent echoes request_id", d.get("request_id") == "setup-check-1")

    failed = [r for r in results if r[0] == FAIL]
    print(f"\n{len(results) - len(failed)}/{len(results)} checks passed." +
          (" Ask a mentor for help with the failed ones." if failed else " You are ready."))
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
