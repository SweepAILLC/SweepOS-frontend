export interface FunnelStep {
  id: string;
  org_id: string;
  funnel_id: string;
  step_order: number;
  event_name: string;
  label?: string;
  created_at: string;
  updated_at: string;
}

export interface GhlFunnelSyncCounts {
  seen: number;
  routed: number;
  processed: number;
  skipped: number;
  failed: number;
}

/** funnels.ghl_config — pairing + lead-sync state for a GoHighLevel-paired funnel. */
export interface GhlFunnelConfig {
  ghl_funnel_id: string;
  name: string;
  path?: string | null;
  steps: { id?: string | null; name?: string | null; path: string; sequence?: number }[];
  extra_form_ids: string[];
  paired_at: string;
  sync?: {
    cursor?: string;
    last_run_at?: string;
    last_attempt_at?: string;
    last_error?: string | null;
    last_counts?: GhlFunnelSyncCounts;
    last_lead_at?: string;
    /** New leads from the last 7 days the pull found that a live webhook didn't deliver. */
    missed_by_webhook?: number;
  };
  webhook?: { last_received_at?: string };
}

export interface Funnel {
  id: string;
  org_id: string;
  client_id?: string;
  name: string;
  slug?: string;
  domain?: string;
  env?: string;
  /** 'sweep' (or null on older rows) = Sweep-tracked page; 'ghl' = paired to a GoHighLevel funnel. */
  source?: 'sweep' | 'ghl' | null;
  ghl_config?: GhlFunnelConfig | null;
  /** A custom webhook URL is live for this funnel (Settings → Integrations → Funnel webhooks). */
  webhook_enabled?: boolean;
  /** Extra page hosts whose events are test traffic (localhost always is). */
  test_hosts?: string[] | null;
  /** Step analytics count from here; null = the steps never changed. */
  steps_changed_at?: string | null;
  created_at: string;
  updated_at: string;
  steps?: FunnelStep[];
}

export interface FunnelWithSteps extends Funnel {
  steps: FunnelStep[];
}

export interface StepCount {
  step_order: number;
  label?: string;
  event_name: string;
  count: number;
  conversion_rate?: number; // Percentage from previous step
  unique_visitors?: number; // Distinct visitor_id that fired this step
  unique_conversion_rate?: number | null; // Percentage of previous step's unique visitors
}

export interface FunnelHealth {
  funnel_id: string;
  last_event_at?: string;
  events_per_minute: number;
  error_count_last_24h: number;
  total_events: number;
}

export interface UTMSourceStats {
  source: string;
  count: number;  // Event count (kept for backward compatibility)
  unique_visitors: number;  // Unique visitor count
  conversions: number;
  revenue_cents: number;
}

export interface ReferrerStats {
  referrer: string;
  count: number;  // Event count (kept for backward compatibility)
  unique_visitors: number;  // Unique visitor count
  conversions: number;
  revenue_cents: number;
}

export interface FunnelAnalytics {
  funnel_id: string;
  range_days: number;
  step_counts: StepCount[];
  total_visitors: number;
  total_conversions: number;
  overall_conversion_rate: number;
  bookings: number;
  revenue_cents: number;
  top_utm_sources: UTMSourceStats[];
  top_referrers: ReferrerStats[];
  steps_changed_at?: string | null;
  /** e.g. "Steps changed Dec 31. Counting from then." */
  steps_note?: string | null;
  range_before_steps_change?: boolean;
  hidden_test_events?: number;
}

export interface FunnelLeadListItem {
  id: string;
  client_id?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  instagram?: string | null;
  source?: string | null;
  funnel_step_reached?: string | null;
  lifecycle_state?: string | null;
  is_new_client?: boolean | null;
  /** Came from a test submission: listed, but left out of the numbers. */
  is_test?: boolean;
  captured_at?: string | null;
  answers?: Record<string, unknown>;
}

export interface FunnelLeadListResponse {
  funnel_id: string;
  total: number;
  leads: FunnelLeadListItem[];
}

export interface EventIn {
  funnel_id?: string;
  client_id?: string;
  event_name: string;
  visitor_id?: string;
  session_id?: string;
  metadata?: Record<string, any>;
  event_timestamp?: string;
  idempotency_key?: string;
}

export interface EventExplorerEvent {
  id: string;
  funnel_id?: string;
  client_id?: string;
  event_name: string;
  visitor_id?: string;
  session_id?: string;
  metadata?: Record<string, any>;
  utm?: {
    source?: string;
    medium?: string;
    campaign?: string;
    term?: string;
    content?: string;
  };
  referrer?: string;
  occurred_at?: string;
  received_at?: string;
}


// ---------------------------------------------------------------------------
// Funnels dashboard + weekly ad spend (PRD phase 8) — GET /funnels/dashboard
// ---------------------------------------------------------------------------

export type FunnelTrackingStatus = 'live' | 'silent' | 'errors' | 'no_funnels';

export interface FunnelDashboardMoney {
  has_spend: boolean;
  spend_usd: number;
  paid_cash_usd: number;
  cpl_usd: number | null;
  cac_usd: number | null;
  roas: number | null;
  profit_usd: number | null;
}

export interface FunnelDashboardWeek {
  week_start: string;
  spend_usd: number;
  cash_usd: number;
  opt_ins: number;
  closed: number;
  cac_usd: number | null;
}

export interface FunnelDashboardSource {
  source: string;
  opt_ins: number;
  booked: number;
  closed: number;
  cash_usd: number;
}

export interface FunnelDashboardResponse {
  window_start: string;
  window_end: string;
  channel: 'all' | 'organic' | 'paid';
  funnel_id: string | null;
  tracking: { status: FunnelTrackingStatus; last_event_at: string | null; errors_24h: number };
  visitors: number | null;
  vsl_watch: {
    avg_seconds: number;
    /** Length of the watched video (average length if several); null when never reported. */
    video_seconds?: number | null;
    sessions: number;
    plays?: number;
    /** Fraction 0–1: unique play sessions / visitors. */
    play_rate?: number | null;
  } | null;
  summary: import('@/types/kpi').KpiFunnelSummaryResponse;
  money: FunnelDashboardMoney | null;
  weekly: FunnelDashboardWeek[];
  sources: FunnelDashboardSource[];
  scorecard: FunnelScorecard;
}

/** Sheet-style scorecard grid: metrics x weeks, each vs the average complete week. */
export type FunnelScorecardGroup = 'ads' | 'funnel' | 'close' | 'economics';

export interface FunnelScorecardMetric {
  key: string;
  label: string;
  group: FunnelScorecardGroup;
  /** 'pct' values are fractions (0.25 = 25%). */
  format: 'int' | 'usd' | 'pct' | 'ratio';
  better: 'up' | 'down' | 'neutral';
  /** One per FunnelScorecard.weeks entry. */
  values: Array<number | null>;
  /** Average of the complete weeks' values — the compare range's average when compare is on. */
  benchmark: number | null;
  /** This range's own complete-week average, regardless of compare — what a Model column falls back to. */
  range_average: number | null;
  /** Count row that can be typed over per week (rates/costs recompute from it). */
  editable?: boolean;
  /** Per week: the value was hand-edited. */
  overridden?: boolean[];
  /** Per week: the computed value a hand edit replaced (null when not edited). */
  original?: Array<number | null>;
  /** Per week: who wrote the override ("human_ui" | "mcp_agent"); null when not overridden. */
  source?: Array<string | null>;
}

export interface FunnelScorecardWeek {
  week_start: string;
  /** Not a complete week yet (current or future): shown, but excluded from the benchmark and gets no arrow. */
  in_progress: boolean;
  /** Monday is still in the future: no data exists for it yet. Always shown as a column regardless. */
  not_started: boolean;
}

export interface FunnelScorecard {
  weeks: FunnelScorecardWeek[];
  benchmark_weeks: number;
  /** 'compare' = benchmark is the compare range's average week (date-range filter compare on). */
  benchmark_source?: 'range' | 'compare';
  metrics: FunnelScorecardMetric[];
}

export interface FunnelAdSpendRow {
  id: string;
  funnel_id: string | null;
  week_start: string;
  amount_usd: number;
  ads_deployed: number | null;
  angles_deployed: number | null;
}

/** GET /funnels/{id}/webhook — custom webhook URL state + delivery log (admins/owners only). */
export interface FunnelWebhookDelivery {
  id: string;
  received_at: string | null;
  status: 'pending' | 'processing' | 'done' | 'failed';
  attempts: number;
  error: string | null;
  email: string | null;
  phone: string | null;
  name: string | null;
  extra_fields: string[];
}

export interface FunnelWebhookState {
  enabled: boolean;
  url: string | null;
  token_prefix: string | null;
  created_at: string | null;
  field_map: Record<string, string>;
  map_targets: string[];
  rate_limit_per_minute: number;
  last_24h: { received: number; done: number; pending: number; failed: number };
  last_received_at: string | null;
  recent: FunnelWebhookDelivery[];
}
