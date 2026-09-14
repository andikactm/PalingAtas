import "server-only";
import midtrans from "midtrans-client";
import { appUrl } from "../config";
import { ipaymuProvider } from "./providers/ipaymu";
export interface VerifiedPayment {
  order: string;
  transaction: string;
  amount: number;
  status: string;
  event: string;
}
export interface PaymentProvider {
  createPayment(
    order: string,
    amount: number,
    reference?: string,
    origin?: string,
  ): Promise<{ url: string; metadata?: Record<string, string> }>;
  verifyWebhook(body: unknown, headers?: Headers): Promise<VerifiedPayment>;
  getPaymentStatus(order: string): Promise<VerifiedPayment>;
}
function snap() {
  if (!process.env.MIDTRANS_SERVER_KEY)
    throw new Error("Midtrans belum dikonfigurasi.");
  return new midtrans.Snap({
    isProduction: process.env.MIDTRANS_IS_PRODUCTION === "true",
    serverKey: process.env.MIDTRANS_SERVER_KEY,
  });
}
function verified(value: {
  order_id: string;
  transaction_id: string;
  gross_amount: string;
  transaction_status: string;
  fraud_status?: string;
  currency?: string;
}): VerifiedPayment {
  if (value.currency && value.currency !== "IDR")
    throw new Error("Invalid currency");
  const amount = Number(value.gross_amount);
  if (!Number.isSafeInteger(amount)) throw new Error("Invalid amount");
  const state = value.transaction_status;
  const status =
    state === "settlement" ||
    (state === "capture" && value.fraud_status === "accept")
      ? "paid"
      : (
          {
            pending: "pending",
            deny: "denied",
            cancel: "cancelled",
            expire: "expired",
            failure: "failed",
            refund: "refunded",
            partial_refund: "refunded",
          } as Record<string, string>
        )[state] || "pending";
  return {
    order: value.order_id,
    transaction: value.transaction_id,
    amount,
    status,
    event: `${value.transaction_id}:${state}:${value.fraud_status || ""}`,
  };
}
const real: PaymentProvider = {
  async createPayment(order, amount, reference, origin = appUrl()) {
    const result = await snap().createTransaction({
      transaction_details: { order_id: order, gross_amount: amount },
      callbacks: {
        finish: reference
          ? `${origin}/payment/${reference}`
          : `${origin}/dashboard/payments`,
      },
    });
    return { url: result.redirect_url };
  },
  async verifyWebhook(body) {
    // Official SDK notification() retrieves status directly from authenticated Midtrans API.
    return verified(await snap().transaction.notification(body));
  },
  async getPaymentStatus(order) {
    return verified(await snap().transaction.status(order));
  },
};
export const isMock = () =>
  process.env.PAYMENT_PROVIDER === "mock" &&
  process.env.NODE_ENV !== "production";
export function paymentProviderName(): "mock" | "midtrans" | "ipaymu" {
  const name = process.env.PAYMENT_PROVIDER || "midtrans";
  if (!["mock", "midtrans", "ipaymu"].includes(name))
    throw new Error("PAYMENT_CONFIGURATION_REQUIRED");
  return name as "mock" | "midtrans" | "ipaymu";
}
export function provider(): PaymentProvider {
  const name = paymentProviderName();
  if (name === "ipaymu") return ipaymuProvider;
  if (process.env.PAYMENT_PROVIDER === "mock") {
    if (process.env.NODE_ENV === "production")
      throw new Error("Mock forbidden in production");
    return {
      async createPayment(order, amount, reference) {
        return {
          url: reference
            ? `/payment/${reference}`
            : `/dashboard/payments?mock=${encodeURIComponent(order)}`,
        };
      },
      async verifyWebhook() {
        throw new Error("Mock has no public webhook");
      },
      async getPaymentStatus() {
        throw new Error("Use authenticated local mock settlement");
      },
    };
  }
  return real;
}
export { real as midtransProvider };
