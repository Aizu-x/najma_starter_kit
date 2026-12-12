export type Locale = "en" | "ar";

export type Direction = "ltr" | "rtl";

/** Every word of the interface. The conversation itself is not in here. */
export interface Dictionary {
  locale: Locale;
  dir: Direction;
  meta: { title: string; description: string };
  /** Link to the other language, labelled in that language. */
  switch: { label: string; href: string; lang: Locale; aria: string };
  /** The assistant's name, shown above each of its replies. */
  name: string;
  /** Names the customer's own messages, for screen readers. */
  you: string;
  /** Najma's opening lines. Between them they must say she is an AI. */
  welcome: { title: string; body: string };
  /** Names the conversation, for screen readers. */
  thread: string;
  /** Announced while a reply is on its way. */
  replying: string;
  placeholder: string;
  send: string;
  /** Shown under a message that went unanswered, with the way to resend it. */
  error: string;
  /** Shown instead of the error when the visitor has sent too many messages too quickly. */
  slowDown: string;
  retry: string;
  assurance: string;
  /** Things a customer might ask first, offered under the field before the first message. */
  suggestions: string[];
  /** Start again: the button, and what it asks before clearing a conversation. */
  newChat: { label: string; confirm: string };
  /** The way back down when the customer has scrolled up. */
  latest: string;
  /** Under a reply that opened a request or passed the case on: what happened, and its reference. */
  receipt: { opened: string; passed: string; copy: string; copied: string };
  /** When the assistant hands the chat to a person on the bank's team. */
  team: {
    /** Shown after a team member's name. */
    label: string;
    /** The assistant has passed the chat on; someone will join. */
    handedOver: string;
    /** "{name}" is replaced with the team member's name. */
    joined: string;
    /** The team has ended the chat; the assistant is back. */
    ended: string;
    /** Shown above the thread while nobody has joined yet. */
    waiting: string;
    /** Shown above the thread once someone has; "{name}" is their name. */
    with: string;
    placeholder: string;
    /** Shown under a message that did not reach the team. */
    error: string;
  };
}
