import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  guard: vi.fn(),
  record: vi.fn(),
  access: vi.fn(),
  single: vi.fn(),
  recover: vi.fn(),
  create: vi.fn(),
  open: vi.fn(),
}));
vi.mock("@/lib/guest", async (original) => ({
  ...(await original<typeof import("@/lib/guest")>()),
  guestGuard: mocks.guard,
}));
vi.mock("@/lib/payments/public-status", () => ({
  paymentRecord: mocks.record,
}));
vi.mock("@/lib/payments/access", () => ({ canManagePayment: mocks.access }));
vi.mock("@/lib/payments/checkout", () => ({
  createGuestOrder: mocks.create,
  openCheckout: mocks.open,
}));
vi.mock("@/lib/payments/recovery", () => ({
  recoverDomain: mocks.recover,
  retryablePayment: () => true,
}));
vi.mock("@/lib/supabase", () => ({
  service: () => ({
    from: () => ({ select: () => ({ eq: () => ({ single: mocks.single }) }) }),
  }),
}));
import { POST } from "@/app/api/payment/[reference]/retry/route";
const id = "10000000-0000-4000-8000-000000000001";
const request = () =>
  new Request("http://localhost:3000/api/payment/ref/retry", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ request_key: id }),
  });
const params = { params: Promise.resolve({ reference: id }) };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.guard.mockResolvedValue("a".repeat(64));
  mocks.access.mockResolvedValue(true);
  mocks.record.mockResolvedValue({
    id,
    brand_id: id,
    amount: 10000,
    payer_email: null,
    status: "expired",
  });
  mocks.single
    .mockResolvedValueOnce({
      data: { status: "approved", normalized_domain: "legacy.example" },
    })
    .mockResolvedValueOnce({ data: { contact_email: "legacy@gmail.com" } });
  mocks.recover.mockResolvedValue(Response.json({ url: "/payment/new" }));
});
it("creates a contribution for a legacy order without reading its original contact", async () => {
  expect((await POST(request(), params)).status).toBe(200);
  expect(mocks.recover).toHaveBeenCalledWith(
    "legacy.example",
    "a".repeat(64),
    null,
    10000,
    id,
    expect.any(Request),
  );
  expect(mocks.create).not.toHaveBeenCalled();
  expect(mocks.single).toHaveBeenCalledOnce();
});
it("allows a different browser to create a contribution without access to the original payment", async () => {
  mocks.access.mockResolvedValue(false);
  expect((await POST(request(), params)).status).toBe(200);
  expect(mocks.single).toHaveBeenCalledOnce();
  expect(mocks.recover).toHaveBeenCalledOnce();
  expect(mocks.access).not.toHaveBeenCalled();
});
it.each(["suspended", "rejected"])(
  "blocks %s without attempting recovery",
  async (status) => {
    mocks.single.mockReset().mockResolvedValue({
      data: { status, normalized_domain: "legacy.example" },
    });
    expect((await POST(request(), params)).status).toBe(409);
    expect(mocks.single).toHaveBeenCalledOnce();
    expect(mocks.recover).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  },
);
