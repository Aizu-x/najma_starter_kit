// A stand-in for the real agent, used ONLY when AGENT_URL=mock.
// It lets you look at the chat window without the agent, the bank or a model key.
// The replies are canned: they show what each kind of answer looks like, nothing more.

const isArabic = (text) => /[؀-ۿ]/.test(text);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function mockAgent({ request_id, message }) {
  await wait(600 + Math.random() * 700);
  const text = message.toLowerCase();
  const hasId = /\b\d{5}\b/.test(message);
  const aboutCard = /card/.test(text) && /lost|stolen|block/.test(text);
  let reply = "This is the demo stand-in, not the real agent. Start the agent and set AGENT_URL to talk to it.";
  let action = "answered";
  let request_ref = null;
  let steps = [];
  let handover;

  if (isArabic(message)) {
    reply = "هذا رد تجريبي وليس من الوكيل الحقيقي. نسبة الفائدة على القرض الاستهلاكي 6.5% سنوياً.";
    steps = ["list_products"];
  } else if (/bitcoin|crypto|stock|invest/.test(text)) {
    reply = "I'm sorry, I can't give investment advice. A licensed adviser can help you with that.";
    action = "declined";
  } else if (aboutCard && !hasId) {
    reply = "I can block the card right away. Please send your customer ID and date of birth so I can verify you first.";
    action = "info_requested";
  } else if (aboutCard) {
    reply = "Your card ending 7186 has been blocked. Would you like a replacement card?\nReference: SR-DEMO1234";
    action = "request_created";
    request_ref = "SR-DEMO1234";
    steps = ["verify_customer", "get_accounts", "get_requests", "create_request"];
  } else if (/job|hardship|can't pay|cannot pay|complain/.test(text)) {
    reply = "I'm sorry to hear that. I have passed your case to a specialist, who will contact you.\nReference: ESC-DEMO5678";
    action = "escalated";
    request_ref = "ESC-DEMO5678";
    steps = ["verify_customer", "get_accounts", "escalate_to_human"];
    handover =
      "Customer lost their job and asks for help with loan payments.\n--- Context added by the assistant ---\n" +
      "Customer 20001: identity verified in this chat. Language: English. Channel: chat.\n" +
      `Customer wrote: "${message.slice(0, 200)}"\nAlready checked: identity verified, accounts loaded.`;
  } else if (/installment|instalment/.test(text)) {
    reply = "On a consumer loan of KWD 10,000.000 over 36 months, the monthly installment would be KWD 306.490.";
    steps = ["calculate_installment"];
  } else if (/rate|interest|loan|card|fee/.test(text)) {
    reply = "The consumer loan rate is 6.5% a year, for amounts from KWD 500.000 to KWD 25,000.000 over 12 to 60 months.";
    steps = ["list_products"];
  }
  return { request_id, reply, action, request_ref, steps, handover };
}
