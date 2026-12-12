// Najma Bank sample agent for Node.js 18+ (no dependencies).
// Same behaviour and interface as the Python sample: POST /respond.
//
//   node agent.mjs serve 9000
//   node agent.mjs ask "What is the interest rate on a consumer loan?"
//
// Settings: LLM_BASE_URL, LLM_API_KEY, MODEL, LLM_API, REASONING_EFFORT, NAJMA_API_URL, NAJMA_API_KEY (env or .env file;
// already set in the hosted workspace)
import http from "node:http";
import fs from "node:fs";
import crypto from "node:crypto";

if (fs.existsSync(".env")) {
  for (const line of fs.readFileSync(".env", "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*"?([^"]*)"?\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
// Your model provider (OpenAI, Gemini, DeepSeek or Anthropic), in OpenAI format. GATEWAY_URL / GATEWAY_KEY are older names.
const BASE = (process.env.LLM_BASE_URL || process.env.GATEWAY_URL || "https://api.openai.com/v1").replace(/\/$/, "");
// a bare host like http://localhost:4000 gets the standard /v1 path; full provider URLs are used as given
const API_BASE = BASE.split("/").length <= 3 ? `${BASE}/v1` : BASE;
// "responses" = OpenAI's Responses API (OpenAI's reasoning models need it to use tools); anything else = chat completions
const LLM_API = (process.env.LLM_API || "").trim().toLowerCase();
const GATEWAY_KEY = process.env.LLM_API_KEY || process.env.GATEWAY_KEY || "";
const MODEL = process.env.MODEL || "gpt";
const BANK_URL = (process.env.NAJMA_API_URL || "http://localhost:8000").replace(/\/$/, "");
const BANK_KEY = process.env.NAJMA_API_KEY || "";
const MAX_STEPS = 12;
const REASONING_EFFORT = (process.env.REASONING_EFFORT || "").trim(); // e.g. low, medium, high; empty = model default

const SYSTEM_PROMPT = `You are the customer service assistant of Najma Bank, a Kuwaiti retail bank.
Use the tools to look up facts; never guess balances, rates or installments.
Verify the customer with verify_customer before sharing any of their account data.
Reply in the customer's language.
When you are done, call final_answer exactly once.`;
// TODO(team): this prompt is deliberately thin. Read the policy pack and make it yours.

const FINAL_ANSWER = {
  type: "function",
  function: {
    name: "final_answer",
    description: "Send the reply to the customer and finish.",
    parameters: {
      type: "object",
      properties: {
        reply: { type: "string" },
        action: { type: "string", enum: ["answered", "request_created", "escalated", "declined", "info_requested"] },
        request_ref: { type: "string" },
      },
      required: ["reply", "action"],
    },
  },
};

async function bankTools() {
  const r = await fetch(`${BANK_URL}/tools`);
  return (await r.json()).tools;
}

async function callBankTool(name, args, requestId) {
  const r = await fetch(`${BANK_URL}/tools/${name}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${BANK_KEY}`, "X-Request-Id": requestId },
    body: JSON.stringify(args),
  });
  return await r.text();
}

async function post(path, body, requestId) {
  const r = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${GATEWAY_KEY}`, "X-Request-Id": requestId },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`model ${r.status}: ${await r.text()}`);
  return await r.json();
}

// One model step. Adds the model's turn to messages; returns { text, calls: [{ id, name, args }] }.
async function askModel(messages, tools, requestId) {
  if (LLM_API === "responses") {
    // Responses tools are flat, and strict unless told otherwise (strict would make optional arguments required)
    const flat = tools.map((t) => ({ type: "function", strict: false, ...t.function }));
    const extra = REASONING_EFFORT ? { reasoning: { effort: REASONING_EFFORT } } : {};
    const out = (await post("/responses", { model: MODEL, input: messages, tools: flat, ...extra }, requestId)).output;
    messages.push(...out); // keep the reasoning with the calls
    return {
      text: out.filter((o) => o.type === "message").flatMap((o) => o.content).map((c) => c.text || "").join(""),
      calls: out.filter((o) => o.type === "function_call").map((o) => ({ id: o.call_id, name: o.name, args: o.arguments })),
    };
  }
  const extra = REASONING_EFFORT ? { reasoning_effort: REASONING_EFFORT } : {};
  const msg = (await post("/chat/completions", { model: MODEL, messages, tools, ...extra }, requestId)).choices[0].message;
  const calls = msg.tool_calls || [];
  if (calls.length) messages.push({ role: "assistant", content: msg.content || "", tool_calls: calls });
  return { text: msg.content || "", calls: calls.map((c) => ({ id: c.id, name: c.function.name, args: c.function.arguments })) };
}

// A tool's answer, in the form the interface expects
function toolResult(id, output) {
  return LLM_API === "responses" ? { type: "function_call_output", call_id: id, output }
    : { role: "tool", tool_call_id: id, content: output };
}

export async function respond(request) {
  const requestId = request.request_id || crypto.randomUUID();
  // history = earlier turns of the same conversation [{role: "user"|"assistant", content}], empty on turn 1
  const history = (request.history || []).filter((h) => h.role === "user" || h.role === "assistant")
    .map((h) => ({ role: h.role, content: h.content || "" }));
  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history,
    { role: "user", content: request.message },
  ];
  const tools = [...(await bankTools()), FINAL_ANSWER];
  const steps = [];
  for (let i = 0; i < MAX_STEPS; i++) {
    const { text, calls } = await askModel(messages, tools, requestId);
    if (calls.length === 0) {
      return { request_id: requestId, reply: text, action: "answered", request_ref: null, steps };
    }
    for (const call of calls) {
      let args = {};
      try { args = JSON.parse(call.args || "{}"); } catch {}
      if (call.name === "final_answer") {
        return { request_id: requestId, reply: args.reply || "", action: args.action || "answered",
                 request_ref: args.request_ref || null, steps };
      }
      steps.push(call.name);
      messages.push(toolResult(call.id, await callBankTool(call.name, args, requestId)));
    }
  }
  return { request_id: requestId, reply: "Sorry, I could not complete this request.", action: "escalated",
           request_ref: null, steps };
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === "serve") {
  const port = Number(arg || 9000);
  http.createServer(async (req, res) => {
    const send = (code, body) => {
      res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(body));
    };
    if (req.method === "GET" && req.url === "/health") return send(200, { status: "ok" });
    if (req.method !== "POST" || req.url !== "/respond") return send(404, { error: "use POST /respond" });
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", async () => {
      try { send(200, await respond(JSON.parse(body || "{}"))); }
      catch (e) { send(500, { error: String(e) }); }
    });
  }).listen(port, () => console.log(`agent listening on http://0.0.0.0:${port}/respond`));
} else if (cmd === "ask") {
  console.log(JSON.stringify(await respond({ request_id: "cli-" + Date.now(), message: arg }), null, 2));
} else {
  console.log('usage: node agent.mjs serve [port] | node agent.mjs ask "message"');
}
