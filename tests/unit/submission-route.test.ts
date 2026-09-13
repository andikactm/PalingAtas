import { beforeEach, describe, it, expect, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  guard: vi.fn(),
  query: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  create: vi.fn(),
  open: vi.fn(),
  recover: vi.fn(),
}));
vi.mock("@/lib/guest", async (original) => ({
  ...(await original<typeof import("../../src/lib/guest")>()),
  guestGuard: mocks.guard,
  checkBot: vi.fn(),
}));
vi.mock("@/lib/logo", () => ({ uploadLogo: mocks.upload }));
vi.mock("@/lib/supabase", () => ({
  service: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: mocks.query }) }),
    }),
    storage: { from: () => ({ remove: mocks.remove }) },
  }),
}));
vi.mock("@/lib/payments/checkout", () => ({
  createGuestOrder: mocks.create,
  openCheckout: mocks.open,
}));
import { POST } from "../../src/app/api/submissions/route";
vi.mock("@/lib/payments/recovery", () => ({ recoverDomain: mocks.recover }));
const id = "10000000-0000-4000-8000-000000000001";
function request(extra: Record<string, string> = {}) {
  const form = new FormData();
  for (const [k, v] of Object.entries({
    name: "Guest Coffee",
    website: "https://www.guest.example",
    tagline: "Coffee for everyone",
    description: "A valid guest brand description",
    contact_email: "owner@gmail.com",
    category_id: id,
    amount: "10000",
    request_key: id,
    ...extra,
  }))
    form.set(k, v);
  form.set("logo", new File(["test bytes"], "test.png", { type: "image/png" }));
  return new Request("http://localhost:3000/api/submissions", {
    method: "POST",
    headers: { origin: "http://localhost:3000" },
    body: form,
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.guard.mockResolvedValue("a".repeat(64));
  mocks.query.mockResolvedValue({ data: null });
  mocks.upload.mockResolvedValue(`${id}/${id}.webp`);
  mocks.create.mockResolvedValue({
    reference: id,
    order: "order",
    reused: false,
  });
  mocks.open.mockResolvedValue({ url: `/payment/${id}` });
});
describe("guest submission endpoint", () => {
  it("creates pending checkout without an Auth identity", async () => {
    expect((await POST(request())).status).toBe(200);
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        normalized_domain: "guest.example",
        logo_path: `${id}/${id}.webp`,
      }),
      null,
      10000,
      "owner@gmail.com",
      "a".repeat(64),
      id,
    );
  });
  it.each<Record<string, string>>([
    { total_spend: "900000" },
    { status: "paid" },
    { verification_status: "verified" },
    { created_by: id },
    { amount: "9999" },
  ])("rejects hostile fields %j before upload", async (extra) => {
    expect((await POST(request(extra))).status).toBe(400);
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("active duplicate offers top-up without revealing contact", async () => {
    mocks.query
      .mockResolvedValueOnce({ data: null })
      .mockResolvedValueOnce({ data: { id } });
    mocks.recover.mockResolvedValue(
      Response.json(
        { error: "Brand ini sudah ada di PalingAtas.", slug: "guest-coffee" },
        { status: 409 },
      ),
    );
    const r = await POST(request());
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({
      error: "Brand ini sudah ada di PalingAtas.",
      slug: "guest-coffee",
    });
    expect(mocks.upload).not.toHaveBeenCalled();
  });
  it("recovers a duplicate pending domain without uploading or creating another brand", async () => {
    mocks.query
      .mockResolvedValueOnce({ data: null })
      .mockResolvedValueOnce({ data: { id } });
    mocks.recover.mockResolvedValue(
      Response.json({
        code: "PENDING_PAYMENT_EXISTS",
        reference: id,
        url: `/payment/${id}`,
      }),
    );
    const r = await POST(request());
    expect(r.status).toBe(200);
    expect((await r.json()).reference).toBe(id);
    expect(mocks.recover).toHaveBeenCalledWith(
      "guest.example",
      "a".repeat(64),
      "owner@gmail.com",
      10000,
      id,
      expect.any(Request),
    );
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("returns a controlled error if duplicate recovery fails", async () => {
    mocks.query
      .mockResolvedValueOnce({ data: null })
      .mockResolvedValueOnce({ data: { id } });
    mocks.recover.mockRejectedValue(new Error("SERVICE_UNAVAILABLE"));
    expect((await POST(request())).status).toBe(503);
  });
  it("request retry returns the same checkout without another upload", async () => {
    mocks.query.mockResolvedValue({
      data: { public_reference: id, guest_session_hash: "a".repeat(64) },
    });
    expect(await (await POST(request())).json()).toEqual({
      url: `/payment/${id}`,
    });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
  });
  it("cannot reuse another guest request key", async () => {
    mocks.query.mockResolvedValue({
      data: { public_reference: id, guest_session_hash: "b".repeat(64) },
    });
    expect((await POST(request())).status).toBe(403);
    expect(mocks.upload).not.toHaveBeenCalled();
  });
  it("database failure removes only the newly uploaded logo", async () => {
    mocks.create.mockRejectedValue(new Error("unavailable"));
    expect((await POST(request())).status).toBe(400);
    expect(mocks.remove).toHaveBeenCalledWith([`${id}/${id}.webp`]);
  });
});
