import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { arabic, arabicOnDemand, outfit } from "@/app/fonts";
import type { Dictionary } from "@/content/types";

/**
 * The <html> shell shared by both root layouts. English lives at `/`, Arabic
 * at `/ar`; each is its own root layout so `lang` and `dir` are right in the
 * very first byte, not patched in after hydration.
 */
export function Document({
  t,
  children,
}: {
  t: Dictionary;
  children: ReactNode;
}) {
  // A customer may write Arabic on the English page, so the Arabic face is
  // always within reach; only the Arabic page loads it up front.
  const arabicFont = t.locale === "ar" ? arabic : arabicOnDemand;

  return (
    <html
      lang={t.locale}
      dir={t.dir}
      className={`${outfit.variable} ${arabicFont.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}

export function documentMetadata(t: Dictionary): Metadata {
  const { title, description } = t.meta;

  return {
    title,
    description,
    applicationName: "Najma.ai",
    alternates: {
      canonical: t.locale === "ar" ? "/ar" : "/",
      languages: { en: "/", ar: "/ar", "x-default": "/" },
    },
  };
}

export const documentViewport: Viewport = {
  themeColor: "#04070c",
  colorScheme: "dark",
  // The on-screen keyboard shrinks the page instead of covering the field.
  interactiveWidget: "resizes-content",
};
