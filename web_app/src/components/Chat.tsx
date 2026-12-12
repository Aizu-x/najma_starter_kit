"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";

import type { Dictionary, Locale } from "@/content/types";
import { withBase } from "@/lib/paths";

import {
  ArrowDownIcon,
  CheckIcon,
  CopyIcon,
  GlobeIcon,
  LockIcon,
  PersonIcon,
  PlusIcon,
  SendIcon,
  StarMark,
} from "./icons";

type Speaker = "customer" | "najma" | "staff" | "event";

interface Message {
  from: Speaker;
  /** The words; for an event, its name (handed_over, joined, ended). */
  content: string;
  /** When it was said, on this device's clock. */
  at: number;
  /** The team member, for their messages and for "joined". */
  name?: string;
  /** A customer message that went to the assistant (not to the team). */
  toAssistant?: boolean;
  /** For a reply that opened a request or passed the case on: which, and its reference. */
  receipt?: { kind: "opened" | "passed"; reference: string };
}

/** Who the customer is talking to: the assistant, or the bank's team (waiting for someone, or with them). */
type Mode = "assistant" | "waiting" | "team";

/** How often the page asks whether the team has written, while the chat is with them. */
const POLL_MS = 2500;
/** How close to the foot of the thread still counts as reading the newest message, in pixels. */
const NEAR_FOOT = 96;
/** The field grows with what is typed, up to this height in pixels. */
const FIELD_MAX = 144;

const LETTER = /[A-Za-z؀-ۿ]/;
const ARABIC_LETTER = /[؀-ۿ]/;

/**
 * The language a message is written in, taken from its first letter, so an
 * Arabic message on the English page (or the reverse) still reads the right
 * way and takes its own script's type settings. Null if it has no letters.
 */
function languageOf(text: string): Locale | null {
  const first = text.match(LETTER)?.[0];
  if (!first) return null;
  return ARABIC_LETTER.test(first) ? "ar" : "en";
}

/**
 * The language the conversation is in: the one the customer last wrote in,
 * which is not always the page's. The thread is laid out in it, so an Arabic
 * conversation runs right to left even on the English page.
 */
function conversationLanguage(messages: Message[], fallback: Locale): Locale {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].from !== "customer") continue;
    const lang = languageOf(messages[i].content);
    if (lang) return lang;
  }
  return fallback;
}

/** The turns the assistant has been part of, in the form it expects. */
function assistantTurns(messages: Message[]) {
  return messages
    .filter((m) => (m.from === "customer" && m.toAssistant) || m.from === "najma")
    .map((m) => ({ role: m.from === "customer" ? "user" : "assistant", content: m.content }));
}

function newConversationId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** The moment a message is said. Only ever called when one arrives or is sent, never while drawing the page. */
const stamp = () => Date.now();

/** The time of day, in the page's language, with the digits the bank's replies use. */
function clock(at: number, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-u-nu-latn" : "en", {
    hour: "numeric",
    minute: "2-digit",
  }).format(at);
}

/**
 * The conversation with Najma.
 *
 * Before the first message the page is a short welcome with the field under
 * it and a few things to ask; from then on it is the thread with the field at
 * the foot. Najma's replies are named, plain text; only the customer's own
 * words sit in a box.
 *
 * Najma's replies come from the Najma Bank agent (see app/api/chat). When she
 * hands the chat to a person, a bar above the thread says who has it, the
 * customer's messages go to the bank's team, and the team's replies appear
 * here until they end the chat. Leaving the page ends the conversation on
 * this side.
 */
export function Chat({ t }: { t: Dictionary }) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const conversationRef = useRef<string | null>(null);
  /** The newest entry of the team's chat this page has seen. */
  const seenRef = useRef(0);
  const pollingRef = useRef(false);
  /** Whether the customer is reading the foot of the thread (so new messages may scroll it). */
  const atFootRef = useRef(true);
  const timersRef = useRef<{ copy?: number; reset?: number }>({});

  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState<"assistant" | "team" | null>(null);
  const [throttled, setThrottled] = useState(false);
  const [mode, setMode] = useState<Mode>("assistant");
  const [staffName, setStaffName] = useState<string | null>(null);
  const [atFoot, setAtFoot] = useState(true);
  const [copied, setCopied] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const conversationId = () => (conversationRef.current ??= newConversationId());

  /* Keep the newest message in view, unless the customer has scrolled up to read. */
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (scroller && atFootRef.current) scroller.scrollTop = scroller.scrollHeight;
  }, [messages.length, pending, failed, mode]);

  const onScroll = () => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const near = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < NEAR_FOOT;
    atFootRef.current = near;
    setAtFoot(near);
  };

  const toFoot = () => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    atFootRef.current = true;
    setAtFoot(true);
    scroller.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" });
  };

  /** A message to the team, while they have the chat. */
  const toTeam = async (history: Message[], text: string): Promise<void> => {
    setMessages(history);
    setFailed(null);
    setPending(true);
    try {
      const response = await fetch(withBase(`/api/conversation/${conversationId()}`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (response.status === 409) {
        // The team ended the chat just now: this message goes to the assistant instead.
        setMode("assistant");
        const last = history[history.length - 1];
        await toAssistant([...history.slice(0, -1), { ...last, toAssistant: true }]);
        return;
      }
      setThrottled(response.status === 429);
      if (!response.ok) throw new Error(`Team message failed (${response.status})`);
    } catch {
      setFailed("team");
    } finally {
      setPending(false);
    }
  };

  /** Ask the assistant to reply to a conversation that ends on the customer. */
  const toAssistant = async (history: Message[]): Promise<void> => {
    setMessages(history);
    setFailed(null);
    setPending(true);

    try {
      const response = await fetch(withBase("/api/chat"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: conversationId(),
          locale: t.locale,
          messages: assistantTurns(history),
        }),
      });

      if (response.status === 409) {
        // The chat is with the team already: the message goes to them.
        const { handover } = (await response.json()) as { handover?: { status: string } };
        setMode(handover?.status === "active" ? "team" : "waiting");
        const last = history[history.length - 1];
        setPending(false);
        await toTeam([...history.slice(0, -1), { ...last, toAssistant: false }], last.content);
        return;
      }
      setThrottled(response.status === 429);
      if (!response.ok) throw new Error(`Chat request failed (${response.status})`);

      const { reply, action, reference, handover } = (await response.json()) as {
        reply: string;
        action?: string;
        reference?: string | null;
        handover: { status: string; last: number } | null;
      };
      const receipt =
        reference && action === "request_created"
          ? { kind: "opened" as const, reference }
          : reference && action === "escalated"
            ? { kind: "passed" as const, reference }
            : undefined;
      const next: Message[] = [...history, { from: "najma", content: reply, at: stamp(), receipt }];
      if (handover) {
        next.push({ from: "event", content: "handed_over", at: stamp() });
        seenRef.current = handover.last;
        setStaffName(null);
        setMode(handover.status === "active" ? "team" : "waiting");
      }
      setMessages(next);
    } catch {
      // The message stays in the thread, marked as unanswered.
      setFailed("assistant");
    } finally {
      setPending(false);
    }
  };

  /* While the team has the chat, look for their replies. */
  useEffect(() => {
    if (mode === "assistant") return;

    const poll = async () => {
      if (pollingRef.current || !conversationRef.current) return;
      pollingRef.current = true;
      try {
        const response = await fetch(
          withBase(`/api/conversation/${conversationRef.current}?after=${seenRef.current}`),
          { cache: "no-store" },
        );
        if (!response.ok) return;
        const data = (await response.json()) as {
          status: "waiting" | "active" | "ended" | "none";
          staffName?: string | null;
          entries: { id: number; from: Speaker; text: string; name?: string }[];
          last: number;
        };
        const fresh: Message[] = [];
        for (const entry of data.entries) {
          if (entry.from === "staff") {
            fresh.push({ from: "staff", content: entry.text, name: entry.name, at: stamp() });
          } else if (entry.text === "joined" || entry.text === "ended") {
            fresh.push({ from: "event", content: entry.text, name: entry.name, at: stamp() });
          }
        }
        seenRef.current = Math.max(seenRef.current, data.last);
        if (fresh.length) setMessages((current) => [...current, ...fresh]);
        if (data.staffName) setStaffName(data.staffName);
        if (data.status === "active") setMode("team");
        else if (data.status === "ended" || data.status === "none") setMode("assistant");
      } catch {
        // try again on the next tick
      } finally {
        pollingRef.current = false;
      }
    };

    void poll();
    const timer = setInterval(poll, POLL_MS);
    return () => clearInterval(timer);
  }, [mode]);

  /** Send what the customer wrote (or picked) to whoever has the chat. */
  const say = (raw: string) => {
    const text = raw.trim();
    if (!text || pending) return;

    setDraft("");
    if (inputRef.current) inputRef.current.style.height = "";
    // Their own message always brings them back to the foot of the thread.
    atFootRef.current = true;
    setAtFoot(true);

    const message: Message = { from: "customer", content: text, at: stamp(), toAssistant: mode === "assistant" };
    if (mode === "assistant") void toAssistant([...messages, message]);
    else void toTeam([...messages, message], text);
  };

  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Pressing the send key takes focus with it; the field takes it back.
    inputRef.current?.focus();
    say(draft);
  };

  /* Enter sends; Shift+Enter starts a new line. Not while an input method is still composing. */
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      say(draft);
    }
  };

  /* The field grows with what is typed. */
  const onDraft = (event: ChangeEvent<HTMLTextAreaElement>) => {
    setDraft(event.target.value);
    event.target.style.height = "auto";
    event.target.style.height = `${Math.min(event.target.scrollHeight, FIELD_MAX)}px`;
  };

  const retry = () => {
    if (pending) return;
    if (failed === "team") {
      const last = [...messages].reverse().find((m) => m.from === "customer");
      if (last) void toTeam(messages, last.content);
    } else {
      void toAssistant(messages);
    }
  };

  const copy = async (reference: string) => {
    try {
      await navigator.clipboard.writeText(reference);
      setCopied(reference);
      window.clearTimeout(timersRef.current.copy);
      timersRef.current.copy = window.setTimeout(() => setCopied(null), 1600);
    } catch {
      // No clipboard here: the reference is still on the page to select.
    }
  };

  /* Starting again asks once first, on the button itself; the question goes away if it is left alone. */
  const startOver = () => {
    window.clearTimeout(timersRef.current.reset);
    if (!confirmReset) {
      setConfirmReset(true);
      timersRef.current.reset = window.setTimeout(() => setConfirmReset(false), 4000);
      return;
    }
    setConfirmReset(false);
    conversationRef.current = null;
    seenRef.current = 0;
    atFootRef.current = true;
    setMessages([]);
    setDraft("");
    setFailed(null);
    setPending(false);
    setMode("assistant");
    setStaffName(null);
    setAtFoot(true);
    if (inputRef.current) inputRef.current.style.height = "";
    inputRef.current?.focus();
  };

  const talking = messages.length > 0;
  const withTeam = mode !== "assistant";
  const spoken = conversationLanguage(messages, t.locale);
  // The field follows what is being typed; empty, it follows its placeholder.
  const typing = languageOf(draft) ?? t.locale;
  const placeholder = withTeam ? t.team.placeholder : t.placeholder;

  const who = (at: number) => (
    <p className="msg__who" lang={t.locale}>
      <span className="mark">
        <StarMark />
      </span>
      {t.name}
      <time className="msg__time">{clock(at, t.locale)}</time>
    </p>
  );

  const eventText = (message: Message) =>
    message.content === "handed_over"
      ? t.team.handedOver
      : message.content === "joined"
        ? t.team.joined.replace("{name}", message.name ?? "")
        : t.team.ended;

  return (
    <div className="app" data-talking={talking ? "" : undefined}>
      <header className="header">
        <div className="wrap header__inner">
          <h1 className="logo">
            <span className="mark">
              <StarMark />
            </span>
            <span className="logo__type" lang="en">
              NAJMA.AI
            </span>
          </h1>

          <div className="header__actions">
            {talking && (
              <button
                type="button"
                className="lang lang--button"
                data-confirm={confirmReset ? "" : undefined}
                onClick={startOver}
                lang={t.locale}
              >
                <PlusIcon />
                <span className="lang__label">{confirmReset ? t.newChat.confirm : t.newChat.label}</span>
              </button>
            )}
            <Link
              className="lang"
              href={t.switch.href}
              hrefLang={t.switch.lang}
              lang={t.switch.lang}
              aria-label={t.switch.aria}
            >
              <GlobeIcon />
              {t.switch.label}
            </Link>
          </div>
        </div>
      </header>

      <main className="stage">
        {/* Before the first message: who she is, and the field. */}
        <div className="welcome">
          <span className="mark welcome__mark">
            <StarMark />
          </span>
          <h2 className="welcome__title">{t.welcome.title}</h2>
          <p className="welcome__body">{t.welcome.body}</p>
        </div>

        {/* While a person has the chat, say so, and who. */}
        {withTeam && (
          <div className="teambar" role="status" lang={t.locale} dir={t.dir}>
            <div className="wrap wrap--column teambar__inner">
              <span className="mark mark--team">
                <PersonIcon />
              </span>
              <span className="teambar__text">
                {mode === "team" && staffName ? t.team.with.replace("{name}", staffName) : t.team.waiting}
              </span>
              {mode === "waiting" && (
                <span className="teambar__wait" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              )}
            </div>
          </div>
        )}

        <div className="chat" ref={scrollerRef} onScroll={onScroll}>
          <div className="wrap wrap--column">
            <div
              className="chat__thread"
              role="log"
              aria-label={t.thread}
              dir={spoken === "ar" ? "rtl" : "ltr"}
            >
              {messages.map((message, i) => {
                if (message.from === "event") {
                  return (
                    <p key={i} className="chat__event" lang={t.locale} dir={t.dir}>
                      {eventText(message)}
                    </p>
                  );
                }

                const lang = languageOf(message.content) ?? spoken;
                const text = (
                  <p
                    className="msg__text"
                    lang={lang}
                    dir={lang === "ar" ? "rtl" : "ltr"}
                  >
                    {message.content}
                  </p>
                );

                if (message.from === "customer") {
                  return (
                    <div key={i} className="turn turn--customer">
                      <div className="msg msg--customer">
                        <span className="sr-only">{t.you}</span>
                        {text}
                      </div>
                      <time className="msg__time" lang={t.locale}>
                        {clock(message.at, t.locale)}
                      </time>
                    </div>
                  );
                }
                if (message.from === "staff") {
                  return (
                    <div key={i} className="msg msg--najma msg--team">
                      <p className="msg__who" lang={t.locale}>
                        <span className="mark mark--team">
                          <PersonIcon />
                        </span>
                        <span dir="auto">{message.name}</span>
                        <span className="msg__role">{t.team.label}</span>
                        <time className="msg__time">{clock(message.at, t.locale)}</time>
                      </p>
                      {text}
                    </div>
                  );
                }
                return (
                  <div key={i} className="msg msg--najma">
                    {who(message.at)}
                    {text}
                    {message.receipt && (
                      <p className="receipt" lang={t.locale} dir={t.dir}>
                        <span className="receipt__state">
                          <CheckIcon />
                          {message.receipt.kind === "opened" ? t.receipt.opened : t.receipt.passed}
                        </span>
                        <button
                          type="button"
                          className="receipt__ref"
                          onClick={() => void copy(message.receipt!.reference)}
                          aria-label={`${t.receipt.copy}: ${message.receipt.reference}`}
                        >
                          <span dir="ltr">{message.receipt.reference}</span>
                          {copied === message.receipt.reference ? <CheckIcon /> : <CopyIcon />}
                        </button>
                        <span className="receipt__copied" role="status">
                          {copied === message.receipt.reference ? t.receipt.copied : ""}
                        </span>
                      </p>
                    )}
                  </div>
                );
              })}

              {pending && !withTeam && (
                <div className="msg msg--najma">
                  <p className="msg__who" lang={t.locale}>
                    <span className="mark">
                      <StarMark />
                    </span>
                    {t.name}
                  </p>
                  <span className="thinking" role="status" aria-label={t.replying}>
                    <i />
                  </span>
                </div>
              )}

              {failed && (
                <p className="chat__failed" role="alert" lang={t.locale}>
                  {throttled ? t.slowDown : failed === "team" ? t.team.error : t.error}
                  <button type="button" className="chat__retry" onClick={retry}>
                    {t.retry}
                  </button>
                </p>
              )}
            </div>
          </div>
        </div>

        <form className="composer" onSubmit={send}>
          {/* Scrolled up to read: one press returns to the newest message. */}
          {talking && !atFoot && (
            <button type="button" className="jump" onClick={toFoot} lang={t.locale}>
              <ArrowDownIcon />
              {t.latest}
            </button>
          )}

          <div className="wrap wrap--column composer__inner">
            <div className="field" data-team={withTeam ? "" : undefined}>
              <textarea
                ref={inputRef}
                className="field__input"
                name="message"
                rows={1}
                value={draft}
                onChange={onDraft}
                onKeyDown={onKeyDown}
                placeholder={placeholder}
                aria-label={placeholder}
                dir={typing === "ar" ? "rtl" : "ltr"}
                autoComplete="off"
                enterKeyHint="send"
                maxLength={2000}
              />
              <button
                type="submit"
                className="field__send"
                aria-label={t.send}
                disabled={pending || draft.trim() === ""}
              >
                <SendIcon />
              </button>
            </div>

            {/* Before the first message: a few things to ask, one press each. */}
            {!talking && (
              <ul className="suggest" aria-label={t.placeholder}>
                {t.suggestions.map((suggestion) => (
                  <li key={suggestion}>
                    <button type="button" className="suggest__chip" onClick={() => say(suggestion)}>
                      {suggestion}
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <p className="composer__assurance">
              <LockIcon />
              {t.assurance}
            </p>
          </div>
        </form>
      </main>
    </div>
  );
}
