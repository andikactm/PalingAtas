import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/lib/supabase", () => ({
  service: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          single: () => mocks.read(table),
          maybeSingle: () => mocks.read(table),
        }),
      }),
    }),
  }),
}));
vi.mock("@/lib/guest", () => ({
  guestSession: async () => "session",
  rateLimit: async () => {},
  guestError: () => new Response(null, { status: 500 }),
}));
vi.mock("@/lib/payments/access", () => ({
  canManagePayment: async () => true,
}));
import { GET } from "@/app/api/payment/[reference]/route";
const reference = "10000000-0000-4000-8000-000000000001";
let status = "pending";
beforeEach(() => {
  status = "pending";
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("No provider request expected");
    }),
  );
  mocks.read.mockImplementation(async (table) => ({
    data:
      table === "payments"
        ? {
            public_reference: reference,
            brand_id: "brand",
            provider: "ipaymu",
            status,
            amount: 10000,
            created_at: new Date().toISOString(),
            payer_email: "private@example.test",
            provider_metadata: { session_id: "private-session" },
          }
        : table === "brands"
          ? {
              id: "brand",
              name: "Original Brand",
              status: status === "paid" ? "active" : "pending_payment",
              total_spend: status === "paid" ? 10000 : 0,
            }
          : table === "categories"
            ? { name: "Food" }
            : status === "paid"
              ? { rank: 1, category_rank: 1 }
              : null,
  }));
});
afterEach(() => vi.unstubAllGlobals());
it("ignores forged redirect status and transitions only when trusted DB becomes paid", async () => {
  const request = new Request(
    `https://paling-atas.vercel.app/api/payment/${reference}?status=paid&status_code=1`,
  );
  const context = { params: Promise.resolve({ reference }) };
  const pending = await GET(request, context);
  expect(pending.headers.get("cache-control")).toBe("no-store");
  expect(await pending.json()).toMatchObject({
    status: "pending",
    brand: { total_spend: 0 },
  });
  status = "paid";
  const paid = await GET(request, context);
  const result = await paid.json();
  expect(result).toMatchObject({
    status: "paid",
    brand: { total_spend: 10000, rank: 1 },
  });
  expect(JSON.stringify(result)).not.toContain("private");
  expect(fetch).not.toHaveBeenCalled();
});
