import type { Brand, Category } from "./types";
export const demoEnabled = () =>
  process.env.NODE_ENV !== "production" && process.env.DEMO_MODE === "true";
const categoryNames = [
  "AI & Technology",
  "Software & SaaS",
  "E-Commerce & Retail",
  "Food & Beverage",
  "Fashion",
  "Finance & Fintech",
  "Gaming",
  "Media & Entertainment",
  "Education",
  "Automotive",
  "Beauty & Lifestyle",
  "Services & Agency",
  "Property",
  "Travel & Hospitality",
  "Other",
];
const slugs = [
  "ai-technology",
  "software-saas",
  "ecommerce-retail",
  "food-beverage",
  "fashion",
  "finance-fintech",
  "gaming",
  "media-entertainment",
  "education",
  "automotive",
  "beauty-lifestyle",
  "services-agency",
  "property",
  "travel-hospitality",
  "other",
];
export const demoCategories: Category[] = categoryNames.map((name, i) => ({
  id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
  name,
  slug: slugs[i],
  icon: "mountain",
  description: `Pendakian brand ${name}.`,
  is_active: true,
  display_order: i + 1,
}));
const names = [
  "Awan Kertas",
  "Kopi Orbit",
  "Ruang Rakit",
  "Lemon Lintang",
  "Benang Bulan",
  "Pixel Pagi",
  "Kebun Klik",
  "Nusa Nalar",
  "Roti Roket",
  "Studio Semut",
  "Kelas Komet",
  "Jalan Jingga",
  "Saku Senja",
  "Taman Tinta",
  "Peta Pelangi",
  "Bumi Busa",
  "Layar Lada",
  "Kain Kaktus",
  "Bengkel Bintang",
  "Akar Awan",
  "Kamar Kapas",
  "Toko Tunas",
  "Pintu Pijar",
  "Jus Jupiter",
  "Pena Padi",
  "Kaca Kelana",
  "Buku Bambu",
  "Kedai Kabut",
  "Kursor Kelapa",
  "Rimba Rona",
];
export function demoBrands(): Brand[] {
  return names.map((name, i) => {
    const c = demoCategories[i % 15];
    return {
      id: `10000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
      name,
      slug: name.toLowerCase().replaceAll(" ", "-"),
      website_url: `https://demo-${i + 1}.example.com`,
      normalized_domain: `demo-${i + 1}.example.com`,
      tagline: "Brand fiktif untuk mencoba pendakian.",
      description:
        "Fixture development PalingAtas. Bukan brand atau pembayaran sungguhan.",
      logo_path: null,
      category_id: c.id,
      category_name: c.name,
      category_slug: c.slug,
      status: "active",
      verification_status: "unverified",
      total_spend:
        i === 29
          ? 10000
          : Math.round(3_200_000 / (1 + i * 0.55) / 10000) * 10000,
      total_spend_reached_at: new Date(
        Date.UTC(2026, 8, 1, 0, i),
      ).toISOString(),
      total_clicks: 0,
      highest_overall_rank: i + 1,
      highest_category_rank: Math.floor(i / 15) + 1,
      created_at: "2026-09-01T00:00:00Z",
      published_at: "2026-09-01T00:00:00Z",
      rank: i + 1,
      category_rank: Math.floor(i / 15) + 1,
      spend:
        i === 29
          ? 10000
          : Math.round(3_200_000 / (1 + i * 0.55) / 10000) * 10000,
    };
  });
}
