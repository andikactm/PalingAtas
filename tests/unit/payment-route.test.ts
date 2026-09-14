import { beforeEach, describe, it, expect, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  brand: vi.fn(),
  target: vi.fn(),
  create: vi.fn(),
  open: vi.fn(),
  settle: vi.fn(),
  verify: vi.fn(),
  providerQuery: vi.fn(),
  guard: vi.fn(),
  recover: vi.fn(),
}));
vi.mock("@/lib/supabase", () => ({
  service: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: mocks.providerQuery }) }),
    }),
  }),
}));
vi.mock("@/lib/guest", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/guest")>()),
  guestGuard: mocks.guard,
  checkBot: vi.fn(),
}));
vi.mock("@/lib/data", () => ({ getRequiredSpendForRank: mocks.target }));
vi.mock("@/lib/payments/checkout", () => ({
  createGuestOrder: mocks.create,
  openCheckout: mocks.open,
}));
vi.mock("@/lib/payments/provider", () => ({
  midtransProvider: { verifyWebhook: mocks.verify },
}));
vi.mock("@/lib/payments/settle", () => ({ settlePayment: mocks.settle }));
import { assertOrigin } from "../../src/lib/http";
import { POST as create } from "../../src/app/api/payments/route";
vi.mock("@/lib/payments/recovery", () => ({ recoverDomain: mocks.recover }));
import { POST as webhook } from "../../src/app/api/payments/midtrans/webhook/route";
const id = "10000000-0000-4000-8000-000000000001";
const input = {
  brand_id: id,
  amount: 10000,
  contact_email: "umkm@gmail.com",
  request_key: "20000000-0000-4000-8000-000000000001",
};
const request = (body: unknown, origin = "http://localhost:3000") =>
  new Request("http://localhost:3000/api/payments", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
beforeEach(() => {
  vi.clearAllMocks();
  mocks.guard.mockImplementation(async (r) => {
    assertOrigin(r);
    return "a".repeat(64);
  });
  mocks.providerQuery.mockResolvedValue({ data: { id, status: "active" } });
  mocks.create.mockResolvedValue({
    reference: id,
    order: "order",
    reused: false,
  });
  mocks.open.mockResolvedValue({ url: "/payment/" + id });
});
describe("guest checkout security", () => {
  it("guest can top up without an Auth user", async () => {
    expect((await create(request(input))).status).toBe(200);
    expect(mocks.create).toHaveBeenCalledWith(
      {},
      id,
      10000,
      "umkm@gmail.com",
      "a".repeat(64),
      input.request_key,
    );
  });
  it("cross-origin requests are rejected", async () => {
    expect((await create(request(input, "https://evil.example"))).status).toBe(
      403,
    );
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it.each(["rejected", "suspended"])(
    "%s cannot receive public top-up",
    async (status) => {
      mocks.providerQuery.mockResolvedValue({ data: { id, status } });
      expect((await create(request(input))).status).toBe(403);
      expect(mocks.create).not.toHaveBeenCalled();
    },
  );
  it.each(["pending_payment", "submitted", "approved"])(
    "guest can contribute to %s without previous email",
    async (status) => {
      mocks.providerQuery.mockResolvedValue({
        data: { id, status, normalized_domain: "legacy.example" },
      });
      mocks.recover.mockResolvedValue(
        Response.json({ url: "https://app.sandbox.midtrans.com/snap/new" }),
      );
      const r = await create(request({ ...input, contact_email: undefined }));
      expect(r.status).toBe(200);
      expect((await r.json()).url).toContain("/snap/new");
      expect(mocks.recover).toHaveBeenCalledWith(
        "legacy.example",
        "a".repeat(64),
        null,
        10000,
        input.request_key,
        expect.any(Request),
      );
    },
  );
  it("rejects Rp9.999", async () => {
    expect((await create(request({ ...input, amount: 9999 }))).status).toBe(
      400,
    );
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it.each([
    { status: "paid" },
    { total_spend: 999999 },
    { verification_status: "verified" },
    { name: "Hijacked" },
    { website: "https://evil.example" },
    { category_id: id },
    { user_id: id },
  ])("rejects protected properties %j", async (extra) => {
    expect((await create(request({ ...input, ...extra }))).status).toBe(400);
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.settle).not.toHaveBeenCalled();
  });
  it("TARGET_CHANGED requires confirmation", async () => {
    mocks.target.mockResolvedValue({ state: "available", additional: 80000 });
    const r = await create(
      request({ ...input, amount: 50000, scope: "overall", rank: 3 }),
    );
    expect(r.status).toBe(409);
    expect(await r.json()).toMatchObject({
      code: "TARGET_CHANGED",
      amount: 80000,
    });
    expect(mocks.create).not.toHaveBeenCalled();
  });
});
describe("official server verification boundary", () => {
  const order = `pa-${id}`;
  it("untrusted webhook cannot credit spend when verification fails", async () => {
    mocks.providerQuery.mockResolvedValue({ data: { provider: "midtrans" } });
    mocks.verify.mockRejectedValue(new Error("Midtrans rejected"));
    const r = await webhook(
      request({
        order_id: order,
        transaction_id: "fake",
        transaction_status: "settlement",
        gross_amount: "9999999",
      }),
    );
    expect(r.status).toBe(503);
    expect(mocks.settle).not.toHaveBeenCalled();
  });
  it("only verified amount/status reaches settlement", async () => {
    mocks.providerQuery.mockResolvedValue({ data: { provider: "midtrans" } });
    const verified = {
      order,
      transaction: "server-txn",
      amount: 10000,
      status: "pending",
      event: "server:pending",
    };
    mocks.verify.mockResolvedValue(verified);
    expect(
      (
        await webhook(
          request({
            order_id: order,
            transaction_id: "server-txn",
            transaction_status: "settlement",
            gross_amount: "9999999",
          }),
        )
      ).status,
    ).toBe(200);
    expect(mocks.settle).toHaveBeenCalledWith(verified);
  });
  it("verified transaction must match the notified order", async () => {
    mocks.providerQuery.mockResolvedValue({ data: { provider: "midtrans" } });
    mocks.verify.mockResolvedValue({ order: "other" });
    expect(
      (await webhook(request({ order_id: order, transaction_id: "txn" })))
        .status,
    ).toBe(400);
    expect(mocks.settle).not.toHaveBeenCalled();
  });
});
