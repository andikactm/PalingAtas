import { CONFIG } from "./config";
export type Mode = "all-time" | "today";
export interface RankEntry {
  id: string;
  category_id: string;
  total_spend: number;
  total_spend_reached_at: string;
  status: string;
}
export function rankEntries<T extends RankEntry>(
  entries: T[],
  category?: string,
): (T & { rank: number })[] {
  return entries
    .filter(
      (b) =>
        b.status === "active" &&
        b.total_spend > 0 &&
        (!category || b.category_id === category),
    )
    .sort(
      (a, b) =>
        b.total_spend - a.total_spend ||
        a.total_spend_reached_at.localeCompare(b.total_spend_reached_at) ||
        a.id.localeCompare(b.id),
    )
    .map((b, i) => ({ ...b, rank: i + 1 }));
}
export function wibDayBounds(now = new Date()) {
  const local = new Date(now.getTime() + 7 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const start = new Date(`${local}T00:00:00+07:00`);
  return {
    start: start.toISOString(),
    end: new Date(start.getTime() + 86_400_000).toISOString(),
  };
}
export function requiredSpend(
  current: number,
  target: number,
  currentRank: number | null,
  targetRank: number,
) {
  if (!Number.isSafeInteger(targetRank) || targetRank < 1)
    throw new Error("Target tidak valid.");
  if (currentRank && currentRank <= targetRank)
    return {
      state: "achieved" as const,
      current_total: current,
      target_total: target,
      required_total: current,
      additional: 0,
      estimated_rank: currentRank,
    };
  const required = Math.max(
    current + CONFIG.MIN_TOP_UP,
    target + CONFIG.MIN_RANK_INCREMENT,
  );
  return {
    state: "available" as const,
    current_total: current,
    target_total: target,
    required_total: required,
    additional: required - current,
    estimated_rank: targetRank,
  };
}
export function validateAmount(amount: number) {
  return (
    Number.isSafeInteger(amount) &&
    amount >= CONFIG.MIN_TOP_UP &&
    amount <= CONFIG.MAX_PAYMENT
  );
}
