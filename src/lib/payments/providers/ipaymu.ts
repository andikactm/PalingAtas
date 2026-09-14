import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { CONFIG } from "../../config";
import type { PaymentProvider, VerifiedPayment } from "../provider";

export function ipaymuConfig() {
  const environment = process.env.IPAYMU_ENVIRONMENT;
  const va = process.env.IPAYMU_VA?.trim();
  const apiKey = process.env.IPAYMU_API_KEY?.trim();
  if (
    (environment !== "sandbox" && environment !== "production") ||
    !va ||
    !/^\d+$/.test(va) ||
    !apiKey
  )
    throw new Error("PAYMENT_CONFIGURATION_REQUIRED");
  return {
    environment,
    va,
    apiKey,
    baseUrl:
      environment === "sandbox"
        ? "https://sandbox.ipaymu.com"
        : "https://my.ipaymu.com",
  };
}

// Sign exactly the serialized bytes sent in the POST, not a reserialized object.
// https://docs.ipaymu.com/en/docs/signature
export function signIpaymuRequest(
  method: string,
  va: string,
  body: string,
  apiKey: string,
) {
  const hash = createHash("sha256").update(body).digest("hex");
  return createHmac("sha256", apiKey)
    .update(`${method.toUpperCase()}:${va}:${hash}:${apiKey}`)
    .digest("hex");
}

const responseSchema = z.object({
  Status: z.literal(200),
  Data: z.object({
    SessionID: z.string().regex(/^[a-zA-Z0-9-]{1,100}$/),
    Url: z.url(),
  }),
});
function callbackOrigin() {
  const url = new URL(process.env.NEXT_PUBLIC_APP_URL || "invalid");
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error("PAYMENT_CONFIGURATION_REQUIRED");
  return url.origin;
}

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
const integerFields = new Set([
  "trx_id",
  "status_code",
  "transaction_status_code",
  "paid_off",
]);
// iPaymu normalizes both form/JSON callbacks, then PHP-ksort sorts the top-level
// keys. Amounts, payment numbers (including leading zeros), and other fields
// remain strings. Never log this object: callbacks may contain buyer data/VA.
export function normalizeIpaymuCallback(raw: unknown): Record<string, Json> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new Error("INVALID_CALLBACK");
  const result: Record<string, Json> = Object.create(null);
  for (const [key, value] of Object.entries(raw)) {
    if (key === "signature") continue;
    if (key === "additional_info") {
      if (value === "[]") result[key] = [];
      else if (Array.isArray(value)) result[key] = value;
      else throw new Error("INVALID_CALLBACK");
    } else if (integerFields.has(key)) {
      if (
        !/^-?\d+$/.test(String(value)) ||
        !Number.isSafeInteger(Number(value))
      )
        throw new Error("INVALID_CALLBACK");
      result[key] = Number(value);
    } else if (key === "is_escrow") {
      if (![true, false, "true", "false", "1", "0", 1, 0].includes(value))
        throw new Error("INVALID_CALLBACK");
      result[key] =
        value === true || value === "true" || value === "1" || value === 1;
    } else {
      if (
        value !== null &&
        !["string", "number", "boolean"].includes(typeof value)
      )
        throw new Error("INVALID_CALLBACK");
      result[key] = String(value);
    }
  }
  result.additional_info ??= [];
  return Object.fromEntries(
    Object.keys(result)
      .sort()
      .map((key) => [key, result[key]]),
  );
}
export function ipaymuCallbackJson(raw: unknown) {
  return JSON.stringify(normalizeIpaymuCallback(raw)).replace(/\//g, "\\/");
}
export class InvalidIpaymuCallback extends Error {}
export function verifyIpaymuCallback(
  raw: unknown,
  headers: Headers,
): VerifiedPayment & { session: string } {
  const config = ipaymuConfig();
  try {
    const signature = headers.get("x-signature") || "";
    const timestamp = headers.get("x-timestamp") || "";
    const external = headers.get("x-external-id") || "";
    // Headers are required, but are not part of iPaymu's documented HMAC input.
    // No short freshness window: legitimate delayed callbacks must still settle.
    if (
      !/^[a-f0-9]{64}$/i.test(signature) ||
      !Number.isFinite(Date.parse(timestamp)) ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(external)
    )
      throw new Error();
    const data = normalizeIpaymuCallback(raw);
    const json = ipaymuCallbackJson(raw);
    // PHP json_encode can also escape Unicode; support its documented wire
    // representation without dropping or trusting any unsigned payload fields.
    const phpJson = json.replace(
      /[\u0080-\uffff]/g,
      (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`,
    );
    const received = Buffer.from(signature, "hex");
    if (
      ![json, phpJson].some((text) =>
        timingSafeEqual(
          received,
          createHmac("sha256", config.va).update(text).digest(),
        ),
      )
    )
      throw new Error();
    const order = String(data.reference_id || "");
    if (
      !/^pa-[a-f0-9-]{36}$/.test(order) ||
      (data.referenceId && data.referenceId !== order) ||
      typeof data.trx_id !== "number" ||
      data.trx_id <= 0 ||
      typeof data.sid !== "string" ||
      !/^[a-zA-Z0-9-]{1,100}$/.test(data.sid)
    )
      throw new Error();
    if (data.merchant && data.merchant !== config.va) throw new Error();
    if (
      data.is_sandbox !== undefined &&
      data.is_sandbox !==
        (config.environment === "sandbox" ? "true" : "false") &&
      data.is_sandbox !== (config.environment === "sandbox" ? "1" : "0")
    )
      throw new Error();
    // sub_total is the product amount, not the merchant's net paid_off after fees.
    // Decimal .00 is accepted exactly; non-integer currency is never rounded.
    if (
      typeof data.sub_total !== "string" ||
      !/^\d+(?:\.0+)?$/.test(data.sub_total)
    )
      throw new Error();
    const amount = Number(data.sub_total);
    if (
      !Number.isSafeInteger(amount) ||
      amount < CONFIG.MIN_INITIAL_SPEND ||
      amount > CONFIG.MAX_PAYMENT
    )
      throw new Error();
    const status =
      data.status_code === 1 &&
      ["berhasil", "success"].includes(String(data.status))
        ? "paid"
        : data.status_code === 0 && data.status === "pending"
          ? "pending"
          : data.status_code === -2 && data.status === "expired"
            ? "expired"
            : null;
    // Fail closed on undocumented/contradictory statuses; never guess "paid".
    if (!status) throw new Error();
    const transaction = `ipaymu:${config.environment}:${data.trx_id}`;
    return {
      order,
      transaction,
      amount,
      status,
      event: `${transaction}:${data.status_code}`,
      session: data.sid,
    };
  } catch {
    throw new InvalidIpaymuCallback("Invalid callback");
  }
}

export const ipaymuProvider: PaymentProvider = {
  async createPayment(order, amount, reference) {
    if (
      !Number.isSafeInteger(amount) ||
      amount < CONFIG.MIN_INITIAL_SPEND ||
      amount > CONFIG.MAX_PAYMENT
    )
      throw new Error("INVALID_AMOUNT");
    if (
      !/^pa-[a-f0-9-]{36}$/.test(order) ||
      !reference ||
      !/^[a-f0-9-]{36}$/.test(reference)
    )
      throw new Error("INVALID_PAYMENT_REFERENCE");
    const { va, apiKey, baseUrl } = ipaymuConfig();
    const origin = callbackOrigin();
    const statusUrl = `${origin}/payment/${reference}`;
    const body = JSON.stringify({
      product: ["PalingAtas Promotional Spend"],
      qty: [1],
      price: [amount],
      description: ["Promosi posisi brand di PalingAtas"],
      returnUrl: statusUrl,
      cancelUrl: statusUrl,
      notifyUrl: `${origin}/api/payments/ipaymu/callback`,
      referenceId: order,
      feeDirection: "MERCHANT",
    });
    try {
      const response = await fetch(`${baseUrl}/api/v2/payment`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          va,
          signature: signIpaymuRequest("POST", va, body, apiKey),
          timestamp: new Date().toISOString().replace(/\D/g, "").slice(0, 14),
        },
        body,
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error();
      const result = responseSchema.parse(await response.json());
      const url = new URL(result.Data.Url);
      if (
        url.origin !== baseUrl ||
        url.username ||
        url.password ||
        !url.pathname.startsWith("/payment/")
      )
        throw new Error();
      return { url: url.href, metadata: { session_id: result.Data.SessionID } };
    } catch {
      // Never propagate remote response text, headers or fetch errors (credentials).
      throw new Error("PAYMENT_CREATION_UNAVAILABLE");
    }
  },
  async verifyWebhook(body, headers) {
    if (!headers) throw new InvalidIpaymuCallback("Invalid callback");
    return verifyIpaymuCallback(body, headers);
  },
  async getPaymentStatus() {
    // V1 is signed-callback authoritative. Status UI polls the local database.
    throw new Error("Provider status lookup unavailable");
  },
};
