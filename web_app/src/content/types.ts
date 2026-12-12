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
  retry: string;
  assurance: string;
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
    placeholder: string;
    /** Shown under a message that did not reach the team. */
    error: string;
  };
}
