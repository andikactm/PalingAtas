import { ClimbArrival } from "@/components/climb-arrival";
import Link from "next/link";
import { categories, leaderboard, activity } from "@/lib/data";
import { MountainLeaderboard } from "@/components/mountain";
import {
  LeaderboardControls,
  LeaderboardTable,
} from "@/components/leaderboard";
import { ActivityFeed, CategoryList } from "@/components/ui";
import { LiveRefresh } from "@/components/refresh";
import { BrandPosition } from "@/components/brand-position";
import { ownerSelection, PersonalClimb } from "@/components/personal-climb";
import { DISCLOSURE, currency } from "@/lib/config";
export const dynamic = "force-dynamic";
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams;
  const mode = query.mode === "today" ? "today" : "all-time";
  const [cats, result, moves, owner, searchResult] = await Promise.all([
    categories(),
    leaderboard({ mode, category: query.category, limit: 24 }),
    activity(),
    ownerSelection(query.my),
    query.q
      ? leaderboard({ category: query.category, search: query.q, limit: 5 })
      : Promise.resolve(null),
  ]);
  const arrival = query.climbed
    ? searchResult?.brands.find((b) => b.id === query.climbed)
    : null;
  const top = result.brands[0];
  return (
    <>
      <LiveRefresh />
      <section className="hero container">
        <div className="hero-copy">
          <p className="eyebrow">
            <span className="live-dot" /> SEBUAH EKSPERIMEN INTERNET DARI
            INDONESIA
          </p>
          <h1>
            SIAPA YANG
            <br />
            PALING <span>ATAS</span>
            <i>↗</i>
          </h1>
          <p className="hero-description">
            Naikkan brand-mu di leaderboard Indonesia.
            <br />
            Mulai mendaki dari <strong>Rp10.000.</strong>
          </p>
          <div className="hero-actions">
            <Link href="/submit" className="button">
              MULAI MENDAKI ↑
            </Link>
            <Link href="/leaderboard" className="text-link">
              Lihat leaderboard ↗
            </Link>
          </div>
        </div>
        <aside className="summit-card">
          <span className="eyebrow">⚑ CURRENT SUMMIT</span>
          {top ? (
            <>
              <span className="summit-number">
                01<span>↗</span>
              </span>
              <Link href={`/brand/${top.slug}`}>
                <h2>{top.name}</h2>
              </Link>
              <p>{top.category_name}</p>
              <strong>{currency(top.spend)}</strong>
              <small>
                promotional spend · {mode === "today" ? "Today" : "All-Time"}
              </small>
            </>
          ) : (
            <>
              <span className="summit-number">
                01<span>?</span>
              </span>
              <h2>Puncak menunggu.</h2>
              <p>Brand pertama bisa jadi milikmu.</p>
              <Link href="/submit" className="text-link">
                Buka jalur ↑
              </Link>
            </>
          )}
        </aside>
      </section>
      <section id="mountain" className="container expedition">
        <div className="section-heading">
          <div>
            <p className="eyebrow">BUKAN SOAL SIAPA TERBESAR.</p>
            <h2>Soal siapa berani mendaki.</h2>
          </div>
          <span className="meta">
            {mode === "today" ? "00:00–23:59 WIB" : "AKUMULASI SEPANJANG WAKTU"}
          </span>
        </div>
        <LeaderboardControls
          mode={mode}
          categories={cats}
          category={query.category}
          search={query.q}
        />
        {query.q && (
          <p className="search-result">
            Hasil pencarian “{query.q}” · {searchResult?.count || 0} brand.
            Posisi tetap mengikuti ranking{" "}
            {query.category ? "kategori" : "Overall"}.
          </p>
        )}
        <div>
          {searchResult?.brands.map((b) => (
            <BrandPosition
              key={b.id}
              brand={b}
              owned={owner.ids.includes(b.id)}
              category={query.category}
            />
          ))}
        </div>
        {arrival && (
          <ClimbArrival
            name={arrival.name}
            rank={arrival.rank}
            slug={arrival.slug}
          />
        )}
        <MountainLeaderboard
          brands={result.brands}
          category={Boolean(query.category)}
          ownedIds={
            arrival ? [arrival.id] : owner.selected ? [owner.selected] : []
          }
        />
        <PersonalClimb selected={owner.selected} brands={owner.brands} />
        <p className="inline-disclosure">{DISCLOSURE}</p>
      </section>
      <section className="container section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">THE LEADERBOARD</p>
            <h2>Angkanya bicara.</h2>
          </div>
          <Link href="/leaderboard" className="text-link">
            Lihat semua posisi ↗
          </Link>
        </div>
        <LeaderboardTable brands={result.brands.slice(0, 10)} />
      </section>
      <section id="categories" className="container section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">SATU PEMBAYARAN. DUA PENDAKIAN.</p>
            <h2>Temukan puncak kategorimu.</h2>
          </div>
          <p className="muted">
            Spend yang sama masuk Overall
            <br />
            dan satu kategori utama.
          </p>
        </div>
        <CategoryList categories={cats} />
      </section>
      <section className="container section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">RECENT MOVES</p>
            <h2>Gunung ini terus bergerak.</h2>
          </div>
          <Link href="/activity" className="text-link">
            Semua aktivitas ↗
          </Link>
        </div>
        <ActivityFeed items={moves.slice(0, 5)} />
      </section>
      <section className="container section how-section">
        <p className="eyebrow">SEDERHANA. TERBUKA. SEDIKIT KOMPETITIF.</p>
        <h2>Tiga langkah menuju atas.</h2>
        <div className="steps">
          {[
            [
              "01",
              "Masukkan Brand",
              "Isi informasi brand kamu, tanpa akun atau OTP.",
            ],
            [
              "02",
              "Pilih Posisi",
              "Mulai dari Rp10.000 atau tentukan target ranking.",
            ],
            [
              "03",
              "Bayar & Mendaki",
              "Setelah pembayaran terverifikasi, brand langsung masuk leaderboard.",
            ],
          ].map(([n, title, text]) => (
            <div key={n}>
              <span>{n} /</span>
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="container section faq">
        <h2>Sebelum pasang bendera.</h2>
        {[
          [
            "Ini ranking brand terbaik?",
            "Bukan. Ini paid promotional leaderboard. Ranking ditentukan oleh promotional spend, bukan kualitas atau rekomendasi editorial.",
          ],
          [
            "Kalau spend-nya sama?",
            "Brand yang lebih dahulu mencapai total tersebut berada lebih tinggi. Today memakai waktu mencapai total pada hari WIB tersebut. Jika timestamp identik, ID brand menjadi penentu terakhir.",
          ],
          [
            "Harus bayar lagi dari nol?",
            "Tidak. Pembayaran berhasil terakumulasi. Top-up minimum Rp10.000. Satu pembayaran berkontribusi ke Overall dan kategori utama.",
          ],
          [
            "Apakah target posisi dijamin?",
            "Tidak. Posisi akhir mengikuti seluruh pembayaran yang berhasil diproses saat transaksi selesai. Tidak ada reservasi posisi atau refund hanya karena disalip.",
          ],
        ].map(([q, a]) => (
          <details key={q}>
            <summary>
              {q}
              <span>+</span>
            </summary>
            <p>{a}</p>
          </details>
        ))}
      </section>
    </>
  );
}
