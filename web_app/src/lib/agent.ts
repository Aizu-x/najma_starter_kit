/**
 * The bridge to the Najma Bank agent (python_agent/agent.py).
 *
 * The agent is not changed in any way. The web app sends it exactly what the competition's harness
 * sends to POST /respond, plus "debug": true, which asks it to include the context note it gave the
 * human specialist when it escalated. An agent that does not know that flag simply ignores it.
 */

import type { Locale } from "@/content/types";

const AGENT_URL = (process.env.AGENT_URL || "http://127.0.0.1:9000").replace(/\/+$/, "");
/** The agent gives up by itself before 60 s; wait a little longer than that. */
const TIMEOUT_MS = 65_000;

export interface Turn {
  role: "user" | "assistant";
  content: string;
}

export interface AgentReply {
  reply: string;
  action: "answered" | "request_created" | "escalated" | "declined" | "info_requested";
  request_ref: string | null;
  steps: string[];
  /** The context note the human specialist received (only when the agent escalated). */
  handover: string | null;
}

export class AgentError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const ACTIONS = new Set(["answered", "request_created", "escalated", "declined", "info_requested"]);

/** One customer message to the agent; the earlier turns of the conversation go with it. */
export async function askAgent(input: {
  conversationId: string;
  turn: number;
  language: Locale;
  message: string;
  history: Turn[];
}): Promise<AgentReply> {
  let response: Response;
  try {
    response = await fetch(`${AGENT_URL}/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        request_id: `${input.conversationId}-t${input.turn}`,
        conversation_id: input.conversationId,
        turn: input.turn,
        channel: "chat",
        language: input.language,
        message: input.message,
        history: input.history,
        debug: true,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new AgentError(timedOut ? "The agent took too long to answer." : "The agent could not be reached.", 502);
  }

  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok || !data || typeof data.reply !== "string" || !data.reply.trim()) {
    throw new AgentError("The agent did not return a reply.", 502);
  }
  return {
    reply: data.reply,
    action: (ACTIONS.has(String(data.action)) ? data.action : "answered") as AgentReply["action"],
    request_ref: typeof data.request_ref === "string" ? data.request_ref : null,
    steps: Array.isArray(data.steps) ? data.steps.map(String) : [],
    handover: typeof data.handover === "string" ? data.handover : null,
  };
}

/** Is the agent up? Used by nothing on the customer page; handy for the staff inbox. */
export async function agentOnline(): Promise<boolean> {
  try {
    const response = await fetch(`${AGENT_URL}/health`, { signal: AbortSignal.timeout(3000), cache: "no-store" });
    return response.ok;
  } catch {
    return false;
  }
}
