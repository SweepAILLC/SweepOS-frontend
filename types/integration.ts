export interface BrevoStatus {
  connected: boolean;
  account_email?: string;
  account_name?: string;
  message?: string;
}

export interface DiscordEventType {
  key: string;
  label: string;
}

export interface DiscordChannel {
  id: string;
  name: string;
  type: number;
  position: number;
}

export interface DiscordChannelMapping {
  event_type: string;
  channel_id: string;
  channel_name?: string | null;
}

export interface DiscordStatus {
  connected: boolean;
  guild_id?: string;
  guild_name?: string | null;
  bot_configured: boolean;
  oauth_configured: boolean;
}

export interface CalComStatus {
  connected: boolean;
  account_email?: string;
  account_name?: string;
  message?: string;
}

export interface CalComBooking {
  id: number;
  /** Cal.com booking UID (string). Use this for GET /v2/bookings/{bookingUid}. */
  uid?: string;
  title?: string;
  description?: string;
  startTime: string; // ISO 8601 datetime string
  endTime: string; // ISO 8601 datetime string
  attendees?: Array<{
    email: string;
    name?: string;
    timeZone?: string;
    absent?: boolean; // No-show: marked via Cal.com "Mark a booking absence"
  }>;
  user?: {
    id: number;
    name?: string;
    email?: string;
    username?: string;
  };
  eventType?: {
    id: number;
    title?: string;
    slug?: string;
    length?: number;
  };
  status?: string; // accepted | cancelled | rejected | pending (Cal.com API v2)
  location?: string;
  cancellationReason?: string;
  cancelledByEmail?: string; // Who cancelled (when status is cancelled)
  absentHost?: boolean; // Host no-show (Cal.com "Mark a booking absence")
  rejectionReason?: string;
  rescheduled?: boolean;
  paid?: boolean;
  payment?: {
    id: number;
    amount: number;
    currency: string;
    success: boolean;
  };
  metadata?: Record<string, any>;
  /** Form responses keyed by field name/slug (from booking details API) */
  responses?: Record<string, unknown>;
  /** Cal.com JSON: bookingFieldsResponses (booking field slug -> value). Prefer this for form display. */
  bookingFieldsResponses?: Record<string, unknown>;
  /** Event type booking field definitions */
  bookingFields?: Array<Record<string, unknown>>;
  /** Routing form responses (pre-call info) */
  routingFormResponses?: Array<{ formId?: string; response?: Record<string, unknown>; createdAt?: string }>;
  /** Sales call tracking (calendar tab) */
  is_sales_call?: boolean;
  sale_closed?: boolean | null;
}

export interface CalComEventType {
  id: number;
  title: string;
  teamId?: number | null; // set for team (collective / round-robin / managed) event types
  teamName?: string | null;
  schedulingType?: string | null;
  slug: string;
  description?: string;
  length: number; // Duration in minutes (mapped from lengthInMinutes)
  lengthInMinutes?: number; // Original field from API
  hidden?: boolean;
  position?: number;
  eventName?: string;
  timeZone?: string;
  periodType?: string;
  periodDays?: number;
  periodStartDate?: string;
  periodEndDate?: string;
  periodCountCalendarDays?: boolean;
  requiresConfirmation?: boolean;
  bookingRequiresAuthentication?: boolean;
  recurringEvent?: Record<string, any>;
  recurrence?: Record<string, any>; // Cal.com API uses 'recurrence'
  price?: number;
  currency?: string;
  metadata?: Record<string, any>;
  locations?: Array<Record<string, any>>;
  bookingFields?: Array<Record<string, any>>;
  disableGuests?: boolean;
  bookingUrl?: string;
  lengthInMinutesOptions?: number[];
  slotInterval?: number;
  minimumBookingNotice?: number;
  beforeEventBuffer?: number;
  afterEventBuffer?: number;
  seatsPerTimeSlot?: Record<string, any>;
  seatsShowAvailabilityCount?: boolean;
  bookingLimitsCount?: Record<string, any>;
  bookerActiveBookingsLimit?: Record<string, any>;
  onlyShowFirstAvailableSlot?: boolean;
  bookingLimitsDuration?: Record<string, any>;
  bookingWindow?: Array<Record<string, any>>;
  bookerLayouts?: Record<string, any>;
  confirmationPolicy?: Record<string, any>;
  requiresBookerEmailVerification?: boolean;
  hideCalendarNotes?: boolean;
  color?: Record<string, any>;
  seats?: Record<string, any>;
  offsetStart?: number;
  customName?: string;
  destinationCalendar?: Record<string, any>;
  useDestinationCalendarEmail?: boolean;
  hideCalendarEventDetails?: boolean;
  hideOrganizerEmail?: boolean;
  calVideoSettings?: Record<string, any>;
  disableCancelling?: Record<string, any>;
  disableRescheduling?: Record<string, any>;
  interfaceLanguage?: string;
  allowReschedulingPastBookings?: boolean;
  allowReschedulingCancelledBookings?: boolean;
  showOptimizedSlots?: boolean;
}

export interface CalComBookingsResponse {
  bookings: CalComBooking[];
  total?: number;
  nextCursor?: number;
}

export interface CalComEventTypesResponse {
  event_types: CalComEventType[];
}

export interface CalendlyStatus {
  connected: boolean;
  account_email?: string;
  account_name?: string;
  message?: string;
}

export interface CalendlyScheduledEvent {
  uri: string; // Unique identifier URI
  name: string; // Event name
  status: string; // active, canceled, etc.
  start_time: string; // ISO 8601 datetime
  end_time: string; // ISO 8601 datetime
  event_type?: string; // URI to event type
  location?: Record<string, any>;
  invitees_counter?: { total: number; active: number; limit: number };
  created_at?: string;
  updated_at?: string;
  event_memberships?: Array<Record<string, any>>; // Host/organizer info
  event_guests?: Array<Record<string, any>>;
  calendar_event?: Record<string, any>;
  tracking?: Record<string, any>;
  /** Sales call tracking (calendar tab) */
  is_sales_call?: boolean;
  sale_closed?: boolean | null;
  [key: string]: any; // Allow extra fields
}

export interface CalendlyEventType {
  uri: string; // Unique identifier URI
  name: string; // Event type name
  active: boolean;
  slug: string;
  scheduling_url?: string;
  duration?: number; // Duration in minutes
  kind?: string; // "solo", "group", "collective", etc.
  pooling_type?: string;
  type?: string; // "StandardEventType", "AdhocEventType", etc.
  color?: string;
  created_at?: string;
  updated_at?: string;
  internal_note?: string;
  description_plain?: string;
  description_html?: string;
  profile?: Record<string, any>; // User profile info
  secret?: boolean;
  booking_questions?: Array<Record<string, any>>;
  custom_questions?: Array<Record<string, any>>;
  [key: string]: any; // Allow extra fields
}

export interface CalendlyScheduledEventsResponse {
  collection: CalendlyScheduledEvent[];
  pagination?: {
    count?: number;
    next_page?: string;
    previous_page?: string;
    next_page_token?: string;
  };
}

export interface CalendlyEventTypesResponse {
  collection: CalendlyEventType[];
  pagination?: {
    count?: number;
    next_page?: string;
    previous_page?: string;
    next_page_token?: string;
  };
}

export interface Payment {
  id: string;
  stripe_id?: string | null;
  amount_cents: number; // Cash collected in cents
  revenue_cents?: number | null;
  /** Linked client already has a contract total (deal value) on their offer. */
  client_deal_value_set?: boolean | null;
  currency?: string;
  status: string;
  created_at: number; // Unix timestamp
  client_id?: string;
  client_name?: string;
  client_email?: string;
  subscription_id?: string;
  receipt_url?: string;
  description?: string;
  payment_method?: string;
}

export interface Subscription {
  id: string;
  customer_id: string;
  status: string;
  current_period_end: number; // Unix timestamp
  current_period_start?: number; // Unix timestamp
  amount: number;
}

export interface StripeSummary {
  total_mrr: number;
  total_arr: number;
  mrr_change?: number;
  mrr_change_percent?: number;
  new_customers?: number;
  churned_subscriptions?: number;
  failed_payments?: number;
  last_30_days_revenue: number;
  active_subscriptions: number;
  total_customers: number;
  average_client_ltv?: number;  // Average Lifetime Value (average total spend of all customers)
  payments: Payment[];
  subscriptions: Subscription[];
  invoices: Invoice[];
  customers: Customer[];
}

export interface Invoice {
  id: string;
  amount: number;
  status: string;
  created_at: number;
  customer_id: string;
}

export interface Customer {
  id: string;
  email?: string;
  name?: string;
  created_at: number;
}

export interface RevenueTimelinePoint {
  date: string;
  revenue: number;
}

export interface RevenueTimeline {
  timeline: RevenueTimelinePoint[];
  total_revenue: number;
}

export interface ChurnMonthData {
  month: string;
  churn_rate: number;
  canceled: number;
  active: number;
}

export interface CohortMonthData {
  month: string;
  new_customers: number;
  churned: number;
}

export interface ChurnData {
  churn_by_month: ChurnMonthData[];
  cohort_snapshot: CohortMonthData[];
}

export interface MRRTrendPoint {
  date: string;
  mrr: number;
  subscriptions_count: number;
}

export interface MRRTrend {
  trend_data: MRRTrendPoint[];
  current_mrr: number;
  previous_mrr: number;
  growth_percent: number;
}

export interface FailedPayment extends Payment {
  has_recovery_recommendation: boolean;
  recovery_recommendation_id?: string;
  attempt_count?: number;  // Number of failed attempts for this subscription/client
  first_attempt_at?: number;  // Unix timestamp of first failed attempt
  latest_attempt_at?: number;  // Unix timestamp of most recent failed attempt
}

export interface CalendarUpcomingAppointment {
  id?: string;
  title: string;
  start_time: string; // ISO 8601 datetime
  end_time?: string; // ISO 8601 datetime
  link?: string; // Link to view/edit the appointment
  provider: string; // "calcom" or "calendly" or "manual"
  attendees?: Array<Record<string, any>>;
  location?: string;
  client_name?: string; // Client/contact name (for manual check-ins)
}

export interface CalendarNotificationsSummary {
  upcoming_count: number;
  last_week_count: number;
  last_month_count: number;
  last_week_percentage_change?: number | null;
  last_month_percentage_change?: number | null;
  show_up_rate?: number | null; // % of past sales calls (last 30 days) that showed up; cancellations excluded; no-shows reduce rate
  most_upcoming?: CalendarUpcomingAppointment | null;
  upcoming_appointments?: CalendarUpcomingAppointment[] | null; // Up to 3 upcoming appointments (including manual check-ins)
  provider?: string | null; // "calcom" or "calendly" or null
  connected: boolean;
}

/** Terminal dashboard summary (cash, MRR, top contributors). Used by CashCollectedAndMRR and TopRevenueContributors. */
export interface TerminalCashSourceTotals {
  today?: number;
  last_7_days?: number;
  last_30_days?: number;
  last_mtd?: number;
}

export interface TerminalSummaryForWidgets {
  cash_collected?: { today?: number; last_7_days?: number; last_30_days?: number; last_mtd?: number };
  mrr?: { current_mrr?: number; arr?: number };
  top_contributors_30d?: Array<{ client_id: string; display_name: string; revenue: number; last_payment_date: string | null; merged_client_ids?: string[] | null }>;
  top_contributors_90d?: Array<{ client_id: string; display_name: string; revenue: number; last_payment_date: string | null; merged_client_ids?: string[] | null }>;
  cash_by_source?: {
    stripe?: TerminalCashSourceTotals;
    whop?: TerminalCashSourceTotals;
    manual?: TerminalCashSourceTotals;
  };
  /** Active + offboarding clients. */
  active_clients_count?: number;
}

/** GET /integrations/finances/summary */
export interface FinancesSourceSlice {
  last_30_days_revenue: number;
  last_mtd_revenue: number;
  last_30_days_order_count?: number;
  last_mtd_order_count?: number;
}

export interface FinancesCombinedSummary {
  stripe_connected: boolean;
  whop_connected: boolean;
  combined: FinancesSourceSlice;
  stripe: FinancesSourceSlice;
  whop: FinancesSourceSlice;
  manual?: FinancesSourceSlice;
  prior_period_revenue?: number | null;
  prior_period_order_count?: number | null;
  /** AOV = first-time payments only (one per client, their earliest charge) — excludes renewals/upsells. */
  aov_first_time_revenue?: number;
  aov_first_time_order_count?: number;
  aov_mtd_first_time_revenue?: number;
  aov_mtd_first_time_order_count?: number;
  prior_period_aov_first_time_revenue?: number | null;
  prior_period_aov_first_time_order_count?: number | null;
}

export interface FinancesTimelinePoint {
  date: string;
  stripe_revenue: number;
  whop_revenue: number;
  manual_revenue?: number;
  total_revenue: number;
}


export interface DiscordEventType {
  key: string;
  label: string;
}

export interface DiscordChannel {
  id: string;
  name: string;
  type: number;
  position: number;
}

export interface DiscordChannelMapping {
  event_type: string;
  channel_id: string;
  channel_name?: string | null;
}

export interface DiscordStatus {
  connected: boolean;
  guild_id?: string;
  guild_name?: string | null;
  bot_configured: boolean;
  oauth_configured: boolean;
}

export interface GhlStatus {
  connected: boolean;
  org_id?: string | null;
  location_id?: string | null;
  last_sync_at?: string | null;
  needs_reconnect?: boolean;
  message?: string | null;
  webhook_secret_set?: boolean;
  /** Returned by connect only: read scopes the private integration token lacks. */
  missing_scopes?: string[];
}

/** GET /integrations/closeloop/status (connect returns the same shape). */
export interface CloseloopStatus {
  connected: boolean;
  host?: string | null;
  last_sync_at?: string | null;
  /** Last successful sync is older than 2x the 6 h interval. */
  stale?: boolean;
  message?: string | null;
  /** Returned by connect only: all-time leads on the dashboard. */
  lifetime_leads?: number | null;
}

/** A GHL form or survey (GET /integrations/ghl/forms). */
export interface GhlFormOption {
  id: string;
  name: string;
  kind: 'form' | 'survey';
}

/** One GHL funnel in the connected location (GET /integrations/ghl/funnels). */
export interface GhlFunnelOption {
  id: string;
  name: string;
  path: string | null;
  steps: { name: string | null; path: string }[];
  paired_funnel_id: string | null;
  paired_funnel_name: string | null;
}

export interface GhlCalendar {
  id: string;
  name: string | null;
  enabled: boolean;
  is_sales_call: boolean;
}
