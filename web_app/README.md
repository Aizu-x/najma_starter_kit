# Najma — chat

The chat with Najma, the Najma Bank customer-service assistant, as a web app: one page for
customers, in English (`/`) and Arabic (`/ar`), and an inbox for the bank's customer care team
(`/staff`).

Built with Next.js, React, TypeScript and Tailwind CSS.

## How it fits together

```text
customer  ──►  /  or  /ar  ──►  /api/chat  ──►  the agent (python_agent, POST /respond on port 9000)
                                    │
                    agent escalates │  (action "escalated")
                                    ▼
               a case opens  ──►  /staff  ◄──  customer care replies; the customer sees them live
```

- **Najma's replies come from the agent** in `python_agent/`: it verifies the customer, uses the
  bank's tools and follows the bank's policies. The web app sends it exactly what the
  competition's harness sends, plus `"debug": true`, which asks it to return the context note it
  gave the human specialist. **The agent is not changed in any way**; an agent without that
  feature simply ignores the flag and the web app writes a shorter note itself.
- **When the agent hands the case to a person**, the web app opens a case: the conversation so far,
  the agent's context note (who the customer is, whether they were verified, what they asked,
  what was already checked) and the escalation reference. The customer sees that the chat has
  been passed on, and from then on their messages go to the team, not to Najma.
- **In the inbox at `/staff`**, someone on the team takes the chat, answers the customer, and ends
  it when done. The customer sees the team member's name and replies within a few seconds, and is
  back with Najma once the chat ends.

## Run it

The agent must be running first (in its own terminal):

```bash
cd ~/najma_starter_kit/python_agent && python -u agent.py serve --port 9000
```

Then, in another terminal:

```bash
cd ~/najma_starter_kit/web_app
npm install
npm run build
npm run start
```

Needs Node.js 20.9 or newer (`node -v`).

**In the hosted Jupyter workspace, in one command** (checks Node.js and the agent, installs, builds,
starts in the background and prints the addresses):

```bash
bash ~/najma_starter_kit/web_app/deploy_jupyter.sh           # deploy, or redeploy after a git pull
bash ~/najma_starter_kit/web_app/deploy_jupyter.sh status    # is it up, and where
bash ~/najma_starter_kit/web_app/deploy_jupyter.sh stop
```

Or by hand, as above; then open:

```text
https://34-18-235-244.sslip.io/user/<your-user>/proxy/absolute/3000        the customer chat
https://34-18-235-244.sslip.io/user/<your-user>/proxy/absolute/3000/ar     in Arabic
https://34-18-235-244.sslip.io/user/<your-user>/proxy/absolute/3000/staff  the customer care inbox
```

`<your-user>` is the name after `/user/` in your JupyterLab address. The address prefix is worked
out at build time from `JUPYTERHUB_SERVICE_PREFIX`, so build in the workspace itself.

**On a computer of your own**: `npm run dev`, then http://localhost:3000, `/ar` and `/staff`.

## Settings

Put them in `.env.local` in this folder (ignored by git), or in the environment:

| Setting | Default | What it does |
| --- | --- | --- |
| `AGENT_URL` | `http://127.0.0.1:9000` | Where the agent runs |
| `STAFF_KEY` | not set | When set, `/staff` asks for this key. Set it whenever the app is reachable by anyone outside your team |
| `HANDOVER_FILE` | `.data/handover.json` | Where handed-over chats are kept |
| `BASE_PATH` | worked out from Jupyter | Override the address prefix (`BASE_PATH=` for none) |

## Where things live

```text
src/
  app/
    (en)/, (ar)/              the two root layouts and pages  →  /  and  /ar
    (en)/staff/page.tsx       the customer care inbox  →  /staff
    api/chat/route.ts         one turn with the agent; opens a case when it escalates
    api/conversation/[id]/    the customer's side of a chat that is with the team
    api/staff/cases/          the team's side: list, read, take, reply, end
  lib/
    agent.ts                  the bridge to the agent's POST /respond
    handover.ts               handed-over chats: kept in memory and in .data/handover.json
    staff.ts                  the optional staff key
  components/
    Chat.tsx                  the customer page
    StaffInbox.tsx            the inbox
  content/en.ts, ar.ts        every word of the customer page, one file per language
  styles/                     one stylesheet per area (staff.css for the inbox)
```

## Things to know

- **The agent the web app talks to is the one being scored.** Every message costs model credit and
  can open real service requests or escalations in the competition's bank. Do not use the web app
  between code freeze and the published results: extra conversations would slow the agent down
  while it is scored.
- **The customer's conversation lives in the page.** Reloading or switching language starts a new
  one. A case already handed to the team stays in the inbox.
- **Card, account and IBAN numbers** a customer types are kept only as their last 4 digits in the
  saved chats. The `.data` folder holds customer conversations: never commit or share it.
- **The inbox and the customer page check for news every 2.5 seconds.** That is plenty for a
  handful of chats; it is not built for a call-centre's load.
- **`/staff` has no sign-in of its own.** In the Jupyter workspace the team's JupyterHub sign-in
  protects it; anywhere else, set `STAFF_KEY`.
