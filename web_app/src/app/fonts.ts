import { Outfit } from "next/font/google";
import localFont from "next/font/local";

/* next/font reads these options at build time, so each call spells them out
   in full rather than sharing an object. */

/* Latin: one variable font for everything from the wordmark to body copy. */
export const outfit = Outfit({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-outfit",
});

/* Arabic: IBM Plex Sans Arabic, self-hosted (SIL OFL, licence in ./fonts).

   The faces are limited to the Arabic ranges and carry no catch-all fallback.
   That lets the family sit *first* in the font stack — Arabic letters use it,
   everything else passes straight through to Outfit. Put it after Outfit and
   Outfit's metric-matched Arial fallback would claim the Arabic letters
   first.

   Two copies: the Arabic page preloads it; the English page only needs it
   when a customer writes in Arabic, so there it loads on demand. */
export const arabic = localFont({
  src: [
    { path: "./fonts/ibm-plex-sans-arabic-arabic-400.woff2", weight: "400" },
    { path: "./fonts/ibm-plex-sans-arabic-arabic-500.woff2", weight: "500" },
    { path: "./fonts/ibm-plex-sans-arabic-arabic-600.woff2", weight: "600" },
  ],
  display: "swap",
  variable: "--font-arabic",
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0600-06FF, U+0750-077F, U+0870-088E, U+0890-0891, U+0897-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FE74, U+FE76-FEFC",
    },
  ],
});

export const arabicOnDemand = localFont({
  src: [
    { path: "./fonts/ibm-plex-sans-arabic-arabic-400.woff2", weight: "400" },
    { path: "./fonts/ibm-plex-sans-arabic-arabic-500.woff2", weight: "500" },
    { path: "./fonts/ibm-plex-sans-arabic-arabic-600.woff2", weight: "600" },
  ],
  display: "swap",
  preload: false,
  variable: "--font-arabic",
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0600-06FF, U+0750-077F, U+0870-088E, U+0890-0891, U+0897-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FE74, U+FE76-FEFC",
    },
  ],
});
