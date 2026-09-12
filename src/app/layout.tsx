import type { Metadata } from "next";
import Link from "next/link";
import { Manrope } from "next/font/google";
import { DISCLOSURE, appUrl } from "@/lib/config";
import { demoEnabled } from "@/lib/demo";
import { isMock } from "@/lib/payments/provider";
import "./globals.css";
const font = Manrope({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-manrope",
});
export const metadata: Metadata = {
  metadataBase: new URL(appUrl()),
  title: {
    default: "PalingAtas — Brand Leaderboard Indonesia",
    template: "%s — PalingAtas",
  },
  description:
    "Semua brand mulai dari bawah. Siapa pun bisa mendaki. Paid promotional leaderboard Indonesia, mulai Rp10.000.",
  openGraph: {
    title: "PalingAtas — Siapa yang paling atas?",
    description:
      "Paid promotional leaderboard Indonesia. Mulai mendaki dari Rp10.000.",
    locale: "id_ID",
    type: "website",
  },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" className={font.variable} data-scroll-behavior="smooth">
      <body>
        <a className="skip-link" href="#main">
          Lewati ke konten
        </a>
        {(demoEnabled() || isMock()) && (
          <div className="dev-banner">
            DEVELOPMENT {demoEnabled() ? "· DATA BRAND FIKTIF" : ""}{" "}
            {isMock() ? "· MOCK PAYMENT — BUKAN UANG SUNGGUHAN" : ""}
          </div>
        )}
        <header className="site-header">
          <Link href="/" className="wordmark">
            <span className="brand-mark">▲</span> PALINGATAS
            <span className="wordmark-dot">®</span>
          </Link>
          <nav className="desktop-nav" aria-label="Navigasi utama">
            <Link href="/leaderboard">Leaderboard</Link>
            <Link href="/#categories">Kategori</Link>
            <Link href="/activity">Activity</Link>
            <Link href="/how-it-works">Cara main</Link>
          </nav>
          <div className="nav-actions">
            <Link className="dashboard-link" href="/dashboard">
              Dashboard ↗
            </Link>
            <Link className="button button-small" href="/submit">
              Masukkan Brand ↑
            </Link>
            <details className="mobile-menu">
              <summary aria-label="Buka navigasi">☰</summary>
              <nav>
                <Link href="/leaderboard">Leaderboard</Link>
                <Link href="/#categories">Kategori</Link>
                <Link href="/activity">Activity</Link>
                <Link href="/how-it-works">Cara main</Link>
                <Link href="/dashboard">Dashboard</Link>
              </nav>
            </details>
          </div>
        </header>
        <main id="main">{children}</main>
        <footer className="footer">
          <div className="footer-top">
            <Link className="wordmark" href="/">
              ▲ PALINGATAS
            </Link>
            <p>
              Semua brand mulai dari bawah.
              <br />
              Siapa pun bisa mendaki.
            </p>
          </div>
          <p className="disclosure">{DISCLOSURE}</p>
          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} PalingAtas · Indonesia</span>
            <nav>
              <Link href="/rules">Aturan</Link>
              <Link href="/terms">Syarat</Link>
              <Link href="/privacy">Privasi</Link>
            </nav>
            <span>Paid placement. Open competition. ↑</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
