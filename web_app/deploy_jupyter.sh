#!/usr/bin/env bash
# Deploy the Najma chat web app inside the hosted Jupyter workspace, next to the agent.
#
#   bash ~/najma_starter_kit/web_app/deploy_jupyter.sh          install (first time), build, start
#   bash ~/najma_starter_kit/web_app/deploy_jupyter.sh stop     stop it
#   bash ~/najma_starter_kit/web_app/deploy_jupyter.sh status   is it up, and where
#
# It needs no API key: the web app talks to the agent on port 9000, and the agent uses the model key
# from your team page. Run it only when the agent is not being scored (not between code freeze and the
# published results): installing and building use the same machine as the agent.

set -euo pipefail
cd "$(dirname "$0")"

PORT="${PORT:-3000}"
AGENT_URL="${AGENT_URL:-http://127.0.0.1:9000}"
PREFIX="${JUPYTERHUB_SERVICE_PREFIX:-/}"
BASE="${PREFIX%/}/proxy/absolute/${PORT}"
[ -n "${JUPYTERHUB_SERVICE_PREFIX:-}" ] || BASE=""   # not in Jupyter: served at the root
PUBLIC_HOST="${PUBLIC_HOST:-https://34-18-235-244.sslip.io}"
LOCAL="http://127.0.0.1:${PORT}${BASE}"
PID_FILE=".web.pid"

say() { printf '%s\n' "$*"; }
fail() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

up() { [ "$(curl -s -o /dev/null -m 3 -w '%{http_code}' "$LOCAL" 2>/dev/null || true)" = "200" ]; }

stop() {
  if [ -f "$PID_FILE" ]; then
    pid="$(cat "$PID_FILE")"
    pkill -P "$pid" 2>/dev/null || true
    kill "$pid" 2>/dev/null || true
    rm -f "$PID_FILE"
  fi
  # anything else this app left listening on the port
  pkill -f "next/dist/bin/next start -p ${PORT}" 2>/dev/null || true
  for _ in 1 2 3 4 5; do up || return 0; sleep 1; done
  return 0
}

addresses() {
  if [ -n "${JUPYTERHUB_SERVICE_PREFIX:-}" ]; then
    say "  customer chat  ${PUBLIC_HOST}${BASE}"
    say "  in Arabic      ${PUBLIC_HOST}${BASE}/ar"
    say "  staff inbox    ${PUBLIC_HOST}${BASE}/staff"
  else
    say "  customer chat  http://localhost:${PORT}   (Arabic: /ar, staff inbox: /staff)"
  fi
}

case "${1:-start}" in
  stop)
    stop
    say "Web app stopped."
    exit 0
    ;;
  status)
    if up; then say "Web app is running:"; addresses; else say "Web app is not running."; fi
    if curl -s -m 3 "$AGENT_URL/health" >/dev/null 2>&1; then say "Agent is running at $AGENT_URL."; else say "Agent is NOT running at $AGENT_URL."; fi
    exit 0
    ;;
  start) ;;
  *) fail "unknown command '$1' (use: start, stop, status)" ;;
esac

# 1. Node.js 20.9 or newer (Next.js 16 needs it)
command -v node >/dev/null 2>&1 || fail "Node.js is not installed in this workspace."
node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>20||(a===20&&b>=9)?0:1)' \
  || fail "Node.js $(node -v) is too old: this app needs 20.9 or newer."
say "Node.js $(node -v): ok"

# 2. The agent (only a warning: the app starts anyway and says when the agent is offline)
if curl -s -m 3 "$AGENT_URL/health" >/dev/null 2>&1; then
  say "Agent at $AGENT_URL: running"
else
  say "WARNING: no agent at $AGENT_URL. Start it first, in its own terminal:"
  say "  cd ~/najma_starter_kit/python_agent && python -u agent.py serve --port 9000 2>&1 | tee agent.log"
fi

# 3. Packages: installed the first time, and again whenever package-lock.json changes
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  say "Installing packages (a few minutes the first time)..."
  npm ci --no-audit --no-fund --loglevel=error
else
  say "Packages: up to date"
fi

# 4. Build: always, because the Jupyter address is fixed at build time
say "Building..."
npm run build --silent > .web-build.log 2>&1 || { tail -30 .web-build.log; fail "the build failed (full log: web_app/.web-build.log)."; }
say "Build: ok"

# 5. Start in the background, replacing any copy already running
stop
nohup node node_modules/next/dist/bin/next start -p "$PORT" > web.log 2>&1 &
echo $! > "$PID_FILE"

for _ in $(seq 1 45); do
  if up; then
    say ""
    say "Web app is running. Open:"
    addresses
    say ""
    say "Log: web_app/web.log   Stop: bash ~/najma_starter_kit/web_app/deploy_jupyter.sh stop"
    say "After a workspace restart, run this script again (the agent needs starting too)."
    exit 0
  fi
  sleep 1
done
tail -20 web.log || true
fail "the web app did not come up within 45 seconds (log: web_app/web.log)."
