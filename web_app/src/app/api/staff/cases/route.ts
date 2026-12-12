import { connection } from "next/server";

import { agentOnline } from "@/lib/agent";
import { summaries } from "@/lib/handover";
import { notAllowed, staffAllowed } from "@/lib/staff";

/** GET: every handed-over chat, waiting ones first; and whether the agent is up. */
export async function GET(request: Request) {
  await connection();
  if (!staffAllowed(request)) return notAllowed();
  return Response.json({ cases: summaries(), agentOnline: await agentOnline() });
}
