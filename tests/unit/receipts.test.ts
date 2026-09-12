import { it, expect, vi, beforeEach } from "vitest";
const mocks = vi.hoisted(() => ({ single: vi.fn(), send: vi.fn() }));
vi.mock("../../src/lib/supabase", () => ({
  service: () => ({
    from: () => ({ select: () => ({ eq: () => ({ single: mocks.single }) }) }),
  }),
}));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: mocks.send };
  },
}));
import { sendReceipt } from "../../src/lib/receipts";
const job = {
  id: "job",
  payment_id: "payment",
  brand_id: "brand",
  recipient_email: "test@example.test",
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});
it("defers receipt without SMTP/Resend and logs no contact", async () => {
  vi.stubEnv("RESEND_API_KEY", "");
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  expect(await sendReceipt(job)).toBe(false);
  expect(mocks.send).not.toHaveBeenCalled();
  expect(JSON.stringify(log.mock.calls)).not.toContain(job.recipient_email);
  log.mockRestore();
});
it("mail provider failure cannot invoke a financial mutation", async () => {
  vi.stubEnv("RESEND_API_KEY", "test-only");
  vi.stubEnv("EMAIL_FROM", "test@example.test");
  mocks.single
    .mockResolvedValueOnce({
      data: {
        amount: 10000,
        status: "paid",
        purpose: "topup",
        public_reference: "reference",
      },
    })
    .mockResolvedValueOnce({ data: { name: "Fixture", created_by: null } });
  mocks.send.mockResolvedValue({ error: { message: "provider unavailable" } });
  await expect(sendReceipt(job)).rejects.toThrow("RECEIPT_DELIVERY_FAILED");
  expect(mocks.send).toHaveBeenCalledTimes(1);
  vi.unstubAllEnvs();
});
