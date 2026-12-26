'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { requestOpenSop } from '@/components/portal/PortalSopDrawer';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import {
  CONTENT_RATE_KEYS,
  PACE_LABEL,
  RATE_KEYS,
  RATE_LABELS,
  approveTask,
  approveWeekDrafts,
  createTask,
  deleteTask,
  dollarsInput,
  getRoadmap,
  hasRoadmap,
  money,
  monthLabel,
  monthMark,
  monthPeriodGoal,
  num,
  placeholderRoadmapView,
  setGoalDone,
  setTaskDone,
  shortDate,
  toCents,
  updateClientWeek,
  updateCoachWeek,
  updateMonth,
  updateTask,
  upsertRoadmap,
  weekdayShort,
  type AnyRateKey,
  type ContentRateKey,
  type ContentRateSource,
  type PaceStatus,
  type RateKey,
  type RoadmapTask,
  type RoadmapView,
  type TargetKey,
} from '@/lib/clientRoadmap';

type WeekTab = 'week' | 'month' | 'notes';

export interface RoadmapMetric {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
}

export interface ClientRoadmapViewProps {
  isActive?: boolean;
  /** Coach viewing an org (owner dashboard / preview). Omit for the client's own portal. */
  orgId?: string;
  /** Coach can click any goal, focus, tip, target or task to edit it in place. Needs `orgId`. */
  editable?: boolean;
  /** Open an SOP (right-hand SOP library). */
  onOpenResource?: (resourceId: string) => void;
  /** Jump to Book a Call. */
  onBookCall?: () => void;
  /** Bump to force a reload. */
  reloadKey?: number;
  /** Extra org metrics (owner view) shown in the KPI column so nothing is repeated elsewhere. */
  orgMetrics?: RoadmapMetric[];
  /** Coach toolbar above the dashboard; gets the loaded roadmap (null = none yet). */
  renderToolbar?: (ctx: { data: RoadmapView | null; reload: () => Promise<void> }) => ReactNode;
}

const card = 'glass-card rounded-xl border border-gray-200 dark:border-white/10';
const fieldCls =
  'w-full rounded-md border border-primary-400/60 bg-white dark:bg-gray-900 px-2 py-1 text-sm text-gray-900 dark:text-gray-100 outline-none focus:ring-1 focus:ring-primary-500';

const PACE_STYLE: Record<PaceStatus, { box: string; dot: string; text: string }> = {
  ahead: { box: 'bg-emerald-500/15 border-emerald-400/40', dot: 'bg-emerald-500', text: 'text-emerald-900 dark:text-emerald-100' },
  on_track: { box: 'bg-blue-500/15 border-blue-400/40', dot: 'bg-blue-500', text: 'text-blue-900 dark:text-blue-100' },
  behind: { box: 'bg-amber-500/15 border-amber-400/50', dot: 'bg-amber-500', text: 'text-amber-950 dark:text-amber-100' },
  not_started: { box: 'bg-gray-500/10 border-gray-400/30', dot: 'bg-gray-400', text: 'text-gray-800 dark:text-gray-200' },
};

/** Whole days from ISO date a to ISO date b (b - a). */
function isoDays(a: string, b: string): number {
  const t = (iso: string) => {
    const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((t(b) - t(a)) / 86_400_000);
}

function pct(a: number, b: number | null | undefined): number {
  if (!b || b <= 0) return 0;
  return Math.max(0, Math.min(100, (a / b) * 100));
}

const compactCount = (v: number) => new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(v);

type ContentBasis = ContentRateSource | 'mixed';
const CONTENT_SOURCE_LABEL: Record<ContentBasis, string> = {
  coach: 'set by coach',
  history: 'from this account’s own content',
  mixed: 'coach-set and from this account’s own content',
  starter: 'assumes every client is organic until the first client closes',
  none: 'expected numbers start after your first organic client',
  no_data: 'no data yet',
};
/** One honest label for the content rates shown (rows with no data are hidden). */
function worstSource(sources: Record<ContentRateKey, ContentRateSource>): ContentBasis {
  const all = (Object.entries(sources) as [ContentRateKey, ContentRateSource][])
    .filter(([k, v]) => k !== 'organicPct' && v !== 'no_data')
    .map(([, v]) => v);
  if (all.includes('none')) return 'none';
  return all.includes('coach') && all.includes('history') ? 'mixed' : all.includes('coach') ? 'coach' : 'history';
}

/**
 * Click-to-edit text. Read-only when `editable` is false. Enter saves (single line),
 * Cmd/Ctrl+Enter saves (multiline), Esc cancels, blur saves.
 */
function Inline({
  value,
  onSave,
  editable,
  multiline = false,
  placeholder = 'Click to add',
  display,
  className = '',
  maxLength = 2000,
  inputMode,
  type = 'text',
}: {
  value: string;
  onSave: (v: string) => unknown;
  editable: boolean;
  multiline?: boolean;
  placeholder?: string;
  display?: ReactNode;
  className?: string;
  maxLength?: number;
  inputMode?: 'numeric' | 'decimal';
  type?: 'text' | 'date';
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  const shown = display ?? value;
  if (!editable) return <span className={className}>{shown}</span>;

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        title="Click to edit"
        className={`${className} text-left rounded px-0.5 -mx-0.5 hover:bg-primary-500/10 hover:ring-1 hover:ring-primary-400/40 cursor-text`}
      >
        {shown === '' || shown == null ? <span className="italic font-normal text-gray-400">{placeholder}</span> : shown}
      </button>
    );
  }

  const commit = () => {
    setEditing(false);
    if (draft.trim() !== value.trim()) void onSave(draft.trim());
  };
  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key === 'Escape') {
      setDraft(value);
      setEditing(false);
    } else if (e.key === 'Enter' && (!multiline || e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      commit();
    }
  };
  return multiline ? (
    <textarea autoFocus rows={3} maxLength={maxLength} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={onKeyDown} className={fieldCls} />
  ) : (
    <input autoFocus type={type} maxLength={maxLength} inputMode={inputMode} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={onKeyDown} className={fieldCls} />
  );
}

/** Progress bar. Grows from empty when it mounts (a new month), then animates between weeks. */
function Bar({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(value));
    return () => cancelAnimationFrame(id);
  }, [value]);
  return (
    <div className="h-1.5 w-full rounded-full bg-gray-200 dark:bg-white/10">
      <div
        className={`h-full ${value >= 100 ? 'bg-emerald-500' : 'bg-primary-500'} rounded-full transition-[width,background-color] duration-700 ease-out`}
        style={{ width: `${shown}%` }}
      />
    </div>
  );
}

function Sparkline({ points }: { points: Array<{ actual: number; target: number }> }) {
  if (points.length < 2) return null;
  const w = 240;
  const h = 40;
  const max = Math.max(1, ...points.map((p) => Math.max(p.actual, p.target)));
  const x = (i: number) => (i / (points.length - 1)) * (w - 8) + 4;
  const y = (v: number) => h - 4 - (v / max) * (h - 8);
  const line = (key: 'actual' | 'target') => points.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p[key])}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-10" role="img" aria-label="Weekly cash vs target">
      <path d={line('target')} fill="none" strokeWidth="1.5" strokeDasharray="4 4" className="stroke-gray-400 dark:stroke-gray-500" />
      <path d={line('actual')} fill="none" strokeWidth="2" className="stroke-primary-500" />
    </svg>
  );
}

function Tile({ label, value, sub }: RoadmapMetric) {
  return (
    <div className="rounded-md bg-gray-50 dark:bg-white/[0.04] px-2.5 py-1.5 min-w-0">
      <p className="text-sm font-bold tabular-nums text-gray-900 dark:text-gray-100 truncate">{value}</p>
      <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">{label}</p>
      {sub ? <p className="text-[10px] text-gray-400 truncate">{sub}</p> : null}
    </div>
  );
}

export default function ClientRoadmapView({
  isActive = true,
  orgId,
  editable = false,
  onOpenResource,
  onBookCall,
  reloadKey = 0,
  orgMetrics,
  renderToolbar,
}: ClientRoadmapViewProps) {
  const coach = Boolean(orgId);
  const canEdit = editable && coach;
  const [data, setData] = useState<RoadmapView | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [week, setWeek] = useState<string | null>(null);
  /** Direction of the last week change, for the slide-in; null on first load. */
  const [slide, setSlide] = useState<'next' | 'prev' | null>(null);
  const [selMonth, setSelMonth] = useState<number | null>(null);
  const [tab, setTab] = useState<WeekTab>('week');
  const [busy, setBusy] = useState(false);
  const [newTask, setNewTask] = useState('');
  const [newGoal, setNewGoal] = useState('');
  const [note, setNote] = useState('');
  // Delete confirm: a task or a month goal, held until the user confirms.
  const [pendingDelete, setPendingDelete] = useState<
    { kind: 'task'; id: string; label: string } | { kind: 'goal'; id: string; label: string } | null
  >(null);
  // Last target, so the dialog keeps its text while it fades out after closing.
  const [lastDelete, setLastDelete] = useState<{ kind: 'task' | 'goal'; label: string }>({ kind: 'task', label: '' });
  const deleteInFlight = useRef(false);
  useEffect(() => {
    if (pendingDelete) setLastDelete({ kind: pendingDelete.kind, label: pendingDelete.label });
  }, [pendingDelete]);

  const load = useCallback(
    async (wk: string | null) => {
      try {
        const r = await getRoadmap({ orgId, week: wk });
        if (hasRoadmap(r)) {
          setData(r);
          setNote(r.week.client_note || '');
        } else {
          setData(null);
        }
        setError(null);
      } catch {
        setError('Could not load the roadmap. Try again in a moment.');
      } finally {
        setLoaded(true);
      }
    },
    [orgId]
  );

  useEffect(() => {
    if (isActive) void load(week);
  }, [isActive, load, week, reloadKey]);

  const reload = useCallback(() => load(week), [load, week]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await load(week);
    } catch {
      setError('That change did not save. Try again.');
    } finally {
      setBusy(false);
    }
  };

  // Always render the dashboard: an empty frame until a plan exists / is published.
  const view = useMemo(() => data ?? placeholderRoadmapView(), [data]);
  const real = Boolean(data);
  const weekIdx = useMemo(() => view.weeks.findIndex((w) => w.week_start === view.week.week_start), [view]);

  if (!loaded) return <div className={`${card} p-4 text-sm text-gray-500`}>Loading roadmap…</div>;
  const toolbar = renderToolbar ? renderToolbar({ data, reload }) : null;

  const { roadmap, header, pacing, months, week: wk } = view;
  const monthIndex = selMonth ?? wk.month_index;
  const month = months.find((m) => m.month_index === monthIndex) ?? months[0];
  const pace = PACE_STYLE[pacing.status];
  // Open a linked SOP: the host's handler, else whichever SOP drawer is mounted.
  const openResource = (id: string) => (onOpenResource ? onOpenResource(id) : requestOpenSop(id));
  const resources = Array.from(new Map(wk.tasks.filter((t) => t.resource).map((t) => [t.resource!.resource_id, t.resource!])).values());
  const editLive = canEdit && real;

  // ----- coach saves -----------------------------------------------------------
  // Goal, current revenue and program dates re-scale the plan server-side.
  const saveSettings = (body: Parameters<typeof upsertRoadmap>[1]) => run(() => upsertRoadmap(orgId!, body));
  const saveMonth = (body: Parameters<typeof updateMonth>[2]) => run(() => updateMonth(orgId!, month.month_index, body));
  const saveWeek = (body: Parameters<typeof updateCoachWeek>[2]) => run(() => updateCoachWeek(orgId!, wk.week_start, body));
  const saveGoals = (goals: Array<{ id?: string; text: string; done?: boolean }>) => saveMonth({ intangible_goals: goals });

  const toggleGoal = (goalId: string, done: boolean) =>
    run(() =>
      coach && orgId
        ? updateMonth(orgId, month.month_index, { intangible_goals: month.intangible_goals.map((g) => (g.id === goalId ? { ...g, done } : g)) })
        : setGoalDone(month.month_index, goalId, done)
    );
  const completeWeek = () =>
    run(() => (coach && orgId ? updateCoachWeek(orgId, wk.week_start, { completed: !wk.completed }) : updateClientWeek(wk.week_start, { completed: !wk.completed })));
  const goWeek = (i: number) => {
    if (!real || !view.weeks[i] || i === weekIdx) return;
    setSlide(i > weekIdx ? 'next' : 'prev');
    setSelMonth(null);
    setWeek(view.weeks[i].week_start);
  };
  const pickMonth = (i: number) => {
    setSelMonth(i);
    setTab('month');
    const f = view.weeks.find((w) => w.month_index === i);
    if (real && f && f.month_index !== wk.month_index) {
      setSlide(i > wk.month_index ? 'next' : 'prev');
      setWeek(f.week_start);
    }
  };

  // Same chain for every funnel. Bars build through the month toward the month's goal and
  // start over next month; this week's numbers sit underneath. Targets all follow the month goal.
  const mtd = wk.month_to_date;
  const metric = (label: string, key: TargetKey | 'posts' | 'stories' | 'views', kind: 'count' | 'money' | 'content' = 'count') => ({
    label,
    key,
    money: kind === 'money',
    actual: wk.actuals[key] ?? 0,
    target: wk.targets[key],
    mtdActual: (mtd ? mtd.actuals[key] : wk.actuals[key]) ?? 0,
    mtdTarget: mtd ? mtd.month_targets[key] : wk.targets[key],
    count: kind === 'count',
  });
  const metrics = [
    metric('Leads', 'leads'),
    metric('Calls booked', 'calls_booked'),
    metric('Showed', 'calls_taken'),
    metric('Qualified', 'qualified'),
    metric('New clients', 'closes'),
    metric('Cash collected', 'revenue_cents', 'money'),
  ];
  // Content model: posts, stories and views (post + story views) this month's new-client
  // target needs, against Instagram actuals. Only content the org has data for is shown.
  const cm = header.content_model;
  const has = cm?.available ?? { posts: false, stories: false };
  // Views count story views only when the views target does (no story views per client
  // measured yet means a posts-only target, compared with posts-only actuals).
  const viewsWithStories = has.stories && (cm?.views_basis ?? 'posts_and_stories') === 'posts_and_stories';
  const viewsLabel =
    has.posts && has.stories ? (viewsWithStories ? 'Views (posts + stories)' : 'Views (posts only)') : 'Views';
  const contentMetrics = [
    ...(has.posts ? [metric('Posts', 'posts', 'content')] : []),
    ...(has.stories ? [metric('Stories', 'stories', 'content')] : []),
    ...(has.posts || has.stories ? [metric(viewsLabel, 'views', 'content')] : []),
  ];
  const monthWeeks = view.weeks.filter((w) => w.month_index === wk.month_index);
  const weekMonth = months.find((m) => m.month_index === wk.month_index);
  const weekMonthLabel = weekMonth ? monthLabel(weekMonth) : `Month ${wk.month_index}`;
  const weekIn = slide ? `roadmap-week-in-${slide}` : '';
  const weekDrafts = wk.tasks.filter((t) => t.pending_approval).length;
  /** A different week was picked and is still loading: dim the panel so the click registers at once. */
  const switching = real && week != null && week !== wk.week_start;

  const taskRow = (t: RoadmapTask) => {
    const mine = t.source === 'client' && !coach;
    const draft = Boolean(t.pending_approval);
    return (
      <li
        key={t.id}
        className={`group flex items-start gap-2 rounded-md border px-2.5 py-1.5 ${
          draft ? 'border-dashed border-amber-400/60 bg-amber-50/60 dark:bg-amber-950/20' : 'border-gray-200 dark:border-white/10'
        }`}
      >
        <button
          type="button"
          onClick={() => run(() => setTaskDone(t.id, !t.completed, orgId))}
          disabled={busy}
          aria-pressed={t.completed}
          aria-label={t.completed ? `Mark "${t.title}" not done` : `Mark "${t.title}" done`}
          className={`mt-0.5 w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 text-[10px] ${
            t.completed ? 'bg-primary-600 border-primary-600 text-white' : 'border-gray-300 dark:border-white/30'
          }`}
        >
          {t.completed ? '✓' : null}
        </button>
        <div className="min-w-0 flex-1">
          <p className={`text-sm ${t.completed ? 'text-gray-500 line-through' : 'text-gray-900 dark:text-gray-100'}`}>
            <Inline value={t.title} editable={editLive || mine} maxLength={200} onSave={(v) => v && run(() => updateTask(t.id, { title: v }, orgId))} />
            {t.source === 'client' ? <span className="ml-1.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">{coach ? 'Client' : 'Yours'}</span> : null}
            {t.source === 'call' && coach ? (
              <span className="ml-1.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">{draft ? 'Draft from call · hidden from client' : 'From call'}</span>
            ) : null}
          </p>
          {t.description ? <p className="text-xs text-gray-500 dark:text-gray-400">{t.description}</p> : null}
          {t.resource ? (
            <button type="button" onClick={() => openResource(t.resource!.resource_id)} className="text-xs font-medium text-primary-700 dark:text-primary-300 hover:underline">
              {t.resource.title}
            </button>
          ) : null}
        </div>
        {t.due_date ? <span className="flex-shrink-0 text-[11px] text-gray-500">Due {weekdayShort(t.due_date)}</span> : null}
        {draft && coach && orgId ? (
          <button
            type="button"
            onClick={() => run(() => approveTask(orgId, t.id))}
            disabled={busy}
            className="flex-shrink-0 rounded border border-emerald-400/60 bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200 disabled:opacity-50"
            aria-label={`Approve "${t.title}" so the client sees it`}
          >
            Approve
          </button>
        ) : null}
        {t.source === 'client' || coach ? (
          <button type="button" onClick={() => setPendingDelete({ kind: 'task', id: t.id, label: t.title })} disabled={busy} className="text-gray-400 hover:text-red-500 text-xs opacity-0 group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100" aria-label={`Delete "${t.title}"`}>
            ✕
          </button>
        ) : null}
      </li>
    );
  };

  const TABS: Array<{ id: WeekTab; label: string }> = [
    { id: 'week', label: 'This week' },
    { id: 'month', label: `${monthLabel(month)} goals` },
    { id: 'notes', label: 'Notes' },
  ];

  return (
    <div className="space-y-3">
      {toolbar}
      {error ? <p className="text-sm text-red-600 dark:text-red-300">{error}</p> : null}
      {!real && !coach ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary-400/30 bg-primary-500/10 px-3 py-2">
          <p className="text-sm text-primary-900 dark:text-primary-100">Your coach is building your roadmap. Goals and weekly tasks appear here once it&apos;s published.</p>
          {onBookCall ? (
            <button type="button" onClick={onBookCall} className="glass-button px-3 py-1 rounded-md text-xs font-semibold text-white">
              Book a call
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Goal · current · required · pacing — one strip */}
      <section className={`${card} p-3 grid gap-3 grid-cols-2 md:grid-cols-[1fr_1fr_1fr_1.4fr] items-center`}>
        <div className="min-w-0">
          <p className="text-[11px] text-gray-500 dark:text-gray-400" title={editLive ? 'Applies to this month and every later one. Past months keep their goal.' : undefined}>
            Monthly goal · through{' '}
            <Inline
              type="date"
              value={roadmap.end_date}
              display={shortDate(roadmap.end_date)}
              editable={editLive}
              onSave={(v) => v && saveSettings({ end_date: v })}
            />
          </p>
          <p className="text-lg font-bold text-gray-900 dark:text-gray-100 truncate">
            <Inline
              value={dollarsInput(header.target_monthly_revenue_cents)}
              display={header.target_monthly_revenue_cents ? `${money(header.target_monthly_revenue_cents)}/mo` : editLive ? '' : '—'}
              editable={editLive}
              inputMode="numeric"
              placeholder="Set goal"
              onSave={(v) => saveSettings({ target_monthly_revenue_cents: toCents(v) })}
            />
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-[11px] text-gray-500 dark:text-gray-400">Current · last 30d</p>
          <p className="text-lg font-bold text-gray-900 dark:text-gray-100 truncate">{real ? `${money(header.current_monthly_revenue_cents)}/mo` : '—'}</p>
        </div>
        <div className="min-w-0">
          <p className="text-[11px] text-gray-500 dark:text-gray-400">Required / mo</p>
          <p className="text-lg font-bold text-gray-900 dark:text-gray-100 truncate">
            {header.required_inputs.new_clients != null ? `${num(header.required_inputs.new_clients)} clients` : '—'}
          </p>
          {header.required_inputs.leads != null || header.required_inputs.calls_booked != null ? (
            <p className="text-[11px] text-gray-500 truncate">
              {[
                header.required_inputs.leads != null ? `${num(header.required_inputs.leads)} leads` : null,
                header.required_inputs.calls_booked != null ? `${num(header.required_inputs.calls_booked)} booked` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          ) : null}
          {header.required_inputs.posts != null || header.required_inputs.stories != null || header.required_inputs.views != null ? (
            <p className="text-[11px] text-gray-500 truncate" title="Posts, stories and views (post + story) to bring in the organic share of those clients">
              {[
                header.required_inputs.posts != null ? `~${num(header.required_inputs.posts, 0)} posts` : null,
                header.required_inputs.stories != null ? `~${num(header.required_inputs.stories, 0)} stories` : null,
                header.required_inputs.views != null ? `~${compactCount(header.required_inputs.views)} views` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          ) : null}
        </div>
        <div className={`col-span-2 md:col-span-1 rounded-lg border px-3 py-2 ${pace.box}`} aria-live="polite">
          <p className={`flex items-center gap-1.5 text-sm font-bold ${pace.text}`}>
            <span className={`w-2 h-2 rounded-full ${pace.dot}`} />
            {PACE_LABEL[pacing.status]}
          </p>
          <p className={`text-xs ${pace.text} opacity-80 line-clamp-2`}>{pacing.reason}</p>
        </div>
      </section>

      {/* Timeline: node 0 is the start, node N the end of month N. Each month's goal sits at
          its end node; once the month is over, the cash collected shows under it. */}
      <section className={`${card} px-3 pt-3 pb-2`} aria-label="Roadmap timeline">
        <div className="overflow-x-auto">
          <ol className="flex min-w-max sm:min-w-0">
            <li className="flex-shrink-0 w-14">
              <span className="block px-1 pb-1 text-xs font-semibold text-gray-900 dark:text-gray-100">Start</span>
              <span className="block px-1 pb-1 text-[10px] text-gray-500 -mt-1">{shortDate(roadmap.start_date)}</span>
              <div className="flex items-center h-7">
                <button
                  type="button"
                  onClick={() => pickMonth(1)}
                  aria-label="Month 0, program start"
                  className={`relative z-10 w-6 h-6 hover:scale-110 transition-transform flex-shrink-0 rounded-full border-2 flex items-center justify-center text-[10px] font-bold ${
                    real && view.today >= roadmap.start_date ? 'bg-emerald-500 border-emerald-500 text-white' : 'bg-white dark:bg-gray-900 border-gray-300 dark:border-white/20 text-gray-500'
                  }`}
                >
                  0
                </button>
              </div>
              <span className="block px-1 pt-0.5 text-[10px] text-gray-500" title="Monthly revenue when the program started">
                {real && roadmap.baseline_monthly_revenue_cents ? `${money(roadmap.baseline_monthly_revenue_cents, { compact: true })}/mo` : ''}
              </span>
            </li>
            {months.map((m, mi) => {
              const sel = m.month_index === monthIndex;
              const last = mi === months.length - 1;
              const mWeeks = view.weeks.map((w, i) => ({ w, i })).filter(({ w }) => w.month_index === m.month_index);
              const span = Math.max(1, isoDays(m.start, m.end) + 1);
              const fill = m.state === 'completed' ? 100 : m.state === 'current' ? Math.min(100, Math.max(0, ((isoDays(m.start, view.today) + 1) / span) * 100)) : 0;
              const goalsDone = m.intangible_goals.filter((g) => g.done).length;
              const collected = m.state === 'completed' ? m.cash_collected_cents : null;
              const goalCents = monthPeriodGoal(m);
              const hit = collected != null && goalCents > 0 && collected >= goalCents;
              const node =
                m.state === 'completed'
                  ? 'bg-emerald-500 border-emerald-500 text-white'
                  : m.state === 'current'
                    ? 'bg-white dark:bg-gray-900 border-primary-500 text-primary-700 dark:text-primary-300'
                    : last
                      ? 'bg-amber-400/20 border-amber-400 text-amber-800 dark:text-amber-200'
                      : 'bg-white dark:bg-gray-900 border-gray-300 dark:border-white/20 text-gray-500';
              return (
                <li key={m.month_index} className="flex-1 min-w-[8.5rem]">
                  <div className={`rounded-md px-1 pb-1 ${sel ? 'bg-primary-500/10' : ''}`}>
                    <span className={`block text-xs font-semibold truncate ${sel ? 'text-primary-800 dark:text-primary-200' : 'text-gray-900 dark:text-gray-100'}`}>
                      {/* Coach: click the title to rename the month; clear it to go back to "Month N". */}
                      <Inline
                        value={m.phase_name}
                        display={m.phase_name || monthLabel(m)}
                        editable={editLive}
                        maxLength={120}
                        placeholder={monthLabel(m)}
                        className="max-w-full truncate"
                        onSave={(v) => run(() => updateMonth(orgId!, m.month_index, { phase_name: v }))}
                      />
                    </span>
                    <span className="block text-[10px] text-gray-500">{shortDate(m.start)} – {shortDate(m.end)}</span>
                  </div>
                  <div className="flex items-center h-7">
                    <div className="relative flex-1 h-7 flex items-center">
                      <div className="absolute inset-x-0 h-1 bg-gray-200 dark:bg-white/10" />
                      <div className={`absolute left-0 h-1 ${m.state === 'completed' ? 'bg-emerald-500' : 'bg-primary-500'}`} style={{ width: `${fill}%` }} />
                      {m.state === 'current' && real ? (
                        <span className="absolute -top-1 text-[9px] font-semibold text-primary-700 dark:text-primary-300 -translate-x-1/2" style={{ left: `${fill}%` }}>
                          Today
                        </span>
                      ) : null}
                      {mWeeks.map(({ w, i }) => {
                        const viewing = real && w.week_start === wk.week_start;
                        const past = w.week_end < view.today;
                        const tick = w.completed
                          ? 'bg-primary-500 border-primary-500'
                          : w.week_start === view.current_week_start
                            ? 'bg-white dark:bg-gray-900 border-primary-500'
                            : past
                              ? 'bg-gray-300 dark:bg-white/25 border-transparent'
                              : 'bg-white dark:bg-gray-900 border-gray-300 dark:border-white/20';
                        return (
                          <button
                            key={w.week_start}
                            type="button"
                            onClick={() => goWeek(i)}
                            disabled={!real}
                            title={`Week ${w.week_in_month} · ${shortDate(w.week_start)}${w.tasks_total ? ` · ${w.tasks_done}/${w.tasks_total} tasks` : ''}${w.drafts ? ` · ${w.drafts} call drafts to approve` : ''}`}
                            aria-label={`Open week ${w.week_in_month} of ${monthLabel(m)}, starting ${shortDate(w.week_start)}`}
                            aria-current={viewing ? 'step' : undefined}
                            className={`absolute -translate-x-1/2 rounded-full border-2 transition-all duration-300 ${tick} ${viewing ? 'w-3.5 h-3.5 ring-2 ring-primary-500/40' : `w-2.5 h-2.5 hover:scale-125 ${w.drafts ? 'ring-2 ring-amber-400' : ''}`}`}
                            style={{ left: `${((mWeeks.findIndex((x) => x.i === i) + 1) / (mWeeks.length + 1)) * 100}%` }}
                          />
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={() => pickMonth(m.month_index)}
                      aria-label={`Open ${monthLabel(m)}${m.state === 'completed' ? ', completed' : m.state === 'current' ? ', in progress' : ''}`}
                      aria-pressed={sel}
                      className={`relative z-10 w-6 h-6 hover:scale-110 transition-transform flex-shrink-0 rounded-full border-2 flex items-center justify-center text-[10px] font-bold ${node} ${sel ? 'ring-4 ring-primary-500/20' : ''}`}
                    >
                      {monthMark(m)}
                    </button>
                  </div>
                  <div className="px-1 pt-0.5 text-right">
                    <span className="block text-[11px] font-semibold text-primary-700 dark:text-primary-300" title={m.kind && m.kind !== 'full' ? `${monthLabel(m)}: ${money(m.revenue_goal_cents, { compact: true })}/mo goal for ${isoDays(m.start, m.end) + 1} days` : `${monthLabel(m)} goal`}>
                      {goalCents ? `${money(goalCents, { compact: true })} goal` : '—'}
                    </span>
                    {collected != null ? (
                      <span
                        className={`block text-[10px] font-semibold ${hit ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}
                        title={`Cash collected in ${monthLabel(m)}`}
                      >
                        {money(collected, { compact: true })} collected
                      </span>
                    ) : null}
                    {m.intangible_goals.length ? (
                      <span className="block text-[10px] text-gray-500">
                        {goalsDone}/{m.intangible_goals.length} goals
                      </span>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      <div className="grid gap-3 lg:grid-cols-[1fr_17rem]">
        {/* Week / month / notes */}
        <section className={`${card} p-3 sm:p-4 min-w-0 transition-opacity duration-200 ${switching ? 'opacity-60' : ''}`} aria-busy={switching}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <button type="button" onClick={() => goWeek(weekIdx - 1)} disabled={!real || weekIdx <= 0} className="w-7 h-7 rounded-md text-gray-500 hover:bg-primary-500/10 hover:text-primary-700 dark:hover:text-primary-300 disabled:opacity-30 disabled:hover:bg-transparent" aria-label="Previous week">‹</button>
              <div key={`title-${wk.week_start}`} className={`min-w-0 ${weekIn}`} aria-live="polite">
                <h3 className="text-base font-bold text-gray-900 dark:text-gray-100 whitespace-nowrap">
                  {month.month_index === wk.month_index && month.phase_name ? `${month.phase_name} · ` : `${weekMonthLabel} · `}Week {wk.week_in_month}
                  <span className="font-normal text-gray-400"> of {monthWeeks.length}</span>
                </h3>
                <span className="block text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">{shortDate(wk.week_start)} – {shortDate(wk.week_end)}</span>
              </div>
              <button type="button" onClick={() => goWeek(weekIdx + 1)} disabled={!real || weekIdx >= view.weeks.length - 1} className="w-7 h-7 rounded-md text-gray-500 hover:bg-primary-500/10 hover:text-primary-700 dark:hover:text-primary-300 disabled:opacity-30 disabled:hover:bg-transparent" aria-label="Next week">›</button>
              <div className="ml-1 hidden sm:flex items-center gap-1" aria-hidden>
                {monthWeeks.map((w) => {
                  const on = w.week_start === wk.week_start;
                  const done = w.week_end < view.today || w.completed;
                  return (
                    <span
                      key={w.week_start}
                      className={`h-1.5 rounded-full transition-all duration-300 ${on ? 'w-5 bg-primary-500' : done ? 'w-1.5 bg-primary-300 dark:bg-primary-400/50' : 'w-1.5 bg-gray-300 dark:bg-white/20'}`}
                    />
                  );
                })}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-500 tabular-nums">
                {wk.progress.tasks_done}/{wk.progress.tasks_total} tasks
              </span>
              {coach && orgId && weekDrafts > 0 ? (
                <button
                  type="button"
                  onClick={() => run(() => approveWeekDrafts(orgId, wk.week_start))}
                  disabled={busy}
                  className="rounded-md border border-amber-400/60 bg-amber-500/15 px-2 py-1 text-xs font-semibold text-amber-900 dark:text-amber-100 disabled:opacity-50"
                  title="Show every draft from this week's calls to the client"
                >
                  Approve {weekDrafts} call {weekDrafts === 1 ? 'draft' : 'drafts'}
                </button>
              ) : null}
              <button
                type="button"
                onClick={completeWeek}
                disabled={busy || !real}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold disabled:opacity-50 ${wk.completed ? 'border border-emerald-400/50 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200' : 'glass-button text-white'}`}
              >
                {wk.completed ? '✓ Week done' : 'Mark week done'}
              </button>
            </div>
          </div>

          <div role="tablist" className="flex gap-1 mt-2 border-b border-gray-200 dark:border-white/10">
            {TABS.map((t) => (
              <button key={t.id} role="tab" type="button" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap border-b-2 -mb-px ${tab === t.id ? 'border-primary-500 text-gray-900 dark:text-gray-100' : 'border-transparent text-gray-500 dark:text-gray-400'}`}>
                {t.label}
              </button>
            ))}
          </div>

          {/* Week-specific content slides in; the month-to-date bars stay mounted and grow. */}
          <div key={tab} className="pt-3" role="tabpanel">
            {tab === 'week' ? (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-3 min-w-0">
                  <div key={`focus-${wk.week_start}`} className={weekIn}>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Focus</p>
                    <p className="text-sm text-gray-700 dark:text-gray-200 whitespace-pre-wrap">
                      <Inline
                        value={wk.focus}
                        display={wk.focus || (editLive ? '' : month.focus || 'Your coach will set this week’s focus.')}
                        editable={editLive}
                        multiline
                        maxLength={4000}
                        placeholder={month.focus ? `Month focus: ${month.focus}` : 'Add this week’s focus'}
                        onSave={(v) => saveWeek({ focus: v })}
                      />
                    </p>
                  </div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{weekMonthLabel} so far</p>
                  <ul className="space-y-2 -mt-1">
                    {[...metrics, ...contentMetrics].map((m, i) => {
                      const fmt = (v: number) => (m.money ? money(v) : m.key === 'views' ? compactCount(v) : num(v, 0));
                      return (
                        <li key={m.label}>
                          {i === metrics.length ? (
                            <p className="pt-1 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 border-t border-gray-200 dark:border-white/10">
                              Content needed
                              {cm ? (
                                <span className="ml-1 normal-case tracking-normal font-normal text-gray-400">
                                  · {CONTENT_SOURCE_LABEL[worstSource(cm.sources)]}
                                </span>
                              ) : null}
                            </p>
                          ) : null}
                          <div className="flex justify-between gap-2 text-xs">
                            <span className="text-gray-600 dark:text-gray-300">{m.label}</span>
                            <span className="font-semibold text-gray-900 dark:text-gray-100 tabular-nums">
                              {fmt(m.mtdActual)}
                              <span className="text-gray-400 font-normal">
                                {' / '}
                                {m.mtdTarget == null ? '—' : fmt(m.mtdTarget)}
                              </span>
                            </span>
                          </div>
                          {/* Keyed by month: the bars carry across weeks and start over each month. */}
                          <Bar key={`${wk.month_index}`} value={pct(m.mtdActual, m.mtdTarget)} />
                          <div className="flex justify-end text-[10px] text-gray-400 tabular-nums mt-0.5">
                            <span>
                              This week {fmt(m.actual)}
                              {' / '}
                              {m.target == null ? '—' : m.count ? num(m.target) : fmt(m.target)}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  {editLive ? <p className="text-[10px] text-gray-400">Targets are worked out from the monthly goal and the funnel rates, and update when either changes.</p> : null}
                  {wk.pro_tip || editLive ? (
                    <div key={`tip-${wk.week_start}`} className={`${weekIn} rounded-md border border-amber-300/50 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-950/20 px-2.5 py-1.5`}>
                      <p className="text-[11px] font-semibold text-amber-900 dark:text-amber-200">Pro tip</p>
                      <p className="text-sm text-amber-950/80 dark:text-amber-100/80">
                        <Inline value={wk.pro_tip} editable={editLive} maxLength={1000} placeholder="Add a pro tip" onSave={(v) => saveWeek({ pro_tip: v })} />
                      </p>
                    </div>
                  ) : null}
                </div>
                <div key={`tasks-${wk.week_start}`} className={`space-y-2 min-w-0 ${weekIn}`}>
                  <ul className="space-y-1.5">{wk.tasks.length ? wk.tasks.map(taskRow) : <li className="text-sm text-gray-500">No tasks this week.</li>}</ul>
                  {real ? (
                    <form
                      className="flex gap-1.5"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const title = newTask.trim();
                        if (title) void run(async () => { await createTask({ week_start: wk.week_start, title }, orgId); setNewTask(''); });
                      }}
                    >
                      <input value={newTask} onChange={(e) => setNewTask(e.target.value)} maxLength={200} placeholder="+ Add a task" aria-label="New task title" className="flex-1 min-w-0 rounded-md border border-gray-200 dark:border-white/15 bg-white/70 dark:bg-white/5 px-2.5 py-1 text-sm text-gray-900 dark:text-gray-100" />
                      {newTask.trim() ? <button type="submit" disabled={busy} className="glass-button px-2.5 py-1 rounded-md text-xs font-semibold text-white">Add</button> : null}
                    </form>
                  ) : null}
                </div>
              </div>
            ) : null}

            {tab === 'month' ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <p className="text-base font-bold text-gray-900 dark:text-gray-100">
                    <Inline value={month.phase_name} display={month.phase_name || (editLive ? '' : monthLabel(month))} editable={editLive} maxLength={120} placeholder="Name this phase" onSave={(v) => saveMonth({ phase_name: v })} />
                  </p>
                  <p className="text-sm font-semibold text-primary-700 dark:text-primary-300" title={editLive ? 'Set by the monthly goal at the top' : undefined}>
                    {monthPeriodGoal(month) ? `${money(monthPeriodGoal(month))} goal` : '—'}
                    {month.state === 'completed' && month.cash_collected_cents != null ? (
                      <span className="ml-2 font-normal text-gray-500">· {money(month.cash_collected_cents)} collected</span>
                    ) : null}
                  </p>
                  <span className="text-xs text-gray-500">{shortDate(month.start)} – {shortDate(month.end)}</span>
                </div>
                <p className="text-sm text-gray-600 dark:text-gray-300 whitespace-pre-wrap">
                  <Inline value={month.focus} editable={editLive} multiline placeholder="Add the month’s focus" onSave={(v) => saveMonth({ focus: v })} />
                </p>
                <ul className="space-y-1.5">
                  {month.intangible_goals.length === 0 && !editLive ? <li className="text-sm text-gray-500">No goals set for this month yet.</li> : null}
                  {month.intangible_goals.map((g) => (
                    <li key={g.id} className="group flex items-center gap-2 text-sm text-gray-800 dark:text-gray-200">
                      <input type="checkbox" className="w-4 h-4 accent-primary-600 flex-shrink-0" checked={g.done} disabled={busy || !real} onChange={(e) => toggleGoal(g.id, e.target.checked)} aria-label={g.text} />
                      <span className={`flex-1 min-w-0 ${g.done ? 'line-through text-gray-500' : ''}`}>
                        <Inline value={g.text} editable={editLive} maxLength={300} onSave={(v) => saveGoals(v ? month.intangible_goals.map((x) => (x.id === g.id ? { ...x, text: v } : x)) : month.intangible_goals.filter((x) => x.id !== g.id))} />
                      </span>
                      {editLive ? (
                        <button type="button" onClick={() => setPendingDelete({ kind: 'goal', id: g.id, label: g.text })} disabled={busy} className="text-xs text-gray-400 hover:text-red-500 opacity-0 group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100" aria-label={`Remove goal "${g.text}"`}>
                          ✕
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
                {editLive ? (
                  <form
                    className="flex gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const text = newGoal.trim();
                      if (text) void saveGoals([...month.intangible_goals, { text }]).then(() => setNewGoal(''));
                    }}
                  >
                    <input value={newGoal} onChange={(e) => setNewGoal(e.target.value)} maxLength={300} placeholder="+ Add a goal (e.g. Hire a setter)" aria-label="New goal" className="flex-1 min-w-0 rounded-md border border-gray-200 dark:border-white/15 bg-white/70 dark:bg-white/5 px-2.5 py-1 text-sm text-gray-900 dark:text-gray-100" />
                  </form>
                ) : null}
              </div>
            ) : null}

            {tab === 'notes' ? (
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">From your coach</p>
                  <p className="text-sm text-gray-800 dark:text-gray-200 whitespace-pre-wrap">
                    <Inline value={wk.coach_note} display={wk.coach_note || (editLive ? '' : 'No note yet.')} editable={editLive} multiline maxLength={4000} placeholder="Write a note to the client" onSave={(v) => saveWeek({ coach_note: v })} />
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{coach ? 'Client notes' : 'Your notes'}</p>
                  {coach ? (
                    <p className="text-sm text-gray-800 dark:text-gray-200 whitespace-pre-wrap">{wk.client_note || 'No notes yet.'}</p>
                  ) : (
                    <>
                      <textarea value={note} onChange={(e) => setNote(e.target.value)} disabled={!real} maxLength={4000} rows={4} aria-label="Your notes" placeholder="Wins, blockers, questions for your next call…" className="w-full rounded-md border border-gray-200 dark:border-white/15 bg-white/70 dark:bg-white/5 px-2.5 py-1.5 text-sm text-gray-900 dark:text-gray-100" />
                      <button type="button" disabled={busy || !real || note === (wk.client_note || '')} onClick={() => void run(() => updateClientWeek(wk.week_start, { client_note: note }))} className="glass-button mt-1 px-2.5 py-1 rounded-md text-xs font-semibold text-white disabled:opacity-50">
                        Save notes
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </section>

        {/* KPI column */}
        <div className="space-y-3 min-w-0">
          <section className={`${card} p-3`}>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-1.5">Monthly revenue vs goal</p>
            <p className="text-sm font-bold text-gray-900 dark:text-gray-100 tabular-nums">
              {real ? money(header.current_monthly_revenue_cents, { compact: true }) : '—'}
              <span className="font-normal text-gray-400"> / {header.target_monthly_revenue_cents ? money(header.target_monthly_revenue_cents, { compact: true }) : '—'}</span>
            </p>
            <Bar value={pct(header.current_monthly_revenue_cents, header.target_monthly_revenue_cents)} />
            <Sparkline points={view.kpi_trend.map((p) => ({ actual: p.revenue_cents, target: p.revenue_target_cents }))} />
            <div className="mt-2 grid grid-cols-4 gap-1 text-center">
              {RATE_KEYS.map((k) => {
                const v = roadmap.rates[k] ?? (k === 'qualifiedPct' ? 100 : undefined);
                return (
                  <div key={k} className="rounded bg-gray-50 dark:bg-white/[0.04] px-1 py-1">
                    <p className="text-xs font-bold tabular-nums text-gray-900 dark:text-gray-100">
                      <Inline
                        value={roadmap.rates[k] != null ? String(roadmap.rates[k]) : ''}
                        display={v != null ? `${num(v, 0)}%` : '—'}
                        editable={editLive}
                        inputMode="decimal"
                        placeholder="—"
                        onSave={(x) => {
                          const n = Number(x);
                          const next: Partial<Record<AnyRateKey, number>> = { ...roadmap.rates };
                          if (x === '' || !Number.isFinite(n) || n <= 0) delete next[k];
                          else next[k] = Math.min(100, n);
                          return saveSettings({ rates: next });
                        }}
                      />
                    </p>
                    <p className="text-[9px] leading-tight text-gray-500">{RATE_LABELS[k]}</p>
                  </div>
                );
              })}
            </div>
            {cm ? (
              <div className="mt-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500 mb-1">Content model</p>
                <div className="grid grid-cols-4 gap-1 text-center">
                  {CONTENT_RATE_KEYS.filter((k) => cm.sources[k] !== 'no_data').map((k) => {
                    const v = cm.rates[k];
                    const label =
                      k === 'organicPct'
                        ? 'From organic'
                        : k === 'postsPerClient'
                          ? 'Posts / client'
                          : k === 'storiesPerClient'
                            ? 'Stories / client'
                            : 'Views / client';
                    const shown =
                      v == null ? '—' : k === 'organicPct' ? `${num(v, 0)}%` : k === 'viewsPerClient' ? compactCount(v) : num(v, 1);
                    const src = cm.sources[k];
                    return (
                      <div key={k} className="rounded bg-gray-50 dark:bg-white/[0.04] px-1 py-1" title={CONTENT_SOURCE_LABEL[src]}>
                        <p className={`text-xs font-bold tabular-nums ${src === 'starter' ? 'text-gray-500 italic' : 'text-gray-900 dark:text-gray-100'}`}>
                          <Inline
                            value={roadmap.rates[k] != null ? String(roadmap.rates[k]) : ''}
                            display={shown}
                            editable={editLive}
                            inputMode="decimal"
                            placeholder={shown}
                            onSave={(x) => {
                              const n = Number(x);
                              const next: Partial<Record<AnyRateKey, number>> = { ...roadmap.rates };
                              if (x === '' || !Number.isFinite(n) || n <= 0) delete next[k];
                              else next[k] = k === 'organicPct' ? Math.min(100, n) : n;
                              return saveSettings({ rates: next });
                            }}
                          />
                        </p>
                        <p className="text-[9px] leading-tight text-gray-500">{label}</p>
                      </div>
                    );
                  })}
                </div>
                <p className="mt-1 text-[10px] text-gray-400">
                  {!has.posts && !has.stories
                    ? 'No posts or stories synced yet, so no content targets.'
                    : worstSource(cm.sources) === 'none'
                      ? 'Content targets start after this account’s first organic client.'
                      : `Last ${cm.history.window_days} days: ${[
                          has.posts ? `${cm.history.posts} posts` : null,
                          has.stories ? `${cm.history.stories ?? 0} stories` : null,
                          `${compactCount(cm.history.views + (viewsWithStories ? cm.history.story_views ?? 0 : 0))} views`,
                          `${cm.history.organic_clients} organic clients`,
                        ]
                          .filter(Boolean)
                          .join(', ')}.${cm.history.low_sample ? ' Early estimate (under 5 organic clients).' : ''}${
                          cm.history.story_low_sample
                            ? ' Stories: early estimate (under 5 organic clients since story capture began).'
                            : ''
                        }${
                          has.posts && has.stories && !viewsWithStories
                            ? ' Story views join the views target once story views per organic client can be measured.'
                            : ''
                        }`}
                  {editLive ? ' Click a value to set it; clear it to go back.' : ''}
                </p>
              </div>
            ) : null}
            {orgMetrics?.length ? (
              <div className="grid grid-cols-2 gap-1.5 mt-2">
                {orgMetrics.map((m) => (
                  <Tile key={m.label} {...m} />
                ))}
              </div>
            ) : null}
          </section>
          {resources.length ? (
            <section className={`${card} p-3`}>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-1">This week&apos;s resources</p>
              <ul className="space-y-0.5">
                {resources.map((r) => (
                  <li key={r.resource_id}>
                    <button type="button" onClick={() => openResource(r.resource_id)} className="w-full text-left text-sm text-primary-700 dark:text-primary-300 rounded px-1.5 py-1 hover:bg-white/10 truncate">
                      {r.title}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
      <ConfirmDialog
        isOpen={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        variant="danger"
        busy={busy}
        title={lastDelete.kind === 'goal' ? 'Remove this goal?' : 'Delete this task?'}
        description={`\u201c${lastDelete.label}\u201d will be removed from the roadmap.`}
        confirmLabel={lastDelete.kind === 'goal' ? 'Remove goal' : 'Delete task'}
        onConfirm={async () => {
          const target = pendingDelete;
          if (!target || deleteInFlight.current) return;
          deleteInFlight.current = true;
          try {
            if (target.kind === 'task') {
              await run(() => deleteTask(target.id, orgId));
            } else if (month.intangible_goals.some((x) => x.id === target.id)) {
              await saveGoals(month.intangible_goals.filter((x) => x.id !== target.id));
            }
          } finally {
            deleteInFlight.current = false;
            setPendingDelete(null);
          }
        }}
      />
    </div>
  );
}
