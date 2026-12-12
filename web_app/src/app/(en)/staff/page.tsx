import type { Metadata } from "next";

import { StaffInbox } from "@/components/StaffInbox";

export const metadata: Metadata = {
  title: "Customer care inbox — Najma",
  description: "Chats that Najma handed to the bank's customer care team.",
  robots: { index: false, follow: false },
};

export default function StaffPage() {
  return <StaffInbox />;
}
