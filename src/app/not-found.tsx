import Link from "next/link";
export default function NotFound() {
  return (
    <div className="container page empty">
      <p className="eyebrow">404 · DI LUAR JALUR</p>
      <h1>Posisi ini belum ditemukan.</h1>
      <Link href="/" className="button">
        Kembali ke Basecamp ↑
      </Link>
    </div>
  );
}
