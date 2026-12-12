import type { ReactNode } from "react";

import {
  Document,
  documentMetadata,
  documentViewport,
} from "@/components/Document";
import { en } from "@/content/en";

import "../globals.css";

export const metadata = documentMetadata(en);
export const viewport = documentViewport;

export default function EnglishLayout({ children }: { children: ReactNode }) {
  return <Document t={en}>{children}</Document>;
}
