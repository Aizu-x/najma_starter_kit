"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { withBase } from "@/lib/paths";

import { BackIcon, CheckIcon, CopyIcon, PersonIcon, SendIcon, StarMark } from "./icons";

/* The same shapes as lib/handover.ts, as the browser receives them. */
type Status = "waiting" | "active" | "ended";

interface Summary {
  id: string;
  reference: string | null;
  status: Status;
  language: "en" | "ar";
  customer: string | null;
  verified: boolean;
  staffName: string | null;
  createdAt: string;
  updatedAt: string;
  preview: string;
  awaitingReply: boolean;
}

interface Entry {
  id: number;
  from: "customer" | "najma" | "staff" | "event";
  text: string;
  at: string;
  name?: string;
}

interface Case extends Omit<Summary, "preview" | "awaitingReply"> {
  note: string;
  entries: Entry[];
}

const POLL_MS = 2500;
const NAME_KEY = "najma-staff-name";
const STAFF_KEY = "najma-staff-key";

/** Openers a team member can drop into the field; "{name}" is their own name. Nothing is sent until they send it. */
const QUICK_REPLIES: Record<"en" | "ar", { label: string; text: string }[]> = {
  en: [
    {
      label: "Introduce yourself",
      text: "Hi, I'm {name} from customer care. I've read your conversation with Najma, so you don't need to repeat anything.",
    },
    { label: "Looking into it", text: "Thanks for waiting. I'm looking into this for you now." },
    { label: "Anything else?", text: "Is there anything else I can help you with today?" },
  ],
  ar: [
    {
      label: "Introduce yourself",
      text: "مرحبًا، معك {name} من خدمة العملاء. اطّلعت على محادثتك مع نجمة، فلا حاجة لإعادة أي شيء.",
    },
    { label: "Looking into it", text: "شكرًا لانتظارك. أراجع طلبك الآن." },
    { label: "Anything else?", text: "هل أستطيع مساعدتك في شيء آخر اليوم؟" },
  ],
};

const minutesSince = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));

const ago = (iso: string) => {
  const minutes = minutesSince(iso);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString();
};

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

const who = (c: { customer: string | null }) => (c.customer ? `Customer ${c.customer}` : "Unverified customer");

function statusLabel(c: { status: Status; staffName: string | null; createdAt: string }) {
  if (c.status === "waiting") {
    const minutes = minutesSince(c.createdAt);
    return minutes < 1 ? "Waiting" : `Waiting ${minutes} min`;
  }
  if (c.status === "active") return c.staffName ? `With ${c.staffName}` : "Active";
  return "Ended";
}

function eventLabel(entry: Entry) {
  if (entry.text === "handed_over") return "Najma handed this chat to customer care";
  if (entry.text === "joined") return `${entry.name ?? "Someone"} joined the chat`;
  if (entry.text === "ended") return `${entry.name ?? "Customer care"} ended the chat · the customer is back with Najma`;
  return entry.text;
}

/** A reply field as tall as its text, up to a limit; then it scrolls. */
function grow(el: HTMLTextAreaElement) {
  el.style.height = "auto";
  el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
}

/* ─── The context note, read into its parts ─── */

interface Brief {
  summary: string;
  wrote: string | null;
  earlier: string[];
  checked: string[];
  eligibility: { what: string; decision: string; reasons: string[] } | null;
  opened: string[];
  other: string[];
}

const DECISIONS: Record<string, { label: string; tone: "good" | "wait" | "stop" }> = {
  approve: { label: "Approved by the rules", tone: "good" },
  refer_to_human: { label: "Needs a credit officer", tone: "wait" },
  decline: { label: "Declined by the rules", tone: "stop" },
};

/**
 * The agent's note is plain text in a known layout: its own summary, a divider, then one fact per
 * line. Reading it into parts lets the inbox show it as a brief. A note in any other layout comes
 * back as null and is shown as written.
 */
function readNote(note: string): Brief | null {
  const parts = note.split(/\n--- Context added by [^\n]*---\n?/);
  if (parts.length < 2) return null;

  const brief: Brief = { summary: parts[0].trim(), wrote: null, earlier: [], checked: [], eligibility: null, opened: [], other: [] };
  const unquote = (text: string) => text.replace(/^"|"$/g, "");

  for (const raw of parts.slice(1).join("\n").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    let m: RegExpMatchArray | null;
    if (/^Customer (\d+: identity verified|NOT verified)/.test(line) || /^Escalation reference:/.test(line)) {
      continue; // already in the chat's heading
    } else if ((m = line.match(/^Customer wrote: "(.*)"$/))) {
      brief.wrote = m[1];
    } else if ((m = line.match(/^Earlier(?: in this chat)?: (.*)$/))) {
      brief.earlier = m[1].split(" | ").map(unquote);
    } else if ((m = line.match(/^Already checked: (.*?)\.?$/))) {
      brief.checked = m[1].split(", ");
    } else if ((m = line.match(/^Eligibility check \((.*?)\): (\w+)\.\s*(.*)$/))) {
      let reasons: string[] = [];
      try {
        const detail = JSON.parse(m[3]) as { reasons?: unknown };
        if (Array.isArray(detail.reasons)) reasons = detail.reasons.map(String);
      } catch {
        if (m[3]) reasons = [m[3]];
      }
      brief.eligibility = { what: m[1].replace(/_/g, " "), decision: m[2], reasons };
    } else if ((m = line.match(/^Opened in this chat: (.*?)\.?$/))) {
      brief.opened = m[1].split(", ");
    } else {
      brief.other.push(line);
    }
  }
  return brief;
}

function BriefBody({ c }: { c: Case }) {
  const brief = readNote(c.note);
  if (!brief) {
    return (
      <pre className="brief__raw" dir="auto">
        {c.note}
      </pre>
    );
  }
  const decision = brief.eligibility ? (DECISIONS[brief.eligibility.decision] ?? null) : null;

  return (
    <div className="brief">
      <p className="brief__summary" dir="auto">
        {brief.summary}
      </p>

      {brief.wrote && (
        <div className="brief__block">
          <h4 className="brief__label">The customer asked</h4>
          <blockquote className="brief__quote" dir="auto">
            {brief.wrote}
          </blockquote>
        </div>
      )}

      {brief.checked.length > 0 && (
        <div className="brief__block">
          <h4 className="brief__label">Najma already</h4>
          <ul className="brief__chips">
            {brief.checked.map((item) => (
              <li key={item} className="brief__chip">
                <CheckIcon />
                {item.charAt(0).toUpperCase() + item.slice(1)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {brief.eligibility && (
        <div className="brief__block">
          <h4 className="brief__label">Eligibility check · {brief.eligibility.what}</h4>
          <p className={`brief__decision brief__decision--${decision?.tone ?? "wait"}`}>
            {decision?.label ?? brief.eligibility.decision}
          </p>
          {brief.eligibility.reasons.map((reason) => (
            <p key={reason} className="brief__line" dir="auto">
              {reason}
            </p>
          ))}
        </div>
      )}

      {brief.opened.length > 0 && (
        <div className="brief__block">
          <h4 className="brief__label">Opened in this chat</h4>
          <ul className="brief__chips">
            {brief.opened.map((item) => (
              <li key={item} className="brief__chip brief__chip--plain">
                {item.replace(/_/g, " ")}
              </li>
            ))}
          </ul>
        </div>
      )}

      {brief.earlier.length > 0 && (
        <div className="brief__block">
          <h4 className="brief__label">Earlier in the chat</h4>
          {brief.earlier.map((text, i) => (
            <p key={i} className="brief__line" dir="auto">
              {text}
            </p>
          ))}
        </div>
      )}

      {brief.other.map((line) => (
        <p key={line} className="brief__line" dir="auto">
          {line}
        </p>
      ))}
    </div>
  );
}

/**
 * The customer care inbox: chats Najma handed to a person.
 *
 * Each arrives with the context note the agent wrote for the specialist, shown as a brief beside
 * the conversation. Someone on the team takes the chat, answers the customer here, and ends it
 * when done; the customer is then back with Najma. The page asks for news every few seconds.
 */
export function StaffInbox() {
  const [cases, setCases] = useState<Summary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Case | null>(null);
  const [tab, setTab] = useState<"open" | "ended">("open");
  const [agentUp, setAgentUp] = useState<boolean | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [needKey, setNeedKey] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [, setTick] = useState(0);

  const pollingRef = useRef(false);
  const threadRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const keyRef = useRef("");
  const selectedRef = useRef<string | null>(null);
  const copyTimer = useRef<number | undefined>(undefined);

  /* The name and key this browser remembered. Read after the first render, so the page the server
     prepared and the one in the browser start out the same. */
  useEffect(() => {
    keyRef.current = sessionStorage.getItem(STAFF_KEY) ?? "";
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setName(localStorage.getItem(NAME_KEY) ?? "");
  }, []);

  const headers = () => ({
    "Content-Type": "application/json",
    ...(keyRef.current ? { "x-staff-key": keyRef.current } : {}),
  });

  const refresh = async () => {
    if (pollingRef.current) return;
    pollingRef.current = true;
    try {
      const list = await fetch(withBase("/api/staff/cases"), { headers: headers(), cache: "no-store" });
      if (list.status === 401) {
        setNeedKey(true);
        return;
      }
      if (!list.ok) return;
      setNeedKey(false);
      const data = (await list.json()) as { cases: Summary[]; agentOnline: boolean };
      setCases(data.cases);
      setAgentUp(data.agentOnline);
      setLoaded(true);

      const id = selectedRef.current;
      if (id) {
        const one = await fetch(withBase(`/api/staff/cases/${id}`), { headers: headers(), cache: "no-store" });
        if (one.ok && selectedRef.current === id) setSelected(((await one.json()) as { case: Case }).case);
      }
      setTick((n) => n + 1);
    } catch {
      // the next tick tries again
    } finally {
      pollingRef.current = false;
    }
  };

  /* Ask the server for news now and every few seconds: the inbox follows chats that change elsewhere. */
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
    const timer = setInterval(refresh, POLL_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Opening a chat loads it at once rather than on the next tick. */
  const open = (id: string | null) => {
    if (id === selectedRef.current) return;
    selectedRef.current = id;
    setSelectedId(id);
    setSelected(null);
    setDraft("");
    setError(null);
    setCopied(false);
    if (id) {
      pollingRef.current = false;
      void refresh();
    }
  };

  /* Keep the newest message in view. */
  const entryCount = selected?.entries.length ?? 0;
  useEffect(() => {
    const thread = threadRef.current;
    if (thread) thread.scrollTop = thread.scrollHeight;
  }, [entryCount, selectedId]);

  const waiting = cases.filter((c) => c.status === "waiting").length;
  const active = cases.filter((c) => c.status === "active").length;
  const ended = cases.length - waiting - active;
  const needsYou = cases.filter((c) => c.awaitingReply).length;
  const shown = cases.filter((c) => (tab === "ended" ? c.status === "ended" : c.status !== "ended"));

  useEffect(() => {
    document.title = `${needsYou ? `(${needsYou}) ` : ""}Customer care inbox — Najma`;
  }, [needsYou]);

  const saveName = (value: string) => {
    setName(value);
    localStorage.setItem(NAME_KEY, value);
  };

  const act = async (body: Record<string, string>) => {
    if (!selectedId) return;
    if (!name.trim()) {
      setError("Enter your name at the top first: the customer sees it.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(withBase(`/api/staff/cases/${selectedId}`), {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ ...body, name: name.trim() }),
      });
      const data = (await response.json()) as { case?: Case; error?: string };
      if (!response.ok || !data.case) throw new Error(data.error || "That did not work.");
      setSelected(data.case);
      if (body.action === "reply") setDraft("");
      pollingRef.current = false;
      void refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  };

  const reply = (event?: FormEvent) => {
    event?.preventDefault();
    const text = draft.trim();
    if (text && !busy) void act({ action: "reply", text });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      reply();
    }
  };

  /* A quick reply goes into the field, with the team member's name in it; they read it, then send. */
  const insertQuick = (text: string) => {
    setDraft(text.replace("{name}", name.trim() || "…"));
    draftRef.current?.focus();
  };

  /* The field is as tall as what is in it, however that got there: typed, or a quick reply. */
  useEffect(() => {
    if (draftRef.current) grow(draftRef.current);
  }, [draft]);

  const copyReference = async (reference: string) => {
    try {
      await navigator.clipboard.writeText(reference);
      setCopied(true);
      window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // No clipboard here: the reference is on the page to select.
    }
  };

  const submitKey = (event: FormEvent) => {
    event.preventDefault();
    keyRef.current = key;
    sessionStorage.setItem(STAFF_KEY, key);
    void refresh();
  };

  if (needKey) {
    return (
      <div className="staff staff--locked">
        <form className="staff__key" onSubmit={submitKey}>
          <span className="mark welcome__mark">
            <StarMark />
          </span>
          <h1 className="welcome__title">Customer care inbox</h1>
          <p className="welcome__body">Enter the staff key to see the chats handed to the team.</p>
          <input
            className="staff__input"
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="Staff key"
            aria-label="Staff key"
            autoFocus
          />
          <button className="staff__button staff__button--primary" type="submit" disabled={!key}>
            Open the inbox
          </button>
        </form>
      </div>
    );
  }

  const quick = selected ? QUICK_REPLIES[selected.language] : [];

  return (
    <div className="staff" data-viewing={selectedId ? "" : undefined}>
      <header className="header">
        <div className="staff__bar">
          <h1 className="logo">
            <span className="mark">
              <StarMark />
            </span>
            <span className="logo__type">NAJMA.AI</span>
            <span className="staff__title">Customer care inbox</span>
          </h1>
          <div className="staff__me">
            <span className="staff__agent">
              <span className={`staff__dot staff__dot--${agentUp === null ? "unknown" : agentUp ? "up" : "down"}`} />
              {agentUp === null ? "Checking Najma" : agentUp ? "Najma online" : "Najma offline"}
            </span>
            <label className="staff__name">
              <span className="mark mark--team">
                <PersonIcon />
              </span>
              <input
                className="staff__input"
                value={name}
                onChange={(e) => saveName(e.target.value)}
                placeholder="Your name"
                aria-label="Your name, as the customer will see it"
                maxLength={40}
              />
            </label>
          </div>
        </div>
      </header>

      <div className="staff__body">
        <aside className="staff__list" aria-label="Handed-over chats">
          <div className="staff__tabs" role="tablist" aria-label="Which chats to show">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "open"}
              className="staff__tab"
              onClick={() => setTab("open")}
            >
              Open
              <span className="staff__count" data-alert={waiting > 0 ? "" : undefined}>
                {waiting + active}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "ended"}
              className="staff__tab"
              onClick={() => setTab("ended")}
            >
              Ended
              <span className="staff__count">{ended}</span>
            </button>
            <span className="staff__tabs-note">
              {waiting > 0 ? `${waiting} waiting` : loaded ? "Nobody waiting" : ""}
            </span>
          </div>

          {shown.length === 0 ? (
            <div className="staff__empty">
              <span className="mark">
                <StarMark />
              </span>
              <p>
                {!loaded
                  ? "Loading chats…"
                  : tab === "open"
                    ? "No open chats. When Najma hands a customer to the team, the chat appears here with her brief."
                    : "No ended chats yet."}
              </p>
            </div>
          ) : (
            <ul>
              {shown.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className="staff__item"
                    data-selected={c.id === selectedId ? "" : undefined}
                    data-status={c.status}
                    onClick={() => open(c.id)}
                  >
                    <span className="staff__item-top">
                      <span className={`staff__pill staff__pill--${c.status}`}>{statusLabel(c)}</span>
                      {c.awaitingReply && (
                        <span className="staff__new">
                          <span className="sr-only">Customer is waiting for an answer</span>
                        </span>
                      )}
                      <span className="staff__time">{ago(c.updatedAt)}</span>
                    </span>
                    <span className="staff__who">
                      {who(c)}
                      {c.reference && <span className="staff__ref">{c.reference}</span>}
                    </span>
                    <span className="staff__preview" dir="auto">
                      {c.preview}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className="staff__case" aria-label="Chat">
          {!selectedId ? (
            <div className="staff__placeholder">
              <span className="mark welcome__mark">
                <StarMark />
              </span>
              <p className="staff__placeholder-title">
                {waiting > 0 ? `${waiting} ${waiting === 1 ? "customer is" : "customers are"} waiting` : "All caught up"}
              </p>
              <p className="staff__muted">
                {waiting > 0
                  ? "Pick a chat to read Najma's brief and reply."
                  : "New chats appear on their own, waiting ones first."}
              </p>
            </div>
          ) : !selected ? (
            <div className="staff__placeholder">
              <span className="thinking" role="status" aria-label="Loading">
                <i />
              </span>
            </div>
          ) : (
            <>
              <div className="staff__case-head">
                <button type="button" className="staff__back" onClick={() => open(null)} aria-label="Back to the list">
                  <BackIcon />
                </button>
                <div className="staff__case-id">
                  <h2 className="staff__case-title">
                    {who(selected)}
                    {selected.verified ? (
                      <span className="staff__badge">
                        <CheckIcon />
                        Verified by Najma
                      </span>
                    ) : (
                      <span className="staff__badge staff__badge--warn">Not verified</span>
                    )}
                    <span className={`staff__pill staff__pill--${selected.status}`}>{statusLabel(selected)}</span>
                  </h2>
                  <p className="staff__muted staff__meta">
                    {selected.reference && (
                      <button
                        type="button"
                        className="staff__copy"
                        onClick={() => void copyReference(selected.reference!)}
                        aria-label={`Copy reference ${selected.reference}`}
                      >
                        {selected.reference}
                        {copied ? <CheckIcon /> : <CopyIcon />}
                      </button>
                    )}
                    <span>{selected.language === "ar" ? "Arabic" : "English"}</span>
                    <span>Handed over {ago(selected.createdAt)}</span>
                  </p>
                </div>
                <div className="staff__actions">
                  {selected.status === "waiting" && (
                    <button
                      type="button"
                      className="staff__button staff__button--primary"
                      disabled={busy}
                      onClick={() => void act({ action: "take" })}
                    >
                      Take this chat
                    </button>
                  )}
                  {selected.status !== "ended" && (
                    <button
                      type="button"
                      className="staff__button"
                      disabled={busy}
                      onClick={() => void act({ action: "end" })}
                    >
                      End chat
                    </button>
                  )}
                </div>
              </div>

              <div className="staff__main">
                <div className="staff__talk">
                  <div className="staff__scroll" ref={threadRef}>
                    {/* On a narrower screen the brief sits above the conversation and folds away. */}
                    <details className="staff__note staff__note--inline" open>
                      <summary>Najma&apos;s brief</summary>
                      <BriefBody c={selected} />
                    </details>

                    <div className="staff__thread" role="log" aria-label="Conversation">
                      {selected.entries.map((entry) =>
                        entry.from === "event" ? (
                          <p key={entry.id} className="chat__event">
                            {eventLabel(entry)} · {clock(entry.at)}
                          </p>
                        ) : (
                          <div key={entry.id} className={`staff__msg staff__msg--${entry.from}`}>
                            <p className="msg__who">
                              {entry.from === "najma" ? (
                                <span className="mark">
                                  <StarMark />
                                </span>
                              ) : entry.from === "staff" ? (
                                <span className="mark mark--team">
                                  <PersonIcon />
                                </span>
                              ) : null}
                              {entry.from === "customer" ? "Customer" : entry.from === "najma" ? "Najma" : entry.name}
                              <time className="msg__time">{clock(entry.at)}</time>
                            </p>
                            <p className="msg__text" dir="auto">
                              {entry.text}
                            </p>
                          </div>
                        ),
                      )}
                    </div>
                  </div>

                  {selected.status === "ended" ? (
                    <p className="staff__closed">This chat has ended. The customer is back with Najma.</p>
                  ) : (
                    <form className="staff__composer" onSubmit={reply}>
                      {error && (
                        <p className="chat__failed" role="alert">
                          {error}
                        </p>
                      )}
                      <div className="staff__quick" aria-label="Quick replies">
                        {quick.map((q) => (
                          <button key={q.label} type="button" className="suggest__chip" onClick={() => insertQuick(q.text)}>
                            {q.label}
                          </button>
                        ))}
                      </div>
                      <div className="field staff__field">
                        <textarea
                          ref={draftRef}
                          className="field__input"
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                          onKeyDown={onKeyDown}
                          placeholder={
                            selected.status === "waiting" ? "Reply to take this chat" : "Reply to the customer"
                          }
                          aria-label="Reply to the customer"
                          dir="auto"
                          rows={1}
                          maxLength={2000}
                        />
                        <button
                          type="submit"
                          className="field__send"
                          aria-label="Send"
                          disabled={busy || draft.trim() === ""}
                        >
                          <SendIcon />
                        </button>
                      </div>
                      <p className="staff__muted staff__hint">
                        Enter sends · Shift+Enter for a new line · the customer sees your name
                      </p>
                    </form>
                  )}
                </div>

                {/* On a wide screen the brief keeps its own column, always in view. */}
                <aside className="staff__side" aria-label="Najma's brief">
                  <h3 className="staff__side-title">
                    <span className="mark">
                      <StarMark />
                    </span>
                    Najma&apos;s brief
                  </h3>
                  <BriefBody c={selected} />
                </aside>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
