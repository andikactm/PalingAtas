export const metadata = {
  title: "Privasi — Draft Review",
  alternates: { canonical: "/privacy" },
};
export default function Page() {
  return (
    <div className="container page narrow prose">
      <p className="eyebrow">KEBIJAKAN PRIVASI</p>
      <h1>Privasi.</h1>
      <p>
        Dokumen ini menjelaskan bagaimana kami mengumpulkan, menggunakan, dan
        melindungi informasi kamu.
      </p>
      <h2>Data yang disimpan</h2>
      <p>
        Email akun dan sesi autentikasi dikelola Supabase Auth. Kami menyimpan
        nama tampilan, data brand, website/domain, logo yang dioptimalkan,
        kategori, email kontak opsional, link sosial opsional, membership brand,
        catatan moderasi, ledger transaksi (nominal, status, order ID, provider
        transaction ID, waktu), audit, ranking, serta antrean notifikasi.
      </p>
      <h2>Data publik</h2>
      <p>
        Profil brand aktif, promotional spend, ranking, kategori, jumlah klik,
        dan aktivitas pendakian tampil publik. Email pemilik dan alasan
        penolakan tidak ditampilkan pada profil publik.
      </p>
      <h2>Klik dan cookie</h2>
      <p>
        Redirect website mencatat brand, waktu, dan origin referrer bila
        tersedia, serta menaikkan agregat klik. Aplikasi tidak menyimpan IP atau
        user-agent dalam click_events. Cookie autentikasi mempertahankan sesi
        login. Tidak ada tracker iklan pihak ketiga yang dipasang oleh aplikasi
        ini.
      </p>
      <h2>Penyedia layanan</h2>
      <p>
        Supabase mengelola database, autentikasi, dan storage. Midtrans
        memproses pembayaran melalui checkout miliknya; aplikasi tidak menyimpan
        nomor kartu. Resend mengirim notifikasi jika diaktifkan. Vercel menjadi
        target hosting dan dapat mempunyai log operasional tersendiri.
      </p>
      <h2>Penyimpanan dan retensi data</h2>
      <p>
        Data transaksi akan disimpan sesuai dengan kebutuhan operasional dan
        kewajiban hukum yang berlaku di Indonesia. Jika kamu ingin mengajukan
        permohonan akses atau penghapusan data (di luar ledger transaksi
        publik), kamu dapat menghubungi pengelola layanan.
      </p>
      <p>
        Kebijakan privasi ini dapat diperbarui dari waktu ke waktu untuk
        menyesuaikan dengan regulasi terbaru.
      </p>
    </div>
  );
}
