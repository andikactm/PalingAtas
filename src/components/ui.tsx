import Link from "next/link";
import Image from "next/image";
import { currency } from "@/lib/config";
import type { Brand, Activity, Category } from "@/lib/types";
export function BrandLogo({
  brand,
  size = 40,
}: {
  brand: Pick<Brand, "name" | "logo_path">;
  size?: number;
}) {
  return brand.logo_path ? (
    <Image
      className="brand-logo"
      src={`/api/logo?path=${encodeURIComponent(brand.logo_path)}`}
      alt=""
      width={size}
      height={size}
    />
  ) : (
    <span
      className="brand-logo initials"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {brand.name
        .split(" ")
        .map((n) => n[0])
        .slice(0, 2)
        .join("")}
    </span>
  );
}
export function EmptyState({
  title = "Belum ada yang mendaki.",
  description = "Semua brand mulai dari suatu tempat.",
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className="empty">
      <span className="empty-peak">↗</span>
      <h3>{title}</h3>
      <p>{description}</p>
      <Link className="button" href="/submit">
        Jadi yang pertama — mulai Rp10.000
      </Link>
    </div>
  );
}
export function CategoryList({ categories }: { categories: Category[] }) {
  return (
    <div className="category-grid">
      {categories.map((c, i) => (
        <Link className="category-card" key={c.id} href={`/category/${c.slug}`}>
          <span className="category-symbol">
            {
              [
                "✳",
                "⌘",
                "▧",
                "◒",
                "✂",
                "◈",
                "✚",
                "▷",
                "▤",
                "↗",
                "✿",
                "▣",
                "⌂",
                "⌖",
                "△",
              ][i % 15]
            }
          </span>
          <strong>{c.name}</strong>
          <span aria-hidden="true">↗</span>
        </Link>
      ))}
    </div>
  );
}
export function ActivityFeed({ items }: { items: Activity[] }) {
  return items.length ? (
    <div className="activity-feed">
      {items.map((a) => (
        <article className="activity-row" key={a.id}>
          <span className="move-arrow">↗</span>
          <div>
            <Link href={`/brand/${a.brand_slug}`}>
              <strong>{a.brand_name}</strong>
            </Link>
            <p>
              {a.type === "brand_verified"
                ? "kepemilikan brand diverifikasi"
                : a.type === "brand_joined"
                  ? "baru mulai mendaki"
                  : a.type === "overall_leader_changed"
                    ? "mengambil puncak Overall"
                    : a.type === "category_leader_changed"
                      ? "mengambil #1 kategori"
                      : a.old_rank && a.new_rank && a.new_rank < a.old_rank
                        ? `naik dari #${a.old_rank} → #${a.new_rank}`
                        : "menambah promotional spend"}
            </p>
          </div>
          <div className="activity-amount">
            +{currency(a.amount)}
            <small>
              {new Intl.DateTimeFormat("id-ID", {
                timeZone: "Asia/Jakarta",
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              }).format(new Date(a.created_at))}{" "}
              WIB
            </small>
          </div>
        </article>
      ))}
    </div>
  ) : (
    <div className="empty compact">
      <h3>Pendakian belum dimulai.</h3>
      <p>Aktivitas muncul setelah pembayaran berhasil.</p>
    </div>
  );
}
export function Stats({
  items,
}: {
  items: { label: string; value: string | number }[];
}) {
  return (
    <div className="stats-grid">
      {items.map((s) => (
        <div className="stat" key={s.label}>
          <span>{s.label}</span>
          <strong>{s.value}</strong>
        </div>
      ))}
    </div>
  );
}
