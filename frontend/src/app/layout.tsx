import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VeriScholar — Citation-Verified Study Copilot",
  description:
    "100% local-first, citation-verified study and research copilot powered by Ollama.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#FAF8F5] text-[#18181B] antialiased selection:bg-amber-200/70 selection:text-zinc-900">
        {children}
      </body>
    </html>
  );
}
