// POST /api/chat : the browser talks to this route, and this route talks to the agent.
// Keeping the agent call on the server side means the browser never needs the agent's address,
// and nothing about the agent has to change (no CORS, no new endpoint).

import { mockAgent } from "../../../lib/mock";

export const dynamic = "force-dynamic";

const AGENT_URL = (process.env.AGENT_URL || "http://127.0.0.1:9000").replace(/\/+$/, "");
const MAX_MESSAGE = 4000;
const TIMEOUT_MS = 65000; // the agent itself gives up before 60 s

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "The request was not valid JSON." }, { status: 400 });
  }
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message || message.length > MAX_MESSAGE) {
    return Response.json({ error: `Write a message of 1 to ${MAX_MESSAGE} characters.` }, { status: 400 });
  }
  const history = (Array.isArray(body.history) ? body.history : [])
    .filter((h) => h && (h.role === "user" || h.role === "assistant") && typeof h.content === "string")
    .slice(-40)
    .map((h) => ({ role: h.role, content: h.content }));

  // exactly the shape the competition harness sends to the agent
  const payload = {
    request_id: String(body.request_id || `web-${Date.now()}`),
    conversation_id: String(body.conversation_id || "web"),
    turn: Number(body.turn) || history.length / 2 + 1,
    channel: "chat",
    language: body.language === "ar" ? "ar" : "en",
    message,
    history,
    debug: true, // ask the agent to include the handover note it sends to a human, so the demo can show it
  };

  const started = Date.now();
  try {
    let data;
    if (AGENT_URL === "mock") {
      data = await mockAgent(payload);
    } else {
      const res = await fetch(`${AGENT_URL}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
      data = await res.json();
      if (!res.ok || typeof data.reply !== "string") {
        return Response.json({ error: data.error || `The agent answered with status ${res.status}.` }, { status: 502 });
      }
    }
    return Response.json({
      reply: data.reply,
      action: data.action || "answered",
      request_ref: data.request_ref || null,
      steps: Array.isArray(data.steps) ? data.steps : [],
      handover: typeof data.handover === "string" ? data.handover : null,
      latency_ms: Date.now() - started,
    });
  } catch (err) {
    const timedOut = err && (err.name === "TimeoutError" || err.name === "AbortError");
    return Response.json(
      {
        error: timedOut
          ? "The agent took too long to answer."
          : "The agent could not be reached. Check that it is running on port 9000.",
      },
      { status: 502 },
    );
  }
}
