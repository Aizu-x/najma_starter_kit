import type { Dictionary } from "./types";

export const en: Dictionary = {
  locale: "en",
  dir: "ltr",

  meta: {
    title: "Najma — Your bank's AI assistant",
    description:
      "Ask Najma, your bank's AI assistant, about everyday banking in Arabic or English. Najma never asks for your PIN, password or one-time codes.",
  },

  switch: {
    label: "العربية",
    href: "/ar",
    lang: "ar",
    aria: "عرض الصفحة بالعربية",
  },

  name: "Najma",
  you: "You",
  welcome: {
    title: "Hi, I'm Najma.",
    body: "Your bank's AI assistant. How can I help?",
  },
  thread: "Conversation with Najma",
  replying: "Najma is replying",
  placeholder: "Ask Najma",
  send: "Send",
  error: "Najma couldn't answer just now.",
  slowDown: "You're sending messages quickly. Please wait a moment, then try again.",
  retry: "Try again",
  assurance: "Najma never asks for your PIN, password or one-time codes.",
  suggestions: [
    "What's my account balance?",
    "I lost my card",
    "What are your loan rates?",
    "I'd like to speak to someone",
  ],
  newChat: { label: "New chat", confirm: "Clear this chat?" },
  latest: "Latest messages",
  receipt: {
    opened: "Request opened",
    passed: "Passed to customer care",
    copy: "Copy reference",
    copied: "Copied",
  },
  team: {
    label: "Customer care",
    handedOver:
      "Najma has passed your chat to our customer care team, with what you've told her so far. Someone will join you here shortly.",
    joined: "{name} from customer care has joined the chat.",
    ended: "Customer care has ended this chat. Najma is here again if you need anything else.",
    waiting: "Waiting for customer care to join",
    with: "You're chatting with {name} from customer care",
    placeholder: "Message customer care",
    error: "Your message didn't reach customer care.",
  },
};
