# Najma on one server: the agent and the chat web app in one container.
#
#   the internet ──► web app (port $PORT) ──► agent (127.0.0.1:9000, not reachable from outside)
#                                                └─► the model API and the bank API
#
# Build and run on any host that runs a Dockerfile and keeps one copy always on (see deploy/README.md).
# Nothing secret is built into the image: keys are given to the running container as environment variables.

# ---------------------------------------------------------------- 1. build the web app
FROM node:22-bookworm-slim AS web
WORKDIR /app/web_app
COPY web_app/package.json web_app/package-lock.json ./
RUN npm ci --no-audit --no-fund --loglevel=error
COPY web_app/ ./
# Served at the root of its own address: no Jupyter prefix.
ENV BASE_PATH="" NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ---------------------------------------------------------------- 2. the running image
FROM python:3.12-slim-bookworm

# Node.js for the web app, copied from the build stage (same Debian release, so the binary runs as is).
COPY --from=web /usr/local/bin/node /usr/local/bin/node

WORKDIR /app
COPY python_agent/requirements.txt python_agent/requirements.txt
RUN pip install --no-cache-dir -r python_agent/requirements.txt

COPY python_agent/agent.py python_agent/agent.py
COPY tools_openai.json tools_openai.json
COPY --from=web /app/web_app /app/web_app
COPY deploy/start.sh /app/start.sh

# A user without special rights runs everything; /data keeps handed-over chats (mount a volume there to
# keep them across restarts and redeploys).
RUN useradd --create-home --uid 10001 najma && mkdir -p /data && chown -R najma /data /app/web_app
USER najma

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PYTHONUNBUFFERED=1 \
    AGENT_URL=http://127.0.0.1:9000 \
    HANDOVER_FILE=/data/handover.json \
    PORT=3000

EXPOSE 3000
CMD ["bash", "/app/start.sh"]
