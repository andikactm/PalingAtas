export interface Category {
  id: string;
  name: string;
  slug: string;
  icon: string;
  description: string;
  is_active: boolean;
  display_order: number;
}
export interface Brand {
  id: string;
  slug: string;
  name: string;
  website_url: string;
  normalized_domain: string;
  tagline: string;
  description: string;
  logo_path: string | null;
  category_id: string;
  status: string;
  verification_status: string;
  total_spend: number;
  total_spend_reached_at: string;
  total_clicks: number;
  highest_overall_rank: number | null;
  highest_category_rank: number | null;
  created_at: string;
  published_at: string | null;
  rank: number;
  category_rank: number;
  category_name: string;
  category_slug: string;
  spend: number;
  rejection_reason?: string;
}
export interface Activity {
  id: string;
  type: string;
  brand_id: string;
  old_rank: number | null;
  new_rank: number | null;
  amount: number;
  created_at: string;
  brand_name: string;
  brand_slug: string;
}
export interface Payment {
  id: string;
  brand_id: string;
  provider: string;
  provider_order_id: string;
  provider_transaction_id: string | null;
  amount: number;
  status: string;
  purpose: string;
  created_at: string;
  paid_at: string | null;
  checkout_url: string | null;
  target_rank: number | null;
  target_scope: string | null;
  target_total_snapshot: number | null;
}
