import type { ReactNode } from "react";

import {
  Document,
  documentMetadata,
  documentViewport,
} from "@/components/Document";
import { ar } from "@/content/ar";

import "../globals.css";

export const metadata = documentMetadata(ar);
export const viewport = documentViewport;

export default function ArabicLayout({ children }: { children: ReactNode }) {
  return <Document t={ar}>{children}</Document>;
}
