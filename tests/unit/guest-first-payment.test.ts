import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  client: vi.fn(),
  auth: vi.fn(() => {
    throw new Error("Auth must not be needed for guest checkout");
  }),
  rpc: vi.fn(),
  upload: vi.fn(),
  snap: vi.fn(),
  transaction: vi.fn(),
  lookup: vi.fn(),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      mocks.jar.has(name) ? { value: mocks.jar.get(name) } : undefined,
    set: (name: string, value: string) => mocks.jar.set(name, value),
  }),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.client }));
vi.mock("@supabase/ssr", () => ({ createServerClient: mocks.auth }));
vi.mock("@/lib/logo", () => ({ uploadLogo: mocks.upload }));
vi.mock("midtrans-client", () => ({ default: { Snap: mocks.snap } }));

import { POST as begin } from "../../src/app/api/guest/session/route";
import { POST as submit } from "../../src/app/api/submissions/route";
import { POST as contribute } from "../../src/app/api/payments/route";
import { hashToken } from "../../src/lib/guest";

const origin = "https://paling-atas.vercel.app";
const id = "10000000-0000-4000-8000-000000000001";
const serverKey = "sb_secret_unit_test_only_not_a_real_key";
function request(path: string, body?: FormData, source = origin) {
  // Next.js can see an internal URL behind the Vercel proxy.
  return new Request(`http://internal:3000${path}`, {
    method: "POST",
    body,
    headers: {
      origin: source,
      host: "paling-atas.vercel.app",
      "x-forwarded-host": "paling-atas.vercel.app",
    },
  });
}
function form(extra: Record<string, string> = {}) {
  const data = new FormData();
  for (const [k, v] of Object.entries({
    name: "Guest Coffee",
    website: "https://guest.example",
    tagline: "Coffee for everyone",
    description: "A valid guest brand description",
    category_id: id,
    contact_email: "guest@gmail.com",
    amount: "10000",
    request_key: id,
    ...extra,
  }))
    data.set(k, v);
  data.set(
    "logo",
    new File(["image fixture"], "logo.png", { type: "image/png" }),
  );
  return data;
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.jar.clear();
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://unit-test.supabase.co");
  vi.stubEnv(
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "sb_publishable_unit_test_only",
  );
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", serverKey);
  vi.stubEnv("PAYMENT_PROVIDER", "midtrans");
  vi.stubEnv("MIDTRANS_SERVER_KEY", "unit-test-only");
  vi.stubEnv("MIDTRANS_IS_PRODUCTION", "false");
  vi.stubEnv("DEMO_MODE", "false");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "");
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    update: vi.fn(),
    maybeSingle: mocks.lookup.mockResolvedValue({ data: null, error: null }),
    single: vi.fn(async () => ({ data: { amount: 10000 }, error: null })),
    then: (resolve: (value: unknown) => unknown) => resolve({ error: null }),
  };
  query.select.mockReturnValue(query);
  query.eq.mockReturnValue(query);
  query.update.mockReturnValue(query);
  mocks.client.mockReturnValue({ from: () => query, rpc: mocks.rpc });
  mocks.rpc.mockImplementation(async (name: string) => ({
    error: null,
    data:
      name === "guest_rate_limit"
        ? true
        : { reference: id, order: `pa-${id}`, reused: false },
  }));
  mocks.upload.mockResolvedValue(`${id}/${id}.webp`);
  mocks.snap.mockImplementation(function () {
    return { createTransaction: mocks.transaction };
  });
  mocks.transaction.mockResolvedValue({
    redirect_url: "https://app.sandbox.midtrans.com/snap/v2/vtweb/unit-test",
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("unauthenticated first payment with real guest guards and checkout orchestration", () => {
  it.each(["new", "existing"])(
    "%s brand reaches iPaymu only after a trusted local order exists",
    async (kind) => {
      vi.stubEnv("PAYMENT_PROVIDER", "ipaymu");
      vi.stubEnv("IPAYMU_ENVIRONMENT", "sandbox");
      vi.stubEnv("IPAYMU_VA", "123456");
      vi.stubEnv("IPAYMU_API_KEY", "unit-test-key");
      vi.stubEnv("NEXT_PUBLIC_APP_URL", origin);
      const external = vi.fn(async () => {
        expect(mocks.rpc).toHaveBeenCalledWith(
          "create_guest_checkout",
          expect.objectContaining({
            p_data: expect.objectContaining({
              provider: "ipaymu",
              provider_environment: "sandbox",
            }),
            p_email: null,
          }),
        );
        return Response.json({
          Status: 200,
          Data: {
            SessionID: "unit-test",
            Url: "https://sandbox.ipaymu.com/payment/unit-test",
          },
        });
      });
      vi.stubGlobal("fetch", external);
      await begin(request("/api/guest/session"));
      if (kind === "existing")
        mocks.lookup.mockResolvedValue({
          data: { id, status: "active", normalized_domain: "existing.example" },
        });
      const r =
        kind === "new"
          ? await submit(
              request("/api/submissions", form({ contact_email: "" })),
            )
          : await contribute(
              new Request(`${origin}/api/payments`, {
                method: "POST",
                headers: {
                  origin,
                  "x-forwarded-host": "paling-atas.vercel.app",
                  "content-type": "application/json",
                },
                body: JSON.stringify({
                  brand_id: id,
                  amount: 10000,
                  request_key: id,
                }),
              }),
            );
      expect(r.status).toBe(200);
      expect((await r.json()).url).toBe(
        "https://sandbox.ipaymu.com/payment/unit-test",
      );
      expect(external).toHaveBeenCalledOnce();
      expect(mocks.snap).not.toHaveBeenCalled();
      expect(mocks.auth).not.toHaveBeenCalled();
    },
  );
  it.each([undefined, "another-payer@gmail.com"])(
    "existing active brand goes directly to Midtrans from a new session with email %s",
    async (contact_email) => {
      await begin(request("/api/guest/session"));
      mocks.lookup.mockResolvedValue({
        data: { id, status: "active", normalized_domain: "existing.example" },
        error: null,
      });
      const r = await contribute(
        new Request(`${origin}/api/payments`, {
          method: "POST",
          headers: {
            origin,
            "x-forwarded-host": "paling-atas.vercel.app",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            brand_id: id,
            amount: 10000,
            request_key: id,
            contact_email,
          }),
        }),
      );
      expect(r.status).toBe(200);
      expect((await r.json()).url).toBe(
        "https://app.sandbox.midtrans.com/snap/v2/vtweb/unit-test",
      );
      expect(mocks.rpc).toHaveBeenCalledWith(
        "create_guest_checkout",
        expect.objectContaining({
          p_brand: id,
          p_email: contact_email || null,
        }),
      );
      expect(mocks.transaction).toHaveBeenCalledOnce();
      expect(mocks.auth).not.toHaveBeenCalled();
    },
  );
  it("new brand goes directly to Midtrans without email", async () => {
    await begin(request("/api/guest/session"));
    const r = await submit(
      request("/api/submissions", form({ contact_email: "" })),
    );
    expect(r.status).toBe(200);
    expect((await r.json()).url).toContain("midtrans.com/snap");
    expect(mocks.rpc).toHaveBeenCalledWith(
      "create_guest_checkout",
      expect.objectContaining({ p_email: null }),
    );
    expect(mocks.auth).not.toHaveBeenCalled();
  });
  it("creates a guest session and first payment on the deployed origin, then reaches Midtrans", async () => {
    const session = await begin(request("/api/guest/session"));
    expect(session.status).toBe(200);
    expect(mocks.jar.has("pa_guest")).toBe(true);
    const response = await submit(request("/api/submissions", form()));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      url: "https://app.sandbox.midtrans.com/snap/v2/vtweb/unit-test",
    });
    expect(mocks.auth).not.toHaveBeenCalled();
    expect(mocks.client.mock.calls.every((args) => args[1] === serverKey)).toBe(
      true,
    );
    expect(mocks.rpc).toHaveBeenCalledWith(
      "create_guest_checkout",
      expect.objectContaining({
        p_brand: null,
        p_amount: 10000,
        p_email: "guest@gmail.com",
        p_session: hashToken(mocks.jar.get("pa_guest")!),
        p_data: expect.objectContaining({
          provider: "midtrans",
          normalized_domain: "guest.example",
        }),
      }),
    );
    expect(mocks.snap).toHaveBeenCalledWith(
      expect.objectContaining({ isProduction: false }),
    );
    expect(mocks.transaction).toHaveBeenCalledExactlyOnceWith({
      transaction_details: { order_id: `pa-${id}`, gross_amount: 10000 },
      callbacks: { finish: `${origin}/payment/${id}` },
    });
  });
  it("rejects cross-origin requests before database access or Midtrans", async () => {
    const response = await begin(
      request("/api/guest/session", undefined, "https://evil.example"),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Akses ditolak." });
    expect(mocks.client).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it.each([
    "total_spend",
    "status",
    "verification_status",
    "created_by",
    "user_id",
    "role",
    "redirect_url",
  ])(
    "rejects the guest override %s without creating a payment",
    async (field) => {
      await begin(request("/api/guest/session"));
      const response = await submit(
        request("/api/submissions", form({ [field]: "malicious" })),
      );
      expect(response.status).toBe(400);
      expect(
        mocks.rpc.mock.calls.some(([name]) => name === "create_guest_checkout"),
      ).toBe(false);
      expect(mocks.transaction).not.toHaveBeenCalled();
    },
  );
  it("still requires a server-issued guest session, not an Auth account", async () => {
    expect((await submit(request("/api/submissions", form()))).status).toBe(
      400,
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it("rate limits remain 429 instead of being confused with an Origin rejection", async () => {
    mocks.rpc.mockResolvedValue({ data: false, error: null });
    expect((await begin(request("/api/guest/session"))).status).toBe(429);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
