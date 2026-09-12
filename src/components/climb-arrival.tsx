"use client";
import Link from "next/link";
export function ClimbArrival({
  name,
  rank,
  slug,
}: {
  name: string;
  rank: number;
  slug: string;
}) {
  return (
    <div className="climb-arrival" role="status">
      🚀 {name} sekarang #{rank} Overall.{" "}
      <Link href={`/brand/${slug}`}>Lihat brand & bagikan ↗</Link>
    </div>
  );
}
