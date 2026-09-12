import Link from "next/link";
import type { Brand, Category } from "@/lib/types";
import { currency, number } from "@/lib/config";
import { BrandLogo, EmptyState } from "./ui";
export function LeaderboardControls({
  mode,
  base = "/",
  categories,
  category = "",
  search = "",
}: {
  mode: string;
  base?: string;
  categories: Category[];
  category?: string;
  search?: string;
}) {
  return (
    <div className="leaderboard-controls">
      <div className="tabs" aria-label="Periode leaderboard">
        <Link
          className={mode === "all-time" ? "selected" : ""}
          href={`${base}?mode=all-time${category ? `&category=${category}` : ""}`}
        >
          All-Time
        </Link>
        <Link
          className={mode === "today" ? "selected" : ""}
          href={`${base}?mode=today${category ? `&category=${category}` : ""}`}
        >
          Today <span className="live-dot" />
        </Link>
      </div>
      <form action={base} className="filter-form">
        <input type="hidden" name="mode" value={mode} />
        <label className="sr-only" htmlFor="category">
          Kategori
        </label>
        <select id="category" name="category" defaultValue={category}>
          <option value="">Overall · Semua kategori</option>
          {categories.map((c) => (
            <option value={c.id} key={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="brand-search">
          Cari Brand atau domain
        </label>
        <input
          id="brand-search"
          name="q"
          defaultValue={search}
          placeholder="Cari Brand atau domain…"
          maxLength={80}
        />
        <button className="button button-dark" type="submit">
          Cari ↗
        </button>
      </form>
    </div>
  );
}
export function LeaderboardTable({
  brands,
  category = false,
}: {
  brands: Brand[];
  category?: boolean;
}) {
  return brands.length ? (
    <div className="table-wrap">
      <table className="leaderboard-table">
        <thead>
          <tr>
            <th>Posisi</th>
            <th>Brand</th>
            <th className="hide-mobile">Kategori</th>
            <th>Promotional spend</th>
            <th className="hide-mobile">Klik</th>
            <th>
              <span className="sr-only">Lihat detail</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {brands.map((b) => (
            <tr key={b.id}>
              <td>
                <span
                  className={`rank-number ${b.rank === 1 ? "rank-first" : ""}`}
                >
                  #{b.rank}
                </span>
              </td>
              <td>
                <Link className="table-brand" href={`/brand/${b.slug}`}>
                  <BrandLogo brand={b} />
                  <span>
                    <strong>{b.name}</strong>
                    {b.verification_status === "verified" && (
                      <span title="Kepemilikan diverifikasi; tidak memengaruhi ranking">
                        {" "}
                        ✓
                      </span>
                    )}
                    <small>{b.normalized_domain}</small>
                  </span>
                </Link>
              </td>
              <td className="hide-mobile">
                <Link
                  className="category-badge"
                  href={`/category/${b.category_slug}`}
                >
                  {b.category_name}
                </Link>
              </td>
              <td className="spend-cell">{currency(b.spend)}</td>
              <td className="hide-mobile">{number(b.total_clicks)}</td>
              <td>
                <Link
                  className="row-link"
                  aria-label={`Lihat ${b.name}, #${b.rank} ${category ? "kategori" : "Overall"}`}
                  href={`/brand/${b.slug}`}
                >
                  ↗
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <EmptyState title="Belum ada yang mendaki di sini." />
  );
}
