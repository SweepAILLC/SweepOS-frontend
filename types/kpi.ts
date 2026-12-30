/** KPI Command Center types — mirror backend/app/schemas/kpi.py */

export type KpiTier = 'strong' | 'okay' | 'weak';

export type KpiRelatedFeature = 'content_studio' | 'automations' | 'call_library';

export interface KpiDailyEntry {
  id: string;
  org_id: string;
  entry_date: string; // YYYY-MM-DD
  /** Set when this row is one rep's own entry rather than the org aggregate. */
  rep_user_id?: string | null;
  /**
   * Org days only: what team members' EODs add to each activity field (the one
   * daily ledger). Values shown are totals; editors change only the org-only part.
   */
  team_eod_totals?: Record<string, number>;
  /** 'closeloop' = Closeloop owns this day's setter DM fields (read-only). */
  dm_source?: string | null;
  total_followers: number | null;
  new_followers: number | null;
  content_posted: boolean | null;
  /** UI label: Content Attracting ICP */
  best_content_type: string | null;
  inboxes_checked: number | null;
  outreach_sent: number | null;
  respondents: number | null;
  inbound_icp_leads: number | null;
  followups_sent: number | null;
  new_conversations: number | null;
  conversations_nurtured: number | null;
  /** UI label: Pitches */
  calls_pitched: number | null;
  inbound_bookings: number | null;
  outbound_bookings: number | null;
  calls_booked: number | null;
  /** Calls booked ON this day (by booking/creation date) — contrast with calls_booked, which counts by meeting date. */
  calls_booked_activity: number | null;
  calls_taken: number | null;
  offers_made: number | null;
  no_shows: number | null;
  closes: number | null;
  cash_collected: number | null;
  revenue: number | null;
  setter_context: string | null;
  setter_booked_client_ids: string[] | null;
  created_at: string;
  updated_at: string;
  // Calculated
  outreach_reply_pct: number | null;
  convo_to_booking_pct: number | null;
  show_up_pct: number | null;
  closing_rate_pct: number | null;
  avg_order_value: number | null;
}

export type KpiManualField =
  | 'total_followers'
  | 'new_followers'
  | 'content_posted'
  | 'best_content_type'
  | 'inboxes_checked'
  | 'outreach_sent'
  | 'respondents'
  | 'inbound_icp_leads'
  | 'followups_sent'
  | 'new_conversations'
  | 'conversations_nurtured'
  | 'calls_pitched'
  | 'inbound_bookings'
  | 'outbound_bookings'
  | 'calls_booked'
  | 'calls_booked_activity'
  | 'calls_taken'
  | 'offers_made'
  | 'no_shows'
  | 'closes'
  | 'cash_collected'
  | 'revenue'
  | 'setter_context'
  | 'setter_booked_client_ids';

export type KpiCalculatedField =
  | 'outreach_reply_pct'
  | 'convo_to_booking_pct'
  | 'show_up_pct'
  | 'closing_rate_pct'
  | 'avg_order_value';

export interface KpiMonthlyRollup {
  period_label: string;
  period_start: string;
  period_end: string;
  days_with_data: number;
  new_followers: number;
  outreach_sent: number;
  respondents: number;
  inbound_icp_leads: number;
  followups_sent: number;
  new_conversations: number;
  conversations_nurtured: number;
  calls_pitched: number;
  inbound_bookings: number;
  outbound_bookings: number;
  calls_booked: number;
  calls_booked_activity: number;
  calls_taken: number;
  offers_made: number;
  no_shows: number;
  closes: number;
  cash_collected: number;
  revenue: number;
  content_posted_days: number;
  avg_outreach_reply_pct: number | null;
  avg_convo_to_booking_pct: number | null;
  avg_show_up_pct: number | null;
  avg_closing_rate_pct: number | null;
  outreach_reply_pct: number | null;
  convo_to_booking_pct: number | null;
  show_up_pct: number | null;
  closing_rate_pct: number | null;
  avg_order_value: number | null;
}

export interface MetricThreshold {
  strong_min: number;
  okay_min: number;
  okay_max?: number | null;
  unit: 'count' | 'percent';
}

export interface KpiBenchmarks {
  org_id: string;
  thresholds: Record<string, MetricThreshold>;
  content_type_tags: string[];
  updated_at?: string | null;
  entry_form_token?: string | null;
}

export interface KpiFlag {
  id: string;
  metric: string;
  stage: string;
  tier: KpiTier;
  message: string;
  comparison?: string | null;
  related_feature?: KpiRelatedFeature | null;
  severity: 'info' | 'watch' | 'critical';
  window_start?: string | null;
  window_end?: string | null;
}

export interface KpiFlagsResponse {
  flags: KpiFlag[];
  generated_at: string;
}

export interface KpiEntryLinkResponse {
  token: string;
  url: string;
}

export interface KpiAutopopulateStatusResponse {
  calendar_available: boolean;
  payments_available: boolean;
  autopopulated_columns: string[];
}

/** Partial payload for PUT /kpi/entries/{date} */
export type KpiEntryUpdatePayload = Partial<
  Record<KpiManualField, number | boolean | string | string[] | null>
>;

/** Compact cross-tab KPI insights — mirrors GET /kpi/snapshot */
export interface KpiSnapshotCard {
  key: string;
  label: string;
  value: number | null;
  kind: 'int' | 'pct' | 'currency';
  aggregation: 'sum' | 'avg' | 'ratio';
  tier: KpiTier | null;
  /** Parts of a summed card — Total Leads: { conversations, inbound, paid }. */
  breakdown?: Record<string, number> | null;
  /** Totals behind a ratio card: { numerator, denominator }. */
  parts?: { numerator: number; denominator: number } | null;
}

export interface KpiSnapshotSeriesPoint {
  date: string;
  outreach_sent: number | null;
  total_conversations?: number | null;
  /** New conversations + inbound ICP leads + paid funnel opt-ins that day. */
  total_leads?: number | null;
  calls_booked: number | null;
  calls_taken: number | null;
  closes: number | null;
  cash_collected: number | null;
  revenue: number | null;
  show_up_pct: number | null;
  closing_rate_pct: number | null;
  convo_to_booking_pct: number | null;
  outreach_reply_pct: number | null;
}

export interface KpiSnapshotResponse {
  range_start: string;
  range_end: string;
  days: number;
  generated_at: string;
  days_with_data: number;
  cards: KpiSnapshotCard[];
  current_month: KpiMonthlyRollup | null;
  flags: KpiFlag[];
  flags_truncated: number;
  series: KpiSnapshotSeriesPoint[];
  calendar_available: boolean;
  payments_available: boolean;
}

/** One org member selectable as a rep (setter or closer) for attribution. */
export interface KpiRepOption {
  id: string;
  name: string;
  email: string | null;
  role: string | null;
}

export interface KpiRepOptionsResponse {
  reps: KpiRepOption[];
  /** Org has sales reps: the EOD form lists only them and picking one is required. */
  require_rep?: boolean;
  /** DM fields Instagram counts automatically, from this day on (YYYY-MM-DD). */
  auto_tracked_fields?: string[];
  auto_tracked_since?: string | null;
  /** Closeloop feeds the org's DM numbers: the EOD form hides setter DM fields. */
  closeloop_connected?: boolean;
}

/**
 * Org-level fields the Closeloop sync writes on a dm_source='closeloop' day. Only the
 * org-level part is Closeloop's: setters' EODs still add on top. Outreach sent,
 * inboxes checked and offers made stay fully manual.
 */
export const CLOSELOOP_OWNED_FIELDS: readonly string[] = [
  'respondents',
  'conversations_nurtured',
  'calls_pitched',
  'followups_sent',
  'inbound_bookings',
  'outbound_bookings',
  'new_conversations',
  'inbound_icp_leads',
];

/** Bookings are shown and edited as one number (stored inbound + legacy outbound). */
export function totalBookings(e: { inbound_bookings?: number | null; outbound_bookings?: number | null } | undefined | null): number | null {
  if (!e || (e.inbound_bookings == null && e.outbound_bookings == null)) return null;
  return (e.inbound_bookings ?? 0) + (e.outbound_bookings ?? 0);
}

/**
 * Org-level fields the Instagram DM sync counts on a dm_source='instagram' day (no EOD
 * needed). Setters' EODs still add on top. Inbound ICP and offers made stay manual.
 */
export const INSTAGRAM_OWNED_FIELDS: readonly string[] = [
  'new_conversations',
  'outreach_sent',
  'respondents',
  'conversations_nurtured',
  'followups_sent',
  'calls_pitched',
  'inbound_bookings',
];

/** Org-row fields a sync owns on this day (empty on a manual day). */
export function syncedFieldsFor(dmSource: string | null | undefined): readonly string[] {
  if (dmSource === 'closeloop') return CLOSELOOP_OWNED_FIELDS;
  if (dmSource === 'instagram') return INSTAGRAM_OWNED_FIELDS;
  return [];
}

/** Where a synced day's DM numbers come from, for labels. */
export function syncSourceLabel(dmSource: string | null | undefined): string | null {
  if (dmSource === 'closeloop') return 'Closeloop (every hour)';
  if (dmSource === 'instagram') return 'your Instagram DMs (every 10 minutes)';
  return null;
}

/** The org-level value of this field on this day is synced (Closeloop or Instagram DMs); edits are ignored. */
export function isCloseloopLocked(entry: { dm_source?: string | null } | undefined, field: string): boolean {
  const f = field === 'outbound_bookings' ? 'inbound_bookings' : field;
  return syncedFieldsFor(entry?.dm_source).includes(f);
}

/** One period's totals for one rep — mirrors backend KpiRepPerformanceMetrics. */
export interface KpiRepPerformanceMetrics {
  outreach_sent: number;
  calls_booked: number;
  calls_booked_activity: number;
  calls_taken: number;
  no_shows: number;
  closes: number;
  cash_collected_cents: number;
  show_up_pct: number | null;
  closing_rate_pct: number | null;
}

export type KpiRepPerformanceMetricKey = keyof KpiRepPerformanceMetrics;

export interface KpiRepPerformanceRow {
  rep_user_id: string;
  rep_name: string;
  rep_email: string | null;
  current: KpiRepPerformanceMetrics;
  previous: KpiRepPerformanceMetrics;
  /** Each metric's own best calendar month over the trailing lookback — not necessarily the same month for every metric. */
  personal_best: KpiRepPerformanceMetrics;
  personal_best_month: Record<string, string | null>;
}

export interface KpiRepPerformanceResponse {
  org_id: string;
  range_start: string;
  range_end: string;
  previous_range_start: string;
  previous_range_end: string;
  generated_at: string;
  reps: KpiRepPerformanceRow[];
}

/** Which clients' payments made up a day's cash_collected — mirrors GET /kpi/entries/{date}/revenue-contributors */
export interface KpiRevenueContributor {
  client_id: string | null;
  client_name: string;
  amount_cents: number;
  source: 'stripe' | 'whop' | 'manual';
  payment_id: string;
}

export interface KpiRevenueContributorsResponse {
  entry_date: string;
  total_cents: number;
  contributors: KpiRevenueContributor[];
}

/** Clients booked on a day — the EOD setter picker's search list. Mirrors GET /kpi/entries/{date}/bookable-clients */
export interface KpiBookableClient {
  client_id: string;
  client_name: string;
  email: string | null;
}

export interface KpiBookableClientsResponse {
  entry_date: string;
  clients: KpiBookableClient[];
}

export interface KpiFunnelSummaryResponse {
  window_start: string;
  window_end: string;
  channel: string;
  outreach_sent: number;
  respondents: number;
  opt_ins: number;
  booked: number;
  showed: number;
  closed: number;
  cash_usd: number;
  reply_rate_pct: number | null;
  lead_to_book_rate_pct: number | null;
  show_rate_pct: number | null;
  close_rate_pct: number | null;
  cash_per_close_usd: number | null;
}
