import type { Locale } from "@/content/types";

const ARABIC = /[؀-ۿ]/;
const LETTER = /\p{L}/u;

/** "ar" when most of the letters are Arabic, "en" when there are letters and they are not, null without letters. */
export function scriptOf(text: string): Locale | null {
  const letters = Array.from(text).filter((ch) => LETTER.test(ch));
  if (letters.length === 0) return null;
  const arabic = letters.filter((ch) => ARABIC.test(ch)).length;
  return arabic / letters.length >= 0.4 ? "ar" : "en";
}

/**
 * The language to ask the agent to reply in: the one the customer's newest message is written in.
 * A message without letters (a date, an ID) keeps the language of the one before it.
 */
export function customerLanguage(customerTexts: string[], fallback: Locale): Locale {
  for (let i = customerTexts.length - 1; i >= 0; i--) {
    const lang = scriptOf(customerTexts[i]);
    if (lang) return lang;
  }
  return fallback;
}
