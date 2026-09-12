import { DISCLOSURE } from "@/lib/config";
export const metadata = {
  title: "Aturan Leaderboard",
  alternates: { canonical: "/rules" },
};
export default function Page() {
  return (
    <div className="container page narrow prose">
      <p className="eyebrow">ATURAN TERBUKA</p>
      <h1>Gunungnya visual. Aturannya jelas.</h1>
      <p>{DISCLOSURE}</p>
      <h2>Spend dan posisi</h2>
      <p>
        Minimum pembayaran pertama Rp10.000. Minimum top-up Rp10.000. Untuk
        melewati target, total baru harus setidaknya Rp10.000 di atas total
        target. Pembayaran berhasil terakumulasi; kamu hanya membayar tambahan.
      </p>
      <h2>Satu kategori utama</h2>
      <p>
        Ada 15 kategori awal. Setiap brand memilih tepat satu. Spend yang sama
        berkontribusi sekaligus ke Overall dan kategori, tanpa pembayaran
        kategori terpisah.
      </p>
      <h2>All-Time dan Today</h2>
      <p>
        All-Time tidak reset. Today menghitung pembayaran berhasil pukul
        00:00:00 sampai sebelum 00:00:00 hari berikutnya di Asia/Jakarta (WIB).
        Riwayat transaksi tidak dihapus.
      </p>
      <h2>Kalau total sama</h2>
      <p>
        Brand yang pertama mencapai total itu berada di atas. Today memakai
        waktu pertama mencapai total saat ini pada hari WIB tersebut. Timestamp
        settlement server menjadi acuan; jika identik, ID brand mengurutkan
        secara deterministik.
      </p>
      <h2>Target merupakan estimasi</h2>
      <p>
        Tidak ada reservasi posisi. Posisi akhir mengikuti seluruh pembayaran
        yang berhasil diproses saat transaksi selesai. Jika biaya target berubah
        sebelum checkout, kamu diminta mengonfirmasi ulang. Kamu tidak otomatis
        ditagih lebih.
      </p>
      <h2>Review dan verifikasi</h2>
      <p>
        Brand aktif setelah pembayaran terverifikasi dan dapat dimoderasi
        setelah publikasi. Verifikasi kepemilikan terpisah dari ranking dan
        tidak dapat dibeli. Email domain perusahaan tidak wajib; UMKM dengan
        Gmail boleh ikut.
      </p>
      <h2>Listing yang dilarang</h2>
      <p>
        Penipuan, impersonasi, bisnis ilegal, malware, perjudian ilegal, layanan
        seksual dewasa, pasar senjata, bisnis kebencian atau ekstremisme,
        phishing, produk berbahaya ilegal, dan listing menyesatkan dilarang.
      </p>
      <h2>Pembayaran, refund, dan suspension</h2>
      <p>
        Ini paid promotional placement, bukan taruhan atau lelang dengan refund
        bagi pihak yang tersalip. Spend berhasil tetap ditambahkan walaupun
        target sudah dilewati brand lain. Tidak ada refund hanya karena posisi
        turun. Sengketa transaksi, kewajiban hukum, dan koreksi memerlukan
        peninjauan pengelola; setiap refund/adjustment dicatat dalam audit.
      </p>
      <p>
        Brand dapat ditangguhkan setelah peninjauan pelanggaran. Brand suspended
        tidak tampil di leaderboard dan tidak dapat membuat checkout baru.
        Pembayaran lama yang tetap terselesaikan tercatat dalam ledger, tanpa
        otomatis mengaktifkan kembali brand.
      </p>
      <h2>Transparansi publik</h2>
      <p>
        Nama brand, website, kategori, total promotional spend, ranking, klik
        website, dan riwayat pendakian ditampilkan publik. Tidak ada pembayaran
        untuk mengurangi spend atau menyerang brand lain.
      </p>
    </div>
  );
}
