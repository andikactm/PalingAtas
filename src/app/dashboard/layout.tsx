import Link from "next/link";
import { requireUser } from "@/lib/supabase";
import { signOut } from "@/app/auth/actions";
export const metadata = { robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireUser();
  return (
    <div className="container page">
      <nav className="dashboard-nav">
        <Link href="/dashboard">Brand saya</Link>
        <Link href="/dashboard/payments">Riwayat pembayaran</Link>
        <Link href="/submit">+ Tambah brand</Link>
        <Link href="/settings">Pengaturan</Link>
        <form action={signOut}>
          <button type="submit">Keluar ↗</button>
        </form>
      </nav>
      {children}
    </div>
  );
}
