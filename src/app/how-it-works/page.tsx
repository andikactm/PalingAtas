import Link from "next/link";
import { DISCLOSURE } from "@/lib/config";
export const metadata = {
  title: "Cara Kerja",
  alternates: { canonical: "/how-it-works" },
};
export default function Page() {
  return (
    <div className="container page narrow prose">
      <p className="eyebrow">CARA KERJA</p>
      <h1>Semua brand mulai dari bawah.</h1>
      <h2>1. Masukkan Brand</h2>
      <p>
        Isi informasi brand, pilih kategori, dan masukkan email kontak. Tanpa
        akun, login, atau OTP sebelum pembayaran.
      </p>
      <h2>2. Pilih Posisi</h2>
      <p>
        Mulai dari Rp10.000 atau tentukan target ranking. UMKM sampai brand
        nasional boleh mendaki.
      </p>
      <h2>3. Bayar & Mendaki</h2>
      <p>
        Brand langsung aktif setelah pembayaran terverifikasi. Semakin besar
        total promotional spend, semakin tinggi posisi. Kalau brand lain
        melewatimu, kamu bisa menambah promotional spend untuk naik kembali.
      </p>
      <h2>Bayar selisihnya, bukan dari nol.</h2>
      <p>
        Totalmu Rp300.000, target #1 Rp500.000. Kamu cukup tambah Rp210.000
        untuk estimasi mengambil #1 dengan total Rp510.000. Minimum top-up dan
        increment target Rp10.000.
      </p>
      <p>
        Posisi akhir mengikuti seluruh pembayaran yang berhasil diproses saat
        transaksi selesai.
      </p>
      <p>{DISCLOSURE}</p>
      <div className="hero-actions">
        <Link href="/submit" className="button">
          Mulai mendaki ↑
        </Link>
        <Link href="/rules" className="text-link">
          Baca semua aturan ↗
        </Link>
      </div>
    </div>
  );
}
