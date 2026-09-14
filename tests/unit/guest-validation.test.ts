import { describe, it, expect, vi, beforeEach } from "vitest";
import { guestSubmissionSchema, safeWebsite } from "../../src/lib/validation";
import { limitedBody } from "../../src/lib/guest";
const submission = {
  name: "Kopi Nusantara",
  website: "https://www.kopi.example",
  tagline: "Coffee for everyone",
  description: "UMKM coffee from Indonesia",
  category_id: "10000000-0000-4000-8000-000000000001",
  contact_email: "owner@gmail.com",
  amount: "10000",
  request_key: "20000000-0000-4000-8000-000000000001",
  company_fax: "",
};
describe("guest submission validation", () => {
  it("accepts Rp10.000 and consumer email without identity", () =>
    expect(guestSubmissionSchema.parse(submission).amount).toBe(10000));
  it.each(["gmail.com", "outlook.com", "yahoo.com"])("accepts %s", (domain) =>
    expect(
      guestSubmissionSchema.safeParse({
        ...submission,
        contact_email: `umkm@${domain}`,
      }).success,
    ).toBe(true),
  );
  it.each([
    { amount: "9999" },
    { contact_email: "not-an-email" },
    { total_spend: 100000 },
    { status: "paid" },
    { verification_status: "verified" },
    { created_by: "forged" },
    { company_fax: "bot" },
    { instagram: "javascript:alert(1)" },
  ])("rejects %j", (extra) =>
    expect(
      guestSubmissionSchema.safeParse({ ...submission, ...extra }).success,
    ).toBe(false),
  );
  it.each([
    "javascript:alert(1)",
    "https://user:pass@example.com",
    "http://127.0.0.1",
    "http://localhost",
    "data:text/html,hello",
  ])("rejects unsafe website %s", (url) =>
    expect(() => safeWebsite(url)).toThrow(),
  );
  it("normalizes domain aliases", () => {
    expect(safeWebsite("https://WWW.Example.com/path").domain).toBe(
      "example.com",
    );
    expect(safeWebsite("https://example.com./").domain).toBe("example.com");
  });
  it.each([undefined, null, ""])(
    "allows absent receipt email %s",
    (contact_email) => {
      expect(
        guestSubmissionSchema.parse({ ...submission, contact_email })
          .contact_email,
      ).toBeNull();
    },
  );
  it("bounds actual streamed body without Content-Length", async () => {
    await expect(
      limitedBody(
        new Request("https://local.test", {
          method: "POST",
          body: "x".repeat(100),
        }),
        20,
      ),
    ).rejects.toThrow("BODY_TOO_LARGE");
  });
});
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), revalidate: vi.fn() }));
vi.mock("../../src/lib/supabase", () => ({
  service: () => ({ rpc: mocks.rpc }),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
import { settlePayment } from "../../src/lib/payments/settle";
beforeEach(() => {
  vi.clearAllMocks();
});
it("settlement does not depend on an email provider", async () => {
  vi.stubEnv("RESEND_API_KEY", "");
  mocks.rpc.mockResolvedValue({ data: { paid: true }, error: null });
  await expect(
    settlePayment({
      order: "pa-test",
      amount: 10000,
      transaction: "mock-test",
      status: "paid",
      event: "event",
    }),
  ).resolves.toEqual({ paid: true });
  expect(mocks.rpc).toHaveBeenCalledWith(
    "settle_payment",
    expect.objectContaining({ p_status: "paid" }),
  );
  vi.unstubAllEnvs();
});
