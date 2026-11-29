import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Glowleaf Creator Outreach",
  description: "Upload a campaign roster; every creator gets invited, negotiated within budget, and accounted for.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-stone-50 text-stone-900 antialiased">
        <header className="border-b border-stone-200 bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
            <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <span className="inline-block h-6 w-6 rounded-full bg-gradient-to-br from-emerald-300 to-emerald-600" />
              Glowleaf <span className="font-normal text-stone-500">Creator Outreach</span>
            </Link>
            <nav className="text-sm text-stone-500">
              <Link href="/" className="hover:text-stone-900">Campaigns</Link>
              <span className="mx-2">·</span>
              <a href="/api/health" className="hover:text-stone-900">Status</a>
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
      </body>
    </html>
  );
}
