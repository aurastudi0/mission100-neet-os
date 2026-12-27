import type { Metadata, Viewport } from "next";
import { Inter, Playfair_Display } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-editorial",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Yakeen 3.0 NEET 2027 · Mission 100 OS v15 — Discipline OS",
  description:
    "Full-stack NEET 2027 schedule, RAPTOR-3 DPP/AI-NTA Engine & immutable daily physical discipline tracker powered by Next.js, Supabase, and Backblaze B2.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Mission 100",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#FAF9F6",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="v15-light"
      className={`${inter.variable} ${playfair.variable}`}
    >
      <body className="bg-[#FAF9F6] text-[#18181B] antialiased selection:bg-[#4A5D23]/20">
        {children}
      </body>
    </html>
  );
}
