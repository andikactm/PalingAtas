import { z } from "zod";
export function safeWebsite(raw: string) {
  const url = new URL(raw);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    !url.hostname.includes(".") ||
    url.hostname === "localhost" ||
    url.hostname.endsWith(".localhost") ||
    /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname) ||
    url.hostname.includes(":")
  )
    throw new Error("Gunakan URL website http/https yang valid.");
  return {
    url: url.toString(),
    domain: url.hostname
      .toLowerCase()
      .replace(/\.$/, "")
      .replace(/^www\./, ""),
  };
}
export const submissionSchema = z.object({
  name: z.string().trim().min(2).max(60),
  website: z
    .string()
    .max(500)
    .refine((v) => {
      try {
        safeWebsite(v);
        return true;
      } catch {
        return false;
      }
    }, "URL tidak valid."),
  tagline: z.string().trim().min(5).max(120),
  description: z.string().trim().min(10).max(1200),
  category_id: z.string().uuid(),
  contact_email: z.email().max(254),
  instagram: z
    .string()
    .max(500)
    .refine((v) => !v || (/^https?:\/\//i.test(v) && URL.canParse(v)))
    .optional(),
  linkedin: z
    .string()
    .max(500)
    .refine((v) => !v || (/^https?:\/\//i.test(v) && URL.canParse(v)))
    .optional(),
});
export const guestSubmissionSchema = submissionSchema
  .extend({
    contact_email: z
      .union([z.email().max(254), z.literal("")])
      .nullish()
      .transform((v) => v || null),
    amount: z.coerce.number().int().min(10000).max(1000000000),
    request_key: z.uuid(),
    company_fax: z.literal("").optional(),
    bot_token: z.string().max(2048).optional(),
  })
  .strict();
export const guestTopupSchema = z
  .object({
    brand_id: z.uuid(),
    amount: z.number().int().min(10000).max(1000000000),
    contact_email: z
      .union([z.email().max(254), z.literal("")])
      .nullish()
      .transform((v) => v || null),
    request_key: z.uuid(),
    scope: z.enum(["overall", "category"]).optional(),
    rank: z.number().int().min(1).max(1000000).optional(),
    company_fax: z.literal("").optional(),
    bot_token: z.string().max(2048).optional(),
  })
  .strict()
  .refine((v) => Boolean(v.scope) === Boolean(v.rank));
