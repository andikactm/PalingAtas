import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import {
  ipaymuConfig,
  ipaymuProvider,
  ipaymuCallbackJson,
  normalizeIpaymuCallback,
  signIpaymuRequest,
  verifyIpaymuCallback,
} from "@/lib/payments/providers/ipaymu";
import { provider } from "@/lib/payments/provider";
const ref = "10000000-0000-4000-8000-000000000001";
const order = `pa-${ref}`;
const base = "https://sandbox.ipaymu.com";
const fixture = {
  reference_id: order,
  trx_id: "1234",
  sid: "test-session",
  status: "berhasil",
  status_code: "1",
  sub_total: "10000",
  amount: "10000",
  fee: "500",
  paid_off: "9500",
  is_escrow: "0",
  payment_no: "001234",
  url: "https://paling-atas.vercel.app/api/payments/ipaymu/callback",
};
const fetchMock = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("IPAYMU_ENVIRONMENT", "sandbox");
  vi.stubEnv("IPAYMU_VA", "123456");
  vi.stubEnv("IPAYMU_API_KEY", "test-api-key");
  vi.stubEnv("PAYMENT_PROVIDER", "ipaymu");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://paling-atas.vercel.app");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(
    Response.json({
      Status: 200,
      Data: { SessionID: "test-session", Url: `${base}/payment/test-session` },
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
const create = (amount = 10000) =>
  provider().createPayment(
    order,
    amount,
    ref,
    "https://ignored-preview.example",
  );
function headers(payload: unknown) {
  return new Headers({
    "x-signature": createHmac("sha256", "123456")
      .update(ipaymuCallbackJson(payload))
      .digest("hex"),
    "x-timestamp": "2026-09-14T01:00:00+07:00",
    "x-external-id": "event-1234",
  });
}
describe("iPaymu API v2", () => {
  it("uses the fixed Sandbox URL and isolated adapter", () => {
    expect(ipaymuConfig().baseUrl).toBe(base);
    expect(provider()).toBe(ipaymuProvider);
  });
  it("uses the fixed live URL only with production selected", () => {
    vi.stubEnv("IPAYMU_ENVIRONMENT", "production");
    expect(ipaymuConfig().baseUrl).toBe("https://my.ipaymu.com");
  });
  it.each([
    ["IPAYMU_ENVIRONMENT", "live"],
    ["IPAYMU_ENVIRONMENT", ""],
    ["IPAYMU_VA", ""],
    ["IPAYMU_VA", "bad-va"],
    ["IPAYMU_API_KEY", ""],
  ])("rejects invalid config %s", (key, value) => {
    vi.stubEnv(key, value);
    expect(() => ipaymuConfig()).toThrow("PAYMENT_CONFIGURATION_REQUIRED");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("signs a deterministic JSON request vector", () => {
    expect(
      signIpaymuRequest(
        "POST",
        "123456",
        '{"product":["Test"],"qty":[1],"price":[10000]}',
        "test-api-key",
      ),
    ).toBe("96c1ed44087732f19c7b832288041dcf45f3fd94ec7589e6ae74230d59f9a163");
  });
  it.each([9999, 10000.5, NaN, 1000000001])(
    "rejects amount %s before sending",
    async (amount) => {
      await expect(create(amount)).rejects.toThrow("INVALID_AMOUNT");
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
  it("creates Rp10.000 hosted checkout with signed bytes and canonical callback/return URLs", async () => {
    expect(await create()).toEqual({
      url: `${base}/payment/test-session`,
      metadata: { session_id: "test-session" },
    });
    const [url, req] = fetchMock.mock.calls[0];
    const body = JSON.parse(req.body);
    expect(url).toBe(`${base}/api/v2/payment`);
    expect(body).toMatchObject({
      price: [10000],
      qty: [1],
      referenceId: order,
      feeDirection: "MERCHANT",
      returnUrl: `https://paling-atas.vercel.app/payment/${ref}`,
      cancelUrl: `https://paling-atas.vercel.app/payment/${ref}`,
      notifyUrl: "https://paling-atas.vercel.app/api/payments/ipaymu/callback",
    });
    expect(body.buyerEmail).toBeUndefined();
    expect(body.paymentMethod).toBeUndefined();
    expect(req.headers.signature).toBe(
      signIpaymuRequest("POST", "123456", req.body, "test-api-key"),
    );
    expect(req.headers.timestamp).toMatch(/^\d{14}$/);
    expect(req.redirect).toBe("error");
    expect(req.signal).toBeInstanceOf(AbortSignal);
  });
  it.each([
    {},
    { Status: 400, Message: "sensitive upstream details" },
    { Status: 200, Data: {} },
    { Status: 200, Data: { SessionID: "session", Url: "javascript:alert(1)" } },
    {
      Status: 200,
      Data: {
        SessionID: "session",
        Url: "https://sandbox.ipaymu.com.evil.test/payment/session",
      },
    },
    {
      Status: 200,
      Data: {
        SessionID: "session",
        Url: "https://my.ipaymu.com/payment/session",
      },
    },
  ])("rejects a malformed/unusable response safely", async (value) => {
    fetchMock.mockResolvedValue(Response.json(value));
    await expect(create()).rejects.toThrow("PAYMENT_CREATION_UNAVAILABLE");
  });
  it("handles HTTP rejection", async () => {
    fetchMock.mockResolvedValue(
      new Response("private upstream data", { status: 403 }),
    );
    await expect(create()).rejects.toThrow("PAYMENT_CREATION_UNAVAILABLE");
  });
  it.each([
    new Error("network error with private data"),
    new DOMException("timeout", "TimeoutError"),
  ])("handles network/timeout without exposing details", async (error) => {
    fetchMock.mockRejectedValue(error);
    await expect(create()).rejects.toThrow("PAYMENT_CREATION_UNAVAILABLE");
  });
  it("rejects an unsafe canonical app URL before network access", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://user:password@example.com");
    await expect(create()).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
describe("callback normalization and HMAC", () => {
  it("normalizes only documented fields and preserves amount/leading zeros", () => {
    expect(normalizeIpaymuCallback(fixture)).toMatchObject({
      trx_id: 1234,
      status_code: 1,
      paid_off: 9500,
      is_escrow: false,
      additional_info: [],
      sub_total: "10000",
      payment_no: "001234",
    });
    expect(ipaymuCallbackJson(fixture)).toContain(
      "https:\\/\\/paling-atas.vercel.app",
    );
  });
  it("accepts valid form and typed JSON signatures", () => {
    for (const body of [
      fixture,
      {
        ...fixture,
        trx_id: 1234,
        status_code: 1,
        paid_off: 9500,
        is_escrow: false,
        additional_info: [],
      },
    ])
      expect(verifyIpaymuCallback(body, headers(body))).toMatchObject({
        order,
        amount: 10000,
        status: "paid",
        transaction: "ipaymu:sandbox:1234",
      });
  });
  it.each([
    ["pending", 0, "pending"],
    ["expired", -2, "expired"],
  ])("maps documented %s without a paid result", (status, code, expected) => {
    const body = { ...fixture, status, status_code: code };
    expect(verifyIpaymuCallback(body, headers(body)).status).toBe(expected);
  });
  it("rejects forged signature and signed-payload tampering", () => {
    const h = headers(fixture);
    h.set("x-signature", "a".repeat(64));
    expect(() => verifyIpaymuCallback(fixture, h)).toThrow();
    expect(() =>
      verifyIpaymuCallback(
        { ...fixture, sub_total: "50000" },
        headers(fixture),
      ),
    ).toThrow();
  });
  it.each(["x-signature", "x-timestamp", "x-external-id"])(
    "requires %s",
    (key) => {
      const h = headers(fixture);
      h.delete(key);
      expect(() => verifyIpaymuCallback(fixture, h)).toThrow();
    },
  );
  it.each([
    { status: "pending" },
    { status_code: 99 },
    { sub_total: "10000.50" },
    { merchant: "654321" },
    { is_sandbox: "false" },
    { referenceId: "different-order" },
  ])("rejects inconsistent verified data", (extra) => {
    const body = { ...fixture, ...extra };
    expect(() => verifyIpaymuCallback(body, headers(body))).toThrow();
  });
});
