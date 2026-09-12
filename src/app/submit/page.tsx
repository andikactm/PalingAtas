import Link from "next/link";
import { categories } from "@/lib/data";
import { SubmissionForm } from "@/components/submission-form";
export const metadata = { title: "Masukkan Brand", robots: { index: false } };
export const dynamic = "force-dynamic";
export default async function Page() {
  return (
    <div className="container page">
      <p className="eyebrow">01 / MASUKKAN BRAND</p>
      <h1>Setiap pendakian punya awal.</h1>
      <p>
        Isi brand → pilih bid → bayar → langsung mulai mendaki. Tanpa akun atau
        OTP.
      </p>
      <SubmissionForm categories={await categories()} />
      <p className="muted">
        Dilarang: penipuan, impersonasi, phishing/malware, perjudian ilegal,
        layanan seksual dewasa, pasar senjata, kebencian/ekstremisme, dan produk
        berbahaya ilegal. <Link href="/rules">Baca aturan lengkap ↗</Link>
      </p>
    </div>
  );
}
