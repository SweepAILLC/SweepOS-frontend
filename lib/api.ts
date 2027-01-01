import axios, { AxiosInstance, AxiosError } from 'axios';
import type { BusinessEconomics, BusinessEconomicsInput, ScaleReadinessResponse } from '@/types/businessEconomics';
import Cookies from 'js-cookie';
import type { Client, ClientGridDetail } from '@/types/client';
import type {
  MessagingAngle,
  MessagingAngleDetail,
  MessagingAngleDraft,
  MessagingChannel,
  MessagingPillar,
  MessagingMatrixRefreshStatus,
  MessagingMatrixResponse,
} from '@/types/messagingMatrix';
import type { SopCategoryDef } from '@/lib/resources';
import type {
  FunnelSimulatorBaselines,
  FunnelSimulatorScenario,
  FunnelSimulatorScenarioWrite,
} from '@/types/funnelSimulator';
import type {
  CloseSurveyClientOption,
  CloseSurveyCreateClientPayload,
  CloseSurveyEntryLinkResponse,
  CloseSurveyMetaResponse,
  CloseSurveySubmitPayload,
  CloseSurveySubmitResponse,
} from '@/types/closeSurvey';
import {
  cache,
  CACHE_KEYS,
  TERMINAL_CACHE_TTL_MS,
  TERMINAL_SESSION_TTL_MS,
  TERMINAL_CLIENTS_UPDATED_EVENT,
  clearSessionCaches,
  clearCalendarIntegrationStatusCache,
  dispatchCalendarIntegrationChanged,
  invalidateCachesAfterManualPayment,
} from './cache';
import { dispatchOrgChanged, orgIdFromAccessToken } from './orgScope';
import { flushPipelinePersistence, trackPipelinePersistence } from './pipelinePersistence';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';

/** Cache key for GET /clients — scoped by org so board/list never mixes tenants. */
function clientsListCacheKey(lifecycleState?: string): string {
  const org = orgIdFromAccessToken();
  return lifecycleState ? `${CACHE_KEYS.CLIENTS}_${lifecycleState}_${org}` : `${CACHE_KEYS.CLIENTS}_${org}`;
}

function invalidateClientsListCache(): void {
  cache.deleteByPrefix(CACHE_KEYS.CLIENTS);
}

/** Bust cached GET /clients (e.g. after create/update/delete). */
export function invalidateClientsListCachePublic(): void {
  invalidateClientsListCache();
}

/** Drop malformed cache rows so board effects never throw on undefined.id. */
function sanitizeClientsList(rows: unknown): Client[] {
  if (!Array.isArray(rows)) return [];
  return rows.filter(
    (c): c is Client =>
      c != null && typeof c === 'object' && typeof (c as Client).id === 'string',
  );
}

/** Read cached terminal monthly trends without a network call. */
export function peekCachedTerminalMonthlyTrends(): import('@/types/admin').HealthTrendPeriod[] {
  const cached = cache.get<{ periods?: import('@/types/admin').HealthTrendPeriod[] }>(
    CACHE_KEYS.TERMINAL_MONTHLY_TRENDS
  );
  return Array.isArray(cached?.periods) ? cached.periods : [];
}

type TerminalMonthlyTrendsPayload = { periods: import('@/types/admin').HealthTrendPeriod[] };

let terminalMonthlyTrendsInflight: Promise<TerminalMonthlyTrendsPayload> | null = null;

/** Read cached client list without a network call (for instant pipeline paint). */
export function peekCachedClientsList(): Client[] | null {
  const cached = cache.get<unknown[]>(clientsListCacheKey());
  if (cached == null) return null;
  const clean = sanitizeClientsList(cached);
  return clean.length > 0 ? clean : null;
}

/** In-memory cache key for calendar status — must match JWT org or switching orgs shows the wrong connected state. */
function calComStatusCacheKey(): string {
  return `${CACHE_KEYS.CALCOM_STATUS}_${orgIdFromAccessToken()}`;
}

function calendlyStatusCacheKey(): string {
  return `${CACHE_KEYS.CALENDLY_STATUS}_${orgIdFromAccessToken()}`;
}

function isRetryable(err: unknown): boolean {
  if (!axios.isAxiosError(err)) return false;
  const ax = err as AxiosError;
  if (ax.code === 'ERR_CANCELED') return false;
  const s = ax.response?.status;
  if (s === 429 || s === 502 || s === 503 || s === 504) return true;
  if (!s && ax.code === 'ECONNABORTED') return true;
  // No HTTP response: browser "Network Error", connection reset, refused, etc. — often transient.
  if (!s) {
    const transient = new Set(['ERR_NETWORK', 'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT']);
    if (ax.code && transient.has(ax.code)) return true;
    if (ax.message === 'Network Error') return true;
  }
  return false;
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2, delayMs = 1500): Promise<T> {
  for (let i = 0; i < maxAttempts; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i < maxAttempts - 1 && isRetryable(err)) {
        await new Promise((r) => setTimeout(r, delayMs * (i + 1)));
        continue;
      }
      throw err;
    }
  }
  throw new Error('withRetry: unreachable');
}

export interface FathomConnection {
  id: string;
  user_id: string;
  user_email?: string | null;
  label?: string | null;
  webhook_active: boolean;
  last_error?: string | null;
  last_call_at?: string | null;
  calls_ingested: number;
  is_mine: boolean;
}

export interface FathomStatusResponse {
  configured: boolean;
  webhook_active: boolean;
  webhook_status?: 'active' | 'not_registered' | 'not_configured';
  webhook_url?: string | null;
  total_calls: number;
  latest_call_at?: string | null;
}

export interface FathomWebhookSetupResponse {
  success?: boolean;
  background?: boolean;
  started?: boolean;
  webhook_active?: boolean;
  webhook_id?: string | null;
  destination_url?: string;
  requested_destination_url?: string;
  registration_skipped?: boolean;
  reason?: string;
  message?: string;
  error?: string;
}

// --- Instagram Performance Intel (Composio-backed) ---

export interface InstagramStatus {
  connected: boolean;
  configured?: boolean;
  composio_configured?: boolean;
  auth_config_id?: string | null;
  username?: string | null;
  ig_user_id?: string | null;
  followers_count?: number | null;
  capabilities?: { insights?: boolean; reason?: string | null; [key: string]: unknown };
  last_sync_at?: string | null;
  needs_reconnect?: boolean;
  message?: string | null;
  /** Where content performance syncs from: the Instagram Login connection, or legacy Composio. */
  source?: 'instagram_login' | 'composio' | null;
}

export interface InstagramPostCard {
  /** instagram_media.id (UUID) — target for the transcribe endpoint, not ig_media_id. */
  id?: string;
  ig_media_id: string;
  permalink?: string | null;
  thumbnail_url?: string | null;
  format_bucket?: string | null;
  hook_text?: string | null;
  caption?: string | null;
  engagement_rate_pct?: number | null;
  reach?: number | null;
  saved?: number | null;
  views?: number | null;
  transcript?: string | null;
  /** 'unavailable' | 'ok' | 'failed' */
  transcript_status?: string | null;
}

export type InstagramPostTier = 'top' | 'under' | null;

/** Growth read for one post: Jev's when on and confident, else rules (follower jump). */
export interface InstagramPostGrowth {
  drove_growth: boolean;
  source: 'jev' | 'rules';
  reasons: string[];
  /** Jev only: P(contributed to growth). */
  probability?: number;
  /** Jev only. */
  role?: 'audience' | 'sales' | 'none' | null;
  evidence: {
    follower_gain: number | null;
    typical_follower_gain: number | null;
    organic_clients_after: number;
    other_posts_in_window: number;
    client_window_complete: boolean;
    typical_views: number | null;
    typical_reach: number | null;
  };
}

export interface InstagramGalleryPost extends InstagramPostCard {
  id: string;
  tier: InstagramPostTier;
  /** 1 = best in the range; null when the post has too little reach to rank. */
  rank: number | null;
  posted_at?: string | null;
  growth?: InstagramPostGrowth | null;
}

export type InstagramGallerySort = 'newest' | 'oldest' | 'best' | 'worst';
export type InstagramGalleryFilter = 'all' | 'top' | 'under' | 'growth' | 'transcribed';

/** GET /instagram/posts */
export interface InstagramGallery {
  items: InstagramGalleryPost[];
  total: number;
  offset: number;
  limit: number;
  ranked: number;
  counts: Record<InstagramGalleryFilter, number>;
  sort: InstagramGallerySort;
  tier: InstagramGalleryFilter;
}

export interface InstagramTranscriptResponse {
  media_id: string;
  status: string; // ok | failed | unavailable
  transcript?: string | null;
  error?: string | null;
}

export interface InstagramTrendPoint {
  week_start: string;
  reach?: number | null;
  saved?: number | null;
  engagement_rate_pct?: number | null;
}

/** Content volume → organic clients (GET /instagram/content-attribution). */
export interface ContentAttributionWeek {
  week_start: string;
  posts: number;
  views: number;
  reach: number;
  saved: number;
  /** Median per-post engagement rate that week; null when no post has one. */
  engagement_rate_pct: number | null;
  organic_clients: number;
  new_client_cash_cents: number;
  in_progress: boolean;
  provisional: boolean;
}

export interface ContentAttributionLag {
  lag_weeks: number;
  r: number;
  strength: 'none' | 'weak' | 'moderate' | 'strong';
}

export interface ContentAttribution {
  window: { start: string; end: string; days: number };
  target: { posts_per_week: number; source: 'coach' | 'history' | 'starter' };
  first_post_date: string | null;
  weeks: ContentAttributionWeek[];
  totals: {
    posts: number;
    views: number;
    organic_clients: number;
    new_client_cash_cents: number;
    posts_per_client: number | null;
    views_per_client: number | null;
    cash_per_1k_views_cents: number | null;
  };
  consistency: { weeks: number; weeks_on_target: number; pct: number | null; streak_weeks: number };
  on_vs_off_target: {
    follow_weeks: number;
    on_target_weeks: number;
    off_target_weeks: number;
    clients_per_week_after_on_target: number;
    clients_per_week_after_off_target: number;
  } | null;
  lag: { posts: ContentAttributionLag | null; views: ContentAttributionLag | null; min_weeks: number; min_clients: number };
}

export interface InstagramPerformanceSummary {
  reach?: number | null;
  prev_reach?: number | null;
  reach_delta_pct?: number | null;
  views?: number | null;
  prev_views?: number | null;
  views_delta_pct?: number | null;
  saved?: number | null;
  prev_saved?: number | null;
  saved_delta_pct?: number | null;
  engagement_rate_pct?: number | null;
  prev_engagement_rate_pct?: number | null;
  engagement_rate_delta_pct?: number | null;
  posts?: number | null;
  prev_period_posts?: number | null;
  follower_growth?: number | null;
  comparison_label?: string | null;
}

export interface InstagramPerformanceFlag {
  id: string;
  title: string;
  detail: string;
}

export interface InstagramPerformance {
  connected: boolean;
  org_id?: string;
  days?: number;
  range_start?: string | null;
  range_end?: string | null;
  summary: InstagramPerformanceSummary | null;
  trend: InstagramTrendPoint[];
  top_posts: InstagramPostCard[];
  bottom_posts: InstagramPostCard[];
  what_works?: unknown[];
  verdicts?: unknown[];
  flags: InstagramPerformanceFlag[];
  capabilities?: { insights?: boolean; reason?: string | null; [key: string]: unknown };
  unsettled_post_count: number;
  last_synced_at?: string | null;
  needs_reconnect?: boolean;
  usage?: string | null;
  username?: string | null;
}

export interface InstagramStoryFrame {
  id: string;
  posted_at: string | null;
  permalink?: string | null;
  media_type?: string | null;
  thumbnail_url?: string | null;
  views: number | null;
  reach: number | null;
  replies: number | null;
  tap_forward: number | null;
  tap_back: number | null;
  exits: number | null;
  swipe_forward: number | null;
  tap_forward_rate: number | null;
  insights_status: string;
}

export interface InstagramStorySequence {
  started_at: string;
  ended_at: string;
  frames: number;
  first_frame_views: number | null;
  first_frame_reach: number | null;
  last_frame_views: number | null;
  replies: number | null;
  reply_rate: number | null;
  tap_forward_rate: number | null;
  frame_list: InstagramStoryFrame[];
}

export interface InstagramStorySummary {
  sequences: number;
  frames: number;
  views: number;
  replies: number | null;
  tap_forward_rate: number | null;
  reply_rate: number | null;
}

export interface InstagramStoryReport {
  connected: boolean;
  summary: InstagramStorySummary;
  previous: InstagramStorySummary | null;
  sequences: InstagramStorySequence[];
  sequence_gap_hours: number;
  capturing_since: string | null;
}

export interface StoryAttributionWeek {
  week_start: string;
  stories: number;
  story_views: number;
  story_replies: number;
  /** Frames whose reply count Meta withheld (under 5): story_replies is a lower bound. */
  story_replies_unknown?: number;
  organic_clients: number;
  new_client_cash_cents: number;
  in_progress: boolean;
  before_capture: boolean;
  /** The week capture began mid-week: shown, but left out of the links. */
  partial_capture?: boolean;
}

export interface StoryAttribution {
  window: { start: string; end: string; days: number };
  capturing_since: string | null;
  weeks: StoryAttributionWeek[];
  totals: {
    stories: number;
    story_views: number;
    story_replies: number;
    story_replies_unknown?: number;
    organic_clients: number;
    new_client_cash_cents: number;
    stories_per_client: number | null;
    story_views_per_client: number | null;
  };
  lag: {
    stories: ContentAttributionLag | null;
    story_views: ContentAttributionLag | null;
    story_replies: ContentAttributionLag | null;
    /** Some weeks' replies were withheld by Meta, so no reply link is drawn. */
    story_replies_withheld?: boolean;
    min_weeks: number;
    min_clients: number;
    weeks_measured: number;
  };
}

export interface StripeConnectionStatus {
  connected: boolean;
  message?: string | null;
  account_id?: string | null;
  webhook_active: boolean;
  webhook_status?: string | null;
  webhook_endpoint_id?: string | null;
  webhook_url?: string | null;
  last_webhook_processed_at?: string | null;
}

// --- Meta Ads Performance Intel (direct Marketing API — no Composio) ---

export interface MetaAdsStatus {
  connected: boolean;
  app_configured: boolean;
  meta_ad_account_id?: string | null;
  token_expires_at?: string | null;
  last_sync_at?: string | null;
  message?: string | null;
}

export interface AdsKpiWindow {
  spend_cents: number;
  results: number;
  cpr_cents: number | null;
  ctr: number | null;
  cpm_cents: number | null;
  frequency: number | null;
}

export interface AdsSeriesPoint {
  date: string;
  spend_cents: number;
  results: number;
  cpr_cents: number | null;
  ctr: number | null;
  cpm_cents: number | null;
  frequency: number | null;
}

export interface AdsAlert {
  id: string;
  level: string;
  entity_id: string;
  alert_type: string;
  severity: string;
  status: string;
  recommended_action: string;
  playbook?: string | null;
  entity_name?: string | null;
  metrics: Record<string, unknown>;
  first_detected_at?: string | null;
}

export interface AdsCampaignRow {
  id: string;
  meta_campaign_id: string;
  name?: string | null;
  objective?: string | null;
  status?: string | null;
  sweep_status?: string | null;
  daily_budget_cents?: number | null;
  pill: string;
  spend_cents: number;
  results: number;
  cpr_cents: number | null;
  series: AdsSeriesPoint[];
  ceiling_daily_spend_cents?: number | null;
  funnel_id?: string | null;
}

export type AdsTargetSource = 'planner' | 'manual' | 'business_numbers';

/** Scale Planner-derived targets (dollars). Null fields = not enough data yet. */
export interface AdsSuggestedTargets {
  min_roas: number | null;
  marginal_breakeven_roas: number | null;
  cash_per_booking: number | null;
  target_cost_per_booking: number | null;
  max_cost_per_booking: number | null;
  lead_to_booking_rate: number | null;
  target_cost_per_lead: number | null;
  booked_calls: number | null;
}

export interface AdsDashboard {
  connected: boolean;
  app_configured: boolean;
  last_sync_at?: string | null;
  currency?: string | null;
  settings: {
    /** Manual values: used when follow_planner is off (or the planner has no numbers yet). */
    target_cpr_cents?: number | null;
    min_roas?: number | null;
    follow_planner?: boolean;
    /** What the ad rules actually use right now. */
    effective?: {
      target_cpr_cents: number | null;
      target_cpr_source: AdsTargetSource | null;
      min_roas: number | null;
      min_roas_source: AdsTargetSource | null;
      marginal_breakeven_roas: number | null;
    };
    suggested?: AdsSuggestedTargets | null;
  };
  kpis: { recent: AdsKpiWindow; prior: AdsKpiWindow; delta: Record<string, number | null> };
  campaigns: AdsCampaignRow[];
  alerts: AdsAlert[];
  days: number;
}

export interface AdsBreakdownAd {
  id: string;
  meta_ad_id: string;
  name?: string | null;
  thumbnail_url?: string | null;
  effective_status?: string | null;
  spend_cents: number;
  spend_share: number;
  results: number;
  cpr_cents: number | null;
  frequency: number | null;
  ctr: number | null;
  fatigued: boolean;
}

export interface AdsBreakdownAdSet {
  id: string;
  meta_adset_id: string;
  name?: string | null;
  optimization_goal?: string | null;
  effective_status?: string | null;
  learning_stage?: string | null;
  daily_budget_cents?: number | null;
  results_7: number;
  active_ads: number;
  bench_target: number;
  series: AdsSeriesPoint[];
  ads: AdsBreakdownAd[];
}

export interface AdsAdSetRow {
  id: string;
  meta_adset_id: string;
  name?: string | null;
  campaign_id?: string | null;
  campaign_name?: string | null;
  optimization_goal?: string | null;
  effective_status?: string | null;
  learning_stage?: string | null;
  daily_budget_cents?: number | null;
  pill: string;
  spend_cents: number;
  results: number;
  cpr_cents: number | null;
  ctr: number | null;
  frequency: number | null;
  active_ads: number;
  bench_target: number;
  series: AdsSeriesPoint[];
}

export interface AdsAdSetList {
  ad_sets: AdsAdSetRow[];
  currency?: string | null;
  days: number;
  start?: string | null;
  end: string;
}

/** Leads, calls, closes and cash tied to one ad through its lead UTM (backend ad_attribution). */
export interface AdAttribution {
  leads: number;
  booked_calls: number;
  live_calls: number;
  deals_closed: number;
  cash_cents: number;
  lead_to_book_pct: number | null;
  show_rate_pct: number | null;
  cash_per_close_cents: number | null;
  cost_per_lead_cents: number | null;
  cost_per_booking_cents: number | null;
  cac_cents: number | null;
  roas: number | null;
  profit_cents: number | null;
}

export interface AdAttributionCoverage {
  attributed_leads: number;
  total_paid_leads: number;
  attributed_cash_cents: number;
  unattributed_cash_cents: number;
}

export interface AdsAdRow {
  id: string;
  meta_ad_id: string;
  name?: string | null;
  thumbnail_url?: string | null;
  effective_status?: string | null;
  ad_set_id?: string | null;
  ad_set_name?: string | null;
  campaign_id?: string | null;
  campaign_name?: string | null;
  pill: string;
  spend_cents: number;
  results: number;
  cpr_cents: number | null;
  ctr: number | null;
  frequency: number | null;
  fatigued: boolean;
  series: AdsSeriesPoint[];
  attribution?: AdAttribution | null;
}

export interface AdsAdList {
  ads: AdsAdRow[];
  attribution_coverage?: AdAttributionCoverage | null;
  currency?: string | null;
  days: number;
  start?: string | null;
  end: string;
}

export interface FunnelCreativeAd {
  id: string;
  meta_ad_id: string;
  name?: string | null;
  thumbnail_url?: string | null;
  effective_status?: string | null;
  ad_set_id?: string | null;
  ad_set_name?: string | null;
  campaign_name?: string | null;
  spend_cents: number;
  results: number;
  cpr_cents: number | null;
  ctr: number | null;
  prior_spend_cents?: number | null;
  prior_results?: number | null;
  fatigued: boolean;
  series: AdsSeriesPoint[];
  attribution?: AdAttribution | null;
}

export interface FunnelCreativeGrid {
  ads: FunnelCreativeAd[];
  attribution_coverage?: AdAttributionCoverage | null;
  currency?: string | null;
  days: number;
  start?: string | null;
  end: string;
}

export interface AdsBreakdown {
  campaign: {
    id: string;
    meta_campaign_id: string;
    name?: string | null;
    sweep_status?: string | null;
    status?: string | null;
    series: AdsSeriesPoint[];
    ceiling_daily_spend_cents?: number | null;
  };
  ad_sets: AdsBreakdownAdSet[];
  days: number;
}

export interface MetaAdsLinkedCampaign {
  id: string;
  meta_campaign_id: string;
  name: string | null;
}

export interface MetaAdsFunnelMapping {
  funnel_id: string;
  funnel_name: string;
  linked_campaigns: MetaAdsLinkedCampaign[];
}

export interface MetaAdsCampaignOption {
  id: string;
  name: string;
  funnel_id: string | null;
}

// --- Portal shared pads (consulting-tier multi-tab live notepad) ---

export const MAX_PORTAL_SHARED_PADS = 10;

export interface PortalSharedPadSummary {
  id: string;
  org_id: string;
  title: string;
  sort_order: number;
  revision: number;
  updated_by_name?: string | null;
  updated_at: string;
}

export interface PortalSharedPad {
  id: string;
  org_id: string;
  title: string;
  sort_order: number;
  content: string;
  revision: number;
  updated_by?: string | null;
  updated_by_name?: string | null;
  created_at: string;
  updated_at: string;
  unchanged: boolean;
}

// --- Resource docs (SOP / AI-skill catalog) ---

export interface ResourceDocSummary {
  resource_id: string;
  category: string;
  sop_category: string | null;
  title: string;
  description: string;
  powered_by: string | null;
  video_url: string | null;
  video_urls?: string[] | null;
  is_custom: boolean;
  is_builtin: boolean;
  updated_at: string | null;
  sort_order?: number | null;
  locked?: boolean;
}

export interface ResourceDoc extends ResourceDocSummary {
  content: string;
}

// --- Content Angle Map (consulting portal) ---

export type ContentAngleCard = 'icp' | 'personal_brand';
export type ContentAngleStage = 'tof' | 'mof' | 'bof';

export interface ContentAngleItem {
  id: string;
  text: string;
  manually_edited: boolean;
}

export interface ContentAngleMap {
  org_id: string;
  organization_name: string;
  icp_angles: ContentAngleItem[];
  personal_brand_angles: ContentAngleItem[];
  format_pills_tof: string[];
  format_pills_mof: string[];
  format_pills_bof: string[];
  icp_placeholders: string[];
  brand_placeholders: string[];
  last_generated_at?: string | null;
  last_generated_icp_at?: string | null;
  last_generated_brand_at?: string | null;
  can_generate_icp: boolean;
  can_generate_brand: boolean;
}

/** GET /auth/me/sales-content-themes — org-wide recurring objection/circumstance themes. */
export interface OrgSalesContentTheme {
  theme_key: string;
  label: string;
  distinct_client_count: number;
  occurrence_count: number;
  sample_quotes: string[];
  /** Present only when fetched with `detail: true`. */
  kind?: 'objection' | 'question' | 'other' | null;
  closed_won_count?: number;
  first_seen_at?: string | null;
  last_seen_at?: string | null;
  /** Present when fetched with a source other than "calls". */
  source?: 'check_in' | 'dm' | null;
}

/** calls: themes from client calls (default); dm: from Instagram DM threads. */
export type SalesThemeSource = 'calls' | 'dm' | 'all';

/** A moment the org's DM conversations go quiet at. Each thread counts once, at its latest stall. */
export interface DmStallPoint {
  key: string;
  label: string;
  description: string | null;
  playbook_stage: string | null;
  /** Threads whose latest stall was here. */
  reached_count: number;
  /** False until a few threads stalled here: shown as "not enough data yet". */
  enough_data: boolean;
  /** Of those, still silent. */
  stalled_count: number;
  /** Of those, the lead replied after going quiet. */
  revived_count: number;
  median_reply_minutes: number | null;
  first_seen_at: string | null;
  last_seen_at: string | null;
}

export type IntelligenceDocSection = 'voice' | 'business' | 'offers' | 'templates' | 'sales' | 'brand';

export interface IntelligenceDocument {
  id: string;
  section: IntelligenceDocSection;
  filename: string;
  size_bytes: number;
  char_count: number;
  /** processing: summary being written; ready: used in prompts; failed: see error. */
  status: 'processing' | 'ready' | 'failed';
  brief: string | null;
  error: string | null;
  created_at: string | null;
}

/** Performance tab — matches backend `PerformanceSnapshotResponse` / task rows. */
export interface PerformanceTask {
  id: string;
  title: string;
  category: string;
  impact_score: number;
  confidence?: number;
  evidence: Record<string, unknown>;
  recommended_actions: string[];
  why: string;
  prescription: string;
  next_step: string;
  completed: boolean;
}

export interface PerformanceSnapshot {
  generated_at: string;
  pipeline: Record<string, unknown>;
  revenue: Record<string, unknown>;
  failed_payments: Record<string, unknown>;
  funnels: unknown[];
  diagnosis: {
    traffic: string;
    nurture: string;
    conversion: string;
    traffic_hint?: string;
    nurture_hint?: string;
    conversion_hint?: string;
    pipeline_strip?: {
      segments: Array<{ id: string; title: string; count: number }>;
      total_clients: number;
    };
    revenue_compare?: {
      cash_last_30_days?: number;
      cash_prior_30_days?: number;
      pct_change_30d?: number | null;
      cash_mtd?: number;
      cash_mtd_prev_month_same_range?: number;
      pct_change_mtd?: number | null;
      mrr?: number;
    };
    funnel_compare?: {
      visitors_last_30?: number;
      visitors_prior_30?: number;
      conversions_last_30?: number;
      conversions_prior_30?: number;
      conversion_rate_last_30?: number;
      conversion_rate_prior_30?: number;
      pct_change_visitors?: number | null;
      pct_change_conversions?: number | null;
    };
    insights?: string[];
  };
  tasks: PerformanceTask[];
  /** Intelligence tab pipeline_priorities order — used server-side to rank ROI + org tasks. */
  pipeline_priorities?: string[];
  /** Persisted email drafts for Performance tasks (one per task id). */
  drafts?: PerformanceTaskEmailDraft[];
}

/** Persisted send-ready email draft auto-generated for a Performance task. */
export interface PerformanceTaskEmailDraft {
  task_id: string;
  subject: string;
  body_plain: string;
  body_html: string;
  source: string;
  generated_at: string;
  client_id?: string | null;
  client_email?: string | null;
  skipped_reason?: string | null;
}

export interface PerformanceEmailDraftsResponse {
  drafts: PerformanceTaskEmailDraft[];
  skipped: string[];
  source: string;
}

/**
 * Marketing Intel tab (content_studio) — matches backend content_studio schemas (v3 bundle).
 * v3 replaces the legacy 4-section + voice_marketing shape with a TOF/MOF/BOF concept generator
 * grounded purely in Fathom data + ICP from Intelligence.
 */
export type ContentStudioStageId = 'TOF' | 'MOF' | 'BOF';

export interface ContentStudioStageConcept {
  id: string;
  format: 'long' | 'short';
  title: string;
  hook: string;
  bullets: string[];
  why_for_icp: string;
  funnel_path_to_sale: string;
  // The call and DM themes this concept is built on. Bundles drafted before DM signals have none.
  evidence?: ContentStudioConceptEvidence[];
}

export interface ContentStudioConceptEvidence {
  source: 'call' | 'dm';
  kind: string; // question | objection | stall_point | theme
  label: string;
  quote: string | null;
  count: number;
  // DM quotes: the inbox thread it came from (needs inbox access). Never a handle.
  conversation_id: string | null;
}

export interface ContentStudioStage {
  id: ContentStudioStageId;
  title: string;
  intro: string;
  concepts: ContentStudioStageConcept[];
}

export interface ContentStudioBundle {
  version: number;
  signals_fingerprint: string;
  batch_id: string;
  generated_at?: string | null;
  source: 'llm' | 'default' | 'fathom';
  stages: ContentStudioStage[];
}

export interface ContentStudioBootstrap {
  knowledge: { objections: string[]; closing: string[]; reframes: string[] };
  sales_playbook: {
    source: 'fathom' | 'default';
    paragraphs: string[];
  };
  content_bundle: ContentStudioBundle | null;
  completed_idea_ids: string[];
  batch_id: string | null;
}

/** GET /call-library — Fathom call coaching reports */
export interface CallLibraryAttendee {
  email?: string;
  name?: string | null;
  source?: string;
  is_team_member?: boolean;
}

export type CallLibraryDealBilling =
  | 'one_time'
  | 'recurring_monthly'
  | 'recurring_annual'
  | null;

export interface CallLibraryItem {
  id: string;
  fathom_recording_id: number | null;
  call_title: string;
  meeting_at: string | null;
  status: string;
  failure_reason?: string | null;
  client_name: string | null;
  /** "sales" = full sales-call breakdown ran; "glance" = lightweight non-sales summary. */
  analysis_kind?: 'sales' | 'glance' | null;
  call_score: number | null;
  /** True only when the LLM is confident the sale was closed on this call. */
  deal_closed?: boolean;
  /** Closed deal value in minor units (cents). null if no figure was stated. */
  deal_value_cents?: number | null;
  deal_currency?: string | null;
  deal_billing?: CallLibraryDealBilling;
  recording_url: string | null;
  share_url?: string | null;
  video_url?: string | null;
  attendees: CallLibraryAttendee[] | null;
  report: Record<string, unknown> | null;
  computed_at: string | null;
  /** Who closed this call: the deal's credited closer, else the call's host. */
  closer?: CallLibraryRep | null;
  /** Who set this call: the client's credited setter (AI included), else the DM owner at booking. */
  setter?: CallLibraryRep | null;
}

export interface CallLibraryRep {
  user_id: string | null;
  name: string;
  ai: boolean;
  /** deal = credit on a logged close; host = hosted the call; dm_owner = owned the Instagram thread when it booked. */
  basis: 'deal' | 'host' | 'audit' | 'dm_owner';
}

export interface CallLibraryListResponse {
  items: CallLibraryItem[];
  total: number;
}

export interface SalesDashboardCallRef {
  call_id: string;
  call_title: string | null;
  meeting_at: string | null;
}

export interface SalesDashboardObjection {
  key: string;
  label: string;
  count: number;
  /** Calls (that didn't close) this objection came up on. */
  call_count: number;
  classification: { fear: number; logistics: number; mixed: number };
  examples: (SalesDashboardCallRef & { quote: string | null; summary: string })[];
}

export interface SalesDashboardWeakness {
  key: string;
  label: string;
  count: number;
  call_count: number;
  examples: (SalesDashboardCallRef & {
    title: string;
    detail: string;
    quote: string | null;
    timestamp: string | null;
  })[];
}

export type SalesDashboardStage = 'discovery' | 'pitch' | 'objections';

/** One AI-filled closer form whose call didn't close, with where it stalled. */
export interface SalesCloserFormStall {
  form_id: string;
  client_id: string | null;
  client_name: string | null;
  call_at: string | null;
  outcome: string;
  outcome_label: string;
  stall_point: string | null;
  stall_stage: string | null;
  objection: string | null;
  next_move: string | null;
  /** A closer confirmed the outcome with the Close Survey. */
  confirmed: boolean;
}

export interface SalesCloserForms {
  total: number;
  ai_filled: number;
  confirmed: number;
  outcomes: { outcome: string; label: string; count: number }[];
  stall_stages: { stage: string; label: string; count: number }[];
  recent_stalls: SalesCloserFormStall[];
}

/**
 * Payment-based close rate for the range: clients whose first payment (or a closed
 * form / sale-closed call) falls in the range, over sales calls taken, capped at 100%.
 * Same formula as Home and Admin Health.
 */
export interface SalesPaymentClose {
  closed: number;
  calls_taken: number;
  close_rate_pct: number | null;
}

/** One closer's scorecard on the Sales Dashboard (`reps[]`). */
export interface SalesDashboardRep {
  name: string;
  /** The closer's user id when their calls are linked to them. */
  rep_user_id: string | null;
  /** Calls whose audit named no closer. */
  unassigned: boolean;
  sales_calls: number;
  closed: number;
  close_rate: number | null;
  avg_call_score: number | null;
  stage_scores: Record<SalesDashboardStage, number | null>;
  weakest_stage: string | null;
  top_hang_up: string | null;
  /** Objections on this closer's calls that didn't close. */
  objections_raised: number;
  total_issues: number;
  issues_per_call: number | null;
  top_weakness: { label: string; count: number } | null;
  top_objection: { label: string; count: number } | null;
  recent_calls: (SalesDashboardCallRef & { deal_closed: boolean; call_score: number | null })[];
  /** Payment-based close rate over the calls this closer hosted; null when not linked to a user. */
  payment_close?: SalesPaymentClose | null;
}

export interface SalesCommissionRep {
  rep_user_id: string;
  rep_name: string;
  rep_email: string | null;
  closer_cash_cents: number;
  setter_cash_cents: number;
  cash_cents: number;
  closer_clients: number;
  setter_clients: number;
  /** Rate in force on the last day of the range; null = never set. */
  closer_pct: number | null;
  setter_pct: number | null;
  /** Day the current rate started; null = applies to all history. */
  rate_from: string | null;
  /** A different rate applied for part of the range. */
  rate_changed_in_range: boolean;
  closer_payout_cents: number;
  setter_payout_cents: number;
  payout_cents: number;
}

export interface SalesCommissionsResponse {
  range_start: string | null;
  range_end: string;
  currency: string;
  /** Admin/owner: sees every rep and edits rates. Members get only their own row. */
  can_edit: boolean;
  totals: {
    closer_cash_cents: number;
    setter_cash_cents: number;
    payout_cents: number;
    /** Admin only (null for members). Each payment once. */
    attributed_cash_cents: number | null;
    /** Admin only: cash from clients with no logged close before the payment. */
    unattributed_cash_cents: number | null;
    /** Admins only: cash from leads the AI setter (SWEEP Setter) booked. No commission on it. */
    ai_set_cash_cents: number | null;
    ai_set_clients: number | null;
  };
  reps: SalesCommissionRep[];
}

export interface SalesCommissionLine {
  payment_id: string;
  source: 'stripe' | 'whop' | 'manual';
  client_id: string;
  client_name: string;
  day: string;
  close_day: string;
  role: 'closer' | 'setter';
  cash_cents: number;
  pct: number;
  payout_cents: number;
}

export interface SalesCommissionLinesResponse {
  rep_user_id: string;
  total: number;
  truncated: boolean;
  lines: SalesCommissionLine[];
}

export interface SalesCommissionRateHistory {
  rep_user_id: string;
  history: { effective_from: string | null; setter_pct: number; closer_pct: number }[];
}

/** One rep on the Rep Management tab (GET /sales-commissions/profiles). */
export interface SalesRepProfile {
  rep_user_id: string;
  name: string;
  email: string | null;
  roles: ('closer' | 'setter')[];
  commission: SalesCommissionRep;
  /** Present when the rep closed analyzed sales calls in the range. */
  scorecard: SalesDashboardRep | null;
}

export interface SalesRepProfilesResponse {
  range_start: string | null;
  range_end: string;
  currency: string;
  can_edit: boolean;
  totals: SalesCommissionsResponse['totals'];
  profiles: SalesRepProfile[];
  /** Admins only: closers named on calls who couldn't be tied to an org member. */
  unmatched_closers: SalesDashboardRep[];
  /** Admins only: the org runs an AI setter (SWEEP Setter or Closeloop). */
  ai_setter_connected: boolean;
}

export interface SalesCreditPerson {
  user_id: string;
  name: string;
}

/** GET/PUT /sales-commissions/credit — who closed and set one deal (admins). */
export interface SalesDealCredit {
  client_id: string;
  client_name: string;
  close_day: string;
  closer: SalesCreditPerson | null;
  setter: (SalesCreditPerson & { ai?: false }) | { ai: true; user_id: null; name: string } | null;
  suggested_setter: { ai: boolean; user_id: string | null; name: string | null; reason: string };
  ai_setter_connected: boolean;
  dm: {
    username: string | null;
    owner: SalesCreditPerson | null;
    booked_by: SalesCreditPerson | null;
    first_message_at: string | null;
    pitched_at: string | null;
    lead_messages: number;
    business_messages: number;
    team_messages: (SalesCreditPerson & { count: number })[];
  } | null;
  members: SalesCreditPerson[];
  history: { role: 'closer' | 'setter'; from: string; to: string; by: string | null; note: string | null; at: string | null }[];
}

/** GET /call-library/sales-dashboard — roll-up of completed sales-call audits. */
export interface SalesDashboardResponse {
  window_days: number | null;
  salesperson: string | null;
  salespeople: string[];
  /** Every closer in the date range, regardless of the closer filter. */
  reps: SalesDashboardRep[];
  /** Payment-based close rate for the org, or for the filtered closer. */
  payment_close?: SalesPaymentClose | null;
  /** The AI-filled closer forms in the window (absent on an older backend). */
  closer_forms?: SalesCloserForms;
  totals: {
    sales_calls: number;
    closed: number;
    not_closed: number;
    close_rate: number | null;
    avg_call_score: number | null;
    /** Objections raised on calls that didn't close. */
    objections_raised: number;
    weaknesses_flagged: number;
    total_issues: number;
  };
  stage_scores: { stage: SalesDashboardStage; label: string; avg_score: number | null }[];
  hang_ups: {
    not_closed_calls: number;
    calls_with_unhandled_objection: number;
    by_stage: { stage: SalesDashboardStage; label: string; count: number }[];
    missed_steps: { step: string; count: number }[];
  };
  objections: SalesDashboardObjection[];
  weaknesses: SalesDashboardWeakness[];
}

/** Row from GET /integrations/calendar/synced-bookings (DB-backed check-ins). */
export interface CalendarSyncedBookingRow {
  id: string;
  provider: 'calcom' | 'calendly' | 'ghl';
  event_id: string;
  event_uri: string | null;
  client_id: string;
  client_name: string | null;
  title: string | null;
  start_time: string | null;
  end_time: string | null;
  location: string | null;
  meeting_url: string | null;
  attendee_email: string;
  attendee_name: string | null;
  completed: boolean;
  cancelled: boolean;
  no_show: boolean;
  is_sales_call: boolean;
  sale_closed: boolean | null;
  display_status: string;
  calcom_uid: string | null;
}

/** Row from GET /integrations/calendar/events: same shape as synced bookings, manual check-ins included. */
export type CalendarEventRow = Omit<CalendarSyncedBookingRow, 'provider'> & {
  provider: CalendarSyncedBookingRow['provider'] | 'manual';
  /** Palette key for a custom (manual) event; null = default colours. */
  color?: string | null;
};

/** Row from GET /integrations/calendar/trend-summary (scoped DB aggregates). */
export interface CalendarTrendSummary {
  upcoming_count: number;
  past_count: number;
  close_rate_pct: number | null;
  sales_calls_in_range: number;
  closed_sales_count: number;
  show_up_rate_pct: number | null;
  attendance_eligible_past: number;
  showed_up_count: number;
}

/** Matches backend `client_health_score._grade_from_score` for batch responses missing `grade`. */
export function gradeFromHealthScore(score: number): string {
  if (score >= 80) return 'A';
  if (score >= 65) return 'B';
  if (score >= 50) return 'C';
  if (score >= 35) return 'D';
  return 'F';
}

// For cross-origin (e.g. frontend on Vercel, API on Render): set to 'none' so cookies are sent
const COOKIE_SAME_SITE = (process.env.NEXT_PUBLIC_COOKIE_SAME_SITE as 'lax' | 'strict' | 'none') || 'lax';

/** Extract FastAPI `detail` from an Axios error for auth-vs-integration classification. */
function httpErrorDetail(error: AxiosError): string {
  const detail = (error.response?.data as { detail?: unknown } | undefined)?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail.map((e) => (typeof e === 'object' && e && 'msg' in e ? String((e as { msg: string }).msg) : JSON.stringify(e))).join(', ');
  }
  if (detail != null) return JSON.stringify(detail);
  return '';
}

/** True when a 401/403 reflects an invalid Sweep JWT / org access — not a third-party integration. */
export function isSweepSessionAuthFailure(error: AxiosError): boolean {
  const status = error.response?.status;
  if (status !== 401 && status !== 403) return false;

  const requestUrl = String(error.config?.url ?? error.config?.baseURL ?? '');

  if (
    requestUrl.includes('stripe/connect-direct') ||
    requestUrl.includes('brevo/connect-direct') ||
    requestUrl.includes('calcom/connect-direct') ||
    requestUrl.includes('calendly/connect-direct')
  ) {
    return false;
  }

  const detail = httpErrorDetail(error).toLowerCase();

  // Integration routes proxy Cal.com/Stripe/etc.; upstream 401/403 must not clear the session.
  if (requestUrl.includes('/integrations/')) {
    return (
      detail.includes('invalid authentication') ||
      detail.includes('user not found') ||
      detail.includes('does not have access to this organization') ||
      detail === 'not authenticated'
    );
  }

  if (status === 401) return true;

  return (
    detail.includes('invalid authentication') ||
    detail.includes('user not found') ||
    detail.includes('does not have access to this organization') ||
    detail === 'not authenticated' ||
    detail.includes('credentials')
  );
}

// ----- Automation engine types ------------------------------------------------
export type AutomationPlaybook =
  | 'pre_sale_post_booking'
  | 'pre_sale_pre_meeting'
  | 'first_payment_onboarding'
  | 'first_payment_referral'
  | 'win_combined_ask'
  | 'offboarding_recap_ask';

/** UI flow tabs grouping playbook steps (post_booking | onboarding | wins_ascension). */
export type AutomationFlow = 'post_booking' | 'onboarding' | 'wins_ascension';

/** action = email/playbook send; wait = delay-only node, does not enqueue a send. */
export type AutomationNodeKind = 'action' | 'wait';

export type AutomationScheduleMode =
  | 'after_trigger'
  | 'after_booking'
  | 'after_previous'
  | 'before_meeting';

export type AutomationTriggerKind = 'booking' | 'payment' | 'win' | 'offboarding';

export type AutomationContentMode = 'ai_generated' | 'html_template';

export type AutomationJobState =
  | 'scheduled'
  | 'awaiting_approval'
  | 'ready'
  | 'sending'
  | 'sent'
  | 'skipped'
  | 'failed'
  | 'canceled';

export interface AutomationHtmlTemplateRef {
  kind: 'writing_samples_by_title' | 'writing_samples_by_kind';
  title?: string | null;
  sample_kind?: string | null;
}

export interface AutomationAudienceFilter {
  lifecycle_in?: string[] | null;
  min_lifetime_revenue_cents?: number | null;
  program_progress_min_percent?: number | null;
  program_progress_max_percent?: number | null;
}

/** Per-rule trigger options. Today only the pre_sale_post_booking playbook reads this;
 *  shape mirrors backend BookingTriggerConfig. event_type_ids hold provider-native ids
 *  (Cal.com eventType.id as string, Calendly event_type URI). */
export interface AutomationTriggerConfig {
  provider?: 'calcom' | 'calendly' | 'any' | null;
  event_type_ids?: string[] | null;
  match_all_events?: boolean | null;
}

export interface AutomationRule {
  id: string;
  org_id: string;
  playbook: AutomationPlaybook;
  enabled: boolean;
  delay_seconds: number;
  content_mode: AutomationContentMode;
  subject_template?: string | null;
  html_template_ref?: AutomationHtmlTemplateRef | null;
  /** When content_mode is ai_generated — extra instructions merged into the LLM system prompt. */
  ai_content_system_prompt?: string | null;
  audience_filter?: AutomationAudienceFilter | null;
  trigger_config?: AutomationTriggerConfig | null;
  opportunity_priority?: string[] | null;
  combine_top_n: number;
  require_approval: boolean;
  approval_ttl_hours?: number | null;
  // Flow metadata — groups/orders steps on the Automations canvas.
  flow?: AutomationFlow | null;
  trigger_kind?: AutomationTriggerKind | null;
  schedule_mode?: AutomationScheduleMode | null;
  step_index: number;
  node_kind: AutomationNodeKind;
  is_protected?: boolean;
  last_modified_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AutomationRuleUpdate {
  enabled: boolean;
  delay_seconds: number;
  content_mode: AutomationContentMode;
  subject_template?: string | null;
  html_template_ref?: AutomationHtmlTemplateRef | null;
  ai_content_system_prompt?: string | null;
  audience_filter?: AutomationAudienceFilter | null;
  trigger_config?: AutomationTriggerConfig | null;
  opportunity_priority?: string[] | null;
  combine_top_n: number;
  require_approval: boolean;
  approval_ttl_hours?: number | null;
  flow?: AutomationFlow | null;
  trigger_kind?: AutomationTriggerKind | null;
  schedule_mode?: AutomationScheduleMode | null;
  step_index?: number | null;
  node_kind?: AutomationNodeKind | null;
}

export interface AutomationFlowTestStepResult {
  playbook: string;
  node_kind: AutomationNodeKind;
  trigger_kind?: AutomationTriggerKind | null;
  step_index?: number | null;
  enabled: boolean;
  status: string;
  detail?: string | null;
  brevo_message_id?: string | null;
  job_id?: string | null;
}

export interface AutomationFlowTestResponse {
  ok: boolean;
  flow: string;
  to_email: string;
  client_id?: string | null;
  client_label?: string | null;
  sent_count: number;
  results: AutomationFlowTestStepResult[];
  error?: string | null;
  dispatcher_healthy: boolean;
  brevo_connected: boolean;
  brevo_note?: string | null;
  enabled_action_count: number;
  enabled_wait_count: number;
  enabled_playbooks: string[];
  approval_gated_playbooks: string[];
  booking_trigger_ready: boolean;
  booking_trigger_note?: string | null;
  blockers: string[];
  ready_for_live_sends: boolean;
}

export interface AutomationEmailJob {
  id: string;
  org_id: string;
  rule_id?: string | null;
  client_id: string;
  playbook: AutomationPlaybook;
  trigger_event?: string | null;
  idempotency_key: string;
  scheduled_at: string;
  state: AutomationJobState;
  payload_json?: Record<string, unknown> | null;
  attempts: number;
  last_attempt_at?: string | null;
  dispatched_at?: string | null;
  brevo_message_id?: string | null;
  error_text?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AutomationEmailJobListResponse {
  items: AutomationEmailJob[];
  total: number;
}

export interface AutomationDispatcherHealth {
  healthy: boolean;
  last_tick_at?: string | null;
  seconds_since_tick?: number | null;
  worker_pid?: number | null;
  worker_host?: string | null;
  queue_depth: number;
  in_flight: number;
  awaiting_approval: number;
  rq_enabled: boolean;
  notes?: string | null;
}

export interface AutomationPreviewRequest {
  playbook: AutomationPlaybook;
  client_id: string;
  content_mode?: AutomationContentMode;
  subject_template?: string | null;
  html_template_ref?: AutomationHtmlTemplateRef | null;
  ai_content_system_prompt?: string | null;
}

export interface AutomationPreviewResponse {
  subject: string;
  body_plain: string;
  html: string;
  chosen_opportunities: string[];
  merge_tags_resolved: Record<string, string>;
  notes: string[];
}

export interface OutreachInboxItem {
  id: string;
  source: 'performance_task' | 'automation_job';
  client_id?: string | null;
  client_name?: string | null;
  playbook?: AutomationPlaybook | null;
  title: string;
  summary?: string | null;
  state?: AutomationJobState | null;
  scheduled_at?: string | null;
  created_at: string;
  requires_approval: boolean;
  /** Performance-task detail (null for automation jobs). */
  category?: string | null;
  prescription?: string | null;
  next_step?: string | null;
  recommended_actions?: string[] | null;
  impact_score?: number | null;
  has_email_draft?: boolean | null;
}

export interface OutreachInboxResponse {
  items: OutreachInboxItem[];
  awaiting_approval_count: number;
  performance_task_count: number;
}

/** Shared date-range filter params (docs/features/DATE_RANGE_FILTER_PRD.md); `end` set = explicit window. */
export type DateWindowParams = {
  start?: string;
  end?: string;
  compare_start?: string;
  compare_end?: string;
};

function windowQuery(w?: DateWindowParams): Record<string, string> {
  const out: Record<string, string> = {};
  if (!w?.end) return out;
  out.end = w.end;
  if (w.start) out.start = w.start;
  if (w.compare_start && w.compare_end) {
    out.compare_start = w.compare_start;
    out.compare_end = w.compare_end;
  }
  return out;
}

function windowKey(w?: DateWindowParams): string {
  return w?.end ? `${w.start ?? ''}~${w.end}~${w.compare_start ?? ''}~${w.compare_end ?? ''}` : '';
}

export type PipelineNotificationKind = 'went_cold' | 'no_show_reengaged' | 'entered_offboarding';

export type NotificationCategory = 'pipeline' | 'ads' | 'funnel' | 'payment' | 'onboarding' | 'security';

export interface PipelineNotification {
  id: string;
  /** Null for rows with no client (ads alerts). */
  client_id: string | null;
  /** Pipeline kinds, or the source event for other categories (e.g. "fatigue", "new_payment"). */
  kind: PipelineNotificationKind | string;
  category?: NotificationCategory;
  /** In-app path the row opens when it has no client card. */
  link_url?: string | null;
  priority: 'high' | 'normal';
  lead_score?: number | null;
  title: string;
  body?: string | null;
  from_state?: string | null;
  to_state?: string | null;
  client_stage?: string | null;
  created_at: string;
  read_at?: string | null;
  snoozed_until?: string | null;
}

/** The one daily report (the API keeps its first name, ads-reports). */
export interface AdsReportSettings {
  enabled: boolean;
  send_hour: number;
  /** 0 = Monday ... 6 = Sunday, in the org's timezone: the day the weekly summary is added */
  weekday: number;
  high_priority_only: boolean;
  email_enabled: boolean;
  /** Empty = the shared notification recipients */
  recipients: string[];
  timezone: string;
  ads_connected: boolean;
  account_name?: string | null;
  last_report_date?: string | null;
  last_status?: 'generated' | 'sent' | 'skipped' | 'failed' | null;
  last_sent_at?: string | null;
  last_email_status?: 'pending' | 'sent' | 'skipped' | 'failed' | null;
  last_discord_status?: 'pending' | 'sent' | 'skipped' | 'failed' | null;
  last_error?: string | null;
}

export interface AdsReportLatest {
  report_date: string;
  status: 'generated' | 'sent' | 'skipped' | 'failed';
  subject?: string | null;
  html?: string | null;
  sent_at?: string | null;
}

class ApiClient {
  private client: AxiosInstance;
  /**
   * /auth/me is asked for by many components on every page load. Share one request between
   * callers and reuse the answer briefly; any write (or a different token) drops it so a
   * save is never followed by a stale user.
   */
  private meCache: { token: string | undefined; at: number; promise: Promise<any> } | null = null;
  /**
   * GETs that several components fire at the same moment on mount. The result caches only
   * help once a request has finished, so concurrent callers share the one in flight.
   */
  private inflight = new Map<string, Promise<any>>();

  private shared<T>(key: string, run: () => Promise<T>): Promise<T> {
    const scoped = `${orgIdFromAccessToken()}:${key}`;
    const existing = this.inflight.get(scoped);
    if (existing) return existing as Promise<T>;
    const p = run().finally(() => {
      if (this.inflight.get(scoped) === p) this.inflight.delete(scoped);
    });
    this.inflight.set(scoped, p);
    return p;
  }

  constructor() {
    this.client = axios.create({
      baseURL: API_BASE_URL,
      headers: {
        'Content-Type': 'application/json',
      },
      timeout: 20000, // 20 second timeout to prevent hanging on heavy dashboards
    });

    // Several widgets on one tab often ask for the same GET at the same moment (Terminal fired
    // finances/summary, kpi/entries and stripe/payments 3-5x each). Identical concurrent GETs
    // (same URL, params and token) share one network request; each extra caller gets its own
    // copy of the data. Requests with an abort signal or a non-JSON body are left alone.
    const baseAdapter = axios.getAdapter(this.client.defaults.adapter);
    const inflightGets = new Map<string, Promise<any>>();
    const copy = (data: unknown) => {
      if (data == null || typeof data !== 'object') return data;
      try {
        return typeof structuredClone === 'function' ? structuredClone(data) : JSON.parse(JSON.stringify(data));
      } catch {
        return data;
      }
    };
    this.client.defaults.adapter = (config) => {
      const method = (config.method || 'get').toLowerCase();
      const rt = config.responseType;
      if (method !== 'get' || config.signal || (rt && rt !== 'json')) return baseAdapter(config);
      const auth = (config.headers as { Authorization?: unknown } | undefined)?.Authorization ?? '';
      const key = [config.baseURL, config.url, JSON.stringify(config.params ?? {}), String(auth)].join('|');
      const existing = inflightGets.get(key);
      if (existing) return existing.then((r) => ({ ...r, config, data: copy(r.data) }));
      const p = baseAdapter(config).finally(() => {
        if (inflightGets.get(key) === p) inflightGets.delete(key);
      });
      inflightGets.set(key, p);
      return p;
    };

    // Add request interceptor to attach JWT token
    this.client.interceptors.request.use((config) => {
      const token = Cookies.get('access_token');
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      return config;
    });

    // Add response interceptor to handle errors
    this.client.interceptors.response.use(
      (response) => {
        const method = (response.config?.method || 'get').toLowerCase();
        if (method !== 'get' && method !== 'head') {
          this.meCache = null;
          // Contact writes, and connecting or disconnecting a Brevo account, change the answers.
          const url = response.config?.url || '';
          if (url.includes('/integrations/brevo/') || url.includes('/oauth/brevo/')) this.brevoContactCache.clear();
        }
        return response;
      },
      (error: AxiosError) => {
        if (isSweepSessionAuthFailure(error)) {
          clearSessionCaches();
          Cookies.remove('access_token');

          if (typeof window !== 'undefined') {
            const currentPath = window.location.pathname;
            if (currentPath !== '/login' && currentPath !== '/select-organization') {
              setTimeout(() => {
                window.location.href = '/login';
              }, 0);
              return Promise.resolve({
                data: null,
                status: error.response?.status ?? 401,
                statusText: 'Unauthorized',
                headers: {},
                config: error.config,
              });
            }
          }
        }
        return Promise.reject(error);
      }
    );
  }

  // Auth
  async login(email: string, password: string, orgId?: string) {
    const payload: any = { email, password };
    if (orgId) {
      payload.org_id = orgId;
    }
    // Login can fail under transient load (DB pressure, cold starts, etc.)
    // Wrap in withRetry so ECONNABORTED / 5xx / 429 are retried once before surfacing to the user.
    const response = await withRetry(() =>
      this.client.post('/auth/login', payload)
    );
    if (response.data.access_token) {
      // Set cookie with proper settings for cross-origin requests
      Cookies.set('access_token', response.data.access_token, { 
        expires: 1, // 1 day
        sameSite: COOKIE_SAME_SITE,
        secure: window.location.protocol === 'https:', // Required when sameSite is 'none'
        path: '/'
      });
      
      // Verify cookie was set (for debugging)
      const cookieValue = Cookies.get('access_token');
      if (!cookieValue) {
        console.warn('Warning: Cookie was not set after login. This may cause authentication issues.');
      }
    }
    return response.data;
  }

  async getUserOrganizations(email: string) {
    return withRetry(async () => {
      const response = await this.client.get('/auth/organizations', {
        params: { email }
      });
      return response.data;
    });
  }

  async switchOrganization(orgId: string) {
    await flushPipelinePersistence();
    const data = await withRetry(async () => {
      const response = await this.client.post('/auth/switch-organization', { org_id: orgId });
      return response.data;
    });
    if (data.access_token) {
      Cookies.set('access_token', data.access_token, {
        expires: 1,
        sameSite: COOKIE_SAME_SITE,
        secure: window.location.protocol === 'https:',
        path: '/',
      });
      clearCalendarIntegrationStatusCache();
      clearSessionCaches();
      dispatchOrgChanged(orgId);
    }
    return data;
  }

  async getCurrentUser() {
    const token = Cookies.get('access_token');
    const c = this.meCache;
    // About 16 screens read /auth/me on mount, so a 5 s window refetched it on nearly every
    // tab switch. 60 s is safe: the entry is keyed to the token (an org switch issues a new
    // one), any write this session makes clears it (see the interceptor), and the backend
    // enforces roles on every request whatever the UI last read.
    if (c && c.token === token && Date.now() - c.at < 60_000) return c.promise;
    const promise = withRetry(async () => {
      const response = await this.client.get('/auth/me');
      return response.data;
    });
    this.meCache = { token, at: Date.now(), promise };
    promise.catch(() => {
      if (this.meCache?.promise === promise) this.meCache = null;
    });
    return promise;
  }

  async completeOnboardingForm(formId: 'cal_onboarding' | 'product_tour' | 'intelligence_setup') {
    const response = await this.client.post('/auth/me/onboarding-forms', { form_id: formId });
    return response.data;
  }

  /** New-org Intelligence setup modal: remember the step (0-5) to resume at. */
  async saveIntelligenceSetupStep(step: number) {
    const response = await this.client.post('/auth/me/onboarding-forms', { form_id: 'intelligence_setup_step', step });
    return response.data;
  }

  /** Refresh session (sliding window). Call when same tab is active to avoid re-login. */
  async refreshSession(): Promise<{ access_token?: string } | null> {
    const data = await withRetry(async () => {
      const response = await this.client.post<{ access_token: string; token_type: string }>('/auth/refresh');
      return response.data;
    });
    if (data?.access_token) {
      Cookies.set('access_token', data.access_token, {
        expires: 1,
        sameSite: COOKIE_SAME_SITE,
        secure: typeof window !== 'undefined' && window.location.protocol === 'https:',
        path: '/',
      });
      return { access_token: data.access_token };
    }
    return null;
  }

  // Invitation acceptance (public; no auth required for validate)
  async validateInviteToken(token: string) {
    const response = await this.client.get('/auth/invite/validate', { params: { token } });
    return response.data;
  }

  async acceptInvite(body: { token: string; password?: string; email?: string; org_name?: string }) {
    const response = await this.client.post('/auth/invite/accept', body);
    return response.data;
  }

  async startGoogleConnect() {
    const response = await this.client.get('/auth/google/start', { params: { mode: 'connect' } });
    return response.data as { authorization_url: string; mode: string };
  }

  async disconnectGoogle() {
    const response = await this.client.post('/auth/google/disconnect');
    return response.data as { ok: boolean; google_connected: boolean };
  }

  // User Settings
  async getUserSettings() {
    const response = await this.client.get('/auth/me/settings');
    return response.data;
  }

  async updateUserSettings(data: {
    email?: string;
    current_password?: string;
    new_password?: string;
    data_sharing_enabled?: boolean;
    analytics_enabled?: boolean;
    fathom_api_key?: string;
    ai_profile?: Record<string, unknown>;
  }) {
    const response = await this.client.put('/auth/me/settings', data);
    return response.data;
  }

  // Clients (cached for terminal dashboard to avoid 4x duplicate requests)
  async getClients(lifecycleState?: string, forceRefresh?: boolean) {
    const cacheKey = clientsListCacheKey(lifecycleState);
    if (!forceRefresh && !lifecycleState) {
      const cached = cache.get<unknown[]>(cacheKey);
      if (cached != null) return sanitizeClientsList(cached);
    }
    const params: any = lifecycleState ? { lifecycle_state: lifecycleState } : {};
    // Backend allows 1000. 200 hid older cards (Sweep Internal is 225).
    params.limit = 1000;
    const data = await withRetry(
      async () => {
        const response = await this.client.get('/clients', { params });
        return response.data;
      },
      3,
      1000
    );
    const clean = sanitizeClientsList(data);
    if (!lifecycleState) cache.set(cacheKey, clean, TERMINAL_CACHE_TTL_MS);
    return clean;
  }

  /** fresh: never share a request already in flight, whose answer can predate a change just made. */
  async getClient(id: string, opts: { fresh?: boolean } = {}) {
    // Requests with a signal are not shared (see the adapter above).
    const config = opts.fresh ? { signal: new AbortController().signal } : undefined;
    const response = await this.client.get(`/clients/${id}`, config);
    return response.data;
  }

  /** Precomputed terminal dashboard: cash collected, MRR, top contributors (30d/90d). Cached for session (24h) until invalidated by sync/payment/connect. */
  async getTerminalSummary(forceRefresh?: boolean) {
    if (!forceRefresh) {
      const cached = cache.get<unknown>(CACHE_KEYS.TERMINAL_SUMMARY);
      if (cached != null) return cached;
    }
    try {
      return await this.shared('terminal-summary', async () => {
        const response = await this.client.get('/clients/terminal-summary');
        const data = response.data;
        cache.set(CACHE_KEYS.TERMINAL_SUMMARY, data, TERMINAL_SESSION_TTL_MS);
        return data;
      });
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 500 || status === 503) {
        console.warn('[terminal-summary] backend unavailable, using empty fallback', status);
        return ApiClient.emptyTerminalSummary();
      }
      throw err;
    }
  }

  /** Safe fallback when GET /clients/terminal-summary fails (keeps Terminal tab usable). */
  static emptyTerminalSummary() {
    const zeroSource = { today: 0, last_7_days: 0, last_30_days: 0, last_mtd: 0 };
    return {
      cash_collected: { today: 0, last_7_days: 0, last_30_days: 0, last_mtd: 0 },
      mrr: { current_mrr: 0, arr: 0 },
      top_contributors_30d: [],
      top_contributors_90d: [],
      cash_by_source: { stripe: zeroSource, whop: zeroSource, manual: zeroSource },
    };
  }

  async createClient(data: any) {
    const response = await this.client.post('/clients', data);
    const created = response.data as Client | undefined;
    const cacheKey = clientsListCacheKey();
    const cached = cache.get<unknown[]>(cacheKey);
    if (cached != null && created?.id) {
      cache.set(cacheKey, [created, ...sanitizeClientsList(cached)], TERMINAL_CACHE_TTL_MS);
    } else {
      invalidateClientsListCache();
    }
    return response.data;
  }

  async importClients(payload: {
    rows: Array<{
      email: string;
      first_name?: string;
      last_name?: string;
      phone?: string;
      instagram?: string;
      notes?: string;
      pipeline_column?: string;
      program_start_date?: string;
      program_duration_days?: number;
    }>;
    default_pipeline_column?: string;
    run_lifecycle_reconcile?: boolean;
    source_filename?: string;
  }) {
    const response = await this.client.post('/clients/import', payload, {
      timeout: 120000,
    });
    invalidateClientsListCache();
    return response.data as {
      success: boolean;
      created_count: number;
      updated_count: number;
      skipped_count: number;
      failed_count: number;
      failed_rows: Array<{ row_index: number; email?: string; error: string }>;
      imported_client_ids: string[];
      lifecycle_adjusted_count: number;
    };
  }

  // --- Pipeline follow-up notifications (bell + daily digest) ---
  async getPipelineNotifications(
    includeRead = false,
    category?: NotificationCategory
  ): Promise<PipelineNotification[]> {
    const response = await this.client.get('/pipeline-notifications', {
      params: { include_read: includeRead, ...(category ? { category } : {}) },
    });
    return response.data as PipelineNotification[];
  }

  async getPipelineNotificationUnreadCount(): Promise<{ unread: number; high_priority: number }> {
    const response = await this.client.get('/pipeline-notifications/unread-count');
    return response.data;
  }

  async markPipelineNotificationRead(id: string): Promise<PipelineNotification> {
    const response = await this.client.post(`/pipeline-notifications/${id}/read`);
    return response.data;
  }

  async snoozePipelineNotification(id: string, hours = 24): Promise<PipelineNotification> {
    const response = await this.client.post(`/pipeline-notifications/${id}/snooze`, { hours });
    return response.data;
  }

  async markAllPipelineNotificationsRead(): Promise<void> {
    await this.client.post('/pipeline-notifications/read-all');
  }

  async getAdsReportSettings(): Promise<AdsReportSettings> {
    const response = await this.client.get('/ads-reports/settings');
    return response.data;
  }

  async updateAdsReportSettings(
    patch: Partial<Pick<AdsReportSettings, 'enabled' | 'send_hour' | 'weekday' | 'high_priority_only' | 'email_enabled' | 'recipients'>>
  ): Promise<AdsReportSettings> {
    const response = await this.client.patch('/ads-reports/settings', patch);
    return response.data;
  }

  async sendAdsReportTest(): Promise<{ success: boolean; message: string }> {
    // Builds the real report (on the weekly day with one AI call) and sends it to both places, so allow longer
    // than the default timeout.
    const response = await this.client.post('/ads-reports/test', undefined, { timeout: 180000 });
    return response.data;
  }

  async getLatestAdsReport(): Promise<AdsReportLatest | null> {
    const response = await this.client.get('/ads-reports/latest');
    return response.data ?? null;
  }

  async updateClient(id: string, data: any) {
    const cacheKey = clientsListCacheKey();
    const cached = cache.get<unknown[]>(cacheKey);
    let rollbackList: Client[] | null = null;
    const touchesLifecycle =
      data && typeof data === 'object' && 'lifecycle_state' in data && data.lifecycle_state != null;

    if (cached != null && touchesLifecycle) {
      const list = sanitizeClientsList(cached);
      const row = list.find((c) => c.id === id);
      if (row) {
        rollbackList = list;
        const optimistic = { ...row, ...data, lifecycle_state: data.lifecycle_state } as Client;
        cache.set(
          cacheKey,
          list.map((c) => (c.id === id ? optimistic : c)),
          TERMINAL_CACHE_TTL_MS,
        );
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent(TERMINAL_CLIENTS_UPDATED_EVENT));
        }
      }
    }

    const run = async (): Promise<Client | undefined> => {
      const response = await this.client.patch(`/clients/${id}`, data);
      let updated = response.data as Client | undefined;
      if (updated?.id && data && typeof data === 'object') {
        if ('offer_enrollment' in data && updated.offer_enrollment === undefined) {
          updated = { ...updated, offer_enrollment: data.offer_enrollment };
        }
        if ('meta' in data && updated.meta === undefined) {
          updated = { ...updated, meta: data.meta };
        }
      }
      const freshCached = cache.get<unknown[]>(cacheKey);
      if (freshCached != null && updated?.id) {
        const list = sanitizeClientsList(freshCached);
        cache.set(
          cacheKey,
          list.map((c) => (c.id === id ? updated : c)),
          TERMINAL_CACHE_TTL_MS,
        );
      } else if (updated?.id) {
        invalidateClientsListCache();
      }
      if (typeof window !== 'undefined' && updated?.id) {
        window.dispatchEvent(new CustomEvent(TERMINAL_CLIENTS_UPDATED_EVENT));
      }
      return updated;
    };

    try {
      const tracked = touchesLifecycle ? trackPipelinePersistence(run()) : run();
      return await tracked;
    } catch (error) {
      if (rollbackList) {
        cache.set(cacheKey, rollbackList, TERMINAL_CACHE_TTL_MS);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent(TERMINAL_CLIENTS_UPDATED_EVENT));
        }
      }
      throw error;
    }
  }

  async getClientGridDetails(): Promise<ClientGridDetail[]> {
    const response = await this.client.get('/clients/grid-details');
    return Array.isArray(response.data) ? response.data : [];
  }

  async mergeClients(clientIds: string[]) {
    const response = await this.client.post('/clients/merge', { client_ids: clientIds });
    invalidateClientsListCache();
    return response.data;
  }

  async deleteClient(id: string, deleteMerged: boolean = false) {
    const params = deleteMerged ? { delete_merged: 'true' } : {};
    await this.client.delete(`/clients/${id}`, { params });
    const cacheKey = clientsListCacheKey();
    const cached = cache.get<unknown[]>(cacheKey);
    if (cached != null) {
      cache.set(
        cacheKey,
        sanitizeClientsList(cached).filter((c) => c.id !== id),
        TERMINAL_CACHE_TTL_MS,
      );
    } else {
      invalidateClientsListCache();
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(TERMINAL_CLIENTS_UPDATED_EVENT));
    }
  }

  async getClientPayments(clientId: string, mergedClientIds?: string[]) {
    const mergeKey = mergedClientIds?.length ? [...mergedClientIds].sort().join(',') : '';
    const cacheKey = `client_payments_${clientId}_${mergeKey}`;
    const cached = cache.get<unknown>(cacheKey);
    if (cached != null) return cached;
    const params: any = {};
    if (mergedClientIds && mergedClientIds.length > 1) {
      params.merged_client_ids = mergedClientIds.join(',');
    }
    const response = await this.client.get(`/clients/${clientId}/payments`, { params });
    const data = response.data;
    cache.set(cacheKey, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  async createManualPayment(
    clientId: string,
    amount: number,
    paymentDate?: string,
    description?: string,
    paymentMethod?: string,
    receiptUrl?: string,
    revenue?: number
  ) {
    const params: any = { amount };
    if (paymentDate) params.payment_date = paymentDate;
    if (description) params.description = description;
    if (paymentMethod) params.payment_method = paymentMethod;
    if (receiptUrl) params.receipt_url = receiptUrl;
    if (revenue != null && Number.isFinite(revenue)) params.revenue = revenue;
    const response = await this.client.post(`/clients/${clientId}/manual-payment`, null, { params });
    cache.deleteByPrefix(`client_payments_${clientId}_`);
    invalidateCachesAfterManualPayment();
    return response.data;
  }

  async updateManualPayment(
    clientId: string,
    paymentId: string,
    amount: number,
    paymentDate?: string,
    description?: string,
    paymentMethod?: string,
    receiptUrl?: string,
    revenue?: number
  ) {
    const params: Record<string, string | number> = { amount };
    if (paymentDate) params.payment_date = paymentDate;
    if (description !== undefined) params.description = description;
    if (paymentMethod !== undefined) params.payment_method = paymentMethod;
    if (receiptUrl !== undefined) params.receipt_url = receiptUrl;
    if (revenue != null && Number.isFinite(revenue)) params.revenue = revenue;
    const response = await this.client.patch(
      `/clients/${clientId}/manual-payment/${paymentId}`,
      null,
      { params }
    );
    cache.deleteByPrefix(`client_payments_${clientId}_`);
    invalidateCachesAfterManualPayment();
    return response.data;
  }

  async deleteManualPayment(clientId: string, paymentId: string) {
    await this.client.delete(`/clients/${clientId}/manual-payment/${paymentId}`);
    cache.deleteByPrefix(`client_payments_${clientId}_`);
    invalidateCachesAfterManualPayment();
  }

  // Check-ins
  async syncCheckIns(opts?: { applyPipelineRules?: boolean; forceLifecycle?: boolean }) {
    const params: Record<string, boolean> = {};
    if (opts?.applyPipelineRules === false) {
      params.apply_pipeline_rules = false;
    }
    if (opts?.forceLifecycle === true) {
      params.force_lifecycle = true;
    }
    const response = await this.client.post('/clients/check-ins/sync', null, {
      timeout: 180000,
      params: Object.keys(params).length > 0 ? params : undefined,
    });
    return response.data;
  }

  /** Re-evaluate pipeline columns for every client (backfill after rule changes). */
  async reconcileClientLifecycles(force = true) {
    const response = await this.client.post('/clients/automation/reconcile-lifecycle', null, {
      timeout: 120000,
      params: { force },
    });
    return response.data;
  }

  async getClientCheckIns(clientId: string, limit: number = 50) {
    const response = await this.client.get(`/clients/${clientId}/check-ins`, {
      params: { limit }
    });
    return response.data;
  }

  /** Client/lead health score (optional AI overlay when backend LLM is configured). */
  async getClientHealthScore(clientId: string, options?: { useAi?: boolean }) {
    const params: Record<string, boolean> = {};
    if (options?.useAi) {
      params.use_ai = true;
    }
    return withRetry(async () => {
      const response = await this.client.get(`/clients/${clientId}/health-score`, {
        params: Object.keys(params).length ? params : undefined,
      });
      return response.data;
    });
  }

  /** Lifecycle (and later AI) recommendation checklist for a client. */
  async getClientAIRecommendations(clientId: string) {
    return withRetry(async () => {
      const response = await this.client.get(`/clients/${clientId}/ai-recommendations`);
      return response.data;
    });
  }

  async patchClientAIRecommendationAction(clientId: string, actionId: string, completed: boolean) {
    const response = await this.client.patch(
      `/clients/${clientId}/ai-recommendations/actions/${encodeURIComponent(actionId)}`,
      { completed }
    );
    return response.data;
  }

  /** Generate email draft (LLM or template) for a recommendation action */
  async postAIRecommendationEmailDraft(clientId: string, actionId: string) {
    const response = await this.client.post(
      `/clients/${clientId}/ai-recommendations/actions/${encodeURIComponent(actionId)}/email-draft`
    );
    return response.data;
  }

  /** Batch health scores for board tags — same resolution as drawer (Brevo + AI when configured). */
  async getClientsHealthScores(
    clientIds: string[]
  ): Promise<Record<string, { score: number; grade: string; source?: string }>> {
    if (clientIds.length === 0) return {};
    const raw = await withRetry(
      async () => {
        const response = await this.client.get('/clients/health-scores', {
          params: { client_ids: clientIds.join(',') }
        });
        return response.data || {};
      },
      3,
      1000
    );
    const out: Record<string, { score: number; grade: string; source?: string }> = {};
    for (const [id, v] of Object.entries(raw)) {
      if (!v || typeof v !== 'object') continue;
      const row = v as { score?: unknown; grade?: unknown; source?: unknown };
      const score = typeof row.score === 'number' ? row.score : Number(row.score);
      if (Number.isNaN(score)) continue;
      const grade =
        typeof row.grade === 'string' && row.grade.trim() !== ''
          ? row.grade.trim()
          : gradeFromHealthScore(score);
      out[id] = {
        score,
        grade,
        ...(typeof row.source === 'string' ? { source: row.source } : {}),
      };
    }
    return out;
  }

  /** The consulting org this pipeline client runs (Sweep's pipeline only). */
  async getClientLinkedOrg(clientId: string) {
    const response = await this.client.get(`/clients/${clientId}/linked-org`);
    return response.data as { linked: boolean; org_id: string | null; org_name: string | null };
  }

  /** Call insights (ROI, clips, opportunity tags) — from Fathom + LLM. */
  async getClientCallInsights(clientId: string) {
    return withRetry(async () => {
      const response = await this.client.get(`/clients/${clientId}/call-insights`);
      return response.data;
    });
  }

  async listIntelligenceDocuments(section?: IntelligenceDocSection): Promise<IntelligenceDocument[]> {
    const response = await this.client.get('/intelligence/documents', { params: section ? { section } : undefined });
    return response.data?.documents ?? [];
  }

  async uploadIntelligenceDocument(section: IntelligenceDocSection, file: File): Promise<IntelligenceDocument> {
    const form = new FormData();
    form.append('section', section);
    form.append('file', file);
    // Override the JSON default so axios sends multipart with a boundary instead of JSON-encoding the form.
    const response = await this.client.post('/intelligence/documents', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
    });
    return response.data;
  }

  async deleteIntelligenceDocument(id: string): Promise<void> {
    await this.client.delete(`/intelligence/documents/${encodeURIComponent(id)}`);
  }

  /** Where the org's DM conversations go quiet, learned from its own threads (worst first). */
  async getDmStallPoints(limit = 20): Promise<{ stall_points: DmStallPoint[] }> {
    const response = await this.client.get('/instagram-dm/stall-points', { params: { limit } });
    return response.data;
  }

  async getOrgSalesContentThemes(
    opts: { detail?: boolean; kind?: 'objection' | 'question' | 'other'; source?: SalesThemeSource } = {}
  ): Promise<{ themes: OrgSalesContentTheme[] }> {
    const params: Record<string, string | boolean> = {};
    if (opts.detail) params.detail = true;
    if (opts.kind) params.kind = opts.kind;
    if (opts.source && opts.source !== 'calls') params.source = opts.source;
    const response = await this.client.get('/auth/me/sales-content-themes', {
      params: Object.keys(params).length ? params : undefined,
    });
    return response.data;
  }

  async postClientCallInsightsRefresh(clientId: string) {
    // LLM call can exceed default 10s; avoid false "failed" in dev.
    const response = await this.client.post(`/clients/${clientId}/call-insights/refresh`, undefined, {
      timeout: 120000,
    });
    return response.data;
  }

  /**
   * Create a Fathom webhook (API key required) that POSTs new meeting content to this backend.
   * Backend uses BACKEND_PUBLIC_URL + per-org webhook secret to verify signatures.
   */
  async setupFathomWebhook(opts?: { force?: boolean }): Promise<FathomWebhookSetupResponse> {
    const response = await this.client.post('/integrations/fathom/webhook/setup', null, {
      params: opts?.force ? { force: true } : undefined,
      timeout: 60000,
    });
    return response.data;
  }

  /** Per-closer Fathom accounts: members see their own, admins see the whole org. */
  async listFathomConnections(): Promise<FathomConnection[]> {
    const response = await this.client.get('/integrations/fathom/connections');
    return response.data;
  }

  async saveMyFathomConnection(body: { api_key: string; label?: string }): Promise<FathomConnection> {
    const response = await this.client.put('/integrations/fathom/connections/me', body, { timeout: 60000 });
    return response.data;
  }

  async deleteFathomConnection(id: string): Promise<void> {
    await this.client.delete(`/integrations/fathom/connections/${id}`);
  }

  async getFathomStatus(): Promise<FathomStatusResponse> {
    const response = await this.client.get('/integrations/fathom/status');
    return response.data;
  }

  /** Batch opportunity tags for board chips. */
  async getClientsCallInsightTags(
    clientIds: string[]
  ): Promise<Record<string, { tags: string[]; headline: string }>> {
    if (clientIds.length === 0) return {};
    return withRetry(
      async () => {
        const response = await this.client.get('/clients/call-insight-tags', {
          params: { client_ids: clientIds.join(',') },
        });
        return response.data || {};
      },
      3,
      1000
    );
  }

  async getNextCheckIn(clientId: string) {
    const response = await this.client.get(`/clients/${clientId}/check-ins/next`);
    return response.data;
  }

  async updateCheckIn(checkInId: string, updates: { completed?: boolean; cancelled?: boolean; no_show?: boolean }) {
    const response = await this.client.patch(`/clients/check-ins/${checkInId}`, updates);
    return response.data;
  }

  async getCheckIn(checkInId: string) {
    const response = await this.client.get(`/clients/check-ins/${checkInId}`);
    return response.data;
  }

  /** Update a manual check-in details (status + sales-call flags). */
  async updateCheckInDetails(
    checkInId: string,
    updates: {
      completed?: boolean;
      cancelled?: boolean;
      no_show?: boolean;
      is_sales_call?: boolean;
      sale_closed?: boolean | null;
    }
  ) {
    const response = await this.client.patch(`/clients/check-ins/${checkInId}`, updates);
    return response.data;
  }

  /** Reschedule a manual check-in (drag/drop on calendar). */
  async rescheduleCheckIn(
    checkInId: string,
    startTimeISO: string,
    endTimeISO?: string
  ) {
    const payload: Record<string, unknown> = {
      start_time: startTimeISO
    };
    if (endTimeISO) payload.end_time = endTimeISO;
    const response = await this.client.patch(`/clients/check-ins/${checkInId}`, payload);
    return response.data;
  }

  async deleteCheckIn(checkInId: string) {
    const response = await this.client.delete(`/clients/check-ins/${checkInId}`);
    return response.data;
  }

  async createManualCheckIn(
    clientId: string,
    title: string,
    startTime: string,
    endTime?: string,
    options?: { completed?: boolean; cancelled?: boolean; no_show?: boolean }
  ) {
    const payload: Record<string, unknown> = {
      title,
      start_time: startTime,
      end_time: endTime
    };
    if (options?.completed !== undefined) payload.completed = options.completed;
    if (options?.cancelled !== undefined) payload.cancelled = options.cancelled;
    if (options?.no_show !== undefined) payload.no_show = options.no_show;
    const response = await this.client.post(`/clients/${clientId}/check-ins`, payload);
    return response.data;
  }

  // OAuth
  async startStripeOAuth() {
    const response = await this.client.post('/oauth/stripe/start');
    return response.data;
  }

  async disconnectStripe() {
    const response = await this.client.delete('/oauth/stripe/disconnect');
    return response.data;
  }

  async verifyStripeConnection() {
    const response = await this.client.get('/oauth/stripe/verify');
    return response.data;
  }

  async completeStripeOAuthManual(code: string, orgId: string) {
    // Initial connection includes historical sync which can take a long time
    const response = await this.client.post(`/oauth/stripe/callback/manual?code=${code}&org_id=${orgId}`, null, {
      timeout: 300000, // 5 minutes for initial sync
    });
    return response.data;
  }

  async connectStripeDirect(apiKey: string) {
    // Initial connection includes historical sync which can take a long time
    const response = await this.client.post('/oauth/stripe/connect-direct', {
      api_key: apiKey
    }, {
      timeout: 300000, // 5 minutes for initial sync
    });
    cache.delete(CACHE_KEYS.STRIPE_STATUS);
    cache.deleteByPrefix(CACHE_KEYS.FINANCES_SUMMARY);
    cache.delete(CACHE_KEYS.TERMINAL_SUMMARY);
    return response.data;
  }

  async syncStripeData(forceFull: boolean = false, syncRecent: boolean = false) {
    // Sync operations can take a long time, especially for full historical syncs
    // Use a longer timeout (5 minutes) for sync operations
    const response = await this.client.post('/integrations/stripe/sync', null, {
      params: { force_full: forceFull, sync_recent: syncRecent },
      timeout: 300000, // 5 minutes for sync operations
    });
    cache.deleteByPrefix(CACHE_KEYS.FINANCES_SUMMARY);
    cache.delete(CACHE_KEYS.TERMINAL_SUMMARY);
    return response.data;
  }

  /** Single call: sync from Stripe then reconcile. One round-trip for speed. */
  async syncAndReconcileStripeData(forceFull: boolean = false, syncRecent: boolean = false) {
    const response = await this.client.post('/integrations/stripe/sync-and-reconcile', null, {
      params: { force_full: forceFull, sync_recent: syncRecent },
      timeout: 300000, // 5 minutes
    });
    cache.deleteByPrefix(CACHE_KEYS.FINANCES_SUMMARY);
    cache.delete(CACHE_KEYS.TERMINAL_SUMMARY);
    return response.data;
  }

  async reconcileStripeData() {
    // Reconciliation can also take time
    const response = await this.client.post('/integrations/stripe/reconcile', null, {
      timeout: 120000, // 2 minutes for reconciliation
    });
    return response.data;
  }

  // Org notification settings (funnel lead digests, etc.)
  async getOrgNotificationSettings(orgId: string) {
    const response = await this.client.get(`/organizations/${orgId}/notification-settings`);
    return response.data as {
      funnel_leads: {
        enabled: boolean;
        window_minutes: number;
        recipient_mode: 'admins' | 'custom';
        recipients: string[];
        include_returning_leads: boolean;
      };
    };
  }

  async updateOrgNotificationSettings(
    orgId: string,
    body: {
      funnel_leads?: Partial<{
        enabled: boolean;
        window_minutes: number;
        recipient_mode: 'admins' | 'custom';
        recipients: string[];
        include_returning_leads: boolean;
      }>;
    }
  ) {
    const response = await this.client.patch(`/organizations/${orgId}/notification-settings`, body);
    return response.data as {
      funnel_leads: {
        enabled: boolean;
        window_minutes: number;
        recipient_mode: 'admins' | 'custom';
        recipients: string[];
        include_returning_leads: boolean;
      };
    };
  }

  async sendTestLeadDigest(orgId: string) {
    const response = await this.client.post(`/organizations/${orgId}/notification-settings/test`);
    return response.data as { success: boolean; message: string; recipients: string[]; failed: string[] };
  }

  async getOrgTimezone(orgId: string) {
    const response = await this.client.get(`/organizations/${orgId}/timezone`);
    return response.data as { timezone: string };
  }

  async setOrgTimezone(orgId: string, timezone: string) {
    const response = await this.client.patch(`/organizations/${orgId}/timezone`, { timezone });
    return response.data as { timezone: string };
  }

  async getMcpScorecardWriteEnabled() {
    const response = await this.client.get('/integrations/mcp/scorecard-write');
    return response.data as { enabled: boolean };
  }

  async setMcpScorecardWriteEnabled(enabled: boolean) {
    const response = await this.client.patch('/integrations/mcp/scorecard-write', { enabled });
    return response.data as { enabled: boolean };
  }

  async getMcpFunnelBuildEnabled() {
    const response = await this.client.get('/integrations/mcp/funnel-build');
    return response.data as { enabled: boolean };
  }

  async setMcpFunnelBuildEnabled(enabled: boolean) {
    const response = await this.client.patch('/integrations/mcp/funnel-build', { enabled });
    return response.data as { enabled: boolean };
  }

  // Instagram Performance Intel (Composio-backed)
  async getInstagramStatus() {
    const response = await this.client.get('/instagram/status');
    return response.data as InstagramStatus;
  }

  /** A day count (trailing window) or the shared date-range filter's `{ start?, end, compare_* }`. */
  async getInstagramPerformance(
    window: number | { start?: string; end: string; compare_start?: string; compare_end?: string } = 90
  ) {
    const params = typeof window === 'number' ? { days: window } : window;
    const response = await this.client.get('/instagram/performance', { params });
    return response.data as InstagramPerformance;
  }

  /** Story sequences with tap-forward rate (CTR) and reply rate, for the shared date-range filter. */
  async getInstagramStories(window: { start?: string; end: string; compare_start?: string; compare_end?: string }) {
    const response = await this.client.get('/instagram/stories', { params: window });
    return response.data as InstagramStoryReport;
  }

  /** Weekly stories, story views and replies next to organic clients (short ranges reach back to 28 days). */
  async getStoryAttribution(window: { start?: string; end: string }) {
    const response = await this.client.get('/instagram/story-attribution', { params: window });
    return response.data as StoryAttribution;
  }

  /** A day count, or the shared date-range filter's `{ start?, end }` (short ranges reach back to 28 days). */
  async getContentAttribution(window: number | { start?: string; end: string } = 180) {
    const params = typeof window === 'number' ? { days: Math.max(28, window) } : window;
    const response = await this.client.get('/instagram/content-attribution', { params });
    return response.data as ContentAttribution;
  }

  /** Every post in the range, paged (Organic gallery). */
  async getInstagramPosts(
    window: number | { start?: string; end: string },
    opts: { sort?: InstagramGallerySort; tier?: InstagramGalleryFilter; offset?: number; limit?: number } = {}
  ) {
    const range = typeof window === 'number' ? { days: window } : window;
    const response = await this.client.get('/instagram/posts', { params: { ...range, ...opts } });
    return response.data as InstagramGallery;
  }

  async postInstagramTranscribeMedia(mediaId: string) {
    const response = await this.client.post(`/instagram/media/${mediaId}/transcript`);
    return response.data as InstagramTranscriptResponse;
  }

  async postInstagramConnect() {
    const response = await this.client.post('/instagram/connect');
    return response.data as { redirect_url: string; connection_request_id?: string | null };
  }

  async postInstagramSync(full = false) {
    const response = await this.client.post('/instagram/sync', null, { params: { full } });
    return response.data as {
      ok: boolean;
      queued: boolean;
      result?: Record<string, unknown>;
      message?: string;
      cooldown_seconds?: number;
      last_sync_at?: string | null;
    };
  }

  async deleteInstagramDisconnect(purge = true, clearComposio = false) {
    const response = await this.client.delete('/instagram/disconnect', {
      params: { purge, clear_composio: clearComposio },
    });
    return response.data;
  }

  async putInstagramComposioCredentials(body: { api_key: string; auth_config_id: string }) {
    const response = await this.client.put('/instagram/composio-credentials', body);
    return response.data as { ok: boolean; composio_configured: boolean; auth_config_id: string };
  }

  async deleteInstagramComposioCredentials() {
    const response = await this.client.delete('/instagram/composio-credentials');
    return response.data as { ok: boolean; composio_configured: boolean; deleted: boolean };
  }

  // Meta Ads Performance Intel (direct Marketing API — no Composio)
  async getMetaAdsStatus() {
    const response = await this.client.get('/marketing-intel/ads/status');
    return response.data as MetaAdsStatus;
  }

  async connectMetaAds() {
    const response = await this.client.post('/marketing-intel/ads/connect');
    return response.data as { redirect_url: string };
  }

  async syncMetaAds(full = false) {
    const response = await this.client.post('/marketing-intel/ads/sync', null, { params: { full } });
    return response.data as {
      ok: boolean;
      queued: boolean;
      message: string;
      cooldown_seconds: number;
      last_sync_at?: string | null;
    };
  }

  async disconnectMetaAds() {
    const response = await this.client.delete('/marketing-intel/ads/disconnect');
    return response.data as { ok: boolean; disconnected: boolean };
  }

  async createMetaAdsCampaign(body: { name: string; objective: string }) {
    const response = await this.client.post('/marketing-intel/ads/campaigns', body);
    return response.data as { ok: boolean; id?: string };
  }

  async setMetaAdsEntityStatus(entityId: string, status: string) {
    const response = await this.client.post(`/marketing-intel/ads/entities/${entityId}/status`, { status });
    return response.data as { ok: boolean; id: string; status: string };
  }

  async getMetaAdsPages() {
    const response = await this.client.get('/marketing-intel/ads/pages');
    return response.data as { pages: Array<{ id: string; name: string }> };
  }

  async getMetaAdsPageEngagement(pageId: string) {
    const response = await this.client.get(`/marketing-intel/ads/pages/${pageId}/engagement`);
    return response.data as {
      id: string;
      name: string;
      engagement?: { count: number; social_sentence?: string };
      fan_count?: number;
    };
  }

  async getAdsDashboard(range: {
    start?: string;
    end: string;
    compare_start?: string;
    compare_end?: string;
    funnelId?: string;
  }) {
    const response = await this.client.get('/marketing-intel/ads/dashboard', {
      params: {
        ...(range.start ? { start: range.start } : {}),
        end: range.end,
        ...(range.compare_start && range.compare_end
          ? { compare_start: range.compare_start, compare_end: range.compare_end }
          : {}),
        ...(range.funnelId ? { funnel_id: range.funnelId } : {}),
      },
    });
    return response.data as AdsDashboard;
  }

  async getFunnelCreativeGrid(
    funnelId: string,
    range: { start?: string; end: string; campaignId?: string | null }
  ) {
    const response = await this.client.get(`/marketing-intel/ads/funnels/${funnelId}/creative-grid`, {
      params: {
        ...(range.start ? { start: range.start } : {}),
        end: range.end,
        ...(range.campaignId ? { campaign_id: range.campaignId } : {}),
      },
    });
    return response.data as FunnelCreativeGrid;
  }

  async getAdsCampaignBreakdown(campaignId: string, range: { start?: string; end: string }) {
    const response = await this.client.get(`/marketing-intel/ads/campaigns/${campaignId}/breakdown`, {
      params: {
        ...(range.start ? { start: range.start } : {}),
        end: range.end,
      },
    });
    return response.data as AdsBreakdown;
  }

  async getAdsAdSets(range: { start?: string; end: string; campaignIds?: string[] }) {
    const response = await this.client.get('/marketing-intel/ads/ad-sets', {
      params: {
        ...(range.start ? { start: range.start } : {}),
        end: range.end,
        ...(range.campaignIds?.length ? { campaign_ids: range.campaignIds.join(',') } : {}),
      },
    });
    return response.data as AdsAdSetList;
  }

  async getAdsAds(range: { start?: string; end: string; adSetIds?: string[]; campaignIds?: string[] }) {
    const response = await this.client.get('/marketing-intel/ads/ads', {
      params: {
        ...(range.start ? { start: range.start } : {}),
        end: range.end,
        ...(range.adSetIds?.length ? { ad_set_ids: range.adSetIds.join(',') } : {}),
        ...(!range.adSetIds?.length && range.campaignIds?.length ? { campaign_ids: range.campaignIds.join(',') } : {}),
      },
    });
    return response.data as AdsAdList;
  }

  async ackAdsAlert(alertId: string) {
    const response = await this.client.post(`/marketing-intel/ads/alerts/${alertId}/ack`);
    return response.data as AdsAlert;
  }

  async setAdsCampaignSweepStatus(campaignId: string, sweepStatus: string | null) {
    const response = await this.client.put(`/marketing-intel/ads/campaigns/${campaignId}/sweep-status`, {
      sweep_status: sweepStatus,
    });
    return response.data as { ok: boolean; id: string; sweep_status: string | null };
  }

  async putAdsSettings(body: {
    target_cpr_cents: number | null;
    min_roas: number | null;
    /** Omit to leave the Follow Scale Planner switch unchanged. */
    follow_planner?: boolean;
  }) {
    const response = await this.client.put('/marketing-intel/ads/settings', body);
    return response.data as { ok: boolean; target_cpr_cents: number | null; min_roas: number | null };
  }

  async getMetaAdsAdAccounts() {
    const response = await this.client.get('/marketing-intel/ads/ad-accounts');
    return response.data as { accounts: { id: string; name: string | null; current: boolean }[] };
  }

  async setMetaAdsAdAccount(adAccountId: string) {
    const response = await this.client.put('/marketing-intel/ads/ad-account', { ad_account_id: adAccountId });
    return response.data as { ok: boolean; ad_account_id: string };
  }

  async getMetaAdsFunnelMappings() {
    const response = await this.client.get('/marketing-intel/ads/funnel-mappings');
    return response.data as { funnels: MetaAdsFunnelMapping[]; campaigns: MetaAdsCampaignOption[] };
  }

  async setCampaignFunnelLink(metaCampaignId: string, body: { funnel_id: string | null; auto_suggested?: boolean }) {
    const response = await this.client.put(`/marketing-intel/ads/campaigns/${metaCampaignId}/funnel-link`, body);
    return response.data as {
      ok: boolean;
      meta_campaign_id: string;
      funnel_id: string | null;
      weeks_synced: number;
    };
  }

  async getCloseSurveyEntryLink(regenerate = false) {
    const response = await this.client.get('/close-survey/entry-link', { params: { regenerate } });
    return response.data as CloseSurveyEntryLinkResponse;
  }


  // Public post-sales close survey (no auth — tokenized link)
  async getCloseSurveyMeta(token: string) {
    const response = await this.client.get(`/close-survey/public/${token}/meta`);
    return response.data as CloseSurveyMetaResponse;
  }

  async createCloseSurveyClient(token: string, body: CloseSurveyCreateClientPayload) {
    const response = await this.client.post(`/close-survey/public/${token}/clients`, body);
    return response.data as CloseSurveyClientOption;
  }

  async submitCloseSurvey(token: string, body: CloseSurveySubmitPayload) {
    const response = await this.client.post(`/close-survey/public/${token}/submit`, body);
    return response.data as CloseSurveySubmitResponse;
  }

  // Portal shared pads (consulting-tier multi-tab live notepad) — org self-service,
  // and the "AdminOrg" twins used when a system owner views a specific org's portal.
  async listPortalSharedPads() {
    const response = await this.client.get('/portal/shared-pads');
    return response.data as PortalSharedPadSummary[];
  }

  async listAdminOrgPortalSharedPads(orgId: string) {
    const response = await this.client.get(`/admin/organizations/${orgId}/portal-shared-pads`);
    return response.data as PortalSharedPadSummary[];
  }

  async getPortalSharedPadById(padId: string, sinceRevision?: number) {
    const response = await this.client.get(`/portal/shared-pads/${padId}`, {
      params: sinceRevision != null ? { since_revision: sinceRevision } : undefined,
    });
    return response.data as PortalSharedPad;
  }

  async getAdminOrgPortalSharedPadById(orgId: string, padId: string, sinceRevision?: number) {
    const response = await this.client.get(`/admin/organizations/${orgId}/portal-shared-pads/${padId}`, {
      params: sinceRevision != null ? { since_revision: sinceRevision } : undefined,
    });
    return response.data as PortalSharedPad;
  }

  async putPortalSharedPadById(padId: string, body: { content: string; base_revision?: number | null }) {
    const response = await this.client.put(`/portal/shared-pads/${padId}`, body);
    return response.data as PortalSharedPad;
  }

  async putAdminOrgPortalSharedPadById(
    orgId: string,
    padId: string,
    body: { content: string; base_revision?: number | null }
  ) {
    const response = await this.client.put(`/admin/organizations/${orgId}/portal-shared-pads/${padId}`, body);
    return response.data as PortalSharedPad;
  }

  async createPortalSharedPad(title?: string) {
    const response = await this.client.post('/portal/shared-pads', { title });
    return response.data as PortalSharedPad;
  }

  async createAdminOrgPortalSharedPad(orgId: string, title?: string) {
    const response = await this.client.post(`/admin/organizations/${orgId}/portal-shared-pads`, { title });
    return response.data as PortalSharedPad;
  }

  async renamePortalSharedPad(padId: string, title: string) {
    const response = await this.client.patch(`/portal/shared-pads/${padId}`, { title });
    return response.data as PortalSharedPad;
  }

  async renameAdminOrgPortalSharedPad(orgId: string, padId: string, title: string) {
    const response = await this.client.patch(`/admin/organizations/${orgId}/portal-shared-pads/${padId}`, { title });
    return response.data as PortalSharedPad;
  }

  async deletePortalSharedPad(padId: string) {
    await this.client.delete(`/portal/shared-pads/${padId}`);
  }

  async deleteAdminOrgPortalSharedPad(orgId: string, padId: string) {
    await this.client.delete(`/admin/organizations/${orgId}/portal-shared-pads/${padId}`);
  }

  async startBrevoOAuth() {
    const response = await this.client.post('/oauth/brevo/start');
    return response.data;
  }

  async disconnectBrevo() {
    await this.client.delete('/oauth/brevo/disconnect');
    cache.delete(CACHE_KEYS.BREVO_STATUS);
  }

  async connectBrevoWithApiKey(apiKey: string) {
    const response = await this.client.post('/oauth/brevo/connect-direct', {
      api_key: apiKey
    });
    cache.delete(CACHE_KEYS.BREVO_STATUS);
    return response.data;
  }

  // Discord
  async startDiscordOAuth() {
    const response = await this.client.post('/oauth/discord/start');
    return response.data as { redirect_url: string };
  }

  async getDiscordStatus() {
    const response = await this.client.get('/oauth/discord/status');
    return response.data as import('@/types/integration').DiscordStatus;
  }

  async disconnectDiscord() {
    await this.client.delete('/oauth/discord/disconnect');
  }

  async listDiscordChannels() {
    const response = await this.client.get('/oauth/discord/channels');
    return response.data as { guild_id: string; channels: import('@/types/integration').DiscordChannel[] };
  }

  async getDiscordChannelMappings() {
    const response = await this.client.get('/oauth/discord/channel-mappings');
    return response.data as {
      event_types: import('@/types/integration').DiscordEventType[];
      mappings: import('@/types/integration').DiscordChannelMapping[];
    };
  }

  async setDiscordChannelMapping(eventType: string, channelId: string, channelName?: string) {
    const response = await this.client.put(`/oauth/discord/channel-mappings/${eventType}`, {
      channel_id: channelId,
      channel_name: channelName,
    });
    return response.data;
  }

  async deleteDiscordChannelMapping(eventType: string) {
    await this.client.delete(`/oauth/discord/channel-mappings/${eventType}`);
  }

  async sendDiscordTest(eventType: string) {
    const response = await this.client.post(`/oauth/discord/test/${eventType}`);
    return response.data;
  }

  // SWEEP Setter (white-labelled Closeloop, bought via Stripe buy button)
  async getSweepSetterStatus() {
    const response = await this.client.get('/sweep-setter/status');
    return response.data as import('@/types/sweepSetter').SweepSetterStatus;
  }

  async getSweepSetterDashboard(params: { start?: string; end: string }) {
    const response = await this.client.get('/sweep-setter/dashboard', { params });
    return response.data as import('@/types/sweepSetter').SweepSetterDashboard;
  }

  async createSweepSetterLoginLink() {
    const response = await this.client.post('/sweep-setter/login-link');
    return response.data as { url: string };
  }

  async createSweepSetterSetupLink() {
    const response = await this.client.post('/sweep-setter/setup-link');
    return response.data as { url: string };
  }

  /** Platform owner: real onboarding (partner client) without a Stripe purchase. */
  async startSweepSetterDemo() {
    const response = await this.client.post('/sweep-setter/demo/start');
    return response.data as { status: string | null };
  }

  /** Platform owner: delete an unpaid (demo) setter and its partner client. */
  async resetSweepSetterDemo() {
    const response = await this.client.post('/sweep-setter/demo/reset');
    return response.data as { status: string | null };
  }

  async getInstagramDmStatus() {
    const response = await this.client.get('/instagram-dm/status');
    return response.data as import('@/types/instagramInbox').InstagramDmStatus;
  }

  async connectInstagramDm() {
    const response = await this.client.get('/instagram-dm/connect');
    return response.data as { redirect_url: string };
  }

  async connectInstagramDmWithInstagram() {
    const response = await this.client.get('/instagram-dm/connect-instagram-login');
    return response.data as { redirect_url: string };
  }

  async resubscribeInstagramDm() {
    const response = await this.client.post('/instagram-dm/resubscribe');
    return response.data as import('@/types/instagramInbox').InstagramDmStatus;
  }

  async disconnectInstagramDm() {
    const response = await this.client.delete('/instagram-dm/disconnect');
    return response.data as { ok: boolean; connected: boolean };
  }

  async getInstagramInboxThreads(params: {
    filter?: import('@/types/instagramInbox').InboxFilter;
    /** True for leads only, false for people who are not leads. */
    lead?: boolean;
    from_ads?: boolean;
    q?: string;
    /** Several stages: a thread matches if it is in any of them. */
    stage?: import('@/types/instagramInbox').InboxStage[];
    /** Several tags: a thread matches if it has any of them. */
    tag?: string[];
    assignee?: string;
    limit?: number;
    offset?: number;
  }) {
    // Repeated keys (tag=a&tag=b, stage=a&stage=b), which FastAPI reads as lists; axios would send tag[]=a.
    const response = await this.client.get('/instagram-dm/inbox/threads', {
      params,
      paramsSerializer: { indexes: null },
    });
    return response.data as import('@/types/instagramInbox').InboxThreadList;
  }

  /** DM copilot: the stored analysis for a thread, instantly (no model call). */
  async getInstagramCopilot(threadId: string) {
    const response = await this.client.get(`/instagram-dm/inbox/threads/${encodeURIComponent(threadId)}/copilot`);
    return response.data as import('@/types/instagramInbox').ThreadCopilot;
  }

  /** DM copilot: analyse the thread if it has new messages (or `force`). */
  async refreshInstagramCopilot(threadId: string, force = false) {
    const response = await this.client.post(
      `/instagram-dm/inbox/threads/${encodeURIComponent(threadId)}/copilot/refresh`,
      null,
      { params: force ? { force: true } : undefined },
    );
    return response.data as import('@/types/instagramInbox').ThreadCopilot;
  }

  /** DM copilot: tick (true), untick (false) or reset (null) one checklist item. */
  async setInstagramCopilotItem(threadId: string, key: string, met: boolean | null) {
    const response = await this.client.put(
      `/instagram-dm/inbox/threads/${encodeURIComponent(threadId)}/copilot/items/${encodeURIComponent(key)}`,
      { met },
    );
    return response.data as import('@/types/instagramInbox').ThreadCopilot;
  }

  /** DM copilot: three rewrites of one suggestion. */
  async getInstagramCopilotVariants(threadId: string, text: string, intent: string) {
    const response = await this.client.post(
      `/instagram-dm/inbox/threads/${encodeURIComponent(threadId)}/copilot/suggestions`,
      { text, intent },
    );
    return response.data as { suggestions: import('@/types/instagramInbox').CopilotSuggestion[] };
  }

  async getDmPlaybook() {
    const response = await this.client.get('/instagram-dm/inbox/copilot/playbook');
    return response.data as import('@/types/instagramInbox').DmPlaybookResponse;
  }

  async updateDmPlaybook(overrides: Record<string, unknown>) {
    const response = await this.client.put('/instagram-dm/inbox/copilot/playbook', { overrides });
    return response.data as import('@/types/instagramInbox').DmPlaybookResponse;
  }

  async rebuildDmPlaybook() {
    const response = await this.client.post('/instagram-dm/inbox/copilot/playbook/rebuild');
    return response.data as { queued: boolean };
  }

  async sendInstagramDm(threadId: string, text: string) {
    const response = await this.client.post(`/instagram-dm/inbox/threads/${encodeURIComponent(threadId)}/messages`, { text });
    return response.data as import('@/types/instagramInbox').InboxMessage;
  }

  /** Pull recent threads from Instagram for anything a webhook missed (server calls Meta at most every ~2 min). */
  async refreshInstagramInbox() {
    const response = await this.client.post('/instagram-dm/inbox/refresh');
    return response.data as { refreshed: boolean; stored: number };
  }

  async setInstagramThreadStage(threadId: string, stage: import('@/types/instagramInbox').InboxStage) {
    const response = await this.client.put(`/instagram-dm/inbox/threads/${encodeURIComponent(threadId)}/stage`, { stage });
    return response.data as import('@/types/instagramInbox').InboxThread;
  }

  /** Give a thread an owner (its setter) or clear it with null. Admins assign anyone; members claim or release their own. */
  async setInstagramThreadAssignee(threadId: string, userId: string | null) {
    const response = await this.client.put(`/instagram-dm/inbox/threads/${encodeURIComponent(threadId)}/assignee`, {
      user_id: userId,
    });
    return response.data as import('@/types/instagramInbox').InboxThread;
  }

  /** Mark a thread read (opening it) or unread again; shared by the whole workspace. */
  async setInstagramThreadRead(threadId: string, read: boolean) {
    const response = await this.client.put(`/instagram-dm/inbox/threads/${encodeURIComponent(threadId)}/read`, { read });
    return response.data as import('@/types/instagramInbox').InboxThread;
  }

  /** What turning Lead off would do to the thread's pipeline card. Changes nothing. */
  async previewInstagramLeadOff(threadId: string) {
    const response = await this.client.get(`/instagram-dm/inbox/threads/${encodeURIComponent(threadId)}/lead-off`);
    return response.data as import('@/types/instagramInbox').LeadOffPreview;
  }

  /** Lead toggle. Off removes the thread's pipeline card if it is only this chat's lead; any other
   * card stays. cardId is the card the thread is on, so the board drops or updates its row. Without
   * mayRemoveCard the change fails rather than delete a card. */
  async setInstagramThreadLead(threadId: string, isLead: boolean, cardId: string | null, mayRemoveCard: boolean) {
    const response = await this.client.put(`/instagram-dm/inbox/threads/${encodeURIComponent(threadId)}/lead`, {
      is_lead: isLead,
      allow_card_removal: mayRemoveCard,
    });
    const data = response.data as import('@/types/instagramInbox').LeadToggleResult;
    if (cardId && (data.card_removed || data.card_kept_reason)) {
      invalidateClientsListCache();
      // Loaded on demand: pipelineStore imports this file.
      const store = await import('@/lib/pipelineStore');
      if (data.card_removed) {
        store.removePipelineClient(cardId);
        window.dispatchEvent(new CustomEvent(TERMINAL_CLIENTS_UPDATED_EVENT));
      } else if (store.getPipelineClients().length) {
        this.getClient(cardId, { fresh: true }).then(store.refreshPipelineClient, () => undefined);
      }
    }
    return data;
  }

  /** Delete a conversation from Sweep for the whole workspace (admins only). It stays on Instagram. */
  async deleteInstagramThread(threadId: string) {
    await this.client.delete(`/instagram-dm/inbox/threads/${encodeURIComponent(threadId)}`);
  }

  /** Leads and clients this conversation could belong to: likely matches, or a search with q. */
  async getInstagramLinkCandidates(threadId: string, q = '') {
    const response = await this.client.get(`/instagram-dm/inbox/threads/${encodeURIComponent(threadId)}/link-candidates`, {
      params: { q: q || undefined },
    });
    return response.data as import('@/types/instagramInbox').LinkCandidate[];
  }

  /**
   * Put a conversation on an existing lead or client, or take it off its card with null.
   * mergeCard is the card it sits on now, to be folded into clientId and removed. The server
   * refuses (409) when the conversation has moved since, so no other card is removed.
   * refresh lists the other cards this changes, so the board does not keep their old rows.
   */
  async setInstagramThreadClient(
    threadId: string,
    clientId: string | null,
    opts: { mergeCard?: string | null; refresh?: (string | null | undefined)[] } = {},
  ) {
    const response = await this.client.put(`/instagram-dm/inbox/threads/${encodeURIComponent(threadId)}/client`, {
      client_id: clientId,
      merge_card_id: opts.mergeCard ?? null,
    });
    const data = response.data as { thread: import('@/types/instagramInbox').InboxThread; cards_merged: boolean };
    invalidateClientsListCache();
    // Loaded on demand: pipelineStore imports this file.
    const store = await import('@/lib/pipelineStore');
    if (data.cards_merged && opts.mergeCard) {
      cache.deleteByPrefix(`client_payments_${clientId}_`);
      cache.deleteByPrefix(`client_payments_${opts.mergeCard}_`);
      if (clientId) store.foldPipelineClient(opts.mergeCard, clientId);
      window.dispatchEvent(new CustomEvent(TERMINAL_CLIENTS_UPDATED_EVENT));
    }
    // An empty store means the board has not loaded yet; it will read fresh rows itself. Not
    // awaited: the change is done, and the board catches up when the rows arrive.
    if (store.getPipelineClients().length) {
      const ids = new Set((opts.refresh ?? []).filter((id): id is string => !!id && id !== opts.mergeCard));
      ids.forEach((id) => {
        this.getClient(id, { fresh: true }).then(store.refreshPipelineClient, () => undefined);
      });
    }
    return data;
  }

  /** The Instagram conversations on one pipeline card, or likely ones when it has none. */
  async getInstagramThreadsForClient(clientId: string) {
    const response = await this.client.get(`/instagram-dm/inbox/clients/${encodeURIComponent(clientId)}/threads`);
    return response.data as import('@/types/instagramInbox').ClientThreads;
  }

  async setInstagramThreadTags(threadId: string, tags: string[]) {
    const response = await this.client.put(`/instagram-dm/inbox/threads/${encodeURIComponent(threadId)}/tags`, { tags });
    return response.data as { tags: string[] };
  }

  /** One DM attachment as a blob (streamed from Meta's CDN by the backend). */
  async getInstagramDmMedia(threadId: string, messageId: string, index: number) {
    const response = await this.client.get(
      `/instagram-dm/inbox/threads/${encodeURIComponent(threadId)}/messages/${encodeURIComponent(messageId)}/media/${index}`,
      { responseType: 'blob' },
    );
    return response.data as Blob;
  }

  async transcribeInstagramDm(threadId: string, messageId: string) {
    const response = await this.client.post(
      `/instagram-dm/inbox/threads/${encodeURIComponent(threadId)}/messages/${encodeURIComponent(messageId)}/transcript`,
    );
    return response.data as { transcript: string };
  }

  async getInstagramInboxTags() {
    const response = await this.client.get('/instagram-dm/inbox/tags');
    return response.data as { tags: string[] };
  }

  async getInstagramInboxThread(threadId: string, opts: { before?: string; limit?: number } = {}) {
    const response = await this.client.get(`/instagram-dm/inbox/threads/${encodeURIComponent(threadId)}`, {
      params: { before: opts.before, limit: opts.limit },
    });
    return response.data as import('@/types/instagramInbox').InboxThreadDetail;
  }

  async getInstagramInboxStats(days = 30) {
    const response = await this.client.get('/instagram-dm/inbox/stats', { params: { days } });
    return response.data as import('@/types/instagramInbox').InboxStats;
  }

  // Closeloop (AI DM setter) — dashboard URL, no key; feeds KPI DM fields
  async connectCloseloop(dashboardUrl: string) {
    const response = await this.client.post('/integrations/closeloop/connect', {
      dashboard_url: dashboardUrl,
    });
    return response.data as import('@/types/integration').CloseloopStatus;
  }

  async getCloseloopStatus() {
    const response = await this.client.get('/integrations/closeloop/status');
    return response.data as import('@/types/integration').CloseloopStatus;
  }

  async syncCloseloop() {
    const response = await this.client.post('/integrations/closeloop/sync');
    return response.data as { started: boolean; message?: string | null };
  }

  async disconnectCloseloop() {
    await this.client.delete('/integrations/closeloop/disconnect');
  }

  // GHL (GoHighLevel) — private integration token, not OAuth
  async connectGhl(apiKey: string, locationId: string) {
    const response = await this.client.post('/integrations/ghl/connect', {
      api_key: apiKey,
      location_id: locationId,
    });
    cache.delete(CACHE_KEYS.GHL_STATUS);
    dispatchCalendarIntegrationChanged();
    return response.data as import('@/types/integration').GhlStatus;
  }

  async getGhlStatus() {
    const response = await this.client.get('/integrations/ghl/status');
    return response.data as import('@/types/integration').GhlStatus;
  }

  async disconnectGhl() {
    await this.client.delete('/integrations/ghl/disconnect');
    cache.delete(CACHE_KEYS.GHL_STATUS);
    dispatchCalendarIntegrationChanged();
  }

  async listGhlCalendars() {
    const response = await this.client.get('/integrations/ghl/calendars');
    return response.data as { calendars: import('@/types/integration').GhlCalendar[] };
  }

  async setGhlCalendarSyncSetting(
    calendarId: string,
    calendarName: string | null,
    enabled: boolean,
    isSalesCall: boolean
  ) {
    const response = await this.client.put('/integrations/ghl/calendars/sync-settings', {
      calendar_id: calendarId,
      calendar_name: calendarName,
      enabled,
      is_sales_call: isSalesCall,
    });
    dispatchCalendarIntegrationChanged();
    return response.data;
  }

  async deleteGhlCalendarSyncSetting(calendarId: string) {
    await this.client.delete(`/integrations/ghl/calendars/sync-settings/${calendarId}`);
    dispatchCalendarIntegrationChanged();
  }

  async listGhlForms() {
    const response = await this.client.get('/integrations/ghl/forms');
    return response.data as { forms: import('@/types/integration').GhlFormOption[] };
  }

  async listGhlFunnels() {
    const response = await this.client.get('/integrations/ghl/funnels');
    return response.data as { funnels: import('@/types/integration').GhlFunnelOption[] };
  }

  /** Generate or rotate the org's GHL webhook secret. The value is returned once. */
  async rotateGhlWebhookSecret() {
    const response = await this.client.post('/integrations/ghl/webhook-secret');
    cache.delete(CACHE_KEYS.GHL_STATUS);
    return response.data as { secret: string; header: string };
  }

  async syncGhlContacts() {
    const response = await this.client.post('/integrations/ghl/contacts/sync');
    return response.data as { started: boolean; message?: string };
  }

  // Cal.com
  async connectCalComWithApiKey(apiKey: string) {
    const response = await this.client.post('/oauth/calcom/connect-direct', {
      api_key: apiKey
    });
    dispatchCalendarIntegrationChanged();
    return response.data;
  }

  async getCalComStatus() {
    const key = calComStatusCacheKey();
    const cached = cache.get<unknown>(key);
    if (cached != null) return cached;
    const response = await this.client.get('/integrations/calcom/status');
    const data = response.data;
    cache.set(key, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  async disconnectCalCom() {
    await this.client.delete('/oauth/calcom/disconnect');
    dispatchCalendarIntegrationChanged();
  }

  async getCalComBookings(limit: number = 50, offset: number = 0) {
    // Backend accepts both 'limit'/'offset' and 'take'/'skip' for backward compatibility
    // Cal.com API uses 'take'/'skip', but we keep 'limit'/'offset' in frontend for consistency
    const response = await this.client.get('/integrations/calcom/bookings', {
      params: { limit, offset }
    });
    return response.data;
  }

  async getCalComEventTypes() {
    const response = await this.client.get('/integrations/calcom/event-types');
    return response.data;
  }

  /** Fetch Cal.com booking by UID (string). Uses GET /v2/bookings/{bookingUid} with cal-api-version 2026-02-25. */
  async getCalComBookingDetails(bookingUid: string) {
    return withRetry(async () => {
      const response = await this.client.get(`/integrations/calcom/booking/${encodeURIComponent(bookingUid)}`, {
        timeout: 20000,
      });
      return response.data;
    }, 2, 1200);
  }

  // Calendly
  async connectCalendlyWithApiKey(apiKey: string) {
    const response = await this.client.post('/oauth/calendly/connect-direct', {
      api_key: apiKey
    });
    dispatchCalendarIntegrationChanged();
    return response.data;
  }

  async getCalendlyStatus() {
    const key = calendlyStatusCacheKey();
    const cached = cache.get<unknown>(key);
    if (cached != null) return cached;
    const response = await this.client.get('/integrations/calendly/status');
    const data = response.data;
    cache.set(key, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  async disconnectCalendly() {
    await this.client.delete('/oauth/calendly/disconnect');
    dispatchCalendarIntegrationChanged();
  }

  async getCalendlyScheduledEvents(params?: {
    count?: number;
    page_token?: string;
    sort?: string;
    user?: string;
    invitee_email?: string;
    status?: string;
    min_start_time?: string;
    max_start_time?: string;
  }) {
    const response = await this.client.get('/integrations/calendly/scheduled-events', {
      params: params || {}
    });
    return response.data;
  }

  async getCalendarUpcomingSummary() {
    const response = await this.client.get('/integrations/calendar/upcoming-summary');
    return response.data;
  }

  async getCalendarSalesCloseRate() {
    const response = await this.client.get('/integrations/calendar/sales-close-rate');
    return response.data;
  }

  /** Monthly show-up % vs sales close % for the current org (Calendar tab). */
  async getCalendarMonthlyCoachingMetrics() {
    const response = await this.client.get('/clients/calendar/monthly-coaching-metrics');
    return response.data as {
      periods: Array<{
        period_label: string;
        period_start: string;
        period_end: string;
        show_up_rate_pct: number | null;
        close_rate_pct: number | null;
      }>;
    };
  }

  /** Monthly combined cash + calendar rates for unified Terminal dashboard. */
  async getTerminalMonthlyTrends(forceRefresh?: boolean) {
    if (forceRefresh) {
      cache.delete(CACHE_KEYS.TERMINAL_MONTHLY_TRENDS);
      terminalMonthlyTrendsInflight = null;
    } else {
      const cached = cache.get<TerminalMonthlyTrendsPayload>(CACHE_KEYS.TERMINAL_MONTHLY_TRENDS);
      if (cached != null) return cached;
      if (terminalMonthlyTrendsInflight) return terminalMonthlyTrendsInflight;
    }

    const req = this.client
      .get('/clients/terminal/monthly-trends', { timeout: 60000 })
      .then((response) => {
        const data = response.data as TerminalMonthlyTrendsPayload;
        cache.set(CACHE_KEYS.TERMINAL_MONTHLY_TRENDS, data, TERMINAL_CACHE_TTL_MS);
        return data;
      })
      .finally(() => {
        if (terminalMonthlyTrendsInflight === req) {
          terminalMonthlyTrendsInflight = null;
        }
      });
    terminalMonthlyTrendsInflight = req;
    return req;
  }

  /** Manual check-ins for the calendar grid (date range YYYY-MM-DD). */
  async getCalendarManualEvents(start: string, end: string) {
    const response = await this.client.get('/integrations/calendar/manual-events', {
      params: { start, end },
    });
    return response.data;
  }

  /** Lightweight: when Cal.com / Calendly check-ins last changed (webhook or sync). */
  async getCalendarLastUpdated(): Promise<{ last_updated: string | null; last_updated_ms: number | null }> {
    return this.shared('calendar-last-updated', async () => {
      const response = await this.client.get('/integrations/calendar/last-updated');
      return response.data;
    });
  }

  /** Scoped show-up / close-rate KPIs from full synced check-in history (not capped like bookings list). */
  async getCalendarTrendSummary(
    params?: { scope?: 'mtd' | 'all'; range_days?: number; start?: string; end?: string },
    bypassCache?: boolean
  ) {
    const cacheKey = `calendar_trend_summary_${orgIdFromAccessToken()}_${JSON.stringify(params || {})}`;
    if (!bypassCache) {
      const cached = cache.get<CalendarTrendSummary>(cacheKey);
      if (cached != null) return cached;
    } else {
      cache.delete(cacheKey);
    }

    return this.shared(cacheKey, async () => {
      const data = await withRetry(
        async () => {
          const response = await this.client.get('/integrations/calendar/trend-summary', {
            params: params || {},
            timeout: 90000,
          });
          return response.data as CalendarTrendSummary;
        },
        3,
        2000
      );
      cache.set(cacheKey, data, TERMINAL_CACHE_TTL_MS);
      return data;
    });
  }

  /** Canonical Cal.com / Calendly rows from synced `client_check_ins` (after `syncCheckIns`). */
  async getCalendarSyncedBookings(params?: {
    upcoming_limit?: number;
    past_limit?: number;
    past_since?: string;
    /** ISO instant — past rows ending before it (date-range filter end). */
    past_until?: string;
    provider?: 'calcom' | 'calendly' | 'ghl';
  }) {
    // DB-backed read must stay under Postgres statement_timeout (see backend session); allow headroom
    // for pool wait + JSON when the API is busy right after check-in sync.
    return withRetry(
      async () => {
        const response = await this.client.get('/integrations/calendar/synced-bookings', {
          params: params || {},
          timeout: 120000,
        });
        return response.data as {
          server_time: string;
          upcoming: CalendarSyncedBookingRow[];
          past: CalendarSyncedBookingRow[];
        };
      },
      3,
      2000
    );
  }

  /** Every booking overlapping [start, end) for the Calendar tab (range capped at 62 days). */
  async getCalendarEvents(start: string, end: string) {
    const response = await this.client.get('/integrations/calendar/events', {
      params: { start, end },
      timeout: 60000,
    });
    return response.data as {
      server_time: string;
      start: string;
      end: string;
      truncated: boolean;
      events: CalendarEventRow[];
    };
  }

  /** Create a custom (manual) event; without clientId it is not tied to a lead. */
  async createCalendarEvent(input: {
    title: string;
    start: string;
    end: string;
    clientId?: string;
    isSalesCall?: boolean;
    color?: string | null;
  }) {
    const response = await this.client.post('/integrations/calendar/events', {
      title: input.title,
      start: input.start,
      end: input.end,
      ...(input.color ? { color: input.color } : {}),
      ...(input.clientId ? { client_id: input.clientId, is_sales_call: Boolean(input.isSalesCall) } : {}),
    });
    return response.data as { event: CalendarEventRow };
  }

  /** Set or clear (null) a custom event's colour. */
  async setCalendarEventColor(checkInId: string, color: string | null) {
    const response = await this.client.patch(`/integrations/calendar/events/${checkInId}/color`, { color });
    return response.data as { event: CalendarEventRow };
  }

  /**
   * Move a manual or Cal.com booking to a new start (keeps its length). Cal.com bookings are
   * rescheduled in Cal.com, which emails the attendees: confirm with the user first.
   */
  async moveCalendarEvent(checkInId: string, startISO: string, reason?: string) {
    const response = await this.client.post(
      '/integrations/calendar/events/move',
      { check_in_id: checkInId, start: startISO, ...(reason ? { reason } : {}) },
      { timeout: 45000 }
    );
    return response.data as { event: CalendarEventRow };
  }

  async getCalendlyEventTypes(params?: {
    count?: number;
    page_token?: string;
    sort?: string;
    user?: string;
    active?: boolean;
  }) {
    const response = await this.client.get('/integrations/calendly/event-types', {
      params: params || {}
    });
    return response.data;
  }

  async getCalendlyEventDetails(eventUri: string) {
    // Encode the URI for the path parameter
    const encodedUri = encodeURIComponent(eventUri);
    return withRetry(async () => {
      const response = await this.client.get(`/integrations/calendly/event/${encodedUri}`, {
        timeout: 20000,
      });
      return response.data;
    }, 2, 1200);
  }

  async cancelCalComBooking(bookingUid: string, reason?: string) {
    const response = await this.client.post(
      `/integrations/calcom/booking/${encodeURIComponent(bookingUid)}/cancel`,
      reason ? { reason } : {}
    );
    return response.data;
  }

  async cancelCalendlyEvent(eventUriOrUuid: string, reason?: string) {
    const encoded = encodeURIComponent(eventUriOrUuid);
    const response = await this.client.post(
      `/integrations/calendly/event/${encoded}/cancel`,
      reason ? { reason } : {}
    );
    return response.data;
  }

  // Calendar sales call tracking (sales vs check-in, close rate)
  async updateCalendarBookingSales(provider: 'calcom' | 'calendly', eventId: string, updates: { is_sales_call?: boolean; sale_closed?: boolean | null; event_uri?: string }) {
    const response = await this.client.patch('/integrations/calendar/bookings/sales', {
      provider,
      event_id: eventId,
      ...updates
    });
    return response.data;
  }
  async listSalesCallEventTypes(provider: 'calcom' | 'calendly') {
    const response = await this.client.get('/integrations/calendar/event-types/sales-call', {
      params: { provider }
    });
    return response.data;
  }
  async addSalesCallEventType(provider: 'calcom' | 'calendly', eventTypeId: string) {
    const response = await this.client.post('/integrations/calendar/event-types/sales-call', {
      provider,
      event_type_id: eventTypeId
    });
    return response.data;
  }
  async removeSalesCallEventType(provider: 'calcom' | 'calendly', eventTypeId: string) {
    const response = await this.client.delete('/integrations/calendar/event-types/sales-call', {
      params: { provider, event_type_id: eventTypeId }
    });
    return response.data;
  }

  async setupStripeWebhook(opts?: { force?: boolean }) {
    const response = await this.client.post('/integrations/stripe/webhook/setup', null, {
      params: { force: opts?.force ?? true },
    });
    cache.delete(CACHE_KEYS.STRIPE_STATUS);
    return response.data as {
      success: boolean;
      webhook_active: boolean;
      webhook_id?: string;
      webhook_url?: string;
      skipped?: boolean;
      message?: string;
      error?: string;
    };
  }

  // Integrations (Stripe endpoints cached for fast dashboard tab switching)
  async getStripeStatus(bypassCache?: boolean) {
    if (!bypassCache) {
      const cached = cache.get<unknown>(CACHE_KEYS.STRIPE_STATUS);
      if (cached != null) return cached;
    }
    const response = await this.client.get('/integrations/stripe/status');
    const data = response.data;
    if (!bypassCache) cache.set(CACHE_KEYS.STRIPE_STATUS, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  /** Lightweight: when Stripe data was last updated by webhook. Terminal uses this to refetch only when webhook fired. */
  async getStripeLastUpdated(): Promise<{ last_updated: string | null; last_updated_ms: number | null }> {
    const response = await this.client.get('/integrations/stripe/last-updated');
    return response.data;
  }

  /**
   * Combined Stripe + Whop cash KPIs. Pass `fin` to match the All Finances time range (see Finances dashboard).
   * `last_30_days_revenue` in the response is the selected **primary** window, not always 30d.
   */
  async getFinancesSummary(
    bypassCache?: boolean,
    fin?: { range?: number; scope?: 'mtd' | 'all' } & DateWindowParams
  ) {
    const range = fin?.range ?? 30;
    const scope = fin?.scope;
    const cacheKey = `${CACHE_KEYS.FINANCES_SUMMARY}:${scope ?? 'r'}:${range}:${windowKey(fin)}`;
    if (!bypassCache) {
      const cached = cache.get<unknown>(cacheKey);
      if (cached != null) return cached;
    }
    const params: Record<string, string | number> = { range, ...windowQuery(fin) };
    if (scope) params.scope = scope;
    const response = await this.client.get('/integrations/finances/summary', { params });
    const data = response.data;
    if (!bypassCache) cache.set(cacheKey, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  async getFinancesRevenueTimeline(
    rangeDays: number = 30,
    groupBy: 'day' | 'week' = 'day',
    scope?: 'mtd' | 'all' | null,
    win?: DateWindowParams
  ) {
    const params: Record<string, string | number> = { range: rangeDays, group_by: groupBy, ...windowQuery(win) };
    if (scope) params.scope = scope;
    const response = await this.client.get('/integrations/finances/revenue-timeline', { params });
    return response.data;
  }

  async getWhopStatus(bypassCache?: boolean) {
    if (!bypassCache) {
      const cached = cache.get<unknown>(CACHE_KEYS.WHOP_STATUS);
      if (cached != null) return cached;
    }
    const response = await this.client.get('/integrations/whop/status');
    const data = response.data;
    if (!bypassCache) cache.set(CACHE_KEYS.WHOP_STATUS, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  async postWhopConnect(body: { api_key: string; company_id: string }) {
    const response = await this.client.post('/integrations/whop/connect', body);
    cache.delete(CACHE_KEYS.WHOP_STATUS);
    cache.deleteByPrefix(CACHE_KEYS.FINANCES_SUMMARY);
    cache.delete(CACHE_KEYS.TERMINAL_SUMMARY);
    cache.deleteByPrefix('stripe_payments_');
    return response.data;
  }

  async postWhopRepairWebhook() {
    const response = await this.client.post('/integrations/whop/repair-webhook');
    cache.delete(CACHE_KEYS.WHOP_STATUS);
    return response.data;
  }

  async postWhopDisconnect() {
    await this.client.post('/integrations/whop/disconnect');
    cache.delete(CACHE_KEYS.WHOP_STATUS);
    cache.deleteByPrefix(CACHE_KEYS.FINANCES_SUMMARY);
    cache.delete(CACHE_KEYS.TERMINAL_SUMMARY);
  }

  async postWhopSync(forceFull?: boolean) {
    const response = await this.client.post('/integrations/whop/sync', null, {
      params: { force_full: !!forceFull },
      timeout: 300000,
    });
    cache.deleteByPrefix(CACHE_KEYS.FINANCES_SUMMARY);
    cache.delete(CACHE_KEYS.TERMINAL_SUMMARY);
    cache.deleteByPrefix('whop_payments');
    cache.deleteByPrefix('stripe_payments_');
    return response.data;
  }

  async getWhopPayments(page: number = 1, pageSize: number = 50) {
    const response = await this.client.get('/integrations/whop/payments', {
      params: { page, page_size: pageSize },
    });
    return response.data;
  }

  async getWhopRevenueTimeline(rangeDays: number = 30, groupBy: 'day' | 'week' = 'day') {
    const response = await this.client.get('/integrations/whop/revenue-timeline', {
      params: { range_days: rangeDays, group_by: groupBy },
    });
    return response.data;
  }

  async getStripeSummary(range?: number | 'mtd' | 'all', bypassCache?: boolean, win?: DateWindowParams) {
    const cacheKey = `stripe_summary_${range ?? 'all'}_${windowKey(win)}`;
    if (!bypassCache) {
      const cached = cache.get<unknown>(cacheKey);
      if (cached != null) return cached;
    }
    const params: Record<string, string | number> = { ...windowQuery(win) };
    if (range === 'mtd') params.scope = 'mtd';
    else if (range && range !== 'all') params.range = range;
    const response = await this.client.get('/integrations/stripe/summary', { params });
    const data = response.data;
    if (!bypassCache) cache.set(cacheKey, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  async getStripeCustomers(limit?: number) {
    const params = limit ? { limit } : {};
    const response = await this.client.get('/integrations/stripe/customers', { params });
    return response.data;
  }

  async getStripeSubscriptions(status?: string, limit?: number) {
    const params: any = {};
    if (status) params.status = status;
    if (limit) params.limit = limit;
    const response = await this.client.get('/integrations/stripe/subscriptions', { params });
    return response.data;
  }

  async getStripeInvoices(limit?: number) {
    const params = limit ? { limit } : {};
    const response = await this.client.get('/integrations/stripe/invoices', { params });
    return response.data;
  }

  async getBrevoStatus() {
    const cached = cache.get<unknown>(CACHE_KEYS.BREVO_STATUS);
    if (cached != null) return cached;
    const response = await this.client.get('/integrations/brevo/status');
    const data = response.data;
    cache.set(CACHE_KEYS.BREVO_STATUS, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  // Brevo Contacts
  async getBrevoContacts(limit: number = 50, offset: number = 0) {
    const response = await this.client.get('/integrations/brevo/contacts', {
      params: { limit, offset }
    });
    return response.data;
  }

  async getBrevoContact(contactId: number) {
    const response = await this.client.get(`/integrations/brevo/contacts/${contactId}`);
    return response.data;
  }

  async createBrevoContact(data: { email: string; attributes?: Record<string, any>; listIds?: number[]; updateEnabled?: boolean }) {
    const response = await this.client.post('/integrations/brevo/contacts', data);
    return response.data;
  }

  async updateBrevoContact(identifier: string, data: { attributes?: Record<string, any>; listIds?: number[]; unlinkListIds?: number[] }, identifierType?: string) {
    const params = identifierType ? { identifierType } : {};
    const response = await this.client.put(`/integrations/brevo/contacts/${encodeURIComponent(identifier)}`, data, { params });
    return response.data;
  }

  // Each lookup goes through to Brevo's API, and the client drawer runs one on every open
  // (sometimes twice as the client refreshes). Share answers per email for 2 minutes and
  // share the request in flight; this session's Brevo contact writes clear the cache.
  private brevoContactCache = new Map<string, { at: number; promise: Promise<unknown> }>();

  /** Pass fresh before a write that depends on whether the contact exists. */
  async getBrevoContactByEmail(email: string, opts?: { fresh?: boolean }) {
    // Keyed to the access token too: each org has its own Brevo account, and an org switch
    // issues a new token.
    const key = `${Cookies.get('access_token') ?? ''}|${email.trim().toLowerCase()}`;
    const hit = this.brevoContactCache.get(key);
    if (!opts?.fresh && hit && Date.now() - hit.at < 120_000) return hit.promise;
    const promise = (async () => {
      try {
        const response = await this.client.get(`/integrations/brevo/contacts/by-email/${encodeURIComponent(email)}`);
        return response.data;
      } catch (error) {
        // 404 means contact doesn't exist, which is fine
        if ((error as AxiosError).response?.status === 404) {
          return null;
        }
        throw error;
      }
    })();
    this.brevoContactCache.set(key, { at: Date.now(), promise });
    promise.catch(() => {
      if (this.brevoContactCache.get(key)?.promise === promise) this.brevoContactCache.delete(key);
    });
    return promise;
  }

  async deleteBrevoContact(contactId: number) {
    const response = await this.client.delete(`/integrations/brevo/contacts/${contactId}`);
    return response.data;
  }

  async bulkDeleteBrevoContacts(contactIds: number[]) {
    const response = await this.client.post('/integrations/brevo/contacts/bulk-delete', { contactIds });
    return response.data;
  }

  async createClientsFromBrevoContacts(contactIds: number[]) {
    const response = await this.client.post('/integrations/brevo/contacts/create-clients', { contactIds });
    return response.data;
  }

  // Brevo Lists
  async getBrevoLists(limit: number = 50, offset: number = 0) {
    const response = await this.client.get('/integrations/brevo/lists', {
      params: { limit, offset }
    });
    return response.data;
  }

  async createBrevoList(data: { name: string; folderId?: number }) {
    const response = await this.client.post('/integrations/brevo/lists', data);
    return response.data;
  }

  async deleteBrevoList(listId: number) {
    const response = await this.client.delete(`/integrations/brevo/lists/${listId}`);
    return response.data;
  }

  async getBrevoListContacts(listId: number, limit: number = 50, offset: number = 0) {
    const response = await this.client.get(`/integrations/brevo/lists/${listId}/contacts`, {
      params: { limit, offset }
    });
    return response.data;
  }

  async moveBrevoContacts(data: { contactIds: number[]; sourceListId: number; destinationListId: number }) {
    const response = await this.client.post('/integrations/brevo/contacts/move', data);
    return response.data;
  }

  async addBrevoContactsToList(data: { contactIds: number[]; listId: number }) {
    const response = await this.client.post('/integrations/brevo/contacts/add-to-list', data);
    return response.data;
  }

  async removeBrevoContactsFromList(data: { contactIds: number[]; listId: number }) {
    const response = await this.client.post('/integrations/brevo/contacts/remove-from-list', data);
    return response.data;
  }

  // Brevo Transactional Emails
  async sendBrevoTransactionalEmail(data: {
    contactIds?: number[];
    listId?: number;
    recipients?: Array<{ email: string; name?: string }>;
    sender: { email: string; name: string };
    subject: string;
    htmlContent?: string;
    textContent?: string;
    templateId?: number;
    params?: Record<string, any>;
    tags?: string[];
    replyTo?: { email: string; name?: string };
  }) {
    const response = await this.client.post('/integrations/brevo/transactional/send', data);
    return response.data;
  }

  async getBrevoSenders() {
    const response = await this.client.get('/integrations/brevo/senders');
    return response.data;
  }

  async getBrevoAnalytics(period: string = '30days') {
    const response = await this.client.get('/integrations/brevo/analytics', {
      params: { period }
    });
    return response.data;
  }

  // Stripe Analytics (bypassCache=true used by Stripe tab so it never overwrites Terminal's cache)
  async getStripeRevenueTimeline(range?: number | 'mtd', groupBy?: 'day' | 'week', bypassCache?: boolean) {
    const cacheKey = `stripe_revenue_${range ?? 'all'}_${groupBy ?? 'day'}`;
    if (!bypassCache) {
      const cached = cache.get<unknown>(cacheKey);
      if (cached != null) return cached;
    }
    const params: Record<string, string | number> = {};
    if (range === 'mtd') params.scope = 'mtd';
    else if (range) params.range = range;
    if (groupBy) params.group_by = groupBy;
    const response = await this.client.get('/integrations/stripe/revenue-timeline', { params });
    const data = response.data;
    if (!bypassCache) cache.set(cacheKey, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  async getStripeChurn(months?: number, bypassCache?: boolean) {
    const cacheKey = `stripe_churn_${months ?? 6}`;
    if (!bypassCache) {
      const cached = cache.get<unknown>(cacheKey);
      if (cached != null) return cached;
    }
    const params = months ? { months } : {};
    const response = await this.client.get('/integrations/stripe/churn', { params });
    const data = response.data;
    if (!bypassCache) cache.set(cacheKey, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  async getStripeMRRTrend(range?: number | 'mtd', groupBy?: 'day' | 'week' | 'month', bypassCache?: boolean) {
    const cacheKey = `stripe_mrr_${range ?? 'all'}_${groupBy ?? 'day'}`;
    if (!bypassCache) {
      const cached = cache.get<unknown>(cacheKey);
      if (cached != null) return cached;
    }
    const params: Record<string, string | number> = {};
    if (range === 'mtd') params.scope = 'mtd';
    else if (range) params.range = range;
    if (groupBy) params.group_by = groupBy;
    const response = await this.client.get('/integrations/stripe/mrr-trend', { params });
    const data = response.data;
    if (!bypassCache) cache.set(cacheKey, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  async getStripePayments(
    status?: string,
    range?: number | 'mtd',
    page?: number,
    pageSize?: number,
    useTreasury?: boolean,
    bypassCache?: boolean,
    win?: DateWindowParams
  ) {
    const cacheKey = `stripe_payments_${status ?? 'all'}_${range ?? 'all'}_${page ?? 1}_${pageSize ?? 100}_${useTreasury ?? false}_${windowKey(win)}`;
    if (!bypassCache) {
      const cached = cache.get<unknown>(cacheKey);
      if (cached != null) return cached;
    }
    const params: Record<string, string | number> = { ...windowQuery(win) };
    if (status) params.status = status;
    if (range === 'mtd') params.scope = 'mtd';
    else if (range !== undefined) params.range = range;
    if (page) params.page = page;
    if (pageSize) params.page_size = pageSize;
    if (useTreasury !== undefined) params.use_treasury = String(useTreasury);
    const response = await this.client.get('/integrations/stripe/payments', { params });
    const data = response.data;
    if (!bypassCache) cache.set(cacheKey, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  async deleteStripePayment(paymentId: string, useTreasury: boolean = true) {
    const response = await this.client.delete(`/integrations/stripe/payments/${paymentId}`, {
      params: { use_treasury: useTreasury }
    });
    return response.data;
  }

  async getStripeFailedPayments(
    page?: number,
    pageSize?: number,
    excludeResolved?: boolean,
    bypassCache?: boolean,
    range?: number,
    scope?: 'mtd' | 'all',
    win?: DateWindowParams
  ) {
    const cacheKey = `${CACHE_KEYS.STRIPE_FAILED_PAYMENTS}_${page ?? 1}_${pageSize ?? 10}_${excludeResolved ?? false}_${range ?? ''}_${scope ?? ''}_${windowKey(win)}`;
    if (!bypassCache) {
      const cached = cache.get<unknown>(cacheKey);
      if (cached != null) return cached;
    }
    const params: Record<string, string | number | boolean> = { ...windowQuery(win) };
    if (page) params.page = page;
    if (pageSize) params.page_size = pageSize;
    if (excludeResolved !== undefined) params.exclude_resolved = excludeResolved;
    if (range != null) params.range = range;
    if (scope) params.scope = scope;
    const response = await this.client.get('/integrations/stripe/failed-payments', { params });
    const data = response.data;
    if (!bypassCache) cache.set(cacheKey, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  async findDuplicatePayments() {
    const response = await this.client.get('/integrations/stripe/payments/duplicates');
    return response.data;
  }

  async mergeDuplicatePayments(paymentIds: string[], autoReconcile: boolean = true) {
    const response = await this.client.post('/integrations/stripe/payments/merge-duplicates', {
      payment_ids: paymentIds,
      auto_reconcile: autoReconcile
    });
    return response.data;
  }

  async assignPaymentToClient(paymentId: string, clientId: string, autoReconcile: boolean = true) {
    const response = await this.client.patch(`/integrations/stripe/payments/${paymentId}/assign`, null, {
      params: {
        client_id: clientId,
        auto_reconcile: autoReconcile
      }
    });
    return response.data;
  }

  async resolveFailedPaymentAlert(paymentId: string) {
    const response = await this.client.post(`/integrations/stripe/failed-payments/${paymentId}/resolve`);
    cache.deleteByPrefix(CACHE_KEYS.STRIPE_FAILED_PAYMENTS);
    return response.data;
  }

  // Funnels (cached for terminal - LeadsBySource calls this)
  async getFunnels(clientId?: string) {
    const cacheKey = clientId ? `${CACHE_KEYS.FUNNELS}_${clientId}` : CACHE_KEYS.FUNNELS;
    if (!clientId) {
      const cached = cache.get<unknown[]>(cacheKey);
      if (cached != null) return cached;
    }
    const params = clientId ? { client_id: clientId } : {};
    const response = await this.client.get('/funnels', { params });
    const data = response.data;
    if (!clientId) cache.set(cacheKey, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  async getFunnel(funnelId: string) {
    const response = await this.client.get(`/funnels/${funnelId}`);
    return response.data;
  }

  async createFunnel(data: any) {
    const response = await this.client.post('/funnels', data);
    cache.deleteByPrefix(CACHE_KEYS.FUNNELS);
    return response.data;
  }

  /** Pair an existing funnel with a GoHighLevel funnel (admin/owner). */
  async pairFunnelWithGhl(funnelId: string, ghlFunnelId: string) {
    const response = await this.client.post(`/funnels/${funnelId}/ghl/pair`, { ghl_funnel_id: ghlFunnelId });
    cache.deleteByPrefix(CACHE_KEYS.FUNNELS);
    return response.data as import('@/types/funnel').Funnel;
  }

  async unpairFunnelFromGhl(funnelId: string) {
    const response = await this.client.delete(`/funnels/${funnelId}/ghl/pair`);
    cache.deleteByPrefix(CACHE_KEYS.FUNNELS);
    return response.data as import('@/types/funnel').Funnel;
  }

  /** Forms outside the funnel's pages whose submissions count as its opt-ins. */
  async setFunnelGhlExtraForms(funnelId: string, formIds: string[]) {
    const response = await this.client.put(`/funnels/${funnelId}/ghl/extra-forms`, { form_ids: formIds });
    return response.data as import('@/types/funnel').Funnel;
  }

  /** Run the GHL lead reconcile pull now (one pull covers every GHL funnel in the org). */
  async syncFunnelGhlLeads(funnelId: string) {
    const response = await this.client.post(`/funnels/${funnelId}/ghl/sync`);
    return response.data as { started: boolean };
  }

  /** Custom webhook (admins/owners): URL, field map, last-24h counts, recent deliveries. */
  async getFunnelWebhook(funnelId: string) {
    const response = await this.client.get(`/funnels/${funnelId}/webhook`);
    return response.data as import('@/types/funnel').FunnelWebhookState;
  }

  /** Create the webhook URL, or rotate it (the previous URL stops working). */
  async rotateFunnelWebhook(funnelId: string) {
    const response = await this.client.post(`/funnels/${funnelId}/webhook`);
    cache.deleteByPrefix(CACHE_KEYS.FUNNELS);
    return response.data as import('@/types/funnel').FunnelWebhookState;
  }

  async disableFunnelWebhook(funnelId: string) {
    const response = await this.client.delete(`/funnels/${funnelId}/webhook`);
    cache.deleteByPrefix(CACHE_KEYS.FUNNELS);
    return response.data as import('@/types/funnel').FunnelWebhookState;
  }

  async setFunnelWebhookFieldMap(funnelId: string, fieldMap: Record<string, string>) {
    const response = await this.client.put(`/funnels/${funnelId}/webhook/field-map`, { field_map: fieldMap });
    return response.data as import('@/types/funnel').FunnelWebhookState;
  }

  async retryFunnelWebhookDelivery(funnelId: string, deliveryId: string) {
    const response = await this.client.post(`/funnels/${funnelId}/webhook/deliveries/${deliveryId}/retry`);
    return response.data as { ok: boolean };
  }

  async updateFunnel(funnelId: string, data: any) {
    const response = await this.client.patch(`/funnels/${funnelId}`, data);
    cache.deleteByPrefix(CACHE_KEYS.FUNNELS);
    return response.data;
  }

  async deleteFunnel(funnelId: string) {
    const response = await this.client.delete(`/funnels/${funnelId}`);
    return response.data;
  }

  async updateMyOrganization(data: { name?: string }) {
    const response = await this.client.patch('/users/me/organization', data);
    return response.data;
  }

  async leaveOrganization(orgId: string) {
    const response = await this.client.delete(`/auth/organizations/${orgId}`);
    return response.data;
  }

  async getFunnelTrackingSnippet(funnelId: string, kind: 'visitor' | 'video' | 'steps', eventPrefix?: string) {
    const response = await this.client.get(`/funnels/${funnelId}/tracking-snippet`, {
      params: { kind, ...(eventPrefix ? { event_prefix: eventPrefix } : {}) },
    });
    return response.data as { kind: string; snippet: string; placement: string; event_names: string[] };
  }

  /** Step edits restart step analytics, so cached counts are wrong from here on. */
  private clearFunnelStepCaches(funnelId: string) {
    cache.deleteByPrefix(CACHE_KEYS.FUNNELS);
    cache.deleteByPrefix(`funnel_analytics_${funnelId}_`);
  }

  // Funnel Steps
  async createFunnelStep(funnelId: string, data: any) {
    const response = await this.client.post(`/funnels/${funnelId}/steps`, data);
    this.clearFunnelStepCaches(funnelId);
    return response.data;
  }

  async updateFunnelStep(funnelId: string, stepId: string, data: any) {
    const response = await this.client.patch(`/funnels/${funnelId}/steps/${stepId}`, data);
    this.clearFunnelStepCaches(funnelId);
    return response.data;
  }

  async deleteFunnelStep(funnelId: string, stepId: string) {
    const response = await this.client.delete(`/funnels/${funnelId}/steps/${stepId}`);
    this.clearFunnelStepCaches(funnelId);
    return response.data;
  }

  async reorderFunnelSteps(funnelId: string, stepOrders: Array<{ step_id: string; step_order: number }>) {
    const response = await this.client.post(`/funnels/${funnelId}/steps/reorder`, stepOrders);
    this.clearFunnelStepCaches(funnelId);
    return response.data;
  }

  // Funnel Analytics
  async getFunnelHealth(funnelId: string) {
    const response = await this.client.get(`/funnels/${funnelId}/health`);
    return response.data;
  }

  async getFunnelLeads(funnelId: string, limit = 200) {
    const response = await this.client.get(`/funnels/${funnelId}/leads`, {
      params: { limit },
    });
    return response.data;
  }

  async deleteFunnelLead(funnelId: string, leadId: string) {
    const response = await this.client.delete(`/funnels/${funnelId}/leads/${leadId}`);
    return response.data;
  }

  /** Whole Funnels dashboard in one call (PRD phase 8). */
  async getFunnelDashboard(params: {
    start: string;
    end: string;
    channel?: 'organic' | 'paid' | 'all';
    funnel_id?: string | null;
    compare_start?: string;
    compare_end?: string;
    utm_group_by?: 'source' | 'medium' | 'campaign' | 'content';
    campaign_id?: string | null;
  }): Promise<import('@/types/funnel').FunnelDashboardResponse> {
    const { funnel_id, campaign_id, ...rest } = params;
    const response = await this.client.get('/funnels/dashboard', {
      params: {
        ...rest,
        ...(funnel_id ? { funnel_id } : {}),
        ...(campaign_id ? { campaign_id } : {}),
      },
      // Scans events for visitors; same headroom as funnel analytics.
      timeout: 120000,
    });
    return response.data;
  }

  /** Set one week's ad spend for a funnel (null funnel = unassigned). amount_usd 0 clears it. */
  /** Hand-edit one week's count in the Funnels scorecard grid; value null reverts to computed. */
  async putFunnelScorecardOverride(body: {
    funnel_id: string | null;
    channel: 'all' | 'paid' | 'organic';
    week_start: string;
    metric_key: string;
    value: number | null;
  }) {
    await this.client.put('/funnels/scorecard/override', body);
  }

  async putFunnelAdSpend(body: {
    funnel_id: string | null;
    week_start: string;
    amount_usd: number;
    ads_deployed?: number | null;
    angles_deployed?: number | null;
  }): Promise<import('@/types/funnel').FunnelAdSpendRow | null> {
    const response = await this.client.put('/funnels/ad-spend', body);
    return response.data;
  }

  /** Ad spend across all paid funnels for the range, with scorecard overrides applied
   *  (the "All paid funnels" figure). Used by Home's blended ROAS. */
  async getFunnelAdSpendTotal(params: { start: string; end: string }): Promise<number> {
    const response = await this.client.get('/funnels/ad-spend/total', { params });
    return Number(response.data?.spend_usd ?? 0);
  }

  async getFunnelAdSpend(params: {
    start: string;
    end: string;
    funnel_id?: string | null;
  }): Promise<import('@/types/funnel').FunnelAdSpendRow[]> {
    const { funnel_id, ...rest } = params;
    const response = await this.client.get('/funnels/ad-spend', {
      params: funnel_id ? { ...rest, funnel_id } : rest,
    });
    return Array.isArray(response.data) ? response.data : [];
  }

  async getFunnelAnalytics(funnelId: string, range?: number, forceRefresh?: boolean, win?: DateWindowParams) {
    const cacheKey = `funnel_analytics_${funnelId}_${range ?? 30}_${windowKey(win)}`;
    if (!forceRefresh) {
      const cached = cache.get<unknown>(cacheKey);
      if (cached != null) return cached;
    }
    const params = { ...(range ? { range } : {}), ...windowQuery(win) };
    // Analytics can scan large event tables; default 20s axios timeout caused ECONNABORTED on busy orgs.
    const response = await this.client.get(`/funnels/${funnelId}/analytics`, {
      params,
      timeout: 120000,
    });
    const data = response.data;
    cache.set(cacheKey, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  // Event Explorer
  async exploreEvents(filters?: {
    funnel_id?: string;
    event_name?: string;
    visitor_id?: string;
    start_date?: string;
    end_date?: string;
    limit?: number;
    offset?: number;
  }) {
    const params = filters || {};
    const response = await this.client.get('/funnels/events', { params });
    return response.data;
  }

  // Event Ingestion (for client-side tracking)
  async trackEvent(data: any) {
    const response = await this.client.post('/funnels/events', data);
    return response.data;
  }

  // Admin APIs
  async getOrganizations() {
    const cached = cache.get<unknown>(CACHE_KEYS.ADMIN_ORGANIZATIONS);
    if (cached != null) return cached;
    const response = await this.client.get('/admin/organizations');
    const data = response.data;
    cache.set(CACHE_KEYS.ADMIN_ORGANIZATIONS, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  async getOrganization(orgId: string) {
    const response = await this.client.get(`/admin/organizations/${orgId}`);
    return response.data;
  }

  async updateOrganization(orgId: string, data: { name?: string; max_user_seats?: number | null }) {
    const response = await this.client.patch(`/admin/organizations/${orgId}`, data);
    return response.data;
  }

  async deleteOrganization(orgId: string) {
    const response = await this.client.delete(`/admin/organizations/${orgId}`);
    cache.delete(CACHE_KEYS.ADMIN_ORGANIZATIONS);
    cache.delete(CACHE_KEYS.ADMIN_HEALTH);
    return response.data;
  }

  // Admin: mint an org signup link (recipient names the org + creates their account on accept)
  async inviteOrganization(data: {
    name?: string;
    consulting_tier?: string;
    multi_use?: boolean;
    never_expires?: boolean;
    expires_at?: string;
    expires_in_days?: number;
  }) {
    const response = await this.client.post('/admin/organizations/invite', data);
    cache.delete(CACHE_KEYS.ADMIN_INVITATIONS);
    cache.delete(CACHE_KEYS.ADMIN_ORGANIZATIONS);
    return response.data;
  }

  async listAdminInvitations() {
    const cached = cache.get<unknown>(CACHE_KEYS.ADMIN_INVITATIONS);
    if (cached != null) return cached;
    const response = await this.client.get('/admin/organizations/invitations');
    const data = response.data;
    cache.set(CACHE_KEYS.ADMIN_INVITATIONS, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  async updateAdminInvitationExpiry(
    invitationId: string,
    body: { never_expires?: boolean; expires_at?: string; expires_in_days?: number }
  ) {
    const response = await this.client.patch(`/admin/organizations/invitations/${invitationId}`, body);
    cache.delete(CACHE_KEYS.ADMIN_INVITATIONS);
    return response.data;
  }

  async cancelAdminInvitation(invitationId: string) {
    await this.client.delete(`/admin/organizations/invitations/${invitationId}`);
    cache.delete(CACHE_KEYS.ADMIN_INVITATIONS);
  }

  async getGlobalHealth(options?: { refresh?: boolean }) {
    if (!options?.refresh) {
      const cached = cache.get<unknown>(CACHE_KEYS.ADMIN_HEALTH);
      if (cached != null) return cached;
    } else {
      cache.delete(CACHE_KEYS.ADMIN_HEALTH);
    }
    const response = await this.client.get('/admin/health');
    const data = response.data;
    cache.set(CACHE_KEYS.ADMIN_HEALTH, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  async getGlobalSettings() {
    const cached = cache.get<unknown>(CACHE_KEYS.ADMIN_SETTINGS);
    if (cached != null) return cached;
    const response = await this.client.get('/admin/settings');
    const data = response.data;
    cache.set(CACHE_KEYS.ADMIN_SETTINGS, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  // Content Angle Map — omit orgId for the current user's own portal (self-service
  // /portal/* routes); pass orgId only from the system-owner org dashboard, which
  // uses the parallel require_admin-gated /admin/organizations/{orgId}/* routes.
  async getContentAngleMap() {
    const response = await this.client.get('/portal/content-angle-map');
    return response.data as ContentAngleMap;
  }

  async getAdminContentAngleMap(orgId: string) {
    const response = await this.client.get(`/admin/organizations/${orgId}/content-angle-map`);
    return response.data as ContentAngleMap;
  }

  async patchContentAngleMapAngle(body: { card: ContentAngleCard; id: string; text: string }) {
    const response = await this.client.patch('/portal/content-angle-map/angles', body);
    return response.data as ContentAngleMap;
  }

  async patchAdminContentAngleMapAngle(
    orgId: string,
    body: { card: ContentAngleCard; id: string; text: string }
  ) {
    const response = await this.client.patch(`/admin/organizations/${orgId}/content-angle-map/angles`, body);
    return response.data as ContentAngleMap;
  }

  async deleteContentAngleMapAngle(body: { card: ContentAngleCard; id: string }) {
    const response = await this.client.delete('/portal/content-angle-map/angles', { data: body });
    return response.data as ContentAngleMap;
  }

  async deleteAdminContentAngleMapAngle(orgId: string, body: { card: ContentAngleCard; id: string }) {
    const response = await this.client.delete(`/admin/organizations/${orgId}/content-angle-map/angles`, {
      data: body,
    });
    return response.data as ContentAngleMap;
  }

  async putContentAngleMapPills(body: { stage: ContentAngleStage; pills: string[] }) {
    const response = await this.client.put('/portal/content-angle-map/pills', body);
    return response.data as ContentAngleMap;
  }

  async putAdminContentAngleMapPills(orgId: string, body: { stage: ContentAngleStage; pills: string[] }) {
    const response = await this.client.put(`/admin/organizations/${orgId}/content-angle-map/pills`, body);
    return response.data as ContentAngleMap;
  }

  async regenerateContentAngleMap(body: { card: ContentAngleCard; full?: boolean }) {
    const response = await this.client.post('/portal/content-angle-map/regenerate', body);
    return response.data as ContentAngleMap;
  }

  async regenerateAdminContentAngleMap(orgId: string, body: { card: ContentAngleCard; full?: boolean }) {
    const response = await this.client.post(`/admin/organizations/${orgId}/content-angle-map/regenerate`, body);
    return response.data as ContentAngleMap;
  }

  // Messaging Matrix (Content Engine, consulting tier). Reads for any member;
  // refresh / archive / recreate need an org admin or owner.
  async getMessagingMatrix(params?: { channel?: MessagingPillar; min_samples?: number; include_archived?: boolean }) {
    const response = await this.client.get('/content-studio/messaging-matrix', { params });
    return response.data as MessagingMatrixResponse;
  }

  async getMessagingMatrixStatus() {
    const response = await this.client.get('/content-studio/messaging-matrix/status');
    return response.data as MessagingMatrixRefreshStatus;
  }

  async refreshMessagingMatrix() {
    const response = await this.client.post('/content-studio/messaging-matrix/refresh');
    return response.data as { queued: boolean; status: MessagingMatrixRefreshStatus };
  }

  async getMessagingAngle(angleId: string) {
    const response = await this.client.get(`/content-studio/messaging-matrix/angles/${angleId}`);
    return response.data as MessagingAngleDetail;
  }

  async setMessagingAngleStatus(angleId: string, status: 'active' | 'archived') {
    const response = await this.client.patch(`/content-studio/messaging-matrix/angles/${angleId}`, { status });
    return response.data as MessagingAngle;
  }

  async recreateMessagingAngle(angleId: string, channel: MessagingChannel) {
    const response = await this.client.post(`/content-studio/messaging-matrix/angles/${angleId}/recreate`, { channel });
    return response.data as MessagingAngleDraft;
  }

  /** "Add as angle" on a theme prospects raise that no angle answers yet (admin or owner). */
  async addMessagingGapAsAngle(themeId: string) {
    const response = await this.client.post(`/content-studio/messaging-matrix/gaps/${themeId}/angle`);
    return response.data as MessagingAngle;
  }

  // Funnel Simulator — omit orgId for the current user's own portal (self-service
  // /portal/* routes); pass orgId only from the system-owner org dashboard, which
  // uses the parallel require_admin-gated /admin/organizations/{orgId}/* routes.
  async listFunnelSimulatorScenarios(orgId?: string) {
    const path = orgId
      ? `/admin/organizations/${orgId}/funnel-simulator/scenarios`
      : '/portal/funnel-simulator/scenarios';
    const response = await this.client.get(path);
    return response.data as FunnelSimulatorScenario[];
  }

  async getFunnelSimulatorBaselines(params: {
    days?: number;
    mtd?: boolean;
    funnel_id?: string | null;
    orgId?: string;
  }) {
    const { orgId, ...query } = params;
    const path = orgId
      ? `/admin/organizations/${orgId}/funnel-simulator/baselines`
      : '/portal/funnel-simulator/baselines';
    const response = await this.client.get(path, { params: query });
    return response.data as FunnelSimulatorBaselines;
  }

  async createFunnelSimulatorScenario(body: FunnelSimulatorScenarioWrite, orgId?: string) {
    const path = orgId
      ? `/admin/organizations/${orgId}/funnel-simulator/scenarios`
      : '/portal/funnel-simulator/scenarios';
    const response = await this.client.post(path, body);
    return response.data as FunnelSimulatorScenario;
  }

  async updateFunnelSimulatorScenario(
    scenarioId: string,
    body: Partial<FunnelSimulatorScenarioWrite>,
    orgId?: string
  ) {
    const path = orgId
      ? `/admin/organizations/${orgId}/funnel-simulator/scenarios/${scenarioId}`
      : `/portal/funnel-simulator/scenarios/${scenarioId}`;
    const response = await this.client.patch(path, body);
    return response.data as FunnelSimulatorScenario;
  }

  async deleteFunnelSimulatorScenario(scenarioId: string, orgId?: string) {
    const path = orgId
      ? `/admin/organizations/${orgId}/funnel-simulator/scenarios/${scenarioId}`
      : `/portal/funnel-simulator/scenarios/${scenarioId}`;
    await this.client.delete(path);
  }

  async getLlmUsageTimeseries(params?: { days?: number; scope?: string; org_id?: string; start?: string; end?: string }) {
    const response = await this.client.get('/admin/llm-usage/timeseries', { params });
    return response.data;
  }

  async getOrganizationDashboard(orgId: string, params?: { range?: number; scope?: string; start?: string; end?: string }) {
    const response = await this.client.get(`/admin/organizations/${orgId}/dashboard`, { params });
    return response.data;
  }

  // Admin: Organization Funnel Management
  async getOrganizationFunnels(orgId: string) {
    const response = await this.client.get(`/admin/organizations/${orgId}/funnels`);
    return response.data;
  }

  async createOrganizationFunnel(orgId: string, data: any) {
    const response = await this.client.post(`/admin/organizations/${orgId}/funnels`, data);
    return response.data;
  }

  async getOrganizationFunnel(orgId: string, funnelId: string) {
    const response = await this.client.get(`/admin/organizations/${orgId}/funnels/${funnelId}`);
    return response.data;
  }

  async updateOrganizationFunnel(orgId: string, funnelId: string, data: any) {
    const response = await this.client.patch(`/admin/organizations/${orgId}/funnels/${funnelId}`, data);
    return response.data;
  }

  async deleteOrganizationFunnel(orgId: string, funnelId: string) {
    const response = await this.client.delete(`/admin/organizations/${orgId}/funnels/${funnelId}`);
    return response.data;
  }

  // Admin: Organization Tab Permissions
  async getOrganizationTabPermissions(orgId: string) {
    const response = await this.client.get(`/admin/organizations/${orgId}/tabs`);
    return response.data;
  }

  async createOrganizationTabPermission(orgId: string, data: any) {
    const response = await this.client.post(`/admin/organizations/${orgId}/tabs`, data);
    return response.data;
  }

  async updateOrganizationTabPermission(orgId: string, tabName: string, data: any) {
    const response = await this.client.patch(`/admin/organizations/${orgId}/tabs/${tabName}`, data);
    return response.data;
  }

  // Organization-scoped invitations (org admin/owner)
  async inviteUserToOrg(orgId: string, data: { email: string; role?: string; team_role?: 'sales' | 'marketing' | null }) {
    const response = await this.client.post(`/organizations/${orgId}/invite-user`, data);
    cache.delete(`org_invitations_${orgId}`);
    return response.data;
  }

  async listOrgInvitations(orgId: string) {
    const cacheKey = `org_invitations_${orgId}`;
    const cached = cache.get<unknown>(cacheKey);
    if (cached != null) return cached;
    const response = await this.client.get(`/organizations/${orgId}/invitations`);
    const data = response.data;
    cache.set(cacheKey, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  async resendOrgInvitation(orgId: string, invitationId: string) {
    const response = await this.client.post(`/organizations/${orgId}/invitations/${invitationId}/resend`);
    cache.delete(`org_invitations_${orgId}`);
    return response.data;
  }

  async cancelOrgInvitation(orgId: string, invitationId: string) {
    await this.client.delete(`/organizations/${orgId}/invitations/${invitationId}`);
    cache.delete(`org_invitations_${orgId}`);
  }

  async addSystemOwnerToOrg(orgId: string) {
    const response = await this.client.post(`/organizations/${orgId}/add-system-owner`);
    return response.data;
  }

  // User Management
  async getUsers() {
    const cached = cache.get<unknown>(CACHE_KEYS.USERS);
    if (cached != null) return cached;
    const response = await this.client.get('/users');
    const data = response.data;
    cache.set(CACHE_KEYS.USERS, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  async createUser(data: { email: string; password?: string; role?: string }) {
    const response = await this.client.post('/users', data);
    cache.delete(CACHE_KEYS.USERS);
    return response.data;
  }

  async getUser(userId: string) {
    const response = await this.client.get(`/users/${userId}`);
    return response.data;
  }

  async updateUser(userId: string, data: any) {
    const response = await this.client.patch(`/users/${userId}`, data);
    cache.delete(CACHE_KEYS.USERS);
    return response.data;
  }

  async deleteUser(userId: string) {
    const response = await this.client.delete(`/users/${userId}`);
    cache.delete(CACHE_KEYS.USERS);
    return response.data;
  }

  // Performance tab
  async getPerformanceSnapshot(forceRefresh = false): Promise<PerformanceSnapshot> {
    const cacheKey = `performance_snapshot_${orgIdFromAccessToken()}`;
    if (!forceRefresh) {
      const cached = cache.get<PerformanceSnapshot>(cacheKey);
      if (cached != null) return cached;
    }

    const data = await withRetry(
      async () => {
        const response = await this.client.get('/performance/snapshot', { timeout: 90000 });
        return response.data as PerformanceSnapshot;
      },
      3,
      2000
    );
    cache.set(cacheKey, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  async patchPerformanceTasks(completed_task_ids: string[]) {
    const response = await this.client.patch('/performance/tasks', { completed_task_ids });
    return response.data as { completed_task_ids: string[]; updated_at?: string };
  }

  async postPerformancePrescription(task_ids?: string[]) {
    const response = await this.client.post(
      '/performance/prescription',
      { task_ids: task_ids ?? [] },
      { timeout: 60000 }
    );
    return response.data as {
      tasks: { id: string; why: string; prescription: string; next_step: string }[];
      source: string;
    };
  }

  /**
   * Auto-generate (and persist) send-ready emails for one or more Performance task ids.
   * Empty `task_ids` = top open tasks. `force` true regenerates even if a saved draft exists.
   * Backend rate-limits these (429) — caller should surface a friendly message.
   */
  async postPerformanceEmailDrafts(
    task_ids?: string[],
    options?: { force?: boolean }
  ): Promise<PerformanceEmailDraftsResponse> {
    const response = await this.client.post(
      '/performance/email-drafts',
      { task_ids: task_ids ?? [], force: !!options?.force },
      { timeout: 120000 }
    );
    return response.data as PerformanceEmailDraftsResponse;
  }

  // Marketing Intel / content_studio (bootstrap may draft the v2 bundle via LLM when signals change — long timeout)
  async getContentStudioBootstrap(): Promise<ContentStudioBootstrap> {
    return withRetry(async () => {
      const response = await this.client.get('/content-studio/bootstrap', { timeout: 120000 });
      return response.data;
    });
  }

  /**
   * Fathom sync + health cache bust + queued bundle regeneration (rate-limited server-side).
   */
  async postContentStudioReanalyze(): Promise<{
    fathom_sync: Record<string, unknown>;
    bundle_regenerating: boolean;
    health_clients_invalidated: number;
  }> {
    const response = await this.client.post('/content-studio/reanalyze', null, {
      timeout: 180000,
    });
    return response.data;
  }

  async putContentStudioKnowledge(body: {
    objections: string[];
    closing: string[];
    reframes: string[];
  }) {
    const response = await this.client.put('/content-studio/knowledge', body, { timeout: 60000 });
    return response.data as ContentStudioBootstrap['knowledge'];
  }

  async patchContentStudioCompletions(completed_idea_ids: string[]) {
    const response = await this.client.patch(
      '/content-studio/ideas/complete',
      { completed_idea_ids },
      { timeout: 30000 }
    );
    return response.data as { completed_idea_ids: string[]; batch_id?: string; updated_at?: string };
  }

  async postContentStudioTranscriptAnalyze(body: {
    transcript: string;
    purpose: 'TOF' | 'MOF' | 'BOF' | 'mixed';
    mixed_note?: string;
  }) {
    const response = await this.client.post('/content-studio/transcripts/analyze', body, { timeout: 120000 });
    return response.data as { id: string; purpose: string; analysis: Record<string, unknown> };
  }

  async getContentStudioTranscripts(limit?: number) {
    const response = await this.client.get('/content-studio/transcripts', {
      params: limit ? { limit } : undefined,
    });
    return response.data as {
      items: { id: string; purpose: string; mixed_note?: string; created_at?: string; summary?: string }[];
    };
  }

  async getCallLibrary(params?: { limit?: number; offset?: number }): Promise<CallLibraryListResponse> {
    const response = await this.client.get('/call-library', {
      params,
      timeout: 25000,
    });
    return response.data as CallLibraryListResponse;
  }

  async getSalesDashboard(params?: { days?: number; start?: string; end?: string; salesperson?: string }): Promise<SalesDashboardResponse> {
    const response = await this.client.get('/call-library/sales-dashboard', { params, timeout: 25000 });
    return response.data as SalesDashboardResponse;
  }

  async getSalesCommissions(params: { start?: string; end?: string }): Promise<SalesCommissionsResponse> {
    const response = await this.client.get('/sales-commissions', { params, timeout: 25000 });
    return response.data as SalesCommissionsResponse;
  }

  async getSalesRepProfiles(params: { start?: string; end?: string }): Promise<SalesRepProfilesResponse> {
    const response = await this.client.get('/sales-commissions/profiles', { params, timeout: 30000 });
    return response.data as SalesRepProfilesResponse;
  }

  async getSalesDealCredit(clientId: string, closeDay: string): Promise<SalesDealCredit> {
    const response = await this.client.get('/sales-commissions/credit', {
      params: { client_id: clientId, close_day: closeDay },
    });
    return response.data as SalesDealCredit;
  }

  /** Leave a role out to keep it; 'none' clears it; the setter also takes 'ai'. */
  async fixSalesDealCredit(
    clientId: string,
    closeDay: string,
    body: { closer?: string; setter?: string; note?: string }
  ): Promise<SalesDealCredit> {
    const response = await this.client.put('/sales-commissions/credit', body, {
      params: { client_id: clientId, close_day: closeDay },
    });
    return response.data as SalesDealCredit;
  }

  async getSalesCommissionLines(params: {
    rep_user_id: string;
    start?: string;
    end?: string;
  }): Promise<SalesCommissionLinesResponse> {
    const response = await this.client.get('/sales-commissions/lines', { params, timeout: 25000 });
    return response.data as SalesCommissionLinesResponse;
  }

  async setSalesCommissionRate(
    userId: string,
    body: { setter_pct: number; closer_pct: number; effective_from?: string | null; all_history?: boolean }
  ): Promise<SalesCommissionRateHistory> {
    const response = await this.client.put(`/sales-commissions/rates/${encodeURIComponent(userId)}`, body);
    return response.data as SalesCommissionRateHistory;
  }

  async patchCallLibraryReport(reportId: string, callTitle: string): Promise<{ ok: boolean; id: string }> {
    const response = await this.client.patch(`/call-library/${reportId}`, { call_title: callTitle });
    return response.data as { ok: boolean; id: string };
  }

  async deleteCallLibraryReport(reportId: string): Promise<void> {
    await this.client.delete(`/call-library/${reportId}`);
  }

  /** Re-run LLM report for rows with failure_reason llm_failed (Refresh button also calls this). */
  async retryCallLibraryLlmFailed(): Promise<{ requeued: number }> {
    const response = await this.client.post('/call-library/retry-llm-failed', null, {
      timeout: 120000,
    });
    return response.data as { requeued: number };
  }

  /** Re-queue rows stuck in pending (bulk upload / starved background jobs). */
  async retryCallLibraryStuckPending(): Promise<{ requeued: number }> {
    const response = await this.client.post('/call-library/retry-stuck-pending', null, {
      timeout: 60000,
    });
    return response.data as { requeued: number };
  }

  // Tab Permissions
  async getMyTabPermissions() {
    const response = await this.client.get('/users/tabs/access');
    return response.data;
  }

  async checkTabAccess(tabName: string) {
    const response = await this.client.get(`/users/tabs/${tabName}/access`);
    return response.data;
  }

  async getUserTabPermissions(userId: string) {
    const response = await this.client.get(`/users/${userId}/tabs`);
    return response.data;
  }

  async createUserTabPermission(userId: string, data: any) {
    const response = await this.client.post(`/users/${userId}/tabs`, data);
    return response.data;
  }

  async updateUserTabPermission(userId: string, tabName: string, data: any) {
    const response = await this.client.patch(`/users/${userId}/tabs/${tabName}`, data);
    return response.data;
  }

  async deleteUserTabPermission(userId: string, tabName: string) {
    const response = await this.client.delete(`/users/${userId}/tabs/${tabName}`);
    return response.data;
  }

  // ----- Automation engine ----------------------------------------------------

  async listAutomationRules(): Promise<AutomationRule[]> {
    const response = await this.client.get('/automations/rules');
    return response.data as AutomationRule[];
  }

  async updateAutomationRule(
    playbook: AutomationPlaybook,
    body: AutomationRuleUpdate
  ): Promise<AutomationRule> {
    const response = await this.client.put(`/automations/rules/${playbook}`, body);
    return response.data as AutomationRule;
  }

  async deleteAutomationRule(playbook: AutomationPlaybook): Promise<void> {
    await this.client.delete(`/automations/rules/${playbook}`);
  }

  async addAutomationFlowStep(
    flow: AutomationFlow,
    body: {
      trigger_kind: AutomationTriggerKind;
      node_kind?: AutomationNodeKind;
      schedule_mode?: AutomationScheduleMode;
      delay_seconds?: number;
      subject_template?: string | null;
      insert_before_playbook?: string | null;
    }
  ): Promise<AutomationRule> {
    const response = await this.client.post(`/automations/flows/${flow}/steps`, body);
    return response.data as AutomationRule;
  }

  async testAutomationFlow(
    flow: AutomationFlow,
    body: { email: string; client_id?: string | null; trigger_kind?: AutomationTriggerKind }
  ): Promise<AutomationFlowTestResponse> {
    const response = await this.client.post(`/automations/flows/${flow}/test`, body);
    return response.data as AutomationFlowTestResponse;
  }

  async listAutomationJobs(params?: {
    state?: AutomationJobState;
    playbook?: AutomationPlaybook;
    client_id?: string;
    limit?: number;
    offset?: number;
  }): Promise<AutomationEmailJobListResponse> {
    const response = await this.client.get('/automations/jobs', { params });
    return response.data as AutomationEmailJobListResponse;
  }

  async updateAutomationJobState(
    jobId: string,
    state: AutomationJobState
  ): Promise<AutomationEmailJob> {
    const response = await this.client.patch(`/automations/jobs/${jobId}/state`, { state });
    return response.data as AutomationEmailJob;
  }

  async getAutomationDispatcherHealth(): Promise<AutomationDispatcherHealth> {
    const response = await this.client.get('/automations/dispatcher/health');
    return response.data as AutomationDispatcherHealth;
  }

  async previewAutomationDraft(
    body: AutomationPreviewRequest
  ): Promise<AutomationPreviewResponse> {
    const response = await this.client.post('/automations/preview', body, { timeout: 60000 });
    return response.data as AutomationPreviewResponse;
  }

  // ----- Resources tab -------------------------------------------------------

  /** includeLocked: also return redacted placeholders for SOPs in categories locked for this org. */
  /** `asOrgId`: system owners previewing an org's portal see that org's SOP locks. */
  async listDocs(opts?: { includeLocked?: boolean; asOrgId?: string }): Promise<ResourceDocSummary[]> {
    const params: Record<string, string | boolean> = {};
    if (opts?.includeLocked) params.include_locked = true;
    if (opts?.asOrgId) params.as_org_id = opts.asOrgId;
    const response = await this.client.get('/resources/docs', {
      params: Object.keys(params).length ? params : undefined,
    });
    return response.data as ResourceDocSummary[];
  }

  async getDoc(resourceId: string, opts?: { asOrgId?: string }): Promise<ResourceDoc> {
    const response = await this.client.get(`/resources/docs/${resourceId}`, {
      params: opts?.asOrgId ? { as_org_id: opts.asOrgId } : undefined,
    });
    return response.data as ResourceDoc;
  }

  async upsertDoc(
    resourceId: string,
    body: {
      category: string;
      title: string;
      description: string;
      content: string;
      powered_by?: string | null;
      sop_category?: string | null;
      video_url?: string | null;
      video_urls?: string[] | null;
    }
  ): Promise<{ resource_id: string; title: string; content: string }> {
    const response = await this.client.put(`/resources/docs/${resourceId}`, body);
    return response.data as { resource_id: string; title: string; content: string };
  }

  async createDoc(body: {
    category: string;
    title: string;
    description: string;
    content: string;
    powered_by?: string | null;
    sop_category?: string | null;
    video_url?: string | null;
    video_urls?: string[] | null;
  }): Promise<{ resource_id: string; title: string; content: string }> {
    const response = await this.client.post('/resources/docs', body);
    return response.data as { resource_id: string; title: string; content: string };
  }

  /** Remove a platform doc for every org (built-ins included). System owners only. */
  async deleteDoc(resourceId: string): Promise<{ resource_id: string; deleted: boolean }> {
    const response = await this.client.delete(`/resources/docs/${resourceId}`, {
      params: { permanent: true },
    });
    return response.data as { resource_id: string; deleted: boolean };
  }

  /** Reset a built-in doc to its default content. System owners only. */
  async resetDoc(resourceId: string): Promise<{ resource_id: string; reset: boolean }> {
    const response = await this.client.post(`/resources/docs/${resourceId}/reset`);
    return response.data as { resource_id: string; reset: boolean };
  }

  async reorderDocs(resourceIds: string[]): Promise<ResourceDocSummary[]> {
    const response = await this.client.post('/resources/docs/reorder', { resource_ids: resourceIds });
    return response.data as ResourceDocSummary[];
  }

  // ----- SOP categories (owner-managed) --------------------------------------

  async listSopCategories(opts?: { asOrgId?: string }): Promise<SopCategoryDef[]> {
    const response = await this.client.get('/resources/sop-categories', {
      params: opts?.asOrgId ? { as_org_id: opts.asOrgId } : undefined,
    });
    return response.data as SopCategoryDef[];
  }

  // Scale Planner — business economics (owners/admins; system owners pass asOrgId)
  async getBusinessEconomics(asOrgId?: string): Promise<BusinessEconomics> {
    const response = await this.client.get('/business-economics', {
      params: asOrgId ? { as_org_id: asOrgId } : undefined,
    });
    return response.data as BusinessEconomics;
  }

  async putBusinessEconomics(body: BusinessEconomicsInput, asOrgId?: string): Promise<BusinessEconomics> {
    const response = await this.client.put('/business-economics', body, {
      params: asOrgId ? { as_org_id: asOrgId } : undefined,
    });
    return response.data as BusinessEconomics;
  }

  async getScaleReadiness(asOrgId?: string, funnelId?: string | null): Promise<ScaleReadinessResponse> {
    const params: Record<string, string> = {};
    if (asOrgId) params.as_org_id = asOrgId;
    if (funnelId) params.funnel_id = funnelId;
    const response = await this.client.get('/business-economics/readiness', {
      params: Object.keys(params).length ? params : undefined,
    });
    return response.data as ScaleReadinessResponse;
  }

  async createSopCategory(body: { label: string; color?: string }): Promise<SopCategoryDef> {
    const response = await this.client.post('/resources/sop-categories', body);
    return response.data as SopCategoryDef;
  }

  async updateSopCategory(
    slug: string,
    body: { label?: string; color?: string }
  ): Promise<SopCategoryDef> {
    const response = await this.client.put(`/resources/sop-categories/${encodeURIComponent(slug)}`, body);
    return response.data as SopCategoryDef;
  }

  async deleteSopCategory(
    slug: string
  ): Promise<{ slug: string; deleted: boolean; uncategorized_docs: number }> {
    const response = await this.client.delete(`/resources/sop-categories/${encodeURIComponent(slug)}`);
    return response.data as { slug: string; deleted: boolean; uncategorized_docs: number };
  }

  async reorderSopCategories(slugs: string[]): Promise<SopCategoryDef[]> {
    const response = await this.client.post('/resources/sop-categories/reorder', { slugs });
    return response.data as SopCategoryDef[];
  }

  async getVideoThumbnails(urls: string[]): Promise<Record<string, string | null>> {
    const response = await this.client.post('/resources/video-thumbnails', { urls });
    return (response.data as { thumbnails: Record<string, string | null> }).thumbnails;
  }

  // ----- Org Resource Library ------------------------------------------------

  async listOrgLibrary(): Promise<Array<{
    id: string;
    kind: 'text' | 'markdown' | 'image' | 'video_url' | 'url';
    title: string;
    description: string;
    tags: string[];
    content_text: string | null;
    content_url: string | null;
    content_b64: string | null;
    content_mime: string | null;
    updated_at: string | null;
    created_at: string | null;
  }>> {
    const response = await this.client.get('/resources/library');
    return response.data as Array<{
      id: string;
      kind: 'text' | 'markdown' | 'image' | 'video_url' | 'url';
      title: string;
      description: string;
      tags: string[];
      content_text: string | null;
      content_url: string | null;
      content_b64: string | null;
      content_mime: string | null;
      updated_at: string | null;
      created_at: string | null;
    }>;
  }

  async createOrgLibraryItem(body: {
    kind: 'text' | 'markdown' | 'image' | 'video_url' | 'url';
    title: string;
    description: string;
    tags: string[];
    content_text?: string | null;
    content_url?: string | null;
    content_b64?: string | null;
    content_mime?: string | null;
  }): Promise<{ id: string }> {
    const response = await this.client.post('/resources/library', body);
    return response.data as { id: string };
  }

  async updateOrgLibraryItem(
    id: string,
    body: {
      kind: 'text' | 'markdown' | 'image' | 'video_url' | 'url';
      title: string;
      description: string;
      tags: string[];
      content_text?: string | null;
      content_url?: string | null;
      content_b64?: string | null;
      content_mime?: string | null;
    }
  ): Promise<{ id: string }> {
    const response = await this.client.put(`/resources/library/${id}`, body);
    return response.data as { id: string };
  }

  async deleteOrgLibraryItem(id: string): Promise<{ id: string; deleted: boolean }> {
    const response = await this.client.delete(`/resources/library/${id}`);
    return response.data as { id: string; deleted: boolean };
  }

  async getOutreachInbox(
    params?: {
      include_performance?: boolean;
      include_automations?: boolean;
      limit?: number;
    },
    forceRefresh = false
  ): Promise<OutreachInboxResponse> {
    const cacheKey = `outreach_inbox_${orgIdFromAccessToken()}_${JSON.stringify(params || {})}`;
    if (!forceRefresh) {
      const cached = cache.get<OutreachInboxResponse>(cacheKey);
      if (cached != null) return cached;
    }

    const data = await withRetry(
      async () => {
        const response = await this.client.get('/outreach/inbox', {
          params: params || {},
          timeout: 60000,
        });
        return response.data as OutreachInboxResponse;
      },
      3,
      2000
    );
    cache.set(cacheKey, data, TERMINAL_CACHE_TTL_MS);
    return data;
  }

  // ---------------------------------------------------------------------------
  // KPI Command Center
  // ---------------------------------------------------------------------------

  async getKpiEntries(params?: {
    start?: string;
    end?: string;
    /** When false, skip live calendar/payment sync for faster month navigation. */
    sync?: boolean;
    /** Filter to one rep's own rows instead of the org aggregate (rep_user_id NULL). */
    rep_user_id?: string;
  }): Promise<import('@/types/kpi').KpiDailyEntry[]> {
    const response = await this.client.get('/kpi/entries', { params: params || {} });
    return Array.isArray(response.data) ? response.data : [];
  }

  async getAdminKpiEntries(orgId: string, params?: {
    start?: string;
    end?: string;
  }): Promise<import('@/types/kpi').KpiDailyEntry[]> {
    const response = await this.client.get(`/admin/organizations/${orgId}/kpi-entries`, { params: params || {} });
    return Array.isArray(response.data) ? response.data : [];
  }

  async upsertKpiEntry(
    entryDate: string,
    data: import('@/types/kpi').KpiEntryUpdatePayload,
    repUserId?: string | null
  ): Promise<import('@/types/kpi').KpiDailyEntry> {
    const response = await this.client.put(`/kpi/entries/${entryDate}`, data, {
      params: repUserId ? { rep_user_id: repUserId } : undefined,
    });
    return response.data;
  }

  async bulkImportKpiEntries(
    entries: Array<{ entry_date: string } & import('@/types/kpi').KpiEntryUpdatePayload>
  ): Promise<{ imported: number; entries: import('@/types/kpi').KpiDailyEntry[] }> {
    const response = await this.client.post('/kpi/entries/bulk', { entries }, { timeout: 60000 });
    return response.data;
  }

  async deleteKpiEntry(entryDate: string, repUserId?: string | null): Promise<void> {
    await this.client.delete(`/kpi/entries/${entryDate}`, {
      params: repUserId ? { rep_user_id: repUserId } : undefined,
    });
  }

  async getKpiReps(): Promise<import('@/types/kpi').KpiRepOption[]> {
    const response = await this.client.get('/kpi/reps');
    return Array.isArray(response.data?.reps) ? response.data.reps : [];
  }

  async getPublicKpiReps(token: string): Promise<import('@/types/kpi').KpiRepOptionsResponse> {
    const response = await this.client.get(`/kpi/public/${token}/reps`);
    return {
      reps: Array.isArray(response.data?.reps) ? response.data.reps : [],
      require_rep: Boolean(response.data?.require_rep),
      closeloop_connected: Boolean(response.data?.closeloop_connected),
      auto_tracked_fields: response.data?.auto_tracked_fields ?? [],
      auto_tracked_since: response.data?.auto_tracked_since ?? null,
    };
  }

  // --- Team KPIs (/team) ------------------------------------------------------

  async getTeamMembers(): Promise<import('@/types/team').TeamMember[]> {
    const response = await this.client.get('/team/members');
    return Array.isArray(response.data) ? response.data : [];
  }

  async putTeamMemberRole(
    userId: string,
    teamRole: import('@/types/team').TeamRole | null,
  ): Promise<import('@/types/team').TeamMember> {
    const response = await this.client.put(`/team/members/${userId}/role`, { team_role: teamRole });
    return response.data;
  }

  /** One Team view: EOD (setters), closer activity, trends vs the previous period. */
  async getTeamOverview(
    period: 'week' | 'month',
    anchor?: string,
    win?: DateWindowParams,
  ): Promise<import('@/types/team').TeamOverviewResponse> {
    const params = win?.end ? { period, ...windowQuery(win) } : anchor ? { period, anchor } : { period };
    const response = await this.client.get('/team/overview', { params });
    return response.data;
  }

  async getTeamSettings(): Promise<import('@/types/team').TeamSettings> {
    const response = await this.client.get('/team/settings');
    return response.data;
  }

  async putTeamSettings(
    patch: Partial<import('@/types/team').TeamSettings>,
  ): Promise<import('@/types/team').TeamSettings> {
    const response = await this.client.put('/team/settings', patch);
    return response.data;
  }

  async getKpiRepPerformance(params?: {
    days?: number;
    start?: string;
    end?: string;
  }): Promise<import('@/types/kpi').KpiRepPerformanceResponse> {
    const response = await this.client.get('/kpi/rep-performance', { params: params || {} });
    return response.data;
  }

  async getAdminKpiRepPerformance(
    orgId: string,
    params?: { days?: number; start?: string; end?: string }
  ): Promise<import('@/types/kpi').KpiRepPerformanceResponse> {
    const response = await this.client.get(`/admin/organizations/${orgId}/kpi/rep-performance`, {
      params: params || {},
    });
    return response.data;
  }

  async getKpiRollups(months = 12): Promise<import('@/types/kpi').KpiMonthlyRollup[]> {
    const response = await this.client.get('/kpi/rollups', { params: { months } });
    return Array.isArray(response.data) ? response.data : [];
  }

  async getKpiBenchmarks(): Promise<import('@/types/kpi').KpiBenchmarks> {
    const response = await this.client.get('/kpi/benchmarks');
    return response.data;
  }

  async updateKpiBenchmarks(data: {
    thresholds?: Record<string, import('@/types/kpi').MetricThreshold>;
    content_type_tags?: string[];
  }): Promise<import('@/types/kpi').KpiBenchmarks> {
    const response = await this.client.put('/kpi/benchmarks', data);
    return response.data;
  }

  async getKpiFlags(params?: {
    month?: string;
  }): Promise<import('@/types/kpi').KpiFlagsResponse> {
    const response = await this.client.get('/kpi/flags', { params: params || {} });
    return response.data;
  }

  async getKpiFunnelSummary(params: {
    start: string;
    end: string;
    channel?: 'organic' | 'paid' | 'all';
    funnel_id?: string | null;
  }): Promise<import('@/types/kpi').KpiFunnelSummaryResponse> {
    const { funnel_id, ...rest } = params;
    const response = await this.client.get('/kpi/funnel-summary', {
      params: funnel_id ? { ...rest, funnel_id } : rest,
    });
    return response.data;
  }

  async getKpiSnapshot(params?: {
    days?: number;
    start?: string;
    end?: string;
    include_flags?: boolean;
    include_series?: boolean;
    sync?: boolean;
  }): Promise<import('@/types/kpi').KpiSnapshotResponse> {
    const response = await this.client.get('/kpi/snapshot', {
      params: params || {},
      timeout: params?.sync ? 60000 : 20000,
    });
    return response.data;
  }

  async getAdminKpiSnapshot(
    orgId: string,
    params?: {
      days?: number;
      start?: string;
      end?: string;
      include_flags?: boolean;
      include_series?: boolean;
    }
  ): Promise<import('@/types/kpi').KpiSnapshotResponse> {
    const response = await this.client.get(`/admin/organizations/${orgId}/kpi-snapshot`, {
      params: params || {},
    });
    return response.data;
  }

  async getKpiRevenueContributors(
    entryDate: string
  ): Promise<import('@/types/kpi').KpiRevenueContributorsResponse> {
    const response = await this.client.get(`/kpi/entries/${entryDate}/revenue-contributors`);
    return response.data;
  }

  async getKpiBookableClients(
    entryDate: string
  ): Promise<import('@/types/kpi').KpiBookableClientsResponse> {
    const response = await this.client.get(`/kpi/entries/${entryDate}/bookable-clients`);
    return response.data;
  }

  async getKpiAutopopulateStatus(): Promise<import('@/types/kpi').KpiAutopopulateStatusResponse> {
    const response = await this.client.get('/kpi/autopopulate-status');
    return response.data;
  }

  async getKpiEntryLink(regenerate = false): Promise<import('@/types/kpi').KpiEntryLinkResponse> {
    const response = await this.client.get('/kpi/entry-link', {
      params: regenerate ? { regenerate: true } : undefined,
    });
    return response.data;
  }

  async getPublicKpiEntry(
    token: string,
    entryDate: string,
    repUserId?: string | null
  ): Promise<import('@/types/kpi').KpiDailyEntry> {
    const response = await this.client.get(`/kpi/public/${token}/entries/${entryDate}`, {
      params: repUserId ? { rep_user_id: repUserId } : undefined,
    });
    return response.data;
  }

  async upsertPublicKpiEntry(
    token: string,
    entryDate: string,
    data: import('@/types/kpi').KpiEntryUpdatePayload,
    repUserId?: string | null
  ): Promise<import('@/types/kpi').KpiDailyEntry> {
    const response = await this.client.put(`/kpi/public/${token}/entries/${entryDate}`, data, {
      params: repUserId ? { rep_user_id: repUserId } : undefined,
    });
    return response.data;
  }

  async getPublicKpiBookableClients(
    token: string,
    entryDate: string
  ): Promise<import('@/types/kpi').KpiBookableClientsResponse> {
    const response = await this.client.get(
      `/kpi/public/${token}/entries/${entryDate}/bookable-clients`
    );
    return response.data;
  }
}

export const apiClient = new ApiClient();

