export const CONFIG = {
  MIN_INITIAL_SPEND: 10_000,
  MIN_TOP_UP: 10_000,
  MIN_RANK_INCREMENT: 10_000,
  TIMEZONE: "Asia/Jakarta",
  MOUNTAIN_VISIBLE_RANKS: 24,
  PAGE_SIZE: 50,
  MAX_PAYMENT: 1_000_000_000,
  MAX_LOGO_BYTES: 2_000_000,
} as const;
export const DISCLOSURE =
  "Peringkat ditentukan berdasarkan total promotional spend di PalingAtas, bukan kualitas, popularitas, revenue, market share, atau endorsement editorial.";
export const currency = (amount: number) =>
  `Rp${new Intl.NumberFormat("id-ID").format(amount)}`;
export const number = (value: number) =>
  new Intl.NumberFormat("id-ID").format(value);
export const appUrl = () =>
  process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
