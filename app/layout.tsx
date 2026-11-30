import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { transport } from "@/lib/mailer";
import { Logo } from "./ui";
import "./globals.css";

const sans = Geist({ subsets: ["latin"], variable: "--font-geist" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });
const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-serif" });

export const metadata: Metadata = {
  title: "Glowleaf Creator Outreach",
  description: "Upload a campaign roster; every creator is invited, negotiated within budget, and accounted for.",
};

export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const live = transport() === "gmail";
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${serif.variable}`}>
      <body className="min-h-screen bg-paper font-sans text-ink antialiased">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-ink focus:px-3 focus:py-2 focus:text-sm focus:text-white">
          Skip to content
        </a>
        <header className="sticky top-0 z-30 border-b border-line/80 bg-paper/85 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
            <Link href="/" className="flex items-center gap-2.5 rounded-lg" aria-label="Glowleaf Creator Outreach, home">
              <Logo />
              <span className="text-[15px] font-semibold tracking-tight">Glowleaf</span>
              <span className="hidden text-[15px] text-muted sm:inline">Creator Outreach</span>
            </Link>
            <nav aria-label="Main" className="flex items-center gap-1 text-sm">
              <Link href="/#campaigns" className="rounded-lg px-3 py-1.5 text-muted transition-colors hover:bg-black/[0.04] hover:text-ink">Campaigns</Link>
              <Link href="/#how" className="hidden rounded-lg px-3 py-1.5 text-muted transition-colors hover:bg-black/[0.04] hover:text-ink sm:block">How it works</Link>
              <span
                title={live ? "Emails are sent and read through a real Gmail inbox." : "Emails are shown inside the app instead of being sent. Every rule still runs."}
                className={`ml-1 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${live ? "bg-leaf-50 text-leaf-700 ring-leaf-200" : "bg-blush-50 text-blush-600 ring-blush-100"}`}>
                <span aria-hidden className={`live-dot h-1.5 w-1.5 rounded-full ${live ? "bg-leaf-500 text-leaf-500" : "bg-blush-600 text-blush-600"}`} />
                {live ? "Live email" : "Email simulator"}
              </span>
            </nav>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-6xl px-4 pb-24 pt-8 sm:px-6 sm:pt-12">{children}</main>
        <footer className="border-t border-line">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-6 text-xs text-faint sm:px-6">
            <span>The AI reads replies. Plain rules decide every fee.</span>
            <span>Press <kbd className="rounded border border-line-strong bg-card px-1.5 py-0.5 font-mono text-[10px] text-muted">?</kbd> on a campaign for shortcuts</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
