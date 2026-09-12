import Link from "next/link";
import { requireAdmin } from "@/lib/supabase";
export const metadata = {
  robots: { index: false, follow: false },
  title: "Operasional Admin",
};
export const dynamic = "force-dynamic";
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireAdmin();
  return (
    <div className="container page">
      <nav className="dashboard-nav">
        <Link href="/admin">Overview</Link>
        <Link href="/admin/brands">Moderasi brand</Link>
        <Link href="/admin/payments">Pembayaran</Link>
        <Link href="/admin/categories">Kategori</Link>
        <Link href="/dashboard">Dashboard pemilik ↗</Link>
      </nav>
      {children}
    </div>
  );
}
