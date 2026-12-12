#!/usr/bin/env bash
# Start Najma on one server: the agent (private, 127.0.0.1:9000), then the web app (public, $PORT).
# If either stops, the other is stopped too and the script exits, so the host restarts the whole thing.
#
# Used by the Dockerfile. To run it outside a container, set APP_DIR to the repository folder.

set -euo pipefail
APP_DIR="${APP_DIR:-/app}"
PORT="${PORT:-3000}"
AGENT_PORT="${AGENT_PORT:-9000}"

# ---- the settings it cannot run without (values come from the host's environment settings, never the image)
missing=()
for name in LLM_BASE_URL LLM_API_KEY MODEL NAJMA_API_URL NAJMA_API_KEY STAFF_KEY; do
  [ -n "${!name:-}" ] || missing+=("$name")
done
if [ "${#missing[@]}" -gt 0 ]; then
  echo "Najma cannot start: set these in the host's environment settings: ${missing[*]}" >&2
  echo "(STAFF_KEY protects the staff inbox: on the public internet it is required.)" >&2
  exit 1
fi
if [ "${#STAFF_KEY}" -lt 12 ]; then
  echo "Najma cannot start: STAFF_KEY must be at least 12 characters." >&2
  exit 1
fi

stop_all() {
  trap - TERM INT
  kill "${AGENT_PID:-}" "${WEB_PID:-}" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap 'stop_all; exit 0' TERM INT

# ---- 1. the agent, reachable only from inside this server
cd "$APP_DIR/python_agent"
python -u agent.py serve --host 127.0.0.1 --port "$AGENT_PORT" &
AGENT_PID=$!

for _ in $(seq 1 60); do
  if python -c "import urllib.request,sys; urllib.request.urlopen('http://127.0.0.1:$AGENT_PORT/health', timeout=2)" 2>/dev/null; then
    break
  fi
  if ! kill -0 "$AGENT_PID" 2>/dev/null; then
    echo "The agent stopped while starting; see its messages above." >&2
    exit 1
  fi
  sleep 1
done
echo "Agent ready on 127.0.0.1:$AGENT_PORT"

# ---- 2. the web app, on the port the host gives
cd "$APP_DIR/web_app"
AGENT_URL="http://127.0.0.1:$AGENT_PORT" node node_modules/next/dist/bin/next start -H 0.0.0.0 -p "$PORT" &
WEB_PID=$!
echo "Web app starting on port $PORT"

# ---- whichever stops first takes the other with it
set +e
wait -n "$AGENT_PID" "$WEB_PID"
code=$?
echo "A process stopped (exit $code); stopping Najma so the host restarts it." >&2
stop_all
exit "${code:-1}"
