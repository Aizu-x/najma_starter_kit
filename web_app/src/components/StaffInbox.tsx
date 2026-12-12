"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { withBase } from "@/lib/paths";

import { PersonIcon, SendIcon, StarMark } from "./icons";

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

const ago = (iso: string) => {
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString();
};

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

const who = (c: { customer: string | null; verified: boolean }) =>
  c.customer ? `Customer ${c.customer}` : "Customer not verified";

function statusLabel(c: { status: Status; staffName: string | null }) {
  if (c.status === "waiting") return "Waiting";
  if (c.status === "active") return c.staffName ? `With ${c.staffName}` : "Active";
  return "Ended";
}

function eventLabel(entry: Entry) {
  if (entry.text === "handed_over") return "Najma handed this chat to customer care";
  if (entry.text === "joined") return `${entry.name ?? "Someone"} joined the chat`;
  if (entry.text === "ended") return `${entry.name ?? "Customer care"} ended the chat · the customer is back with Najma`;
  return entry.text;
}

/**
 * The customer care inbox: chats Najma handed to a person.
 *
 * Each arrives with the context note the agent wrote for the specialist and the conversation so
 * far. Someone on the team takes the chat, answers the customer here, and ends it when done; the
 * customer is then back with Najma. The page asks for news every few seconds.
 */
export function StaffInbox() {
  const [cases, setCases] = useState<Summary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Case | null>(null);
  const [agentUp, setAgentUp] = useState<boolean | null>(null);
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [needKey, setNeedKey] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, setTick] = useState(0);

  const pollingRef = useRef(false);
  const threadRef = useRef<HTMLDivElement>(null);
  const keyRef = useRef("");
  const selectedRef = useRef<string | null>(null);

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
  const open = (id: string) => {
    if (id === selectedRef.current) return;
    selectedRef.current = id;
    setSelectedId(id);
    setSelected(null);
    setDraft("");
    setError(null);
    pollingRef.current = false;
    void refresh();
  };

  /* Keep the newest message in view. */
  const entryCount = selected?.entries.length ?? 0;
  useEffect(() => {
    const thread = threadRef.current;
    if (thread) thread.scrollTop = thread.scrollHeight;
  }, [entryCount, selectedId]);

  const needsYou = cases.filter((c) => c.awaitingReply).length;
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

  return (
    <div className="staff">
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
            <span className={`staff__dot staff__dot--${agentUp === null ? "unknown" : agentUp ? "up" : "down"}`} />
            <span className="staff__agent">
              {agentUp === null ? "Checking Najma" : agentUp ? "Najma online" : "Najma offline"}
            </span>
            <label className="staff__name">
              <span>You</span>
              <input
                className="staff__input"
                value={name}
                onChange={(e) => saveName(e.target.value)}
                placeholder="Your name"
                maxLength={40}
              />
            </label>
          </div>
        </div>
      </header>

      <div className="staff__body">
        <aside className="staff__list" aria-label="Handed-over chats">
          {cases.length === 0 ? (
            <p className="staff__empty">
              No chats yet. When Najma hands a customer to the team, the chat appears here with her notes.
            </p>
          ) : (
            <ul>
              {cases.map((c) => (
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
                      {c.awaitingReply && <span className="staff__new" aria-label="Customer is waiting for an answer" />}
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
              <p>Pick a chat on the left.</p>
              <p className="staff__muted">New chats appear here on their own, waiting ones first.</p>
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
                <div>
                  <h2 className="staff__case-title">
                    {who(selected)}
                    {selected.verified && <span className="staff__badge">Verified by Najma</span>}
                  </h2>
                  <p className="staff__muted">
                    {selected.reference ? `Reference ${selected.reference} · ` : ""}
                    {selected.language === "ar" ? "Arabic" : "English"} · handed over {ago(selected.createdAt)} ·{" "}
                    {statusLabel(selected)}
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
                      End chat · back to Najma
                    </button>
                  )}
                </div>
              </div>

              <div className="staff__scroll" ref={threadRef}>
                <details className="staff__note" open>
                  <summary>What Najma passed on</summary>
                  <pre dir="auto">{selected.note}</pre>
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
                          <span className="msg__role">{clock(entry.at)}</span>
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
                  <div className="field staff__field">
                    <textarea
                      className="field__input staff__textarea"
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={onKeyDown}
                      placeholder={
                        selected.status === "waiting"
                          ? "Reply to the customer (this takes the chat)"
                          : "Reply to the customer"
                      }
                      aria-label="Reply to the customer"
                      dir="auto"
                      rows={2}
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
                    Enter sends, Shift+Enter starts a new line. The customer sees your name.
                  </p>
                </form>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
