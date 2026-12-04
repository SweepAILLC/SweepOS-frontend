'use client';

import { useEffect, useState } from 'react';
import ClientRoadmapView, { type RoadmapMetric } from '@/components/portal/roadmap/ClientRoadmapView';
import {
  applyTemplate,
  dollarsInput,
  isoAddDays,
  isoAddMonths,
  listRoadmapTemplates,
  rampGoals,
  RATE_KEYS,
  RATE_LABELS,
  setPublished,
  toCents,
  upsertRoadmap,
  type RateKey,
  type RoadmapView,
} from '@/lib/clientRoadmap';

const input =
  'w-full rounded-md border border-gray-200 dark:border-white/15 bg-white/70 dark:bg-white/5 px-2 py-1 text-sm text-gray-900 dark:text-gray-100';
const labelCls = 'block text-[11px] font-medium text-gray-500 dark:text-gray-400 mb-0.5';
const btn = 'px-2.5 py-1 rounded-md text-xs font-semibold disabled:opacity-50 whitespace-nowrap';
const btnGhost = `${btn} border border-gray-200 dark:border-white/15 text-gray-700 dark:text-gray-200 hover:bg-white/10`;
const btnPrimary = `${btn} glass-button text-white`;

type Template = { key: string; name: string; months: number };

function errText(e: unknown): string {
  const d = (e as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  if (typeof d === 'string') return d;
  if (Array.isArray(d) && d[0] && typeof d[0] === 'object' && 'msg' in d[0]) return String((d[0] as { msg: unknown }).msg);
  return 'Save failed. Try again.';
}

/** Compact setup: everything that isn't edited inline on the dashboard itself. */
function SetupPanel({ orgId, data, templates, act, busy }: { orgId: string; data: RoadmapView; templates: Template[]; act: (fn: () => Promise<unknown>, ok: string) => Promise<void>; busy: boolean }) {
  const r = data.roadmap;
  const [startDate, setStartDate] = useState(r.start_date);
  const [endDate, setEndDate] = useState(r.end_date);
  const [baseline, setBaseline] = useState(dollarsInput(r.baseline_monthly_revenue_cents));
  const [aov, setAov] = useState(dollarsInput(r.aov_cents));
  const [rates, setRates] = useState<Partial<Record<RateKey, string>>>(
    Object.fromEntries(Object.entries(r.rates ?? {}).map(([k, v]) => [k, String(v)])) as Partial<Record<RateKey, string>>
  );
  const [templateKey, setTemplateKey] = useState(r.template_key ?? templates[0]?.key ?? '');
  const [confirm, setConfirm] = useState(false);

  const save = () =>
    act(async () => {
      const clean: Partial<Record<RateKey, number>> = {};
      for (const k of RATE_KEYS) {
        const v = Number(rates[k]);
        if (rates[k] && Number.isFinite(v) && v > 0) clean[k] = v;
      }
      await upsertRoadmap(orgId, {
        start_date: startDate,
        end_date: endDate,
        baseline_monthly_revenue_cents: toCents(baseline),
        aov_cents: toCents(aov),
        rates: clean,
      });
    }, 'Setup saved.');

  return (
    <div className="rounded-lg border border-gray-200 dark:border-white/10 bg-white/40 dark:bg-white/[0.03] p-3 space-y-3">
      <div className="grid gap-2 grid-cols-2 sm:grid-cols-4">
        <div>
          <label className={labelCls}>Program start</label>
          <input type="date" className={input} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </div>
        <div>
          <label className={labelCls} title="Move this to pause or extend the program. Same date as the client card.">Program end</label>
          <input type="date" className={input} value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
        </div>
        <div>
          <label className={labelCls}>Starting $/mo</label>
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
      <p className="text-[11px] text-gray-500">Program dates are the client card&apos;s dates. Move the end to pause or extend; months are added or dropped to match.</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy || !startDate || !endDate || endDate < startDate} onClick={() => void save()} className={btnPrimary}>
          Save setup
        </button>
        <span className="mx-1 h-4 w-px bg-gray-300 dark:bg-white/15" />
        <select className={`${input} w-auto`} value={templateKey} onChange={(e) => { setTemplateKey(e.target.value); setConfirm(false); }} aria-label="Template">
          {templates.map((t) => (
            <option key={t.key} value={t.key}>
              {t.name}
            </option>
          ))}
        </select>
        {confirm ? (
          <>
            <button type="button" disabled={busy || !templateKey} onClick={() => { setConfirm(false); void act(() => applyTemplate(orgId, templateKey), 'Template applied. Client-added tasks were kept.'); }} className={`${btn} bg-amber-500 text-white`}>
              Replace coach tasks
            </button>
            <button type="button" onClick={() => setConfirm(false)} className={btnGhost}>
              Cancel
            </button>
            <span className="text-[11px] text-amber-700 dark:text-amber-300">Replaces every month&apos;s phase, focus, goals and coach tasks.</span>
          </>
        ) : (
          <button type="button" disabled={busy || !templateKey} onClick={() => setConfirm(true)} className={btnGhost}>
            Apply template
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => void act(() => rampGoals(orgId), 'Monthly goals re-ramped from starting revenue to the goal.')} className={btnGhost} title="Recompute each month's revenue goal from starting revenue up to the final goal">
          Ramp goals
        </button>
      </div>
    </div>
  );
}

/** Create a roadmap in one step: goal + start revenue + template, then ramp. */
type Program = { programStart?: string | null; programEnd?: string | null };

function CreateBar({ orgId, templates, act, busy, programStart, programEnd }: { orgId: string; templates: Template[]; act: (fn: () => Promise<unknown>, ok: string) => Promise<void>; busy: boolean } & Program) {
  const [goal, setGoal] = useState('');
  const [baseline, setBaseline] = useState('');
  const [start, setStart] = useState(() => programStart?.slice(0, 10) || new Date().toISOString().slice(0, 10));
  const [end, setEnd] = useState(() => programEnd?.slice(0, 10) || isoAddDays(isoAddMonths(programStart?.slice(0, 10) || new Date().toISOString().slice(0, 10), 6), -1));
  const [templateKey, setTemplateKey] = useState('');
  useEffect(() => {
    if (!templateKey && templates[0]) setTemplateKey(templates[0].key);
  }, [templates, templateKey]);

  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void act(async () => {
          await upsertRoadmap(orgId, { start_date: start, end_date: end, target_monthly_revenue_cents: toCents(goal), baseline_monthly_revenue_cents: toCents(baseline) });
          if (templateKey) await applyTemplate(orgId, templateKey);
          await rampGoals(orgId);
        }, 'Roadmap created as a draft. Edit anything below, then publish.');
      }}
    >
      <div className="w-28">
        <label className={labelCls}>Goal $/mo</label>
        <input className={input} inputMode="numeric" required value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="30000" />
      </div>
      <div className="w-28">
        <label className={labelCls}>Starting $/mo</label>
        <input className={input} inputMode="numeric" value={baseline} onChange={(e) => setBaseline(e.target.value)} placeholder="8000" />
      </div>
      <div className="w-36">
        <label className={labelCls}>Program start</label>
        <input type="date" className={input} value={start} onChange={(e) => setStart(e.target.value)} />
      </div>
      <div className="w-36">
        <label className={labelCls}>Program end</label>
        <input type="date" className={input} value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
      </div>
      <div className="min-w-[10rem]">
        <label className={labelCls}>Template</label>
        <select className={input} value={templateKey} onChange={(e) => setTemplateKey(e.target.value)}>
          <option value="">Blank</option>
          {templates.map((t) => (
            <option key={t.key} value={t.key}>
              {t.name}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" disabled={busy || !goal.trim() || !end || end < start} className={btnPrimary}>
        Create roadmap
      </button>
    </form>
  );
}

function Toolbar({ orgId, data, reload, templates, programStart, programEnd }: { orgId: string; data: RoadmapView | null; reload: () => Promise<void>; templates: Template[] } & Program) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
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
          {data ? <span className="hidden sm:inline text-[11px] text-gray-400">Click any goal, focus, target or task to edit</span> : null}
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
      {!data ? <CreateBar orgId={orgId} templates={templates} act={act} busy={busy} programStart={programStart} programEnd={programEnd} /> : null}
      {data && setupOpen ? <SetupPanel key={data.roadmap.updated_at} orgId={orgId} data={data} templates={templates} act={act} busy={busy} /> : null}
    </div>
  );
}

/** Coach-side roadmap for an org (owner org dashboard): the live dashboard, edited in place. */
export default function ClientRoadmapEditor({ orgId, orgMetrics, programStart, programEnd }: { orgId: string; orgMetrics?: RoadmapMetric[] } & Program) {
  const [templates, setTemplates] = useState<Template[]>([]);

  useEffect(() => {
    void listRoadmapTemplates()
      .then(setTemplates)
      .catch(() => setTemplates([]));
  }, []);

  return (
    <ClientRoadmapView
      orgId={orgId}
      editable
      orgMetrics={orgMetrics}
      renderToolbar={({ data, reload }) => <Toolbar orgId={orgId} data={data} reload={reload} templates={templates} programStart={programStart} programEnd={programEnd} />}
    />
  );
}
