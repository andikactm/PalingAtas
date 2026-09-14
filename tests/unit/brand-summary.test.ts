import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@/lib/supabase", () => ({
  service: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () => mocks.query(table),
          single: () => mocks.query(table),
        }),
      }),
    }),
  }),
}));
import { contributionSummary } from "../../src/lib/payments/brand-summary";
const brand = {
  id: "brand-id",
  name: "Original Brand",
  slug: "original-brand",
  website_url: "https://example.test",
  tagline: "Original tagline",
  logo_path: "original.webp",
  category_id: "category-id",
  status: "active",
  total_spend: "50000",
  created_by: "private-owner-id",
  brand_members: [{ user_id: "private-owner-id" }],
  contact_email: "private@example.test",
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.query.mockImplementation(async (table) => ({
    data:
      table === "brands"
        ? brand
        : table === "categories"
          ? { name: "Food & Beverage" }
          : { rank: 5, category_rank: 2 },
  }));
});
it("returns an explicit public contribution summary without contact or ownership data", async () => {
  expect(await contributionSummary("example.test")).toEqual({
    blocked: false,
    brand: {
      id: brand.id,
      name: brand.name,
      slug: brand.slug,
      website_url: brand.website_url,
      tagline: brand.tagline,
      logo_path: brand.logo_path,
      category_id: brand.category_id,
      status: "active",
      total_spend: 50000,
      category_name: "Food & Beverage",
      rank: 5,
      category_rank: 2,
    },
  });
});
it.each(["suspended", "rejected", "draft"])(
  "does not expose a %s listing",
  async (status) => {
    mocks.query.mockResolvedValue({ data: { ...brand, status } });
    expect(await contributionSummary("example.test")).toEqual({
      blocked: true,
    });
    expect(mocks.query).toHaveBeenCalledTimes(1);
  },
);
