import { ClaimForm } from "@/components/claim-form";
export const metadata = {
  title: "Klaim Brand",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export default function Page() {
  return (
    <div className="container page narrow">
      <p className="eyebrow">PENGELOLAAN OPSIONAL</p>
      <h1>Kelola / Klaim Brand</h1>
      <p>
        Pembayaran sudah dapat dilakukan tanpa akun. Untuk mengelola profil,
        gunakan link klaim dari email pembayaran, masuk dengan email kontak yang
        sama, lalu ajukan verifikasi kepemilikan kepada admin.
      </p>
      <ClaimForm />
      <p className="muted">
        Jika email klaim belum tersedia, pengelola dapat membantu verifikasi
        melalui bukti kepemilikan. Pembayaran dan ranking tetap berjalan.
      </p>
    </div>
  );
}
