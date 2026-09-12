import { ImageResponse } from "next/og";
import { brandProfile } from "@/lib/data";
import { currency } from "@/lib/config";
export const alt = "PalingAtas — ranked by promotional spend";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export default async function Image({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const b = await brandProfile((await params).slug);
  const category = b && b.rank !== 1 && b.category_rank <= 3;
  const rank = category ? b?.category_rank : b?.rank;
  return new ImageResponse(
    <div
      style={{
        background: "#f7f6f2",
        color: "#20231f",
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        padding: 70,
        fontFamily: "sans-serif",
        borderBottom: "18px solid #d93727",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: 28,
          fontWeight: 800,
        }}
      >
        <span>▲ PALINGATAS</span>
        <span>
          {new Intl.DateTimeFormat("id-ID", {
            month: "long",
            year: "numeric",
            timeZone: "Asia/Jakarta",
          }).format(new Date())}
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 50, flex: 1 }}>
        <div style={{ fontSize: 180, color: "#d93727", fontWeight: 900 }}>
          #{rank || "—"}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <span style={{ fontSize: 56, fontWeight: 800 }}>
            {b?.name || "Puncak menunggu"}
          </span>
          <span style={{ fontSize: 32 }}>
            {category ? b?.category_name : "Overall"}
          </span>
          <span style={{ fontSize: 26 }}>
            {currency(b?.total_spend || 0)} promotional spend
          </span>
        </div>
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: 20,
        }}
      >
        <span>Semua brand mulai dari bawah. Siapa pun bisa mendaki.</span>
        <span>Ranked by promotional spend.</span>
      </div>
    </div>,
    size,
  );
}
