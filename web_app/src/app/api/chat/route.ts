import { AgentError, askAgent, type Turn } from "@/lib/agent";
import { openCase, openCaseOf } from "@/lib/handover";
import { allowMessage, tooMany, visitorOf } from "@/lib/limits";
import { customerLanguage } from "@/lib/language";
import type { Locale } from "@/content/types";

/** Longest single message accepted, in characters. */
const MAX_LENGTH = 4000;
const CONVERSATION_ID = /^[A-Za-z0-9-]{8,64}$/;

interface ChatRequest {
  conversationId: string;
  locale: Locale;
  turns: Turn[];
}

/** The conversation so far, or null if the body is not one. */
async function readRequest(request: Request): Promise<ChatRequest | null> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return null;
  }
  const { conversation_id, locale, messages } = (body ?? {}) as Record<string, unknown>;
  if (typeof conversation_id !== "string" || !CONVERSATION_ID.test(conversation_id)) return null;
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 200) return null;

  const valid = messages.every(
    (turn): turn is Turn =>
      typeof turn === "object" &&
      turn !== null &&
      (turn.role === "user" || turn.role === "assistant") &&
      typeof turn.content === "string" &&
      turn.content.trim() !== "" &&
      turn.content.length <= MAX_LENGTH,
  );
  // The customer speaks first, and it is the customer who is waiting.
  const last = messages[messages.length - 1];
  if (!valid || messages[0].role !== "user" || last.role !== "user") return null;

  return {
    conversationId: conversation_id,
    locale: locale === "ar" ? "ar" : "en",
    turns: messages.map(({ role, content }: Turn) => ({ role, content })),
  };
}

const failure = (status: number, error: string) => Response.json({ error }, { status });

/**
 * One turn with the assistant: the conversation in, the agent's reply out.
 *
 * The reply comes from the Najma Bank agent (python_agent), which verifies the customer, uses the
 * bank's tools and follows its policies. When the agent hands the case to a person, a case opens in
 * the staff inbox with the conversation and the agent's context note, and the reply says so.
 */
export async function POST(request: Request) {
  const input = await readRequest(request);
  if (!input) return failure(400, "Not a conversation.");

  // An open chat on the internet: limit how fast one visitor (and everyone together) can spend model credit.
  const wait = allowMessage(visitorOf(request));
  if (wait !== null) return tooMany(wait);

  // While the team has the chat, the customer's messages go to them, not to the assistant.
  const open = openCaseOf(input.conversationId);
  if (open) {
    return Response.json(
      { error: "This chat is with our team.", handover: { status: open.status, last: 0 } },
      { status: 409 },
    );
  }

  const history = input.turns.slice(0, -1);
  const message = input.turns[input.turns.length - 1].content;
  const customerTexts = input.turns.filter((t) => t.role === "user").map((t) => t.content);
  const language = customerLanguage(customerTexts, input.locale);

  try {
    const answer = await askAgent({
      conversationId: input.conversationId,
      turn: customerTexts.length,
      language,
      message,
      history,
    });

    let handover: { status: string; last: number } | null = null;
    if (answer.action === "escalated") {
      const opened = openCase({
        conversationId: input.conversationId,
        reference: answer.request_ref,
        language,
        note: answer.handover,
        transcript: [
          ...input.turns.map((t) => ({ from: t.role === "user" ? ("customer" as const) : ("najma" as const), text: t.content })),
          { from: "najma" as const, text: answer.reply },
        ],
      });
      handover = { status: opened.status, last: opened.entries.at(-1)?.id ?? 0 };
    }

    return Response.json({
      reply: answer.reply,
      action: answer.action,
      reference: answer.request_ref,
      handover,
    });
  } catch (error) {
    if (error instanceof AgentError) return failure(error.status, error.message);
    console.error("The assistant could not reply:", error);
    return failure(500, "The assistant could not reply.");
  }
}
