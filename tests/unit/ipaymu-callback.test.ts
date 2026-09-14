import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  update: vi.fn(),
  settle: vi.fn(),
}));
vi.mock("@/lib/supabase", () => ({
  service: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: mocks.read }) }),
      update: (value: unknown) => ({
        eq: () => ({
          in: (key: string, statuses: string[]) =>
            mocks.update(value, key, statuses),
        }),
      }),
    }),
  }),
}));
vi.mock("@/lib/payments/settle", () => ({ settlePayment: mocks.settle }));
import { POST } from "@/app/api/payments/ipaymu/callback/route";
import { ipaymuCallbackJson } from "@/lib/payments/providers/ipaymu";
const order = "pa-10000000-0000-4000-8000-000000000001";
const body = {
  reference_id: order,
  trx_id: "1234",
  sid: "session",
  status: "berhasil",
  status_code: "1",
  sub_total: "10000",
};
const payment = {
  id: "payment-id",
  provider: "ipaymu",
  provider_environment: "sandbox",
  provider_metadata: { session_id: "session" },
  amount: 10000,
  status: "pending",
  provider_transaction_id: null as string | null,
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("IPAYMU_ENVIRONMENT", "sandbox");
  vi.stubEnv("IPAYMU_VA", "123456");
  vi.stubEnv("IPAYMU_API_KEY", "test-api-key");
  payment.status = "pending";
  payment.provider_transaction_id = null;
  mocks.read.mockImplementation(async () => ({
    data: { ...payment },
    error: null,
  }));
  mocks.update.mockResolvedValue({ error: null });
  mocks.settle.mockImplementation(async () => {
    payment.status = "paid";
    payment.provider_transaction_id = "ipaymu:sandbox:1234";
    return { paid: true };
  });
});
afterEach(() => vi.unstubAllEnvs());
function request(
  payload: Record<string, string> = body,
  type = "application/json",
  invalid = false,
) {
  return new Request(
    "https://paling-atas.vercel.app/api/payments/ipaymu/callback",
    {
      method: "POST",
      headers: {
        "content-type": type,
        "x-timestamp": "2026-09-14T01:00:00+07:00",
        "x-external-id": "event-1234",
        "x-signature": invalid
          ? "0".repeat(64)
          : createHmac("sha256", "123456")
              .update(ipaymuCallbackJson(payload))
              .digest("hex"),
      },
      body:
        type === "application/json"
          ? JSON.stringify(payload)
          : new URLSearchParams(payload),
    },
  );
}
it.each(["application/json", "application/x-www-form-urlencoded"])(
  "settles valid %s without auth and acknowledges duplicate once",
  async (type) => {
    expect((await POST(request(body, type))).status).toBe(200);
    expect((await POST(request(body, type))).status).toBe(200);
    expect(mocks.settle).toHaveBeenCalledOnce();
    expect(mocks.settle).toHaveBeenCalledWith(
      expect.objectContaining({ order, amount: 10000, status: "paid" }),
    );
    expect(mocks.update).not.toHaveBeenCalled();
  },
);
it.each([
  ["pending", "0"],
  ["expired", "-2"],
])(
  "%s updates state without invoking spend settlement",
  async (status, code) => {
    expect(
      (await POST(request({ ...body, status, status_code: code }))).status,
    ).toBe(200);
    expect(mocks.settle).not.toHaveBeenCalled();
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({ status }),
      "status",
      ["created", "pending"],
    );
  },
);
it("rejects an invalid signature before database access", async () => {
  expect((await POST(request(body, "application/json", true))).status).toBe(
    401,
  );
  expect(mocks.read).not.toHaveBeenCalled();
  expect(mocks.settle).not.toHaveBeenCalled();
});
it.each([
  { provider: "midtrans" },
  { amount: 20000 },
  { provider_environment: "live" },
  { provider_metadata: { session_id: "other" } },
  { provider_transaction_id: "other" },
])(
  "rejects a different provider/amount/environment/session/transaction",
  async (override) => {
    mocks.read.mockResolvedValue({ data: { ...payment, ...override } });
    expect((await POST(request())).status).toBeGreaterThanOrEqual(400);
    expect(mocks.settle).not.toHaveBeenCalled();
  },
);
it("returns retryable 503 when settlement fails without exposing internals", async () => {
  mocks.settle.mockRejectedValue(new Error("private database data"));
  const response = await POST(request());
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain("private");
});
it("never regresses paid state on a late pending callback", async () => {
  payment.status = "paid";
  await POST(request({ ...body, status: "pending", status_code: "0" }));
  expect(mocks.update).toHaveBeenCalledWith(expect.anything(), "status", [
    "created",
    "pending",
  ]);
  expect(mocks.settle).not.toHaveBeenCalled();
});
it("rejects duplicate form keys and oversized requests", async () => {
  const req = request(body, "application/x-www-form-urlencoded");
  const duplicate = new Request(req.url, {
    method: "POST",
    headers: req.headers,
    body: `${await req.text()}&sub_total=50000`,
  });
  expect((await POST(duplicate)).status).toBe(400);
  const large = request();
  large.headers.set("content-length", "1000000");
  expect((await POST(large)).status).toBe(400);
  expect(mocks.settle).not.toHaveBeenCalled();
});
