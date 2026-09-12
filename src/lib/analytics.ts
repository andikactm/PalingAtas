export type AnalyticsEvent =
  | "homepage_view"
  | "brand_search"
  | "submit_started"
  | "submit_completed"
  | "brand_approved"
  | "payment_started"
  | "payment_paid"
  | "rank_target_selected"
  | "brand_profile_view"
  | "external_brand_click"
  | "share_clicked";
type Properties = Record<string, string | number | boolean>;
// Opt-in hook only. No third-party tracker, identifying properties, or persistence by default.
export function analytics(event: AnalyticsEvent, properties: Properties = {}) {
  if (typeof window !== "undefined")
    window.dispatchEvent(
      new CustomEvent("palingatas:analytics", {
        detail: { event, properties },
      }),
    );
}
