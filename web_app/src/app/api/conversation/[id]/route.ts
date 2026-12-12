import { connection } from "next/server";

import { caseOfConversation, customerSays, openCaseOf } from "@/lib/handover";
import { allowMessage, tooMany, visitorOf } from "@/lib/limits";

/**
 * The customer's side of a chat that is with the team.
 *
 *   GET  ?after=<n>  what the team said (and joined / ended) since entry n, and the chat's status
 *   POST {text}      a message from the customer to the team
 *
 * The conversation id is a random UUID made in the customer's page and known only to it.
 */

const CONVERSATION_ID = /^[A-Za-z0-9-]{8,64}$/;
const MAX_LENGTH = 4000;

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  await connection();
  const { id } = await params;
  if (!CONVERSATION_ID.test(id)) return Response.json({ error: "Not a conversation." }, { status: 400 });

  const c = caseOfConversation(id);
  if (!c) return Response.json({ status: "none", entries: [], last: 0 });

  const after = Number(new URL(request.url).searchParams.get("after")) || 0;
  const entries = c.entries
    .filter((e) => e.id > after && (e.from === "staff" || e.from === "event"))
    .map(({ id: entryId, from, text, name }) => ({ id: entryId, from, text, name }));
  return Response.json({
    status: c.status,
    staffName: c.staffName,
    entries,
    last: c.entries.at(-1)?.id ?? 0,
  });
}

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  if (!CONVERSATION_ID.test(id)) return Response.json({ error: "Not a conversation." }, { status: 400 });

  const body = (await request.json().catch(() => null)) as { text?: unknown } | null;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text || text.length > MAX_LENGTH) return Response.json({ error: "Not a message." }, { status: 400 });

  const c = openCaseOf(id);
  if (!c) return Response.json({ error: "This chat is no longer with our team." }, { status: 409 });

  const wait = allowMessage(visitorOf(request));
  if (wait !== null) return tooMany(wait);

  customerSays(c, text);
  return Response.json({ status: c.status });
}
