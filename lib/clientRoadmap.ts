/**
 * Client roadmap API — consulting client (`/portal/roadmap`) and coach twins
 * (`/admin/organizations/{orgId}/roadmap`). Pass `orgId` to act as a coach on that org.
 */
import axios from 'axios';
import Cookies from 'js-cookie';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';

function authHeaders() {
  const token = Cookies.get('access_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export type PaceStatus = 'ahead' | 'on_track' | 'behind' | 'not_started';
export type FunnelMode = 'organic_dm' | 'paid_vsl';
/** One funnel-agnostic chain: leads → booked → showed → qualified → new clients. */
export type RateKey = 'leadToBookPct' | 'showPct' | 'qualifiedPct' | 'closePct';
export const RATE_KEYS: RateKey[] = ['leadToBookPct', 'showPct', 'qualifiedPct', 'closePct'];
/** Content model: new clients → organic share → posts / views per organic client. */
export type ContentRateKey = 'organicPct' | 'postsPerClient' | 'viewsPerClient';
export const CONTENT_RATE_KEYS: ContentRateKey[] = ['organicPct', 'postsPerClient', 'viewsPerClient'];
export type ContentRateSource = 'coach' | 'history' | 'starter';
export type AnyRateKey = RateKey | ContentRateKey;
export type TargetKey = 'revenue_cents' | 'closes' | 'qualified' | 'calls_taken' | 'calls_booked' | 'leads';

export interface IntangibleGoal {
  id: string;
  text: string;
  done: boolean;
}

export interface RoadmapMonth {
  month_index: number;
  start: string;
  end: string;
  state: 'completed' | 'current' | 'upcoming';
  phase_name: string;
  focus: string;
  revenue_goal_cents: number;
  /** Cash collected in the month so far; null before it starts. */
  cash_collected_cents?: number | null;
  rate_overrides: Partial<Record<RateKey, number>>;
  intangible_goals: IntangibleGoal[];
}

export interface RoadmapWeekSummary {
  week_start: string;
  week_end: string;
  month_index: number;
  week_in_month: number;
  tasks_total: number;
  tasks_done: number;
  /** Coach view only: draft tasks from call takeaways awaiting approval. */
  drafts?: number;
  completed: boolean;
}

export interface RoadmapTask {
  id: string;
  week_start: string;
  title: string;
  description: string;
  due_date: string | null;
  resource: { resource_id: string; title: string; category?: string | null; sop_category?: string | null } | null;
  resource_doc_id: string | null;
  sort_order: number;
  source: 'coach' | 'client' | 'call';
  /** Draft from a call's takeaways; only the coach sees it until approved. */
  pending_approval?: boolean;
  completed: boolean;
  completed_at: string | null;
}

export type WeekTargets = Partial<Record<TargetKey | 'posts' | 'views', number | null>> & {
  per_day_booked?: number | null;
  per_day_leads?: number | null;
};

export type WeekActuals = Record<'revenue_cents' | 'closes' | 'qualified' | 'calls_taken' | 'calls_booked' | 'leads', number> & {
  posts?: number;
  views?: number;
};

export interface RoadmapWeekDetail {
  week_start: string;
  week_end: string;
  month_index: number;
  week_in_month: number;
  focus: string;
  pro_tip: string;
  coach_note: string;
  client_note: string;
  target_overrides: Partial<Record<TargetKey, number>>;
  completed: boolean;
  completed_at: string | null;
  targets: WeekTargets;
  actuals: WeekActuals;
  /** The selected week's month, from its first week through the selected week. */
  month_to_date?: {
    weeks_in_month: number;
    actuals: WeekActuals;
    targets_to_date: WeekTargets;
    month_targets: WeekTargets;
  };
  progress: { tasks_total: number; tasks_done: number };
  tasks: RoadmapTask[];
}

export interface RoadmapPacing {
  status: PaceStatus;
  basis: 'cash_collected' | 'booked_calls' | null;
  ratio: number | null;
  reason: string;
  actual_to_date_cents?: number;
  planned_to_date_cents?: number;
  run_rate_cents?: number;
  gap_to_target_cents?: number;
}

export interface RoadmapSettings {
  id: string;
  title: string;
  status: 'draft' | 'published';
  start_date: string;
  end_date: string;
  duration_months: number;
  baseline_monthly_revenue_cents: number;
  target_monthly_revenue_cents: number;
  aov_cents: number;
  funnel_mode: FunnelMode;
  rates: Partial<Record<AnyRateKey, number>>;
  template_key: string | null;
  published_at: string | null;
  updated_at: string;
}

export interface RoadmapView {
  roadmap: RoadmapSettings;
  today: string;
  header: {
    target_monthly_revenue_cents: number;
    current_monthly_revenue_cents: number;
    required_inputs: {
      new_clients: number | null;
      qualified: number | null;
      calls_booked: number | null;
      leads: number | null;
      posts?: number | null;
      views?: number | null;
    };
    /** Where the posts/views model's rates come from. */
    content_model?: {
      rates: Record<ContentRateKey, number>;
      sources: Record<ContentRateKey, ContentRateSource>;
      history: { window_days: number; posts: number; views: number; clients: number; organic_clients: number };
    };
  };
  pacing: RoadmapPacing;
  months: RoadmapMonth[];
  weeks: RoadmapWeekSummary[];
  current_week_start: string;
  week: RoadmapWeekDetail;
  kpi_trend: Array<{
    week_start: string;
    revenue_cents: number;
    revenue_target_cents: number;
    calls_booked: number;
    calls_booked_target: number | null;
  }>;
}

export type RoadmapResponse = RoadmapView | { roadmap: null };

export function hasRoadmap(r: RoadmapResponse | null | undefined): r is RoadmapView {
  return Boolean(r && r.roadmap);
}

const base = (orgId?: string) =>
  orgId ? `${API_BASE_URL}/admin/organizations/${orgId}/roadmap` : `${API_BASE_URL}/portal/roadmap`;

const cfg = () => ({ headers: authHeaders() });

export async function getRoadmap(opts: { orgId?: string; week?: string | null } = {}): Promise<RoadmapResponse> {
  const r = await axios.get(base(opts.orgId), {
    ...cfg(),
    params: opts.week ? { week: opts.week } : undefined,
  });
  return r.data as RoadmapResponse;
}

// ----- shared (client or coach) ---------------------------------------------
export async function setTaskDone(taskId: string, completed: boolean, orgId?: string) {
  await axios.patch(`${base(orgId)}/tasks/${taskId}`, { completed }, cfg());
}

export async function createTask(
  body: { week_start: string; title: string; description?: string; due_date?: string | null; resource_doc_id?: string | null },
  orgId?: string
): Promise<{ id: string }> {
  const payload = orgId ? body : { week_start: body.week_start, title: body.title, description: body.description ?? '', due_date: body.due_date ?? null };
  const r = await axios.post(`${base(orgId)}/tasks`, payload, cfg());
  return r.data;
}

/** Coach: approve a draft task (optionally with edits) so the client sees it. */
export async function approveTask(orgId: string, taskId: string) {
  await axios.patch(`${base(orgId)}/tasks/${taskId}`, { approved: true }, cfg());
}

/** Coach: approve every draft task in a week. */
export async function approveWeekDrafts(orgId: string, weekStart: string): Promise<{ approved: number }> {
  const r = await axios.post(`${base(orgId)}/weeks/${weekStart}/approve-drafts`, {}, cfg());
  return r.data;
}

export async function updateTask(
  taskId: string,
  body: Partial<{ title: string; description: string; due_date: string | null; resource_doc_id: string | null; week_start: string }>,
  orgId?: string
) {
  await axios.patch(`${base(orgId)}/tasks/${taskId}`, body, cfg());
}

export async function deleteTask(taskId: string, orgId?: string) {
  await axios.delete(`${base(orgId)}/tasks/${taskId}`, cfg());
}

// ----- client only ------------------------------------------------------------
export async function updateClientWeek(weekStart: string, body: { client_note?: string; completed?: boolean }) {
  await axios.patch(`${base()}/weeks/${weekStart}`, body, cfg());
}

export async function setGoalDone(monthIndex: number, goalId: string, done: boolean) {
  await axios.patch(`${base()}/months/${monthIndex}/goals/${goalId}`, { done }, cfg());
}

// ----- coach only -------------------------------------------------------------
export async function listRoadmapTemplates(): Promise<Array<{ key: string; name: string; months: number }>> {
  const r = await axios.get(`${API_BASE_URL}/admin/roadmap-templates`, cfg());
  return r.data;
}

export async function upsertRoadmap(
  orgId: string,
  body: Partial<{
    title: string;
    start_date: string;
    /** Program end (any day). Saved to the org's program dates on the client card. */
    end_date: string;
    duration_months: number;
    baseline_monthly_revenue_cents: number;
    target_monthly_revenue_cents: number;
    aov_cents: number;
    rates: Partial<Record<AnyRateKey, number>>;
  }>
): Promise<RoadmapView> {
  const r = await axios.put(base(orgId), body, cfg());
  return r.data;
}

export async function applyTemplate(orgId: string, templateKey: string): Promise<RoadmapView> {
  const r = await axios.post(`${base(orgId)}/apply-template`, { template_key: templateKey }, cfg());
  return r.data;
}

export async function rampGoals(orgId: string): Promise<RoadmapView> {
  const r = await axios.post(`${base(orgId)}/ramp`, {}, cfg());
  return r.data;
}

export async function setPublished(orgId: string, publish: boolean) {
  await axios.post(`${base(orgId)}/${publish ? 'publish' : 'unpublish'}`, {}, cfg());
}

export async function updateMonth(
  orgId: string,
  monthIndex: number,
  body: Partial<{
    phase_name: string;
    focus: string;
    revenue_goal_cents: number;
    rate_overrides: Partial<Record<RateKey, number>>;
    intangible_goals: Array<{ id?: string; text: string; done?: boolean }>;
  }>
) {
  await axios.put(`${base(orgId)}/months/${monthIndex}`, body, cfg());
}

export async function updateCoachWeek(
  orgId: string,
  weekStart: string,
  body: Partial<{ focus: string; pro_tip: string; coach_note: string; target_overrides: Partial<Record<TargetKey, number | null>>; completed: boolean }>
) {
  await axios.put(`${base(orgId)}/weeks/${weekStart}`, body, cfg());
}

// ----- formatting -------------------------------------------------------------
export function money(cents: number | null | undefined, opts: { compact?: boolean } = {}): string {
  const v = (cents ?? 0) / 100;
  if (opts.compact && Math.abs(v) >= 1000) {
    return `$${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}K`;
  }
  return v.toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
}

export function num(v: number | null | undefined, digits = 1): string {
  if (v == null || Number.isNaN(v)) return '—';
  const r = Math.round(v * 10 ** digits) / 10 ** digits;
  return Number.isInteger(r) ? String(r) : r.toFixed(digits);
}

/** "Apr 14" from an ISO date without timezone drift. */
export function shortDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function weekdayShort(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' });
}

export const PACE_LABEL: Record<PaceStatus, string> = {
  ahead: 'Ahead of schedule',
  on_track: 'On track',
  behind: 'Falling behind',
  not_started: 'Not started',
};

export const RATE_LABELS: Record<RateKey, string> = {
  leadToBookPct: 'Lead → book',
  showPct: 'Book → show',
  qualifiedPct: 'Qualified',
  closePct: 'Close',
};

// ----- inline-edit helpers ------------------------------------------------------
export const dollarsInput = (cents: number | null | undefined) => (cents ? String(Math.round(cents / 100)) : '');

export function toCents(v: string): number {
  const n = Number(v.replace(/[$,\s]/g, ''));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0;
}

export function isoAddDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function isoAddMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + months, d)).toISOString().slice(0, 10);
}

/**
 * An empty 6-month frame (no goals, no tasks) so the roadmap dashboard always renders,
 * even before the coach has created or published a plan.
 */
export function placeholderRoadmapView(months = 6, now = new Date()): RoadmapView {
  const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())).toISOString().slice(0, 10);
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  const start = isoAddDays(today, -((dow + 6) % 7)); // Monday of this week
  const monthRows: RoadmapMonth[] = Array.from({ length: months }, (_, i) => ({
    month_index: i + 1,
    start: isoAddMonths(start, i),
    end: isoAddDays(isoAddMonths(start, i + 1), -1),
    state: i === 0 ? 'current' : 'upcoming',
    phase_name: '',
    focus: '',
    revenue_goal_cents: 0,
    rate_overrides: {},
    intangible_goals: [],
  }));
  const end = monthRows[monthRows.length - 1].end;
  const weeks: RoadmapWeekSummary[] = [];
  const perMonth: Record<number, number> = {};
  for (let w = start; w <= end; w = isoAddDays(w, 7)) {
    const mi = monthRows.find((m) => w >= m.start && w <= m.end)?.month_index ?? months;
    perMonth[mi] = (perMonth[mi] || 0) + 1;
    weeks.push({ week_start: w, week_end: isoAddDays(w, 6), month_index: mi, week_in_month: perMonth[mi], tasks_total: 0, tasks_done: 0, completed: false });
  }
  return {
    roadmap: {
      id: '',
      title: 'Client Roadmap',
      status: 'draft',
      start_date: start,
      end_date: end,
      duration_months: months,
      baseline_monthly_revenue_cents: 0,
      target_monthly_revenue_cents: 0,
      aov_cents: 0,
      funnel_mode: 'organic_dm',
      rates: {},
      template_key: null,
      published_at: null,
      updated_at: today,
    },
    today,
    header: {
      target_monthly_revenue_cents: 0,
      current_monthly_revenue_cents: 0,
      required_inputs: { new_clients: null, qualified: null, calls_booked: null, leads: null },
    },
    pacing: { status: 'not_started', basis: null, ratio: null, reason: 'Your plan has not been set yet.' },
    months: monthRows,
    weeks,
    current_week_start: start,
    week: {
      week_start: start,
      week_end: isoAddDays(start, 6),
      month_index: 1,
      week_in_month: 1,
      focus: '',
      pro_tip: '',
      coach_note: '',
      client_note: '',
      target_overrides: {},
      completed: false,
      completed_at: null,
      targets: {},
      actuals: { revenue_cents: 0, closes: 0, qualified: 0, calls_taken: 0, calls_booked: 0, leads: 0 },
      month_to_date: {
        weeks_in_month: weeks.filter((w) => w.month_index === 1).length,
        actuals: { revenue_cents: 0, closes: 0, qualified: 0, calls_taken: 0, calls_booked: 0, leads: 0 },
        targets_to_date: {},
        month_targets: {},
      },
      progress: { tasks_total: 0, tasks_done: 0 },
      tasks: [],
    },
    kpi_trend: [],
  };
}
