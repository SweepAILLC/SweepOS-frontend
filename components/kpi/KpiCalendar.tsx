import { useEffect, useMemo, useRef, useState } from 'react';
import type { KpiDailyEntry, KpiEntryUpdatePayload, KpiRepOption, MetricThreshold } from '@/types/kpi';
import { isCloseloopLocked, syncSourceLabel, syncedFieldsFor, totalBookings } from '@/types/kpi';
import { apiClient } from '@/lib/api';
import {
  formatKpiValue,
  kpiTierCellClass,
  kpiTierDotClass,
  overallDayTier,
  tierForMetric,
} from '@/lib/kpiBenchmarks';
import KpiRevenueContributorsModal from './KpiRevenueContributorsModal';
import { monthsInRange } from '@/lib/dateRange';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const COLOR_METRICS: Array<{ id: string; label: string }> = [
  { id: 'overall', label: 'Overall day' },
  { id: 'new_followers', label: 'New followers' },
  { id: 'outreach_sent', label: 'Outreach sent' },
  { id: 'calls_booked_activity', label: 'Booked (activity)' },
  { id: 'outreach_reply_pct', label: 'Reply %' },
  { id: 'convo_to_booking_pct', label: 'Convo→Book %' },
  { id: 'show_up_pct', label: 'Show-up %' },
  { id: 'closing_rate_pct', label: 'Close %' },
  { id: 'content_posted', label: 'Content posted' },
  { id: 'closes', label: 'Closes' },
  { id: 'revenue', label: 'Revenue' },
];

/** True once the coach has saved meaningful input for the day (not empty/auto-only zeros). */
function entryHasInput(entry: KpiDailyEntry): boolean {
  if (entry.total_followers != null) return true;
  if (entry.content_posted != null) return true;
  if (entry.best_content_type != null && entry.best_content_type.trim() !== '') return true;
  if (entry.inboxes_checked != null) return true;
  if (entry.outreach_sent != null) return true;
  if (entry.respondents != null) return true;
  if (entry.inbound_icp_leads != null) return true;
  if (entry.followups_sent != null) return true;
  if (entry.new_conversations != null) return true;
  if (entry.conversations_nurtured != null) return true;
  if (entry.calls_pitched != null) return true;
  if (entry.inbound_bookings != null) return true;
  if (entry.outbound_bookings != null) return true;
  if (entry.offers_made != null) return true;
  if (entry.setter_context != null && entry.setter_context.trim() !== '') return true;
  if ((entry.calls_booked ?? 0) > 0) return true;
  if ((entry.calls_taken ?? 0) > 0) return true;
  if ((entry.closes ?? 0) > 0) return true;
  if ((entry.no_shows ?? 0) > 0) return true;
  if ((entry.cash_collected ?? 0) > 0) return true;
  if ((entry.revenue ?? 0) > 0) return true;
  return false;
}

function metricKind(metric: string): 'int' | 'pct' | 'currency' | 'bool' {
  if (metric.endsWith('_pct')) return 'pct';
  if (metric === 'revenue' || metric === 'cash_collected') return 'currency';
  if (metric === 'content_posted') return 'bool';
  return 'int';
}

/** Compact primary + secondary lines shown inside a day cell. */
function dayCellPreview(
  entry: KpiDailyEntry,
  colorMetric: string
): { primary: string; secondary: string | null; title: string } {
  const titleParts: string[] = [];
  if (entry.outreach_sent != null) titleParts.push(`Outreach ${entry.outreach_sent}`);
  if (entry.respondents != null) titleParts.push(`Replies ${entry.respondents}`);
  if (entry.calls_booked != null) titleParts.push(`Booked ${entry.calls_booked}`);
  if (entry.closes != null) titleParts.push(`Closes ${entry.closes}`);
  if (entry.revenue != null) titleParts.push(`Rev ${formatKpiValue(entry.revenue, 'currency')}`);
  const title = titleParts.length > 0 ? titleParts.join(' · ') : 'KPI data entered';

  if (colorMetric === 'overall') {
    const primary =
      entry.outreach_sent != null
        ? `${entry.outreach_sent} out`
        : entry.total_followers != null
          ? formatKpiValue(entry.total_followers, 'int')
          : entry.content_posted
            ? 'Posted'
            : 'Logged';
    const sec: string[] = [];
    if (entry.outreach_reply_pct != null) sec.push(formatKpiValue(entry.outreach_reply_pct, 'pct'));
    if ((entry.closes ?? 0) > 0) sec.push(`${entry.closes} cl`);
    else if ((entry.calls_booked ?? 0) > 0) sec.push(`${entry.calls_booked} bk`);
    else if (entry.followups_sent != null) sec.push(`${entry.followups_sent} fu`);
    return { primary, secondary: sec.length ? sec.join(' · ') : null, title };
  }

  if (colorMetric === 'content_posted') {
    const primary =
      entry.content_posted == null ? '—' : entry.content_posted ? 'Posted' : 'No post';
    return {
      primary,
      secondary: entry.best_content_type ? entry.best_content_type.slice(0, 12) : null,
      title,
    };
  }

  const raw = entry[colorMetric as keyof KpiDailyEntry];
  const kind = metricKind(colorMetric);
  const primary =
    typeof raw === 'number' || typeof raw === 'boolean'
      ? formatKpiValue(raw, kind)
      : raw == null
        ? '—'
        : String(raw);

  const sec: string[] = [];
  if (colorMetric !== 'outreach_sent' && entry.outreach_sent != null) {
    sec.push(`${entry.outreach_sent} out`);
  }
  if (colorMetric !== 'closes' && (entry.closes ?? 0) > 0) {
    sec.push(`${entry.closes} cl`);
  }
  return { primary, secondary: sec.length ? sec.join(' · ') : null, title };
}

function getDaysInMonth(year: number, month: number): (Date | null)[] {
  const first = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startingDay = first.getDay();
  const days: (Date | null)[] = [];
  for (let i = 0; i < startingDay; i++) days.push(null);
  for (let d = 1; d <= daysInMonth; d++) days.push(new Date(year, month, d));
  return days;
}

function toYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** API dates are YYYY-MM-DD; some serializers append a time. Map keys must match cell clicks. */
function entryDateKey(raw: unknown): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) return toYmd(raw);
  const m = String(raw ?? '').match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : String(raw ?? '');
}

const TEAM_ACTIVITY_FIELDS = [
  'inboxes_checked',
  'outreach_sent',
  'respondents',
  'inbound_icp_leads',
  'followups_sent',
  'new_conversations',
  'conversations_nurtured',
  'calls_pitched',
  'inbound_bookings',
  'outbound_bookings',
  'offers_made',
] as const;

function formFromEntry(e: KpiDailyEntry | undefined): KpiEntryUpdatePayload {
  if (!e) return {};
  return {
    total_followers: e.total_followers ?? null,
    content_posted: e.content_posted ?? null,
    best_content_type: e.best_content_type ?? null,
    inboxes_checked: e.inboxes_checked ?? null,
    outreach_sent: e.outreach_sent ?? null,
    respondents: e.respondents ?? null,
    inbound_icp_leads: e.inbound_icp_leads ?? null,
    followups_sent: e.followups_sent ?? null,
    new_conversations: e.new_conversations ?? null,
    conversations_nurtured: e.conversations_nurtured ?? null,
    calls_pitched: e.calls_pitched ?? null,
    inbound_bookings: e.inbound_bookings ?? null,
    outbound_bookings: e.outbound_bookings ?? null,
    offers_made: e.offers_made ?? null,
    revenue: e.revenue ?? null,
    setter_context: e.setter_context ?? null,
  };
}

/** Org-row save must not persist team EOD activity onto the aggregate row. */
function orgOnlyPayload(
  form: KpiEntryUpdatePayload,
  team: Record<string, number> | undefined
): KpiEntryUpdatePayload {
  if (!team || !Object.keys(team).length) return form;
  const next: KpiEntryUpdatePayload = { ...form };
  for (const key of TEAM_ACTIVITY_FIELDS) {
    const v = next[key];
    if (typeof v !== 'number' || Number.isNaN(v)) continue;
    const t = team[key] ?? 0;
    const rest = Math.max(0, v - t);
    (next as Record<string, number | null>)[key] = t > 0 && rest === 0 ? null : rest;
  }
  return next;
}

function monthLabel(year: number, month: number): string {
  return new Date(year, month, 1).toLocaleString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

interface MonthGridProps {
  year: number;
  month: number;
  /** Date-range filter: days outside [start, end] are dimmed and not clickable. */
  inRange?: (ymd: string) => boolean;
  entryByDate: Map<string, KpiDailyEntry>;
  thresholds: Record<string, MetricThreshold>;
  colorMetric: string;
  selectedDate: string | null;
  onSelect: (ymd: string) => void;
}

function MonthGrid({
  year,
  month,
  entryByDate,
  thresholds,
  colorMetric,
  selectedDate,
  onSelect,
  inRange,
}: MonthGridProps) {
  const days = useMemo(() => getDaysInMonth(year, month), [year, month]);
  const today = toYmd(new Date());

  const tierForDay = (ymd: string) => {
    const entry = entryByDate.get(ymd);
    if (!entry) return null;
    if (colorMetric === 'overall') return overallDayTier(entry, thresholds);
    if (colorMetric === 'content_posted') {
      if (entry.content_posted == null) return null;
      return entry.content_posted ? 'strong' : 'weak';
    }
    if (colorMetric === 'closes' || colorMetric === 'revenue') {
      const v = entry[colorMetric as 'closes' | 'revenue'];
      if (v == null) return null;
      if (colorMetric === 'closes') {
        if (Number(v) >= 1) return 'strong';
        return 'okay';
      }
      if (Number(v) >= 1000) return 'strong';
      if (Number(v) > 0) return 'okay';
      return 'weak';
    }
    const val = entry[colorMetric as keyof KpiDailyEntry];
    return tierForMetric(
      colorMetric,
      typeof val === 'number' ? val : null,
      thresholds
    );
  };

  return (
    <div className="rounded-xl border border-white/10 glass-card p-3 flex-1 min-w-[280px]">
      <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100 mb-2">
        {monthLabel(year, month)}
      </h4>
      <div className="grid grid-cols-7 gap-1 mb-1">
        {WEEKDAYS.map((w) => (
          <div
            key={w}
            className="text-center text-[10px] font-medium text-gray-500 dark:text-gray-400 py-1"
          >
            {w}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {days.map((date, idx) => {
          if (!date) {
            return <div key={`e-${idx}`} className="min-h-[4.5rem]" />;
          }
          const ymd = toYmd(date);
          if (inRange && !inRange(ymd)) {
            return (
              <div
                key={ymd}
                aria-hidden
                title="Outside the selected date range"
                className="min-h-[4.5rem] rounded-lg border border-dashed border-white/5 px-1 py-1 opacity-30"
              >
                <span className="text-[11px] text-gray-500 dark:text-gray-500 leading-none">{date.getDate()}</span>
              </div>
            );
          }
          const entry = entryByDate.get(ymd);
          const hasInput = entry ? entryHasInput(entry) : false;
          const tier = tierForDay(ymd);
          const isToday = ymd === today;
          const isSelected = ymd === selectedDate;
          const preview = entry && hasInput ? dayCellPreview(entry, colorMetric) : null;
          return (
            <button
              key={ymd}
              type="button"
              onClick={() => onSelect(ymd)}
              title={
                preview?.title ||
                (tier ? `Color by: ${colorMetric} (${tier})` : hasInput ? 'KPI data entered' : 'Click to enter KPI')
              }
              className={`
                min-h-[4.5rem] rounded-lg border px-1 py-1 flex flex-col items-stretch justify-start gap-0.5
                transition-all text-left
                ${isSelected ? 'ring-2 ring-primary-500 border-primary-400/50' : 'border-white/10'}
                ${kpiTierCellClass(tier)}
                ${!tier && isToday ? 'bg-primary-500/10' : ''}
                ${!tier && !hasInput ? 'opacity-60 hover:bg-white/5' : ''}
                ${!tier && hasInput ? 'bg-white/[0.03] hover:bg-white/5' : 'hover:brightness-110'}
              `}
            >
              <div className="flex items-center justify-between gap-0.5 w-full">
                <span className="text-[11px] text-gray-800 dark:text-gray-100 font-medium leading-none">
                  {date.getDate()}
                </span>
                <span
                  className={`w-1.5 h-1.5 shrink-0 rounded-full ${kpiTierDotClass(tier)}`}
                  aria-hidden
                />
              </div>
              {preview ? (
                <div className="mt-0.5 flex flex-col gap-0.5 min-w-0">
                  <span className="text-[10px] font-semibold text-gray-900 dark:text-gray-100 leading-tight truncate">
                    {preview.primary}
                  </span>
                  {preview.secondary && (
                    <span className="text-[9px] text-gray-500 dark:text-gray-400 leading-tight truncate">
                      {preview.secondary}
                    </span>
                  )}
                </div>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface Props {
  entries: KpiDailyEntry[];
  thresholds: Record<string, MetricThreshold>;
  loading?: boolean;
  refreshing?: boolean;
  onUpsertEntry: (
    entryDate: string,
    data: KpiEntryUpdatePayload,
    repUserId?: string | null
  ) => Promise<KpiDailyEntry>;
  /** Controlled visible month (shared with grid view via parent dashboard toggle). */
  year: number;
  month: number;
  compareMonths?: boolean;
  /** Ask parent to load entries covering the months currently on screen (incl. compare). */
  onVisibleRangeChange?: (start: string, end: string) => void;
  /** Which metric drives cell coloring — owned by the parent toolbar, not this component. */
  colorMetric?: string;
  /**
   * When true, hide the rep picker in the manual-entry modal — use for a calendar
   * instance already scoped to one rep (e.g. the By Rep panel's calendar tab), where
   * `entries` itself is pre-filtered and re-attributing per-cell would be confusing.
   */
  hideRepPicker?: boolean;
  /**
   * Calendar already scoped to this rep (Organic Rep filter). Prefill + save that
   * row; do not subtract team EOD totals (those exist only on the org-day fold).
   */
  scopedRepId?: string | null;
  /**
   * Entry-form fields to hide (e.g. the Funnels Organic calendar drops offers_made
   * and inboxes_checked). Hidden fields keep their stored value on save.
   */
  hiddenFields?: string[];
  /**
   * Page date range (Funnels → Organic): show every month the range touches, with
   * out-of-range days dimmed. Replaces year/month/compare; the parent loads the range.
   */
  range?: { start: string | null; end: string } | null;
}

export default function KpiCalendar({
  entries,
  thresholds,
  loading,
  refreshing,
  onUpsertEntry,
  year,
  month,
  compareMonths = false,
  onVisibleRangeChange,
  hideRepPicker = false,
  scopedRepId = null,
  colorMetric = 'overall',
  hiddenFields,
  range = null,
}: Props) {
  const hidden = useMemo(() => new Set(hiddenFields ?? []), [hiddenFields]);
  const compare = compareMonths;
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);

  const entryByDate = useMemo(() => {
    const m = new Map<string, KpiDailyEntry>();
    for (const e of entries) m.set(entryDateKey(e.entry_date), e);
    return m;
  }, [entries]);

  const prevMonth = useMemo(() => {
    const d = new Date(year, month - 1, 1);
    return { year: d.getFullYear(), month: d.getMonth() };
  }, [year, month]);

  // Load visible month(s) for color-by tiers — debounce is handled in the parent.
  useEffect(() => {
    if (!onVisibleRangeChange || range) return;
    const startMonth = compare ? prevMonth : { year, month };
    const start = toYmd(new Date(startMonth.year, startMonth.month, 1));
    const end = toYmd(new Date(year, month + 1, 0));
    onVisibleRangeChange(start, end);
  }, [year, month, compare, prevMonth, onVisibleRangeChange, range]);

  const selected = selectedDate ? entryByDate.get(selectedDate) : undefined;
  const [form, setForm] = useState<KpiEntryUpdatePayload>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reps, setReps] = useState<KpiRepOption[]>([]);
  const [modalRepId, setModalRepId] = useState('');
  // Org-level DM fields on a synced day (Closeloop or Instagram DMs) are counted for you
  // (the API ignores edits to them); a rep's own row stays editable and adds on top.
  const orgRowOpen = !(scopedRepId || modalRepId);
  const dmLocked = orgRowOpen && syncedFieldsFor(selected?.dm_source).length > 0;
  const fieldLocked = (field: string) => orgRowOpen && isCloseloopLocked(selected ?? undefined, field);
  const [showContributors, setShowContributors] = useState(false);
  const formLoadGen = useRef(0);

  useEffect(() => {
    if (hideRepPicker) return;
    let cancelled = false;
    void apiClient
      .getKpiReps()
      .then((opts) => {
        if (!cancelled) setReps(opts);
      })
      .catch(() => {
        /* rep picker is optional — silently fall back to org-aggregate-only entry */
      });
    return () => {
      cancelled = true;
    };
  }, [hideRepPicker]);

  useEffect(() => {
    setModalRepId('');
    setShowContributors(false);
  }, [selectedDate]);

  useEffect(() => {
    if (!selectedDate) {
      setForm({});
      return;
    }
    const rid = scopedRepId || modalRepId || null;
    const gen = ++formLoadGen.current;
    // Show ledger numbers as-is (org day = folded totals including EODs; rep = that row).
    // Never subtract team_eod_totals here — that made EOD-only days look empty.
    if (!rid || (selected && (!selected.rep_user_id || String(selected.rep_user_id) === rid))) {
      setForm(formFromEntry(selected));
    } else {
      setForm({});
    }
    if (!rid) return;
    void apiClient
      .getKpiEntries({ start: selectedDate, end: selectedDate, sync: false, rep_user_id: rid })
      .then((rows) => {
        if (gen !== formLoadGen.current) return;
        const row = rows.find((e) => entryDateKey(e.entry_date) === selectedDate);
        setForm(formFromEntry(row));
      })
      .catch(() => {
        /* keep whatever the in-memory row already painted */
      });
  }, [selectedDate, selected, modalRepId, scopedRepId]);

  const setNum = (key: keyof KpiEntryUpdatePayload, raw: string) => {
    setForm((prev) => ({
      ...prev,
      [key]: raw === '' ? null : Number(raw),
    }));
  };

  // One Bookings number: stored as inbound_bookings. On the org day, keep the team's
  // outbound part as outbound so orgOnlyPayload strips it instead of double-counting.
  const setBookings = (raw: string) => {
    const total = raw === '' ? null : Number(raw);
    const rid = scopedRepId || modalRepId || null;
    const teamOut = rid ? 0 : (selected?.team_eod_totals?.outbound_bookings ?? 0);
    setForm((prev) => ({
      ...prev,
      inbound_bookings: total == null ? null : Math.max(0, total - teamOut),
      outbound_bookings: teamOut > 0 ? teamOut : null,
    }));
  };

  const saveDay = async () => {
    if (!selectedDate) return;
    setSaving(true);
    setError(null);
    try {
      const rid = scopedRepId || modalRepId || null;
      const payload =
        rid ? form : orgOnlyPayload(form, selected?.team_eod_totals as Record<string, number> | undefined);
      await onUpsertEntry(selectedDate, payload, rid);
    } catch (e: unknown) {
      const { formatApiError } = await import('@/lib/apiError');
      setError(formatApiError(e, 'Save failed'));
    } finally {
      setSaving(false);
    }
  };

  const openEditForDate = (ymd: string) => {
    setSelectedDate(ymd);
    setEditOpen(true);
  };

  return (
    <div className="space-y-4 relative">
      {(loading || refreshing) && (
        <div className="absolute top-0 right-0 z-10 inline-flex items-center gap-1.5 text-[10px] text-gray-500 dark:text-gray-400 bg-black/30 rounded px-2 py-0.5 pointer-events-none">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-primary-400 animate-pulse" />
          {loading && entries.length === 0 ? 'Loading…' : 'Updating…'}
        </div>
      )}
      {range ? (
        <div className={`grid gap-4 ${monthsInRange(range.start ?? range.end, range.end).length > 1 ? 'xl:grid-cols-2' : ''}`}>
          {monthsInRange(range.start ?? range.end, range.end).map((m) => (
            <MonthGrid
              key={`${m.year}-${m.month}`}
              year={m.year}
              month={m.month}
              entryByDate={entryByDate}
              thresholds={thresholds}
              colorMetric={colorMetric}
              selectedDate={selectedDate}
              onSelect={openEditForDate}
              inRange={(ymd) => (range.start == null || ymd >= range.start) && ymd <= range.end}
            />
          ))}
        </div>
      ) : (
      <div className={`flex flex-col ${compare ? 'lg:flex-row' : ''} gap-4`}>
        {compare && (
          <MonthGrid
            year={prevMonth.year}
            month={prevMonth.month}
            entryByDate={entryByDate}
            thresholds={thresholds}
            colorMetric={colorMetric}
            selectedDate={selectedDate}
            onSelect={openEditForDate}
          />
        )}
        <MonthGrid
          year={year}
          month={month}
          entryByDate={entryByDate}
          thresholds={thresholds}
          colorMetric={colorMetric}
          selectedDate={selectedDate}
          onSelect={openEditForDate}
        />
      </div>
      )}

      {editOpen && selectedDate && (
        <div className="fixed inset-y-0 right-0 left-0 lg:left-[var(--app-sidebar-width,14rem)] z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-gray-500/75 dark:bg-gray-900/75"
            onClick={() => {
              setEditOpen(false);
              setSelectedDate(null);
            }}
          />
          <div className="relative w-full max-w-3xl rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-xl p-4 max-h-[85vh] overflow-auto">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                Edit KPI Entry — {selectedDate}
              </h4>
              <button
                type="button"
                className="text-xs text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
                onClick={() => {
                  setEditOpen(false);
                  setSelectedDate(null);
                }}
              >
                Close
              </button>
            </div>
            {!hideRepPicker && reps.length > 0 && (
              <label className="block text-xs text-gray-600 dark:text-gray-300 mb-3">
                Log as
                <span className="ml-1 text-[10px] text-gray-500">
                  (a rep&apos;s row is separate from the org total — switching here starts blank)
                </span>
                <select
                  value={modalRepId}
                  onChange={(e) => setModalRepId(e.target.value)}
                  className="mt-1 w-full rounded solid-input px-2 py-1"
                >
                  <option value="">Org total (aggregate)</option>
                  {reps.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {dmLocked ? (
                <div className="col-span-full rounded-md border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] text-cyan-800 dark:text-cyan-200">
                  {selected?.dm_source === 'instagram'
                    ? 'Outbounds, conversations, follow-ups, pitches and bookings for this day are counted from'
                    : 'Leads, conversations, pitches, follow-ups and bookings for this day are synced from'}{' '}
                  {syncSourceLabel(selected?.dm_source)}, so no EOD is needed for them. Setters&apos; EODs still add on
                  top — pick a rep above to add their part.
                </div>
              ) : null}
              {!scopedRepId && !modalRepId && selected?.team_eod_totals && Object.keys(selected.team_eod_totals).length ? (
                <div className="col-span-full rounded-md border border-primary-400/30 bg-primary-500/10 px-2.5 py-1.5 text-[11px] text-primary-800 dark:text-primary-200">
                  Includes team EODs:{' '}
                  {Object.entries(selected.team_eod_totals)
                    .map(([k, v]) => `${k.replace(/_/g, ' ')} +${v}`)
                    .join(', ')}
                  . Save keeps those on each rep&apos;s row.
                </div>
              ) : null}
              <label className="text-gray-600 dark:text-gray-300">
                Followers
                <input
                  type="number"
                  value={(form.total_followers as number | null) ?? ''}
                  onChange={(e) => setNum('total_followers', e.target.value)}
                  className="mt-1 w-full rounded solid-input px-2 py-1"
                />
              </label>
              <label className="text-gray-600 dark:text-gray-300">
                Content posted
                <select
                  value={String(form.content_posted ?? '')}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      content_posted: e.target.value === '' ? null : e.target.value === 'true',
                    }))
                  }
                  className="mt-1 w-full rounded solid-input px-2 py-1"
                >
                  <option value="">—</option>
                  <option value="true">Yes</option>
                  <option value="false">No</option>
                </select>
              </label>
              <label className="text-gray-600 dark:text-gray-300">
                Content attracting ICP
                <input
                  type="text"
                  value={(form.best_content_type as string | null) ?? ''}
                  onChange={(e) => setForm((prev) => ({ ...prev, best_content_type: e.target.value || null }))}
                  className="mt-1 w-full rounded solid-input px-2 py-1"
                />
              </label>
              {!hidden.has('inboxes_checked') && (
                <label className="text-gray-600 dark:text-gray-300">
                  Inboxes checked
                  <input
                    type="number"
                    value={(form.inboxes_checked as number | null) ?? ''}
                    onChange={(e) => setNum('inboxes_checked', e.target.value)}
                    className="mt-1 w-full rounded solid-input px-2 py-1"
                  />
                </label>
              )}
              <label className="text-gray-600 dark:text-gray-300">
                Outbounds sent
                <input
                  type="number"
                  value={(form.outreach_sent as number | null) ?? ''}
                  onChange={(e) => setNum('outreach_sent', e.target.value)}
                  disabled={fieldLocked('outreach_sent')}
                  className="mt-1 w-full rounded solid-input px-2 py-1"
                />
              </label>
              <label className="text-gray-600 dark:text-gray-300">
                Respondents
                <input
                  type="number"
                  value={(form.respondents as number | null) ?? ''}
                  onChange={(e) => setNum('respondents', e.target.value)}
                    disabled={fieldLocked('respondents')}
                  className="mt-1 w-full rounded solid-input px-2 py-1"
                />
              </label>
              <label className="text-gray-600 dark:text-gray-300">
                Inbound ICP
                <input
                  type="number"
                  value={(form.inbound_icp_leads as number | null) ?? ''}
                  onChange={(e) => setNum('inbound_icp_leads', e.target.value)}
                    disabled={fieldLocked('inbound_icp_leads')}
                  className="mt-1 w-full rounded solid-input px-2 py-1"
                />
              </label>
              <label className="text-gray-600 dark:text-gray-300">
                Follow-ups
                <input
                  type="number"
                  value={(form.followups_sent as number | null) ?? ''}
                  onChange={(e) => setNum('followups_sent', e.target.value)}
                    disabled={fieldLocked('followups_sent')}
                  className="mt-1 w-full rounded solid-input px-2 py-1"
                />
              </label>
              <label className="text-gray-600 dark:text-gray-300">
                New convos
                <input
                  type="number"
                  value={(form.new_conversations as number | null) ?? ''}
                  onChange={(e) => setNum('new_conversations', e.target.value)}
                    disabled={fieldLocked('new_conversations')}
                  className="mt-1 w-full rounded solid-input px-2 py-1"
                />
              </label>
              <label className="text-gray-600 dark:text-gray-300">
                Convos nurtured
                <input
                  type="number"
                  value={(form.conversations_nurtured as number | null) ?? ''}
                  onChange={(e) => setNum('conversations_nurtured', e.target.value)}
                    disabled={fieldLocked('conversations_nurtured')}
                  className="mt-1 w-full rounded solid-input px-2 py-1"
                />
              </label>
              <label className="text-gray-600 dark:text-gray-300">
                Pitches
                <input
                  type="number"
                  value={(form.calls_pitched as number | null) ?? ''}
                  onChange={(e) => setNum('calls_pitched', e.target.value)}
                    disabled={fieldLocked('calls_pitched')}
                  className="mt-1 w-full rounded solid-input px-2 py-1"
                />
              </label>
              <label className="text-gray-600 dark:text-gray-300">
                Bookings
                <input
                  type="number"
                  value={totalBookings({
                    inbound_bookings: form.inbound_bookings as number | null | undefined,
                    outbound_bookings: form.outbound_bookings as number | null | undefined,
                  }) ?? ''}
                  onChange={(e) => setBookings(e.target.value)}
                  disabled={fieldLocked('inbound_bookings')}
                  className="mt-1 w-full rounded solid-input px-2 py-1"
                />
              </label>
              {!hidden.has('offers_made') && (
                <label className="text-gray-600 dark:text-gray-300">
                  Offers made
                  <input
                    type="number"
                    value={(form.offers_made as number | null) ?? ''}
                    onChange={(e) => setNum('offers_made', e.target.value)}
                    className="mt-1 w-full rounded solid-input px-2 py-1"
                  />
                </label>
              )}
              <label className="text-gray-600 dark:text-gray-300">
                Revenue (manual)
                <input
                  type="number"
                  step="0.01"
                  value={(form.revenue as number | null) ?? ''}
                  onChange={(e) => setNum('revenue', e.target.value)}
                  className="mt-1 w-full rounded solid-input px-2 py-1"
                />
              </label>
              <label className="text-gray-600 dark:text-gray-300 md:col-span-2">
                Extra context from setter
                <textarea
                  value={(form.setter_context as string | null) ?? ''}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, setter_context: e.target.value || null }))
                  }
                  rows={2}
                  className="mt-1 w-full rounded solid-input px-2 py-1"
                />
              </label>
            </div>
            {selected && (selected.cash_collected ?? 0) > 0 && (
              <p className="mt-2 text-[11px] text-gray-500 flex items-center gap-1.5">
                Cash collected {formatKpiValue(selected.cash_collected, 'currency')}
                <button
                  type="button"
                  onClick={() => setShowContributors(true)}
                  className="text-primary-600 hover:text-primary-700 dark:text-primary-400 dark:hover:text-primary-300 underline"
                >
                  who contributed?
                </button>
              </p>
            )}
            {selected &&
              ((selected.inbound_bookings ?? 0) + (selected.outbound_bookings ?? 0) > 0 ||
                (selected.calls_booked ?? 0) > 0) && (
                <p className="mt-2 text-[11px] text-gray-500">
                  Bookings {(selected.inbound_bookings ?? 0) + (selected.outbound_bookings ?? 0)}
                  {' · '}
                  Calls booked {selected.calls_booked ?? 0}
                  {(selected.inbound_bookings ?? 0) + (selected.outbound_bookings ?? 0) !==
                    (selected.calls_booked ?? 0) && (
                    <span className="text-amber-600 dark:text-amber-400">
                      {' '}
                      — should match automated calls booked when calendar is connected
                    </span>
                  )}
                </p>
              )}
            <div className="mt-3 flex items-center gap-3">
              <button
                type="button"
                onClick={() => void saveDay()}
                disabled={saving}
                className="rounded bg-primary-600 hover:bg-primary-700 disabled:opacity-50 px-3 py-1.5 text-xs font-medium text-white"
              >
                {saving ? 'Saving…' : 'Save day'}
              </button>
              {error && <span className="text-xs text-red-500">{error}</span>}
              {!error && selected && (
                <span className="text-xs text-gray-500">
                  Reply {formatKpiValue(selected.outreach_reply_pct, 'pct')} · Close {formatKpiValue(selected.closing_rate_pct, 'pct')}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {showContributors && selectedDate && (
        <KpiRevenueContributorsModal
          entryDate={selectedDate}
          onClose={() => setShowContributors(false)}
        />
      )}

      <div className="flex flex-wrap items-center gap-4 text-[11px] text-gray-500 dark:text-gray-400">
        <span className="inline-flex items-center gap-1">
          <span className={`w-2 h-2 rounded-full ${kpiTierDotClass('strong')}`} /> Strong
        </span>
        <span className="inline-flex items-center gap-1">
          <span className={`w-2 h-2 rounded-full ${kpiTierDotClass('okay')}`} /> Okay
        </span>
        <span className="inline-flex items-center gap-1">
          <span className={`w-2 h-2 rounded-full ${kpiTierDotClass('weak')}`} /> Weak
        </span>
        <span className="inline-flex items-center gap-1">
          <span className={`w-2 h-2 rounded-full ${kpiTierDotClass(null)}`} /> No data
        </span>
        <span className="text-gray-400">
          Overall day averages scored metrics vs your benchmark ranges (not worst-case). Color by controls the primary figure.
        </span>
      </div>
    </div>
  );
}
