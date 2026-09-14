import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  rpc: vi.fn(),
  status: vi.fn(),
  settle: vi.fn(),
  open: vi.fn(),
}));
vi.mock("@/lib/supabase", () => ({ service: () => ({ rpc: mocks.rpc }) }));
vi.mock("@/lib/payments/provider", () => ({
  paymentProviderName: () => "midtrans",
  midtransProvider: { getPaymentStatus: mocks.status },
}));
vi.mock("@/lib/payments/checkout", () => ({
  paymentEnvironment: () => "sandbox",
  openCheckout: mocks.open,
}));
vi.mock("@/lib/payments/settle", () => ({ settlePayment: mocks.settle }));
import { recoverDomain, retryablePayment } from "@/lib/payments/recovery";
vi.mock("@/lib/payments/refresh-snap", () => ({
  refreshUnchargedSnap: mocks.refresh,
}));
const reference = "10000000-0000-4000-8000-000000000001";
const pending = {
  action: "resume",
  reference,
  order: "existing-order",
  name: "Original Coffee",
  amount: 25000,
  provider: "midtrans",
  status: "pending",
  reused: true,
};
const recover = () =>
  recoverDomain(
    "coffee.example",
    "a".repeat(64),
    "owner@gmail.com",
    50000,
    crypto.randomUUID(),
    new Request("https://paling-atas.vercel.app/api/submissions"),
  );
beforeEach(() => {
  vi.resetAllMocks();
  mocks.rpc.mockResolvedValue({ data: pending });
  mocks.status.mockResolvedValue({ order: pending.order, status: "pending" });
  mocks.open.mockResolvedValue({
    url: "https://app.sandbox.midtrans.com/snap/new",
    reference,
  });
});
describe("server-authoritative domain recovery", () => {
  it("maps an unavailable lifecycle to the exact reported HTTP 409 without reaching Midtrans", async () => {
    mocks.rpc.mockResolvedValue({ data: { action: "unavailable" } });
    const response = await recover();
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: "Listing ini tidak dapat menerima pembayaran saat ini.",
    });
    expect(mocks.status).not.toHaveBeenCalled();
    expect(mocks.open).not.toHaveBeenCalled();
  });
  it("opens an existing brand contribution directly without a previous-email check", async () => {
    mocks.rpc.mockResolvedValue({
      data: { ...pending, action: "created", reused: false },
    });
    expect((await (await recover()).json()).url).toContain("/snap/new");
    expect(mocks.open).toHaveBeenCalledOnce();
  });
  it("resumes this payer's order directly at the hosted checkout", async () => {
    const body = await (await recover()).json();
    expect(body.url).toContain("/snap/new");
    expect(Object.keys(body).sort()).toEqual(["reference", "url"]);
    expect(mocks.open).toHaveBeenCalledWith(pending, expect.any(Request));
    expect(mocks.settle).not.toHaveBeenCalled();
  });
  it.each(["expired", "failed", "cancelled", "denied"])(
    "reconciles server-verified %s before preparing a fresh checkout",
    async (status) => {
      const verified = {
        order: pending.order,
        status,
        amount: 25000,
        transaction: "tx",
        event: `tx:${status}`,
      };
      mocks.status.mockResolvedValue(verified);
      mocks.rpc.mockResolvedValueOnce({ data: pending }).mockResolvedValueOnce({
        data: {
          ...pending,
          action: "created",
          reference: "new-reference",
          reused: false,
        },
      });
      expect((await (await recover()).json()).url).toContain("/snap/new");
      expect(mocks.settle).toHaveBeenCalledWith(verified);
      expect(mocks.settle.mock.invocationCallOrder[0]).toBeLessThan(
        mocks.rpc.mock.invocationCallOrder[1],
      );
      expect(mocks.open).toHaveBeenCalledOnce();
    },
  );
  it("reconciles a missed paid webhook into the active listing", async () => {
    mocks.status.mockResolvedValue({ order: pending.order, status: "paid" });
    mocks.rpc.mockResolvedValueOnce({ data: pending }).mockResolvedValueOnce({
      data: { action: "active", slug: "coffee", name: "Original Coffee" },
    });
    expect(await (await recover()).json()).toEqual({
      url: `/payment/${reference}`,
      reference,
    });
    expect(mocks.settle).toHaveBeenCalledOnce();
    expect(mocks.open).not.toHaveBeenCalled();
  });
  it("retains the pending checkout if Midtrans status is unavailable", async () => {
    mocks.status.mockRejectedValue(new Error("404 or timeout"));
    expect((await (await recover()).json()).reference).toBe(reference);
    expect(mocks.settle).not.toHaveBeenCalled();
    expect(mocks.open).toHaveBeenCalledWith(pending, expect.any(Request));
  });
  it("never settles a mismatched provider order", async () => {
    mocks.status.mockResolvedValue({
      order: "different-order",
      status: "paid",
    });
    expect((await (await recover()).json()).reference).toBe(reference);
    expect(mocks.settle).not.toHaveBeenCalled();
  });
  it("recovers a Snap token on provider 404 using the existing order", async () => {
    mocks.status.mockRejectedValue({ httpStatusCode: 404 });
    expect((await (await recover()).json()).reference).toBe(reference);
    expect(mocks.refresh).toHaveBeenCalledWith(
      pending.order,
      expect.any(Request),
    );
    expect(mocks.open).toHaveBeenCalledWith(pending, expect.any(Request));
    expect(mocks.settle).not.toHaveBeenCalled();
  });
  it("opens a fresh order for a safely recovered stale submission", async () => {
    mocks.rpc.mockResolvedValue({
      data: { ...pending, action: "created", reused: false },
    });
    expect((await (await recover()).json()).url).toContain("/snap/new");
    expect(mocks.rpc).toHaveBeenCalledWith(
      "recover_guest_checkout",
      expect.objectContaining({
        p_domain: "coffee.example",
        p_provider: "midtrans",
        p_environment: "sandbox",
      }),
    );
  });
  it("allows no email from a new browser", async () => {
    mocks.rpc.mockResolvedValue({
      data: { ...pending, action: "created", reused: false },
    });
    const r = await recoverDomain(
      "coffee.example",
      "b".repeat(64),
      null,
      10000,
      crypto.randomUUID(),
      new Request("https://paling-atas.vercel.app/api/payments"),
    );
    expect(r.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith(
      "recover_guest_checkout",
      expect.objectContaining({ p_email: null, p_session: "b".repeat(64) }),
    );
  });
});
describe("abandoned initialization retry", () => {
  const old = new Date(Date.now() - 3600000).toISOString();
  it.each(["expired", "failed", "cancelled", "denied"])(
    "allows %s",
    (status) => {
      expect(
        retryablePayment({
          status,
          checkout_url: "https://checkout.example",
          created_at: old,
        }),
      ).toBe(true);
    },
  );
  it("allows stale checkout without a saved URL", () => {
    expect(
      retryablePayment({
        status: "created",
        checkout_url: null,
        created_at: old,
      }),
    ).toBe(true);
  });
  it("does not infer expiry from the age of a usable checkout", () => {
    expect(
      retryablePayment({
        status: "pending",
        checkout_url: "https://checkout.example",
        created_at: old,
      }),
    ).toBe(false);
  });
  it("does not race an initialization still in progress or retry paid orders", () => {
    expect(
      retryablePayment({
        status: "created",
        checkout_url: null,
        created_at: new Date().toISOString(),
      }),
    ).toBe(false);
    expect(
      retryablePayment({ status: "paid", checkout_url: null, created_at: old }),
    ).toBe(false);
  });
});
