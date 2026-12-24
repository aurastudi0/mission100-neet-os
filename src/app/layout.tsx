import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mission 100 NEET 2027 — iOS × Nothing OS Calendar",
  description: "Full-stack NEET 2027 schedule & immutable daily physical discipline tracker powered by Next.js, Supabase, and Backblaze B2.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="bg-[#09090B] text-zinc-50 antialiased">{children}</body>
    </html>
  );
}
