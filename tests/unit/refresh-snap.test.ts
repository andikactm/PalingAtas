import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  lease: vi.fn(),
  save: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
  create: vi.fn(),
  origin: vi.fn(),
}));
vi.mock("@/lib/http", () => ({ assertOrigin: mocks.origin }));
vi.mock("@/lib/payments/provider", () => ({
  midtransProvider: { createPayment: mocks.create },
}));
vi.mock("@/lib/supabase", () => ({
  service: () => ({ from: () => ({ update: mocks.update }) }),
}));
import { refreshUnchargedSnap } from "@/lib/payments/refresh-snap";
const request = new Request("https://paling-atas.vercel.app/api/submissions");
beforeEach(() => {
  vi.resetAllMocks();
  mocks.origin.mockReturnValue("https://paling-atas.vercel.app");
  mocks.lease.mockResolvedValue({
    data: {
      amount: 25000,
      public_reference: "original-reference",
      updated_at: "lease-time",
    },
  });
  mocks.create.mockResolvedValue({
    url: "https://app.sandbox.midtrans.com/snap/refreshed",
  });
  const query = {
    eq: mocks.eq,
    in: vi.fn(),
    lt: vi.fn(),
    select: vi.fn(),
    maybeSingle: mocks.lease,
  };
  mocks.eq.mockReturnValue(query);
  query.in.mockReturnValue(query);
  query.lt.mockReturnValue(query);
  query.select.mockReturnValue(query);
  mocks.update.mockReturnValue(query);
});
it("refreshes the same order/reference with the trusted original amount", async () => {
  await refreshUnchargedSnap("original-order", request);
  expect(mocks.create).toHaveBeenCalledWith(
    "original-order",
    25000,
    "original-reference",
    "https://paling-atas.vercel.app",
  );
  expect(mocks.update.mock.calls[1][0]).toEqual({
    checkout_url: "https://app.sandbox.midtrans.com/snap/refreshed",
  });
  expect(mocks.eq).toHaveBeenCalledWith("updated_at", "lease-time");
});
it("does not rotate a recent, paid, or concurrently leased payment", async () => {
  mocks.lease.mockResolvedValue({ data: null });
  await refreshUnchargedSnap("original-order", request);
  expect(mocks.create).not.toHaveBeenCalled();
  expect(mocks.update).toHaveBeenCalledOnce();
});
it("provider failure never changes payment status or creates another financial order", async () => {
  mocks.create.mockRejectedValue(new Error("provider unavailable"));
  await expect(
    refreshUnchargedSnap("original-order", request),
  ).resolves.toBeUndefined();
  expect(mocks.update).toHaveBeenCalledOnce();
  expect(Object.keys(mocks.update.mock.calls[0][0])).toEqual(["updated_at"]);
});
it("requires a trusted origin before any writes", async () => {
  mocks.origin.mockImplementation(() => {
    throw new Error("FORBIDDEN");
  });
  await expect(refreshUnchargedSnap("original-order", request)).rejects.toThrow(
    "FORBIDDEN",
  );
  expect(mocks.update).not.toHaveBeenCalled();
});
