# Deploying Najma on the public internet

One server runs both halves:

```text
visitor ──► web app (the chat and /staff, public on the host's port)
                └─► agent (127.0.0.1:9000, private to the server)
                       ├─► the model API   (your model key)
                       └─► the bank API    (your team's bank key)
```

The `Dockerfile` at the top of the repository builds it; `deploy/start.sh` starts the agent, waits until it
answers, then starts the web app, and stops both if either stops so the host restarts them together.

## Why one server, and not Vercel alone

- **The agent is a long-running Python server that keeps each conversation in memory** (who verified, what
  was looked up). Vercel runs code as short-lived functions that do not share memory, and does not run
  Dockerfiles, so the agent cannot run there as it is.
- **The web app keeps handed-over chats in memory and in `/data`.** On one server that just works. On Vercel
  it would need a database, because separate function copies would not see the same chats.
- Your landing page can stay on Vercel and link to the chat (see the end of this page).

## What you need

| | |
| --- | --- |
| A host that runs a Dockerfile and keeps **one** copy **always on** | Railway, Render (a paid instance: free ones sleep and lose the agent's memory), Fly.io, or a small cloud VM. Run exactly one copy: the agent's memory is not shared between copies |
| The organisers' OK | The bank API and your team key belong to the competition. Ask whether a public demo may use them, and until when the bank API stays online |
| A spending limit on your model account | Anyone with the link can chat. The app limits each visitor (12 messages a minute, 150 a day) and everyone together (3,000 a day), but set a limit with the provider as well |
| A new model key | Not the one pasted into a chat earlier: revoke that one |

## Settings (environment variables, entered by you in the host's settings)

| Name | Required | Value |
| --- | --- | --- |
| `LLM_BASE_URL` | yes | Your model provider's address. Copy it from Jupyter: `printenv LLM_BASE_URL` |
| `LLM_API_KEY` | yes | Your model key (secret) |
| `MODEL` | yes | The model name, e.g. from `printenv MODEL` in Jupyter |
| `LLM_API` | yes for OpenAI | `responses` for OpenAI models, `chat` for Gemini, DeepSeek and Anthropic (`printenv LLM_API`) |
| `REASONING_EFFORT` | no | As on your team page (`printenv REASONING_EFFORT`) |
| `NAJMA_API_URL` | yes | The bank API address (`printenv NAJMA_API_URL`) |
| `NAJMA_API_KEY` | yes | Your team's bank key, from the team page (secret) |
| `STAFF_KEY` | yes | A password of at least 12 characters for the `/staff` inbox (secret). The app refuses to start without it |
| `CHAT_LIMIT_PER_MINUTE`, `CHAT_LIMIT_PER_DAY`, `CHAT_LIMIT_TOTAL_PER_DAY` | no | Message limits; defaults 12, 150 and 3000. `0` switches one off |

The host sets `PORT` itself. Do not put any of these in a file in the repository.

To see the non-secret values your Jupyter agent uses, run in a Jupyter terminal:

```bash
printenv LLM_BASE_URL MODEL LLM_API REASONING_EFFORT NAJMA_API_URL
```

## Steps (the wording of the menus differs a little between hosts)

1. **New service from the GitHub repository** `Aizu-x/najma_starter_kit` (connect your GitHub account to the
   host when it asks). The host finds the `Dockerfile` at the top of the repository.
2. **Settings:** add the environment variables above.
3. **One copy, always on:** instances / replicas = 1, no sleeping when idle.
4. **Storage (recommended):** a volume mounted at `/data`, so handed-over chats survive restarts.
5. **Health check:** path `/`, expected status 200.
6. **Deploy.** The build takes a few minutes. In the log you should see `Agent ready on 127.0.0.1:9000`
   and then the web app starting.
7. **Open the address the host gives:** the chat is at `/`, Arabic at `/ar`, the staff inbox at `/staff`
   (it asks for `STAFF_KEY`).

If the log says `Najma cannot start: set these ...`, a setting is missing. If the chat says Najma could not
answer, look in the log for the agent's line for that message (it shows the model and bank calls).

## Link it from the landing page on Vercel

Add a button or link on najma-delta.vercel.app pointing to the chat's address, for example:

```html
<a href="https://YOUR-CHAT-ADDRESS/">Chat with Najma</a>
```

and change the FAQ answer "Live chat will be available in a separate interface" to point to it.

## Updating

Push to GitHub; most hosts rebuild and redeploy on each push to `main`. Handed-over chats survive if
`/data` is a volume; conversations in progress with the agent do not (the agent's memory starts over).
