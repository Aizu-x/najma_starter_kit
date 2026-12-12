// GET /api/health : is the agent reachable? Used for the status dot in the header.

export const dynamic = "force-dynamic";

const AGENT_URL = (process.env.AGENT_URL || "http://127.0.0.1:9000").replace(/\/+$/, "");

export async function GET() {
  if (AGENT_URL === "mock") {
    return Response.json({ status: "demo" });
  }
  try {
    const res = await fetch(`${AGENT_URL}/health`, { signal: AbortSignal.timeout(3000), cache: "no-store" });
    return Response.json({ status: res.ok ? "online" : "offline" });
  } catch {
    return Response.json({ status: "offline" });
  }
}
