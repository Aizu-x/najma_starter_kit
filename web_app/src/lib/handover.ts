/**
 * Chats the agent handed to a person, and what is said in them afterwards.
 *
 * When the agent escalates, the web app opens a case here: the conversation so far, the context
 * note the agent gave the specialist, and the reference. From then on the customer's messages go to
 * the case instead of the agent, and staff answer them from the inbox at /staff.
 *
 * This lives in the web app only. The agent and the bank are not touched: the agent already logged
 * its own escalation with the bank; this is the live chat on top of it.
 *
 * Kept in memory (on globalThis, so every route of the server sees the same cases) and copied to
 * .data/handover.json after each change, so a restart of the web app does not lose them.
 */

import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import type { Locale } from "@/content/types";

export type Speaker = "customer" | "najma" | "staff" | "event";
export type CaseEvent = "handed_over" | "joined" | "ended";
export type Status = "waiting" | "active" | "ended";

export interface Entry {
  id: number;
  from: Speaker;
  /** The words, or for an event its name (handed_over, joined, ended). */
  text: string;
  at: string;
  /** The staff member who wrote it or joined. */
  name?: string;
}

export interface Case {
  id: string;
  conversationId: string;
  reference: string | null;
  status: Status;
  language: Locale;
  /** "10347" when the agent verified the customer, null when it did not. */
  customer: string | null;
  verified: boolean;
  /** What the specialist receives: the agent's context note, or one built here if it sent none. */
  note: string;
  staffName: string | null;
  createdAt: string;
  updatedAt: string;
  entries: Entry[];
}

export interface CaseSummary {
  id: string;
  reference: string | null;
  status: Status;
  language: Locale;
  customer: string | null;
  verified: boolean;
  staffName: string | null;
  createdAt: string;
  updatedAt: string;
  /** The newest thing said, for the list. */
  preview: string;
  /** True when the customer wrote last and nobody on the team has answered yet. */
  awaitingReply: boolean;
}

/* Where the cases are kept. Read and written only at run time, so the build is told not to trace it. */
const FILE = process.env.HANDOVER_FILE || path.join(/*turbopackIgnore: true*/ process.cwd(), ".data", "handover.json");
const KEEP = 300; // cases kept; the oldest ended ones go first

interface Store {
  cases: Map<string, Case>;
}

const globalStore = globalThis as typeof globalThis & { __najmaHandover?: Store };

function store(): Store {
  if (!globalStore.__najmaHandover) {
    const cases = new Map<string, Case>();
    try {
      const saved = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ FILE, "utf8")) as Case[];
      for (const c of saved) cases.set(c.id, c);
    } catch {
      // no file yet, or unreadable: start empty
    }
    globalStore.__najmaHandover = { cases };
  }
  return globalStore.__najmaHandover;
}

function save(): void {
  const { cases } = store();
  if (cases.size > KEEP) {
    const ended = [...cases.values()].filter((c) => c.status === "ended").sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
    for (const c of ended.slice(0, cases.size - KEEP)) cases.delete(c.id);
  }
  try {
    fs.mkdirSync(/*turbopackIgnore: true*/ path.dirname(FILE), { recursive: true });
    fs.writeFileSync(/*turbopackIgnore: true*/ FILE, JSON.stringify([...cases.values()]), "utf8");
  } catch (error) {
    console.error("Could not save handover cases:", error);
  }
}

const now = () => new Date().toISOString();

/** Card, account and IBAN numbers a customer types are kept as their last 4 digits only, never in full. */
const DIGIT = "[0-9\u0660-\u0669]";
const LONG_NUMBER = new RegExp(`(?<![0-9\u0660-\u0669.,])${DIGIT}(?:[ -]?${DIGIT}){8,}(?![0-9\u0660-\u0669])`, "g");
const latin = (d: string) => (d >= "\u0660" && d <= "\u0669" ? String(d.charCodeAt(0) - 0x0660) : d);

export function maskNumbers(text: string): string {
  return text.replace(LONG_NUMBER, (run) => {
    const digits = [...run].filter((ch) => /[0-9\u0660-\u0669]/.test(ch)).map(latin).join("");
    return `****${digits.slice(-4)}`;
  });
}

function add(c: Case, from: Speaker, text: string, name?: string): Entry {
  const safe = from === "event" ? text : maskNumbers(text);
  const entry: Entry = { id: (c.entries.at(-1)?.id ?? 0) + 1, from, text: safe, at: now(), ...(name ? { name } : {}) };
  c.entries.push(entry);
  c.updatedAt = entry.at;
  return entry;
}

/** The newest case of a conversation, open or not. */
export function caseOfConversation(conversationId: string): Case | null {
  let found: Case | null = null;
  for (const c of store().cases.values()) {
    if (c.conversationId === conversationId && (!found || c.createdAt > found.createdAt)) found = c;
  }
  return found;
}

export function openCaseOf(conversationId: string): Case | null {
  const c = caseOfConversation(conversationId);
  return c && c.status !== "ended" ? c : null;
}

export function getCase(id: string): Case | null {
  return store().cases.get(id) ?? null;
}

/** A context note for when the agent sent none (an older agent, or no debug support). */
function fallbackNote(transcript: { from: Speaker; text: string }[], reference: string | null): string {
  const customer = transcript.filter((t) => t.from === "customer").map((t) => t.text);
  const lines = ["The assistant handed this chat to the team.", "--- Context added by the web app ---"];
  if (reference) lines.push(`Escalation reference: ${reference}.`);
  if (customer.length) lines.push(`Customer wrote: "${customer.at(-1)}"`);
  if (customer.length > 1) lines.push("Earlier: " + customer.slice(-4, -1).map((t) => `"${t}"`).join(" | "));
  return lines.join("\n");
}

/** Open a case for a conversation the agent just escalated. */
export function openCase(input: {
  conversationId: string;
  reference: string | null;
  language: Locale;
  note: string | null;
  transcript: { from: "customer" | "najma"; text: string }[];
}): Case {
  const note = maskNumbers(input.note?.trim() || fallbackNote(input.transcript, input.reference));
  const verified = note.match(/Customer (\d+): identity verified/);
  const c: Case = {
    id: randomUUID(),
    conversationId: input.conversationId,
    reference: input.reference,
    status: "waiting",
    language: input.language,
    customer: verified ? verified[1] : null,
    verified: Boolean(verified),
    note,
    staffName: null,
    createdAt: now(),
    updatedAt: now(),
    entries: [],
  };
  for (const t of input.transcript) add(c, t.from, t.text);
  add(c, "event", "handed_over");
  store().cases.set(c.id, c);
  save();
  return c;
}

/** A message from the customer, while the chat is with the team. */
export function customerSays(c: Case, text: string): Entry {
  const entry = add(c, "customer", text);
  save();
  return entry;
}

/** A team member takes the chat (if nobody has yet). */
export function take(c: Case, name: string): void {
  if (c.status === "ended") return;
  if (c.status === "waiting" || c.staffName !== name) {
    c.status = "active";
    c.staffName = name;
    add(c, "event", "joined", name);
    save();
  }
}

/** A team member answers; the first answer also takes the chat. */
export function staffSays(c: Case, name: string, text: string): Entry {
  if (c.status === "waiting" || c.staffName !== name) take(c, name);
  const entry = add(c, "staff", text, name);
  save();
  return entry;
}

/** The team ends the chat; the customer is back with the assistant. */
export function end(c: Case, name: string): void {
  if (c.status === "ended") return;
  c.status = "ended";
  add(c, "event", "ended", name);
  save();
}

export function summaries(): CaseSummary[] {
  const order: Record<Status, number> = { waiting: 0, active: 1, ended: 2 };
  return [...store().cases.values()]
    .map((c) => {
      const said = c.entries.filter((e) => e.from !== "event");
      const last = said.at(-1);
      const lastTeam = c.entries.findLastIndex((e) => e.from === "staff");
      const lastCustomer = c.entries.findLastIndex((e) => e.from === "customer");
      return {
        id: c.id,
        reference: c.reference,
        status: c.status,
        language: c.language,
        customer: c.customer,
        verified: c.verified,
        staffName: c.staffName,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
        preview: last ? last.text.slice(0, 140) : "",
        awaitingReply: c.status !== "ended" && lastCustomer > lastTeam,
      };
    })
    .sort((a, b) => order[a.status] - order[b.status] || b.updatedAt.localeCompare(a.updatedAt));
}
