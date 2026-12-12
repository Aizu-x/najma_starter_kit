/**
 * Who may use the staff inbox.
 *
 * In the hosted Jupyter workspace the app is already behind the team's JupyterHub sign-in. Anywhere
 * else, set STAFF_KEY and the inbox asks for it; without STAFF_KEY the inbox is open to anyone who
 * can reach the app.
 */

import { timingSafeEqual } from "node:crypto";

export function staffAllowed(request: Request): boolean {
  const key = process.env.STAFF_KEY;
  if (!key) return true;
  const given = request.headers.get("x-staff-key") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const notAllowed = () => Response.json({ error: "Staff key needed." }, { status: 401 });

/** A staff member's display name, as typed in the inbox. */
export function staffName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.replace(/\s+/g, " ").trim().slice(0, 40);
  return name || null;
}
