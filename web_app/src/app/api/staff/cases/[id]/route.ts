import { connection } from "next/server";

import { end, getCase, staffSays, take } from "@/lib/handover";
import { notAllowed, staffAllowed, staffName } from "@/lib/staff";

/**
 * One handed-over chat, for the team.
 *
 *   GET                              the whole case: context note, conversation, status
 *   POST {action: "take", name}      join the chat
 *   POST {action: "reply", name, text}  answer the customer (joins the chat if needed)
 *   POST {action: "end", name}       end the chat; the customer is back with the assistant
 */

const MAX_LENGTH = 4000;

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  await connection();
  if (!staffAllowed(request)) return notAllowed();
  const c = getCase((await params).id);
  if (!c) return Response.json({ error: "No such chat." }, { status: 404 });
  return Response.json({ case: c });
}

export async function POST(request: Request, { params }: Context) {
  if (!staffAllowed(request)) return notAllowed();
  const c = getCase((await params).id);
  if (!c) return Response.json({ error: "No such chat." }, { status: 404 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const name = staffName(body?.name);
  if (!name) return Response.json({ error: "Enter your name first." }, { status: 400 });
  if (c.status === "ended") return Response.json({ error: "This chat has ended." }, { status: 409 });

  switch (body?.action) {
    case "take":
      take(c, name);
      break;
    case "reply": {
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text || text.length > MAX_LENGTH) return Response.json({ error: "Not a message." }, { status: 400 });
      staffSays(c, name, text);
      break;
    }
    case "end":
      end(c, name);
      break;
    default:
      return Response.json({ error: "Unknown action." }, { status: 400 });
  }
  return Response.json({ case: c });
}
