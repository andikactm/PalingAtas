import Link from "next/link";
import { currency } from "@/lib/config";
import type { Brand } from "@/lib/types";
import { BrandLogo } from "./ui";
import type { CSSProperties } from "react";
export const rankAnchorsDesktop = [
  [50, 13],
  [39, 27],
  [62, 27],
  [28, 41],
  [43, 41],
  [59, 41],
  [74, 41],
  [20, 55],
  [35, 55],
  [50, 55],
  [65, 55],
  [80, 55],
  [12, 69],
  [27, 69],
  [42, 69],
  [57, 69],
  [72, 69],
  [87, 69],
  [12, 83],
  [27, 83],
  [42, 83],
  [57, 83],
  [72, 83],
  [87, 83],
];
export const rankAnchorsMobile = [
  [50, 10],
  [29, 27],
  [71, 27],
  [25, 43],
  [75, 43],
  [25, 59],
  [75, 59],
  [25, 75],
  [75, 75],
];
export function MountainLeaderboard({
  brands,
  category = false,
  ownedIds = [],
}: {
  brands: Brand[];
  category?: boolean;
  ownedIds?: string[];
}) {
  return (
    <section
      className="mountain-wrap"
      aria-label="Gunung leaderboard promotional spend"
    >
      <div className="mountain-meta">
        <span>EKSPEDISI PALINGATAS / {category ? "KATEGORI" : "OVERALL"}</span>
        <span>↑ SEMAKIN TINGGI, SEMAKIN TERLIHAT</span>
      </div>
      <div className="mountain">
        <svg
          className="mountain-art"
          viewBox="0 0 1200 760"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <pattern
              id="contour"
              width="32"
              height="32"
              patternUnits="userSpaceOnUse"
            >
              <path d="M0 31H32" stroke="currentColor" strokeWidth=".4" />
            </pattern>
          </defs>
          <path
            className="mountain-back"
            d="M0 730L168 477 242 500 448 246 504 295 600 62 699 288 770 242 983 493 1040 455 1200 730Z"
          />
          <path
            className="mountain-face"
            d="M45 740L273 462 358 505 600 62 803 438 902 383 1160 740Z"
          />
          <path
            className="mountain-shadow"
            d="M600 62L540 370 628 427 567 587 751 740 1160 740 902 383 803 438Z"
          />
          <path
            className="mountain-snow"
            d="M600 62L523 206 564 188 590 220 621 169 650 201Z"
          />
          <path
            d="M45 740L273 462 358 505 600 62 803 438 902 383 1160 740Z"
            fill="url(#contour)"
            opacity=".28"
          />
          <path
            className="climbing-trail"
            d="M150 731C80 653 1050 677 961 587S208 600 260 496 823 472 764 376 404 362 491 264 609 207 600 93"
          />
          <path
            d="M600 65V18M601 18H638L628 29 638 40H601"
            className="summit-flag"
          />
          <path
            className="contour-line"
            d="M85 701Q450 600 1120 701M158 620Q550 530 1050 620M248 516Q605 450 980 516"
          />
        </svg>
        <span className="altitude high">PUNCAK — #1</span>
        <span className="altitude mid">HIGH RIDGE</span>
        <span className="altitude low">TERUS MENDAKI ↑</span>
        {brands.slice(0, 24).map((b, i) => {
          const desktop = rankAnchorsDesktop[i],
            mobile = rankAnchorsMobile[i] || [50, 90];
          return (
            <details
              key={b.id}
              className={`mountain-marker marker-${i + 1} ${ownedIds.includes(b.id) ? "my-brand" : ""}`}
              style={
                {
                  "--x": `${desktop[0]}%`,
                  "--y": `${desktop[1]}%`,
                  "--mx": `${mobile[0]}%`,
                  "--my": `${mobile[1]}%`,
                } as CSSProperties
              }
            >
              <summary
                aria-label={`Rank ${b.rank}, ${b.name}, ${currency(b.spend)} promotional spend`}
              >
                <span className="marker-rank">
                  {i === 0 ? "⚑ " : ""}#{b.rank}
                </span>
                <BrandLogo brand={b} size={i === 0 ? 44 : 32} />
                <span className="marker-name">
                  {b.name}
                  <small>{currency(b.spend)}</small>
                </span>
              </summary>
              <div className="marker-popover">
                <strong>{b.name}</strong>
                <p>
                  #{b.rank} {category ? b.category_name : "Overall"} · #
                  {b.category_rank} kategori
                </p>
                <p>{currency(b.spend)} promotional spend</p>
                <p>{b.total_clicks} klik website</p>
                <Link href={`/brand/${b.slug}`}>Lihat Brand ↗</Link>
                {ownedIds.length > 0 && (
                  <Link
                    href={`/dashboard/brand/${ownedIds[0]}?target=${b.rank}&scope=${category ? "category" : "overall"}`}
                  >
                    Rebut Posisi Ini ↑
                  </Link>
                )}
              </div>
            </details>
          );
        })}
        {!brands.length && (
          <div className="mountain-empty">
            <span>⚑</span>
            <h2>Puncaknya masih kosong.</h2>
            <p>Giliran brand kamu membuka jalur.</p>
            <Link href="/submit" className="button">
              Mulai dari Rp10.000 ↑
            </Link>
          </div>
        )}
      </div>
      <div className="basecamp">
        <div>
          <span className="eyebrow">△ BASECAMP</span>
          <strong>Semua brand mulai dari suatu tempat.</strong>
          <p>Warung kecil, ide besar. Siapa pun bisa mendaki.</p>
        </div>
        <Link href="/submit" className="button button-outline">
          Mulai mendaki · Rp10.000 ↗
        </Link>
      </div>
    </section>
  );
}
