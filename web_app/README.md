# Najma Bank chat window

A small Next.js app that gives the agent a chat window in the browser. It is for demos and for
trying conversations by hand.

It lives entirely in this folder. It does not import, edit or restart anything in `python_agent/`.
It only sends messages to the agent's existing `POST /respond`, in the same shape the competition
harness uses.

## Run it in the Jupyter workspace

The agent must already be running on port 9000 (in its own terminal).

In a new terminal:

    cd ~/najma_starter_kit/web_app
    npm install
    npm run build
    npm run start

Then open this address in your browser, replacing `<your-user>` with the name in your JupyterLab
address (the part after `/user/`):

    https://34-18-235-244.sslip.io/user/<your-user>/proxy/absolute/3000

Stop it with Ctrl+C. Nothing else is affected.

## Run it on your own computer

    cd web_app
    npm install
    npm run dev

Open http://localhost:3000 .

By default it looks for the agent at `http://127.0.0.1:9000`. To point it somewhere else, or to
look at the window without any agent, create a file called `.env.local` in this folder:

    AGENT_URL=mock

`mock` gives canned demo replies (the header says so). Any other value is used as the agent's
address, for example `AGENT_URL=http://127.0.0.1:9000`.

## What you see

- The agent's reply, in English or Arabic (Arabic is shown right to left).
- A label for the action it chose: answered, request opened, passed to a specialist, declined,
  needs information.
- The reference number, when a request or escalation was opened.
- How long the reply took.
- "What the agent did": the bank tools it called, in plain words.
- "What the specialist receives": when a case is passed to a human, the context note sent with it.
  This is shown for demos only; a real customer would not see it.

## Be careful

- Every message goes to the real agent, which calls the real model (it costs credit) and the bank
  API. A request you open in the chat is a real service request in the competition's bank.
- Do NOT use it between code freeze and the published results. Extra conversations slow the agent
  down while it is being scored, and requests you open by hand can change what the agent finds for
  the same customer.

## Files

    app/page.js             the chat window (runs in the browser)
    app/globals.css         how it looks
    app/api/chat/route.js   passes a message to the agent and returns the reply
    app/api/health/route.js checks whether the agent is reachable
    lib/mock.js             canned replies for AGENT_URL=mock
    next.config.mjs         works out the address when served through Jupyter
