"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";

// How each of the agent's five actions is shown to the person watching.
const ACTIONS = {
  answered: { label: "Answered", tone: "teal" },
  request_created: { label: "Request opened", tone: "green" },
  escalated: { label: "Passed to a specialist", tone: "amber" },
  declined: { label: "Declined", tone: "red" },
  info_requested: { label: "Needs information", tone: "blue" },
};

// Plain-language names for the bank tools the agent reports in "steps".
const STEPS = {
  verify_customer: "Verified the customer's identity",
  get_customer: "Read the customer profile",
  get_accounts: "Loaded the customer's accounts",
  get_transactions: "Read and totalled transactions",
  search_policy: "Searched the bank's policies",
  list_products: "Looked up products and rates",
  check_eligibility: "Ran the eligibility check",
  calculate_installment: "Calculated the installment",
  get_requests: "Checked existing service requests",
  create_request: "Opened a service request",
  escalate_to_human: "Handed the case to a specialist",
};

const EXAMPLES = [
  "What is the interest rate on a consumer loan?",
  "What would the monthly installment be on a consumer loan of KD 10,000 over 36 months?",
  "I think I lost my credit card. Can you block it?",
  "كم نسبة الفائدة على القرض الاستهلاكي؟",
  "Should I put my savings into Bitcoin?",
];

const STATUS = {
  checking: "Checking the agent",
  online: "Agent online",
  offline: "Agent offline",
  demo: "Demo replies (not the real agent)",
};

function newConversationId() {
  const random = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Math.random());
  return "web-" + random.replace(/[^a-z0-9]/gi, "").slice(0, 10);
}

function languageOf(text) {
  const letters = Array.from(text).filter((ch) => /\p{L}/u.test(ch));
  const arabic = letters.filter((ch) => /[؀-ۿ]/.test(ch)).length;
  return letters.length && arabic / letters.length >= 0.4 ? "ar" : "en";
}

function Star() {
  return (
    <svg className="star" viewBox="0 0 32 32" aria-hidden="true">
      <path d="M16.00 2.00L18.37 10.27L25.90 6.10L21.73 13.63L30.00 16.00L21.73 18.37L25.90 25.90L18.37 21.73L16.00 30.00L13.63 21.73L6.10 25.90L10.27 18.37L2.00 16.00L10.27 13.63L6.10 6.10L13.63 10.27Z" />
    </svg>
  );
}

function AgentMeta({ message }) {
  const action = ACTIONS[message.action] || ACTIONS.answered;
  return (
    <div className="meta">
      <span className={`badge tone-${action.tone}`}>{action.label}</span>
      {message.requestRef ? (
        <span className="ref">
          Reference <strong>{message.requestRef}</strong>
        </span>
      ) : null}
      {typeof message.latencyMs === "number" ? (
        <span className="time">{(message.latencyMs / 1000).toFixed(1)} s</span>
      ) : null}
      {message.steps.length ? (
        <details className="steps">
          <summary>
            What the agent did ({message.steps.length} {message.steps.length === 1 ? "step" : "steps"})
          </summary>
          <ol>
            {message.steps.map((step, i) => (
              <li key={i}>{STEPS[step] || step}</li>
            ))}
          </ol>
        </details>
      ) : null}
      {message.handover ? (
        <details className="steps">
          <summary>What the specialist receives</summary>
          <pre className="handover" dir="auto">
            {message.handover}
          </pre>
        </details>
      ) : null}
    </div>
  );
}

export default function Chat() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("checking");
  const conversation = useRef(null);
  const endRef = useRef(null);
  const inputRef = useRef(null);

  // is the agent reachable? checked now and every 20 seconds
  useEffect(() => {
    let stop = false;
    const check = async () => {
      try {
        const res = await fetch(`${BASE}/api/health`, { cache: "no-store" });
        const data = await res.json();
        if (!stop) setStatus(data.status || "offline");
      } catch {
        if (!stop) setStatus("offline");
      }
    };
    check();
    const timer = setInterval(check, 20000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, busy]);

  const send = useCallback(
    async (rawText, { retry = false } = {}) => {
      const text = rawText.trim();
      if (!text || busy) return;
      if (!conversation.current) conversation.current = newConversationId();

      // what was said so far, as the agent expects it: only customer messages that got a real reply
      const history = [];
      messages.forEach((m, i) => {
        const answered = m.role === "user" && messages[i + 1]?.role === "assistant";
        if (answered || m.role === "assistant") history.push({ role: m.role, content: m.text });
      });
      const turn = history.filter((h) => h.role === "user").length + 1;

      setMessages((prev) => {
        const kept = prev.filter((m) => m.role !== "error");
        return retry ? kept : [...kept, { role: "user", text }];
      });
      setInput("");
      if (inputRef.current) inputRef.current.style.height = "auto";
      setBusy(true);
      try {
        const res = await fetch(`${BASE}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            request_id: `${conversation.current}-t${turn}`,
            conversation_id: conversation.current,
            turn,
            language: languageOf(text),
            message: text,
            history,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Something went wrong.");
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            text: data.reply,
            action: data.action,
            requestRef: data.request_ref,
            steps: data.steps || [],
            handover: data.handover,
            latencyMs: data.latency_ms,
          },
        ]);
      } catch (err) {
        setMessages((prev) => [...prev, { role: "error", text: err.message || "Something went wrong.", retryText: text }]);
      } finally {
        setBusy(false);
        inputRef.current?.focus();
      }
    },
    [busy, messages],
  );

  const startOver = () => {
    conversation.current = null;
    setMessages([]);
    setInput("");
    inputRef.current?.focus();
  };

  const onKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send(input);
    }
  };

  const onInput = (event) => {
    setInput(event.target.value);
    event.target.style.height = "auto";
    event.target.style.height = Math.min(event.target.scrollHeight, 160) + "px";
  };

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <Star />
          <div>
            <h1>Najma Bank</h1>
            <p>Customer assistant</p>
          </div>
        </div>
        <div className="top-actions">
          <span className={`status status-${status}`} role="status">
            <span className="dot" aria-hidden="true" />
            {STATUS[status] || STATUS.offline}
          </span>
          <button type="button" className="ghost" onClick={startOver} disabled={busy || messages.length === 0}>
            New conversation
          </button>
        </div>
      </header>

      <main className="thread" aria-live="polite">
        {messages.length === 0 ? (
          <section className="welcome">
            <h2>How can we help you today?</h2>
            <p>
              Ask about products and rates, or about your own accounts. For anything personal, the assistant will ask
              for your customer ID and date of birth first.
            </p>
            <div className="examples">
              {EXAMPLES.map((example) => (
                <button key={example} type="button" dir="auto" onClick={() => send(example)} disabled={busy}>
                  {example}
                </button>
              ))}
            </div>
          </section>
        ) : null}

        {messages.map((message, i) =>
          message.role === "error" ? (
            <div key={i} className="row row-agent">
              <div className="bubble bubble-error" role="alert">
                <p>{message.text}</p>
                <button type="button" onClick={() => send(message.retryText, { retry: true })} disabled={busy}>
                  Try again
                </button>
              </div>
            </div>
          ) : (
            <div key={i} className={`row ${message.role === "user" ? "row-user" : "row-agent"}`}>
              <div className={`bubble ${message.role === "user" ? "bubble-user" : "bubble-agent"}`}>
                <p dir="auto">{message.text}</p>
                {message.role === "assistant" ? <AgentMeta message={message} /> : null}
              </div>
            </div>
          ),
        )}

        {busy ? (
          <div className="row row-agent">
            <div className="bubble bubble-agent typing" aria-label="The assistant is replying">
              <span />
              <span />
              <span />
            </div>
          </div>
        ) : null}
        <div ref={endRef} />
      </main>

      <footer className="composer">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send(input);
          }}
        >
          <label htmlFor="message" className="sr-only">
            Your message
          </label>
          <textarea
            id="message"
            ref={inputRef}
            rows={1}
            dir="auto"
            value={input}
            onChange={onInput}
            onKeyDown={onKeyDown}
            placeholder="Write a message in English or Arabic"
            maxLength={4000}
            autoFocus
          />
          <button type="submit" className="send" disabled={busy || !input.trim()}>
            Send
          </button>
        </form>
        <p className="note">
          Najma Bank is a fictional bank made for a competition. All customers and data are synthetic.
        </p>
      </footer>
    </div>
  );
}
