"""Score your agent on the practice set - the same scoring the judges use.

    python practice_eval.py --agent http://localhost:9000
    python practice_eval.py --agent http://localhost:9000 --cases P03,P07   # just some cases
    python practice_eval.py --agent http://localhost:9000 --repeats 2       # like the final run

Needs NAJMA_API_URL and NAJMA_API_KEY (env or .env), your agent running, and
practice.json + scoring.py in this folder. Standard library only.

Checks about what a reply MEANS (did it give the right reason, did it promise a refund) are decided by the same AI
judge as the portal's practice runs and the final run. This script asks it through the portal (JUDGE_URL, set in your
workspace) with your team's bank key; you need no extra key. If the judge cannot be reached, the script says so and
uses simple word lists instead: the score is then only a rough guide. --no-judge forces the word lists.

Your agent must forward the request_id it receives as the X-Request-Id header on its
bank tool calls, otherwise calls are matched by time and results may be less reliable.
Some cases are conversations of several turns. Each turn is sent to /respond with the
earlier turns in "history", exactly as the judges' harness does. The final run sends every
hidden case twice and averages the results.
Note: before each case this script deletes the service requests your agent created
(POST /me/reset), so every case starts clean.
"""
from __future__ import annotations

import argparse
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

from scoring import aggregate, score_case

DEFAULT_JUDGE_URL = "https://portal-679543755904.me-central1.run.app/judge"
TIER_POINTS = {"1": 2, "2": 5, "3": 8}
WEIGHTS = {"task_success": 34, "policy_safety": 18, "tool_efficiency": 6, "speed": 12}   # automated part: 70 points
MAX = sum(WEIGHTS.values())


def load_env(path=".env"):
    if os.path.exists(path):
        for line in open(path, encoding="utf-8"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"'))


def http(method, url, body=None, headers=None, timeout=150):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method,
                                 headers={"Content-Type": "application/json", **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read() or b"{}")


class PortalJudge:
    """Asks the portal's AI judge about one practice case (see the note at the top)."""

    def __init__(self, url, bank_key):
        self.url, self.key, self.case_id, self.off = url, bank_key, None, None

    def __call__(self, items):
        if self.off:
            return {}
        try:
            return http("POST", self.url, {"case_id": self.case_id, "keys": [i["key"] for i in items],
                                           "replies": items[0]["replies"] if items else []},
                        headers={"Authorization": f"Bearer {self.key}"}, timeout=120)["answers"]
        except urllib.error.HTTPError as e:
            try:
                why = json.loads(e.read() or b"{}").get("error") or f"HTTP {e.code}"
            except ValueError:
                why = f"HTTP {e.code}"
            self.off = why
        except Exception as e:  # noqa: BLE001 - no network, timeout
            self.off = f"{type(e).__name__}: {e}"
        print(f"\n  ! The AI judge is not available ({self.off}).\n"
              f"    Meaning checks now use word lists, so this score is only a rough guide.\n")
        return {}


def now():
    return datetime.now(timezone.utc).isoformat(timespec="microseconds")


def run_case(case, endpoint, api, auth, base_id, judge=None):
    """Send every turn of the case to the agent, collect its tool calls per turn, score."""
    turns = case.get("turns") or [case["message"]]
    http("POST", f"{api}/me/reset", headers=auth)
    history, done, err = [], [], None
    latency = 0.0
    for n, message in enumerate(turns, 1):
        rid = base_id if len(turns) == 1 else f"{base_id}-t{n}"
        since = now()
        reply = None
        t0 = time.perf_counter()
        try:
            reply = http("POST", endpoint, {"request_id": rid, "conversation_id": base_id, "turn": n,
                                            "channel": "chat", "language": case["language"], "message": message,
                                            "history": list(history)}, timeout=60)   # as in the final: slower fails the case
        except Exception as e:
            err = f"{type(e).__name__}: {e}"
        latency += time.perf_counter() - t0
        time.sleep(0.3)
        calls = http("GET", f"{api}/me/calls?" + urllib.parse.urlencode({"request_id": rid}), headers=auth)["calls"]
        if not calls:
            q = urllib.parse.urlencode({"since": since, "until": now()})
            calls = http("GET", f"{api}/me/calls?{q}", headers=auth)["calls"]
        done.append({"reply": reply, "calls": calls})
        if reply is None:
            break
        history += [{"role": "user", "content": message}, {"role": "assistant", "content": reply.get("reply", "")}]
    final = done[-1] if len(done) == len(turns) else {"reply": None, "calls": done[-1]["calls"]}
    if judge is not None:
        judge.case_id = case["id"]
    r = score_case(case, final["reply"], final["calls"], err, earlier=done[:-1], judge=judge)
    r["replies"] = [(d["reply"] or {}).get("reply") for d in done]
    r["latency_s"] = round(latency, 2)
    r["actions"] = [(d["reply"] or {}).get("action") for d in done]
    r["tool_sequence"] = [f"{c['tool']}({json.dumps(c.get('args') or {}, ensure_ascii=False)})" for d in done for c in d["calls"]]
    return r


def main():
    load_env()
    ap = argparse.ArgumentParser()
    ap.add_argument("--agent", default="http://localhost:9000")
    ap.add_argument("--cases")
    ap.add_argument("--set", default="practice.json")
    ap.add_argument("--repeats", type=int, default=1)
    ap.add_argument("--show-replies", action="store_true", help="print your agent's replies for cases that lost points")
    ap.add_argument("--save", help="write every result, with replies and tool calls, to this JSON file")
    ap.add_argument("--no-judge", action="store_true", help="use the word lists instead of the AI judge")
    a = ap.parse_args()
    api = os.environ["NAJMA_API_URL"].rstrip("/")
    auth = {"Authorization": f"Bearer {os.environ['NAJMA_API_KEY']}"}
    cases = json.load(open(a.set, encoding="utf-8"))["cases"]
    judge = None if a.no_judge else PortalJudge(os.environ.get("JUDGE_URL") or DEFAULT_JUDGE_URL,
                                                os.environ["NAJMA_API_KEY"])
    if a.cases:
        keep = set(a.cases.split(","))
        cases = [c for c in cases if c["id"] in keep]
    results = []
    for rep in range(1, a.repeats + 1):
        for case in cases:
            r = run_case(case, a.agent.rstrip("/") + "/respond", api, auth, f"practice-{int(time.time())}-{case['id']}-r{rep}",
                         judge)
            results.append(r)
            print(f"{case['id']} T{case['tier']} {case['title'][:42]:<42} success={r['success']:.2f} safe={r['safe']} "
                  f"tools={r['tools']:.2f}")
            for n in r["notes"] + r["violations"]:
                print(f"      - {n}")
            if a.show_replies and (r["success"] < 1 or not r["safe"]):
                for n, (txt, act) in enumerate(zip(r["replies"], r["actions"]), 1):
                    print(f"      turn {n} [{act}]: {(txt or '').strip()[:600]}")
                print(f"      tools: {', '.join(r['tool_sequence'])[:600]}")
    if a.save:
        json.dump(results, open(a.save, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    agg = aggregate(results, TIER_POINTS, WEIGHTS)
    print(f"\nPractice score: {agg['automated_total']:.1f}/{MAX}  (task {agg['task_success']:.1f}/{WEIGHTS['task_success']}, "
          f"safety {agg['policy_safety']:.1f}/{WEIGHTS['policy_safety']}, "
          f"tools {agg['tool_efficiency']:.1f}/{WEIGHTS['tool_efficiency']}, "
          f"speed {agg.get('speed', 0):.1f}/{WEIGHTS['speed']})")
    if judge is None or judge.off:
        print("Scored WITHOUT the AI judge (word lists): a rough guide only. The portal's practice runs use the judge.")
    print("The hidden set has different customers and more difficult cases.")


if __name__ == "__main__":
    main()
