export interface Client {
  id: string;
  tenant_id?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  emails?: string[];
  phone?: string;
  instagram?: string;
  /** Set when the lead is marked dialled from the pipeline. */
  dialed_at?: string | null;
  lifecycle_state: 'cold_lead' | 'engaged' | 'booked' | 'no_show' | 'no_close' | 'active' | 'offboarding' | 'dead';
  /** Booked cards, on the board list: the sales call the card waits on (naive UTC). */
  booked_call?: { call_at: string; booked_at: string } | null;
  source_channel?: 'organic' | 'paid' | null;
  source_funnel_id?: string | null;
  last_activity_at?: string;
  stripe_customer_id?: string;
  estimated_mrr: number;
  lifetime_revenue_cents?: number;
  notes?: string;
  /** Intelligence ladder slot + manual payment-plan tracking (from PATCH client). */
  offer_enrollment?: {
    slot: string;
    name_snapshot?: string | null;
    total_cents?: number;
    paid_cents?: number;
    currency?: string;
    notes?: string | null;
    balance_cents?: number;
  } | null;
  meta?: Record<string, any>;
  // Program tracking fields
  program_start_date?: string;
  program_duration_days?: number;
  program_end_date?: string;
  program_progress_percent?: number;
  /** Lead score 0-100 (backend lead_score.py); null for non-lead stages or not yet scored. */
  lead_score?: number | null;
  lead_score_band?: 'high' | 'medium' | 'low' | null;
  lead_score_factors?: LeadScoreFactor[] | null;
  lead_score_at?: string | null;
  /** Operator pin: overrides the band. */
  lead_priority_override?: 'high' | 'low' | null;
  created_at: string;
  updated_at: string;
}

export interface LeadScoreFactor {
  key: string;
  label: string;
  points: number;
  detail?: string;
}

export interface ClientPayment {
  id: string;
  stripe_id: string | null;  // null for manual payments
  amount_cents: number;
  amount: number;
  revenue_cents?: number | null;
  revenue?: number | null;
  currency: string;
  status: string;
  created_at: string | null;
  receipt_url: string | null;
  subscription_id: string | null;
  invoice_id?: string | null;
  type?: string | null;  // 'stripe_payment', 'treasury_transaction', 'manual_payment', 'whop'
  description?: string | null;  // For manual payments
  payment_method?: string | null;  // For manual payments
}

export interface ClientPaymentsResponse {
  client_id: string;
  total_amount_paid_cents: number;
  total_amount_paid: number;
  payments: ClientPayment[];
}

/** Health score factor (AI-ready for future referral/testimonial/retention/upsell). */
export interface ClientHealthFactor {
  key: string;
  label: string;
  value?: number | null;
  raw?: Record<string, unknown> | null;
  unit?: string | null;
  description?: string | null;
}

export interface ClientHealthScoreResponse {
  client_id: string;
  score: number;
  grade: string;
  factors: ClientHealthFactor[];
  computed_at?: string | null;
  /** logic | ai — when AI overlay was used */
  source?: string | null;
  explanation?: string | null;
  source_reason?: string | null;
}


/** GET /clients/grid-details — per-client extras for the pipeline Grid view. */
export type ClientBookingStatus = 'booked' | 'not_yet' | 'closed' | 'canceled' | 'no_show';

export interface ClientGridDetail {
  client_id: string;
  utm?: Partial<Record<'source' | 'medium' | 'campaign' | 'term' | 'content', string>> | null;
  answers: Record<string, unknown>;
  /** Created only by a test form submission; left out of funnel numbers. */
  is_test?: boolean;
  booking_status: ClientBookingStatus;
  booking_at?: string | null;
  closed_at?: string | null;
}
