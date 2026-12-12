import "./globals.css";

export const metadata = {
  title: "Najma Bank assistant",
  description: "Chat with the Najma Bank customer service agent.",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f3554",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
