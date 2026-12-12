/**
 * How many messages the public may send, so an open chat cannot run up the model bill.
 *
 * Counted per visitor (their IP address) per minute and per day, and for everyone together per day.
 * Kept in memory: right for one server (see deploy/), and it starts over when the server restarts.
 * Every limit can be changed in the environment; set one to 0 to switch it off.
 */

const PER_MINUTE = Number(process.env.CHAT_LIMIT_PER_MINUTE ?? 12);
const PER_DAY = Number(process.env.CHAT_LIMIT_PER_DAY ?? 150);
const ALL_PER_DAY = Number(process.env.CHAT_LIMIT_TOTAL_PER_DAY ?? 3000);

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

interface Counts {
  visitors: Map<string, number[]>;
  everyone: number[];
}

const globalCounts = globalThis as typeof globalThis & { __najmaLimits?: Counts };

function counts(): Counts {
  globalCounts.__najmaLimits ??= { visitors: new Map(), everyone: [] };
  return globalCounts.__najmaLimits;
}

/** The visitor's address: the first one the hosting proxy recorded, else the connection's. */
export function visitorOf(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") ?? "local";
}

/**
 * Count one message from this visitor. Returns null when it may go ahead, or how many seconds to
 * wait when a limit is reached (nothing is counted then).
 */
export function allowMessage(visitor: string): number | null {
  const now = Date.now();
  const store = counts();
  const mine = (store.visitors.get(visitor) ?? []).filter((t) => t > now - DAY);
  store.everyone = store.everyone.filter((t) => t > now - DAY);

  const lastMinute = mine.filter((t) => t > now - MINUTE);
  if (PER_MINUTE > 0 && lastMinute.length >= PER_MINUTE) return Math.ceil((lastMinute[0] + MINUTE - now) / 1000);
  if (PER_DAY > 0 && mine.length >= PER_DAY) return Math.ceil((mine[0] + DAY - now) / 1000);
  if (ALL_PER_DAY > 0 && store.everyone.length >= ALL_PER_DAY) return Math.ceil((store.everyone[0] + DAY - now) / 1000);

  mine.push(now);
  store.visitors.set(visitor, mine);
  store.everyone.push(now);

  // Keep memory small: forget visitors with nothing in the last day.
  if (store.visitors.size > 20_000) {
    for (const [key, times] of store.visitors) if (!times.some((t) => t > now - DAY)) store.visitors.delete(key);
  }
  return null;
}

/** The reply when a limit is reached. */
export function tooMany(waitSeconds: number): Response {
  return Response.json(
    { error: "Too many messages. Please wait a little and try again.", retryAfter: waitSeconds },
    { status: 429, headers: { "Retry-After": String(waitSeconds) } },
  );
}
