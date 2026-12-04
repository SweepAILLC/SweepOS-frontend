'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  PACE_LABEL,
  createTask,
  deleteTask,
  getRoadmap,
  hasRoadmap,
  money,
  num,
  setGoalDone,
  setTaskDone,
  shortDate,
  updateClientWeek,
  updateCoachWeek,
  updateMonth,
  weekdayShort,
  type PaceStatus,
  type RoadmapMonth,
  type RoadmapTask,
  type RoadmapView,
} from '@/lib/clientRoadmap';

type WeekTab = 'week' | 'objectives' | 'tasks' | 'resources' | 'notes';

export interface ClientRoadmapViewProps {
  isActive?: boolean;
  /** Coach viewing/editing an org (owner preview). Omit for the client's own portal. */
  orgId?: string;
  /** Open an SOP in the Learning page. */
  onOpenResource?: (resourceId: string) => void;
  /** Jump to Book a Call. */
  onBookCall?: () => void;
  /** Bump to force a reload (e.g. after the coach editor saves). */
  reloadKey?: number;
}

const card = 'glass-card rounded-xl border border-gray-200 dark:border-white/10';
const heading = 'text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 digitized-text';

const PACE_STYLE: Record<PaceStatus, { box: string; dot: string; text: string }> = {
  ahead: { box: 'bg-emerald-500/15 border-emerald-400/40', dot: 'bg-emerald-500', text: 'text-emerald-900 dark:text-emerald-100' },
  on_track: { box: 'bg-blue-500/15 border-blue-400/40', dot: 'bg-blue-500', text: 'text-blue-900 dark:text-blue-100' },
  behind: { box: 'bg-amber-500/15 border-amber-400/50', dot: 'bg-amber-500', text: 'text-amber-950 dark:text-amber-100' },
  not_started: { box: 'bg-gray-500/10 border-gray-400/30', dot: 'bg-gray-400', text: 'text-gray-800 dark:text-gray-200' },
};

function pct(a: number, b: number | null | undefined): number {
  if (!b || b <= 0) return 0;
  return Math.max(0, Math.min(100, (a / b) * 100));
}

function ProgressRing({ value }: { value: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative w-16 h-16 flex-shrink-0" role="img" aria-label={`${Math.round(value)}% of tasks done`}>
      <svg viewBox="0 0 64 64" className="w-16 h-16 -rotate-90">
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" className="stroke-gray-200 dark:stroke-white/10" />
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" strokeLinecap="round" className="stroke-emerald-500 transition-[stroke-dashoffset] duration-500" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-sm font-bold text-gray-900 dark:text-gray-100">{Math.round(value)}%</span>
    </div>
  );
}

function Bar({ value, done }: { value: number; done: boolean }) {
  return (
    <div className="h-1.5 w-full rounded-full bg-gray-200 dark:bg-white/10 overflow-hidden">
      <div className={`h-full ${done ? 'bg-emerald-500' : 'bg-violet-500'} rounded-full transition-[width] duration-500`} style={{ width: `${value}%` }} />
    </div>
  );
}

function Sparkline({ points }: { points: Array<{ actual: number; target: number }> }) {
  if (points.length < 2) return null;
  const w = 240;
  const h = 56;
  const max = Math.max(1, ...points.map((p) => Math.max(p.actual, p.target)));
  const x = (i: number) => (i / (points.length - 1)) * (w - 8) + 4;
  const y = (v: number) => h - 4 - (v / max) * (h - 8);
  const line = (key: 'actual' | 'target') => points.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p[key])}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-14" role="img" aria-label="Weekly revenue vs target">
      <path d={line('target')} fill="none" strokeWidth="1.5" strokeDasharray="4 4" className="stroke-gray-400 dark:stroke-gray-500" />
      <path d={line('actual')} fill="none" strokeWidth="2" className="stroke-violet-500" />
    </svg>
  );
}

function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-gray-500 dark:text-gray-400">{label}</p>
      <p className="text-xl font-bold text-gray-900 dark:text-gray-100 truncate">{value}</p>
      {sub ? <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{sub}</p> : null}
    </div>
  );
}

function MonthStepper({ months, selected, onSelect }: { months: RoadmapMonth[]; selected: number; onSelect: (i: number) => void }) {
  return (
    <section className={`${card} p-4 sm:p-5`}>
      <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4">Your {months.length}-Month Roadmap</h3>
      <ol className="flex gap-2 overflow-x-auto pb-1">
        {months.map((m) => {
          const dot =
            m.state === 'completed'
              ? 'bg-emerald-500 border-emerald-500 text-white'
              : m.state === 'current'
              ? 'bg-violet-500 border-violet-500 text-white'
              : 'border-gray-300 dark:border-white/25 text-gray-500 dark:text-gray-400';
          return (
            <li key={m.month_index} className="flex-1 min-w-[9.5rem]">
              <button
                type="button"
                onClick={() => onSelect(m.month_index)}
                aria-pressed={m.month_index === selected}
                className={`w-full rounded-lg px-3 py-3 text-center border transition-colors ${
                  m.month_index === selected ? 'border-violet-400/60 bg-violet-500/10' : 'border-transparent hover:bg-white/10'
                }`}
              >
                <span className={`mx-auto mb-2 w-7 h-7 rounded-full border-2 flex items-center justify-center text-xs font-bold ${dot}`}>
                  {m.state === 'completed' ? '✓' : m.month_index}
                </span>
                <span className="block text-sm font-semibold text-gray-900 dark:text-gray-100">Month {m.month_index}</span>
                <span className="block text-sm text-gray-700 dark:text-gray-200 truncate">{m.phase_name || '—'}</span>
                <span className="block text-xs text-violet-700 dark:text-violet-300 mt-1">{money(m.revenue_goal_cents, { compact: true })}/mo</span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export default function ClientRoadmapView({ isActive = true, orgId, onOpenResource, onBookCall, reloadKey = 0 }: ClientRoadmapViewProps) {
  const coach = Boolean(orgId);
  const [data, setData] = useState<RoadmapView | null>(null);
  const [empty, setEmpty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [week, setWeek] = useState<string | null>(null);
  const [tab, setTab] = useState<WeekTab>('week');
  const [busy, setBusy] = useState(false);
  const [newTask, setNewTask] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(
    async (wk: string | null) => {
      try {
        const r = await getRoadmap({ orgId, week: wk });
        if (hasRoadmap(r)) {
          setData(r);
          setEmpty(false);
          setNote(r.week.client_note || '');
        } else {
          setData(null);
          setEmpty(true);
        }
        setError(null);
      } catch {
        setError('Could not load the roadmap. Try again in a moment.');
      }
    },
    [orgId]
  );

  useEffect(() => {
    if (isActive) void load(week);
  }, [isActive, load, week, reloadKey]);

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

  const weekIdx = useMemo(() => (data ? data.weeks.findIndex((w) => w.week_start === data.week.week_start) : -1), [data]);

  if (error && !data) return <div className={`${card} p-6 text-sm text-red-600 dark:text-red-300`}>{error}</div>;
  if (empty) {
    return (
      <div className={`${card} p-8 text-center`}>
        <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">Your coach is building your roadmap</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-2 max-w-md mx-auto">
          {coach ? 'No roadmap yet. Create one in the Roadmap editor.' : 'Your plan appears here once your coach publishes it.'}
        </p>
        {!coach && onBookCall ? (
          <button type="button" onClick={onBookCall} className="glass-button mt-4 px-4 py-2 rounded-lg text-sm font-semibold text-white">
            Book a call
          </button>
        ) : null}
      </div>
    );
  }
  if (!data) return <div className={`${card} p-6 text-sm text-gray-500`}>Loading roadmap…</div>;

  const { roadmap, header, pacing, months, week: wk } = data;
  const month = months.find((m) => m.month_index === wk.month_index) ?? months[0];
  const pace = PACE_STYLE[pacing.status];
  const opps = roadmap.funnel_mode === 'paid_vsl' ? 'Leads' : 'Qualified opportunities';
  const resources = Array.from(new Map(wk.tasks.filter((t) => t.resource).map((t) => [t.resource!.resource_id, t.resource!])).values());

  const toggleGoal = (goalId: string, done: boolean) =>
    run(() =>
      coach && orgId
        ? updateMonth(orgId, month.month_index, { intangible_goals: month.intangible_goals.map((g) => (g.id === goalId ? { ...g, done } : g)) })
        : setGoalDone(month.month_index, goalId, done)
    );
  const completeWeek = () =>
    run(() => (coach && orgId ? updateCoachWeek(orgId, wk.week_start, { completed: !wk.completed }) : updateClientWeek(wk.week_start, { completed: !wk.completed })));
  const goWeek = (i: number) => data.weeks[i] && setWeek(data.weeks[i].week_start);

  const metrics = [
    { label: opps, actual: wk.actuals.qualified_opportunities, target: wk.targets.qualified_opportunities, fmt: null as null | ((v: number) => string) },
    { label: 'Calls booked', actual: wk.actuals.calls_booked, target: wk.targets.calls_booked, fmt: null },
    { label: 'Calls taken', actual: wk.actuals.calls_taken, target: wk.targets.calls_taken, fmt: null },
    { label: 'New clients', actual: wk.actuals.closes, target: wk.targets.closes, fmt: null },
    { label: 'Cash collected', actual: wk.actuals.revenue_cents, target: wk.targets.revenue_cents, fmt: (v: number) => money(v) },
  ];

  const taskRow = (t: RoadmapTask) => (
    <li key={t.id} className="flex items-start gap-3 rounded-lg border border-gray-200 dark:border-white/10 px-3 py-2.5">
      <button
        type="button"
        onClick={() => run(() => setTaskDone(t.id, !t.completed, orgId))}
        disabled={busy}
        aria-pressed={t.completed}
        aria-label={t.completed ? `Mark "${t.title}" not done` : `Mark "${t.title}" done`}
        className={`mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center flex-shrink-0 ${
          t.completed ? 'bg-violet-500 border-violet-500 text-white' : 'border-gray-300 dark:border-white/30'
        }`}
      >
        {t.completed ? '✓' : null}
      </button>
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-medium ${t.completed ? 'text-gray-500 line-through' : 'text-gray-900 dark:text-gray-100'}`}>
          {t.title}
          {t.source === 'client' ? <span className="ml-2 text-[10px] font-semibold text-sky-700 dark:text-sky-300">Yours</span> : null}
        </p>
        {t.description ? <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{t.description}</p> : null}
        {t.resource ? (
          <button type="button" onClick={() => onOpenResource?.(t.resource!.resource_id)} className="mt-1 text-xs font-medium text-violet-700 dark:text-violet-300 hover:underline">
            {t.resource.title}
          </button>
        ) : null}
      </div>
      {t.due_date ? <span className="flex-shrink-0 rounded-full border border-gray-200 dark:border-white/15 px-2 py-0.5 text-xs text-gray-600 dark:text-gray-300">Due {weekdayShort(t.due_date)}</span> : null}
      {t.source === 'client' || coach ? (
        <button type="button" onClick={() => run(() => deleteTask(t.id, orgId))} disabled={busy} className="text-gray-400 hover:text-red-500 text-xs" aria-label={`Delete "${t.title}"`}>
          ✕
        </button>
      ) : null}
    </li>
  );

  const TABS: Array<{ id: WeekTab; label: string }> = [
    { id: 'week', label: 'This Week' },
    { id: 'objectives', label: 'Objectives' },
    { id: 'tasks', label: `Tasks (${wk.tasks.length})` },
    { id: 'resources', label: `Resources (${resources.length})` },
    { id: 'notes', label: 'Notes' },
  ];

  return (
    <div className="space-y-5">
      {error ? <p className="text-sm text-red-600 dark:text-red-300">{error}</p> : null}
      <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
        <section className={`${card} p-4 sm:p-5 grid gap-4 sm:grid-cols-3`}>
          <Stat label="Revenue goal" value={`${money(header.target_monthly_revenue_cents)}/mo`} sub={`by ${shortDate(roadmap.end_date)}`} />
          <Stat label="Current revenue" value={`${money(header.current_monthly_revenue_cents)}/mo`} sub="Last 30 days" />
          <Stat
            label="Required inputs"
            value={`${num(header.required_inputs.new_clients)} new clients/mo`}
            sub={header.required_inputs.qualified_opportunities != null ? `${num(header.required_inputs.qualified_opportunities)} ${opps.toLowerCase()}` : 'Set funnel rates to see inputs'}
          />
        </section>
        <section className={`rounded-xl border p-4 sm:p-5 ${pace.box}`} aria-live="polite">
          <div className="flex items-center gap-2">
            <span className={`w-2.5 h-2.5 rounded-full ${pace.dot}`} />
            <h3 className={`text-lg font-bold ${pace.text}`}>{PACE_LABEL[pacing.status]}</h3>
          </div>
          <p className={`text-sm mt-1 ${pace.text}`}>{pacing.reason}</p>
        </section>
      </div>

      <MonthStepper months={months} selected={wk.month_index} onSelect={(i) => { const f = data.weeks.find((w) => w.month_index === i); if (f) setWeek(f.week_start); }} />

      <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
        <section className={`${card} p-4 sm:p-5 min-w-0`}>
          <div className="flex flex-wrap items-start gap-4 justify-between">
            <div>
              <span className="inline-flex rounded-full border border-violet-400/40 bg-violet-500/15 px-2.5 py-0.5 text-xs font-semibold text-violet-800 dark:text-violet-200">
                Month {month.month_index} · {month.phase_name || 'Plan'}
              </span>
              <div className="flex items-center gap-2 mt-2">
                <button type="button" onClick={() => goWeek(weekIdx - 1)} disabled={weekIdx <= 0} className="px-1 text-gray-500 disabled:opacity-30" aria-label="Previous week">‹</button>
                <h3 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Week {wk.week_in_month}</h3>
                <button type="button" onClick={() => goWeek(weekIdx + 1)} disabled={weekIdx >= data.weeks.length - 1} className="px-1 text-gray-500 disabled:opacity-30" aria-label="Next week">›</button>
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400">{shortDate(wk.week_start)} – {shortDate(wk.week_end)}</p>
            </div>
            <div className="flex items-center gap-4">
              <ProgressRing value={pct(wk.progress.tasks_done, wk.progress.tasks_total)} />
              <div>
                <p className="text-xs text-gray-500 dark:text-gray-400">Week goal</p>
                <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                  {wk.targets.qualified_opportunities != null ? `${num(wk.targets.qualified_opportunities, 0)} ${opps.toLowerCase()}` : `${money(wk.targets.revenue_cents)} collected`}
                </p>
                {wk.targets.per_day_opportunities != null ? <p className="text-xs text-gray-500">≈ {num(wk.targets.per_day_opportunities)} per day</p> : null}
              </div>
              <button type="button" onClick={completeWeek} disabled={busy} className={`px-3 py-2 rounded-lg text-sm font-semibold ${wk.completed ? 'border border-emerald-400/50 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200' : 'glass-button text-white'}`}>
                {wk.completed ? '✓ Week complete' : 'Mark as complete'}
              </button>
            </div>
          </div>

          <div role="tablist" className="flex gap-1.5 overflow-x-auto mt-5 border-b border-gray-200 dark:border-white/10">
            {TABS.map((t) => (
              <button key={t.id} role="tab" type="button" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`px-3 py-2 text-sm font-medium whitespace-nowrap border-b-2 -mb-px ${tab === t.id ? 'border-violet-500 text-gray-900 dark:text-gray-100' : 'border-transparent text-gray-500 dark:text-gray-400'}`}>
                {t.label}
              </button>
            ))}
          </div>

          <div className="pt-4" role="tabpanel">
            {tab === 'week' ? (
              <div className="grid gap-5 md:grid-cols-2">
                <div className="space-y-4">
                  <div>
                    <h4 className="text-base font-semibold text-gray-900 dark:text-gray-100">Your weekly focus</h4>
                    <p className="text-sm text-gray-600 dark:text-gray-300 mt-1 whitespace-pre-wrap">{wk.focus || month.focus || 'Your coach will set this week’s focus.'}</p>
                  </div>
                  <ul className="space-y-2.5">
                    {metrics.map((m) => (
                      <li key={m.label}>
                        <div className="flex justify-between gap-2 text-sm">
                          <span className="text-gray-600 dark:text-gray-300">{m.label}</span>
                          <span className="font-semibold text-gray-900 dark:text-gray-100 tabular-nums">
                            {m.fmt ? m.fmt(m.actual) : num(m.actual, 0)}
                            <span className="text-gray-400 font-normal"> / {m.target == null ? '—' : m.fmt ? m.fmt(m.target) : num(m.target)}</span>
                          </span>
                        </div>
                        <Bar value={pct(m.actual, m.target)} done={pct(m.actual, m.target) >= 100} />
                      </li>
                    ))}
                  </ul>
                  {wk.pro_tip ? (
                    <div className="rounded-lg border border-amber-300/50 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-950/20 px-3 py-2.5">
                      <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">Pro tip</p>
                      <p className="text-sm text-amber-950/80 dark:text-amber-100/80">{wk.pro_tip}</p>
                    </div>
                  ) : null}
                </div>
                <ul className="space-y-2">{wk.tasks.length ? wk.tasks.map(taskRow) : <li className="text-sm text-gray-500">No tasks this week.</li>}</ul>
              </div>
            ) : null}

            {tab === 'objectives' ? (
              <div className="space-y-3">
                <p className="text-lg font-bold text-gray-900 dark:text-gray-100">{money(month.revenue_goal_cents)} / month</p>
                <p className="text-sm text-gray-600 dark:text-gray-300">{month.focus}</p>
                <ul className="space-y-2">
                  {month.intangible_goals.map((g) => (
                    <li key={g.id}>
                      <label className="flex items-center gap-3 text-sm text-gray-800 dark:text-gray-200">
                        <input type="checkbox" className="w-4 h-4 accent-violet-500" checked={g.done} disabled={busy} onChange={(e) => toggleGoal(g.id, e.target.checked)} />
                        <span className={g.done ? 'line-through text-gray-500' : ''}>{g.text}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {tab === 'tasks' ? (
              <div className="space-y-3">
                <ul className="space-y-2">{wk.tasks.map(taskRow)}</ul>
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const title = newTask.trim();
                    if (title) void run(async () => { await createTask({ week_start: wk.week_start, title }, orgId); setNewTask(''); });
                  }}
                >
                  <input value={newTask} onChange={(e) => setNewTask(e.target.value)} maxLength={200} placeholder="Add a task for this week" aria-label="New task title" className="flex-1 min-w-0 rounded-lg border border-gray-200 dark:border-white/15 bg-white/70 dark:bg-white/5 px-3 py-2 text-sm text-gray-900 dark:text-gray-100" />
                  <button type="submit" disabled={busy || !newTask.trim()} className="glass-button px-3 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50">Add</button>
                </form>
              </div>
            ) : null}

            {tab === 'resources' ? (
              <ul className="space-y-2">
                {resources.length === 0 ? <li className="text-sm text-gray-500">No resources linked this week.</li> : null}
                {resources.map((r) => (
                  <li key={r.resource_id}>
                    <button type="button" onClick={() => onOpenResource?.(r.resource_id)} className="w-full rounded-lg border border-gray-200 dark:border-white/10 px-3 py-2.5 text-left text-sm font-medium text-gray-900 dark:text-gray-100 hover:bg-white/10">
                      {r.title}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            {tab === 'notes' ? (
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-semibold text-gray-500">From your coach</p>
                  <p className="text-sm text-gray-800 dark:text-gray-200 mt-1 whitespace-pre-wrap">{wk.coach_note || 'No note yet.'}</p>
                </div>
                {coach ? (
                  <p className="text-sm text-gray-800 dark:text-gray-200 whitespace-pre-wrap">{wk.client_note || 'Client has no notes yet.'}</p>
                ) : (
                  <div>
                    <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={4000} rows={5} aria-label="Your notes" placeholder="Wins, blockers, questions for your next call…" className="w-full rounded-lg border border-gray-200 dark:border-white/15 bg-white/70 dark:bg-white/5 px-3 py-2 text-sm text-gray-900 dark:text-gray-100" />
                    <button type="button" disabled={busy || note === (wk.client_note || '')} onClick={() => void run(() => updateClientWeek(wk.week_start, { client_note: note }))} className="glass-button mt-2 px-3 py-1.5 rounded-lg text-sm font-semibold text-white disabled:opacity-50">
                      Save notes
                    </button>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </section>

        <div className="space-y-5 min-w-0">
          <section className={`${card} p-4`}>
            <h3 className={`${heading} mb-3`}>Program KPIs · this week</h3>
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: opps, value: num(wk.actuals.qualified_opportunities, 0), target: `Target ${num(wk.targets.qualified_opportunities, 0)}` },
                { label: 'Calls booked', value: num(wk.actuals.calls_booked, 0), target: `Target ${num(wk.targets.calls_booked, 0)}` },
                { label: 'New clients', value: num(wk.actuals.closes, 0), target: `Target ${num(wk.targets.closes)}` },
                { label: 'Monthly revenue', value: money(header.current_monthly_revenue_cents, { compact: true }), target: `Target ${money(header.target_monthly_revenue_cents, { compact: true })}` },
              ].map((k) => (
                <div key={k.label} className="rounded-lg border border-gray-200 dark:border-white/10 p-3">
                  <p className="text-lg font-bold text-gray-900 dark:text-gray-100 tabular-nums">{k.value}</p>
                  <p className="text-xs text-gray-600 dark:text-gray-300 truncate">{k.label}</p>
                  <p className="text-[11px] text-gray-500">{k.target}</p>
                </div>
              ))}
            </div>
            <Sparkline points={data.kpi_trend.map((p) => ({ actual: p.revenue_cents, target: p.revenue_target_cents }))} />
          </section>
          <section className={`${card} p-4`}>
            <h3 className={`${heading} mb-3`}>Helpful resources</h3>
            {resources.length === 0 ? (
              <p className="text-sm text-gray-500">Nothing linked this week. Browse Learning anytime.</p>
            ) : (
              <ul className="space-y-1.5">
                {resources.map((r) => (
                  <li key={r.resource_id}>
                    <button type="button" onClick={() => onOpenResource?.(r.resource_id)} className="w-full text-left text-sm text-gray-800 dark:text-gray-200 rounded-md px-2 py-1.5 hover:bg-white/10 truncate">
                      {r.title}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
