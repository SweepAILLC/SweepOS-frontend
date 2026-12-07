'use client';

import { useState } from 'react';
import ClientRoadmapView, { type RoadmapMetric } from '@/components/portal/roadmap/ClientRoadmapView';
import {
  dollarsInput,
  isoAddDays,
  isoAddMonths,
  CONTENT_RATE_KEYS,
  RATE_KEYS,
  RATE_LABELS,
  setPublished,
  toCents,
  upsertRoadmap,
  type AnyRateKey,
  type RateKey,
  type RoadmapView,
} from '@/lib/clientRoadmap';

const input =
  'w-full rounded-md border border-gray-200 dark:border-white/15 bg-white/70 dark:bg-white/5 px-2 py-1 text-sm text-gray-900 dark:text-gray-100';
const labelCls = 'block text-[11px] font-medium text-gray-500 dark:text-gray-400 mb-0.5';
const btn = 'px-2.5 py-1 rounded-md text-xs font-semibold disabled:opacity-50 whitespace-nowrap';
const btnGhost = `${btn} border border-gray-200 dark:border-white/15 text-gray-700 dark:text-gray-200 hover:bg-white/10`;
const btnPrimary = `${btn} glass-button text-white`;

type Program = { programStart?: string | null; programEnd?: string | null };
type Act = (fn: () => Promise<unknown>, ok: string) => Promise<void>;

function errText(e: unknown): string {
  const d = (e as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  if (typeof d === 'string') return d;
  if (Array.isArray(d) && d[0] && typeof d[0] === 'object' && 'msg' in d[0]) return String((d[0] as { msg: unknown }).msg);
  return 'Save failed. Try again.';
}

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Plan inputs that aren't edited inline. The monthly goal (edited at the top of the
 * dashboard) applies to this month and every later one; finished months keep theirs.
 */
function SetupPanel({ orgId, data, act, busy }: { orgId: string; data: RoadmapView; act: Act; busy: boolean }) {
  const r = data.roadmap;
  const [startDate, setStartDate] = useState(r.start_date);
  const [endDate, setEndDate] = useState(r.end_date);
  const [baseline, setBaseline] = useState(dollarsInput(r.baseline_monthly_revenue_cents));
  const [aov, setAov] = useState(dollarsInput(r.aov_cents));
  const [rates, setRates] = useState<Partial<Record<RateKey, string>>>(
    Object.fromEntries(Object.entries(r.rates ?? {}).map(([k, v]) => [k, String(v)])) as Partial<Record<RateKey, string>>
  );

  const save = () =>
    act(async () => {
      // Funnel rates come from this form; content-model rates are edited on the dashboard, so keep them.
      const clean: Partial<Record<AnyRateKey, number>> = {};
      for (const k of CONTENT_RATE_KEYS) if (r.rates?.[k] != null) clean[k] = r.rates[k];
      for (const k of RATE_KEYS) {
        const v = Number(rates[k]);
        if (rates[k] && Number.isFinite(v) && v > 0) clean[k] = v;
      }
      // Send only what changed so an untouched plan isn't re-scaled.
      const body: Parameters<typeof upsertRoadmap>[1] = { rates: clean };
      if (startDate !== r.start_date) body.start_date = startDate;
      if (endDate !== r.end_date) body.end_date = endDate;
      if (toCents(baseline) !== r.baseline_monthly_revenue_cents) body.baseline_monthly_revenue_cents = toCents(baseline);
      if (toCents(aov) !== r.aov_cents) body.aov_cents = toCents(aov);
      await upsertRoadmap(orgId, body);
    }, 'Saved.');

  return (
    <div className="rounded-lg border border-gray-200 dark:border-white/10 bg-white/40 dark:bg-white/[0.03] p-3 space-y-3">
      <div className="grid gap-2 grid-cols-2 sm:grid-cols-4">
        <div>
          <label className={labelCls}>Program start</label>
          <input type="date" className={input} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </div>
        <div>
          <label className={labelCls} title="Move this to pause or extend the program.">Program end</label>
          <input type="date" className={input} value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
        </div>
        <div>
          <label className={labelCls} title="Monthly revenue when the program started. Shown at month 0 on the timeline.">Starting $/mo</label>
          <input className={input} inputMode="numeric" value={baseline} onChange={(e) => setBaseline(e.target.value)} />
        </div>
        <div>
          <label className={labelCls}>AOV $</label>
          <input className={input} inputMode="numeric" value={aov} onChange={(e) => setAov(e.target.value)} />
        </div>
      </div>
      <div>
        <p className={labelCls}>Funnel rates · same chain for any funnel (Leads → Booked → Showed → Qualified → Closed)</p>
        <div className="grid gap-2 grid-cols-2 sm:grid-cols-4">
          {RATE_KEYS.map((k) => (
            <div key={k}>
              <label className={labelCls}>{RATE_LABELS[k]} %</label>
              <input className={input} inputMode="decimal" placeholder={k === 'qualifiedPct' ? '100' : ''} value={rates[k] ?? ''} onChange={(e) => setRates({ ...rates, [k]: e.target.value })} />
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy || !startDate || !endDate || endDate < startDate} onClick={() => void save()} className={btnPrimary}>
          Save
        </button>
        <p className="text-[11px] text-gray-500">
          The monthly goal at the top sets this month and every later one; weekly targets follow it. Finished months keep their goals.
        </p>
      </div>
    </div>
  );
}

/** Create a roadmap: the monthly goal (every month starts at it), starting revenue and program dates. */
function CreateBar({ orgId, act, busy, programStart, programEnd }: { orgId: string; act: Act; busy: boolean } & Program) {
  const [goal, setGoal] = useState('');
  const [current, setCurrent] = useState('');
  const [start, setStart] = useState(() => programStart?.slice(0, 10) || today());
  const [end, setEnd] = useState(() => programEnd?.slice(0, 10) || isoAddDays(isoAddMonths(programStart?.slice(0, 10) || today(), 6), -1));

  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void act(
          () =>
            upsertRoadmap(orgId, {
              start_date: start,
              end_date: end,
              target_monthly_revenue_cents: toCents(goal),
              // Blank = what they collected in the last 30 days.
              ...(current.trim() ? { baseline_monthly_revenue_cents: toCents(current) } : {}),
            }),
          'Roadmap created as a draft. Edit anything below, then publish.'
        );
      }}
    >
      <div className="w-28">
        <label className={labelCls}>Goal $/mo</label>
        <input className={input} inputMode="numeric" required value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="30000" />
      </div>
      <div className="w-32">
        <label className={labelCls}>Starting $/mo</label>
        <input className={input} inputMode="numeric" value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="Last 30 days" />
      </div>
      <div className="w-36">
        <label className={labelCls}>Program start</label>
        <input type="date" className={input} value={start} onChange={(e) => setStart(e.target.value)} />
      </div>
      <div className="w-36">
        <label className={labelCls}>Program end</label>
        <input type="date" className={input} value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
      </div>
      <button type="submit" disabled={busy || !goal.trim() || !end || end < start} className={btnPrimary}>
        Create roadmap
      </button>
    </form>
  );
}

function Toolbar({ orgId, data, reload, programStart, programEnd }: { orgId: string; data: RoadmapView | null; reload: () => Promise<void> } & Program) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);

  const act: Act = async (fn, ok) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      await reload();
      setMsg({ ok: true, text: ok });
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  };

  const published = data?.roadmap.status === 'published';

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 digitized-text">Client roadmap</h3>
          {data ? (
            <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${published ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200' : 'border-gray-300 dark:border-white/20 text-gray-600 dark:text-gray-300'}`}>
              {published ? 'Published' : 'Draft · hidden from client'}
            </span>
          ) : (
            <span className="text-[11px] text-gray-500">Not created · client sees an empty roadmap</span>
          )}
          {data ? <span className="hidden sm:inline text-[11px] text-gray-400">Click any goal, date, focus, target or task to edit</span> : null}
        </div>
        {data ? (
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => setSetupOpen((o) => !o)} aria-expanded={setupOpen} className={btnGhost}>
              ⚙ Setup {setupOpen ? '▾' : '▸'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void act(() => setPublished(orgId, !published), published ? 'Unpublished. The client no longer sees it.' : 'Published. The client can see it now.')}
              className={published ? btnGhost : btnPrimary}
            >
              {published ? 'Unpublish' : 'Publish to client'}
            </button>
          </div>
        ) : null}
      </div>
      {msg ? <p className={`text-xs ${msg.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-600 dark:text-red-300'}`}>{msg.text}</p> : null}
      {!data ? <CreateBar orgId={orgId} act={act} busy={busy} programStart={programStart} programEnd={programEnd} /> : null}
      {data && setupOpen ? <SetupPanel key={data.roadmap.updated_at} orgId={orgId} data={data} act={act} busy={busy} /> : null}
    </div>
  );
}

/** Coach-side roadmap for an org (owner org dashboard): the live dashboard, edited in place. */
export default function ClientRoadmapEditor({ orgId, orgMetrics, programStart, programEnd }: { orgId: string; orgMetrics?: RoadmapMetric[] } & Program) {
  return (
    <ClientRoadmapView
      orgId={orgId}
      editable
      orgMetrics={orgMetrics}
      renderToolbar={({ data, reload }) => <Toolbar orgId={orgId} data={data} reload={reload} programStart={programStart} programEnd={programEnd} />}
    />
  );
}
