'use client';

import { useCallback, useEffect, useState } from 'react';
import ClientRoadmapView from '@/components/portal/roadmap/ClientRoadmapView';
import {
  applyTemplate,
  getRoadmap,
  hasRoadmap,
  listRoadmapTemplates,
  money,
  rampGoals,
  RATE_LABELS,
  setPublished,
  shortDate,
  updateCoachWeek,
  updateMonth,
  upsertRoadmap,
  type FunnelMode,
  type RateKey,
  type RoadmapMonth,
  type RoadmapView,
} from '@/lib/clientRoadmap';

const card = 'glass-card rounded-xl border border-gray-200 dark:border-white/10';
const input =
  'w-full rounded-lg border border-gray-200 dark:border-white/15 bg-white/70 dark:bg-white/5 px-2.5 py-1.5 text-sm text-gray-900 dark:text-gray-100';
const labelCls = 'block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1';
const btn = 'px-3 py-1.5 rounded-lg text-sm font-semibold disabled:opacity-50';
const btnGhost = `${btn} border border-gray-200 dark:border-white/15 text-gray-700 dark:text-gray-200 hover:bg-white/10`;

const RATES_BY_MODE: Record<FunnelMode, RateKey[]> = {
  organic_dm: ['convoToBookPct', 'pitchToBookPct', 'qualifiedBookingsPct', 'showPct', 'closePct'],
  paid_vsl: ['bookCallPct', 'qualifiedBookingsPct', 'showPct', 'closePct'],
};

const dollars = (cents: number | null | undefined) => (cents ? String(Math.round(cents / 100)) : '');
const toCents = (v: string) => {
  const n = Number(v.replace(/[$,\s]/g, ''));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0;
};
const todayIso = () => new Date().toISOString().slice(0, 10);

function errText(e: unknown): string {
  const d = (e as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  if (typeof d === 'string') return d;
  if (Array.isArray(d) && d[0] && typeof d[0] === 'object' && 'msg' in d[0]) return String((d[0] as { msg: unknown }).msg);
  return 'Save failed. Try again.';
}

type Settings = {
  title: string;
  start_date: string;
  duration_months: number;
  baseline: string;
  target: string;
  aov: string;
  funnel_mode: FunnelMode;
  rates: Partial<Record<RateKey, string>>;
};

function settingsFrom(v: RoadmapView | null): Settings {
  const r = v?.roadmap;
  return {
    title: r?.title ?? '6-Month Growth Roadmap',
    start_date: r?.start_date ?? todayIso(),
    duration_months: r?.duration_months ?? 6,
    baseline: dollars(r?.baseline_monthly_revenue_cents),
    target: dollars(r?.target_monthly_revenue_cents),
    aov: dollars(r?.aov_cents),
    funnel_mode: r?.funnel_mode ?? 'organic_dm',
    rates: Object.fromEntries(Object.entries(r?.rates ?? {}).map(([k, val]) => [k, String(val)])) as Settings['rates'],
  };
}

function MonthEditor({ orgId, month, onSaved }: { orgId: string; month: RoadmapMonth; onSaved: () => void }) {
  const [phase, setPhase] = useState(month.phase_name);
  const [focus, setFocus] = useState(month.focus);
  const [goal, setGoal] = useState(dollars(month.revenue_goal_cents));
  const [goals, setGoals] = useState(month.intangible_goals.map((g) => g.text).join('\n'));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setPhase(month.phase_name);
    setFocus(month.focus);
    setGoal(dollars(month.revenue_goal_cents));
    setGoals(month.intangible_goals.map((g) => g.text).join('\n'));
  }, [month]);

  const save = async () => {
    setBusy(true);
    setErr(null);
    // Keep ids + done flags for goals whose text is unchanged so client ticks survive edits.
    const byText = new Map(month.intangible_goals.map((g) => [g.text, g]));
    const nextGoals = goals
      .split('\n')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 20)
      .map((text) => {
        const prev = byText.get(text);
        return prev ? { id: prev.id, text, done: prev.done } : { text };
      });
    try {
      await updateMonth(orgId, month.month_index, {
        phase_name: phase,
        focus,
        revenue_goal_cents: toCents(goal),
        intangible_goals: nextGoals,
      });
      onSaved();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-gray-200 dark:border-white/10 p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">
          Month {month.month_index}
          <span className="ml-2 text-xs font-normal text-gray-500">
            {shortDate(month.start)} – {shortDate(month.end)}
          </span>
        </p>
        <span className="text-xs text-gray-500">Goal {money(month.revenue_goal_cents)}/mo</span>
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_9rem]">
        <div>
          <label className={labelCls}>Phase</label>
          <input className={input} value={phase} maxLength={120} onChange={(e) => setPhase(e.target.value)} />
        </div>
        <div>
          <label className={labelCls}>Revenue goal ($/mo)</label>
          <input className={input} inputMode="numeric" value={goal} onChange={(e) => setGoal(e.target.value)} />
        </div>
      </div>
      <div>
        <label className={labelCls}>Focus</label>
        <textarea className={input} rows={2} maxLength={2000} value={focus} onChange={(e) => setFocus(e.target.value)} />
      </div>
      <div>
        <label className={labelCls}>Intangible goals (one per line)</label>
        <textarea className={input} rows={3} value={goals} onChange={(e) => setGoals(e.target.value)} />
      </div>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => void save()} disabled={busy} className={`${btn} glass-button text-white`}>
          {busy ? 'Saving…' : 'Save month'}
        </button>
        {err ? <span className="text-xs text-red-600 dark:text-red-300">{err}</span> : null}
      </div>
    </div>
  );
}

function WeekEditor({ orgId, data, onSaved }: { orgId: string; data: RoadmapView; onSaved: () => void }) {
  const [weekStart, setWeekStart] = useState(data.current_week_start);
  const [detail, setDetail] = useState<RoadmapView['week'] | null>(null);
  const [focus, setFocus] = useState('');
  const [tip, setTip] = useState('');
  const [note, setNote] = useState('');
  const [oppOverride, setOppOverride] = useState('');
  const [bookedOverride, setBookedOverride] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getRoadmap({ orgId, week: weekStart }).then((r) => {
      if (cancelled || !hasRoadmap(r)) return;
      const w = r.week;
      setDetail(w);
      setFocus(w.focus);
      setTip(w.pro_tip);
      setNote(w.coach_note);
      setOppOverride(w.target_overrides.qualified_opportunities != null ? String(w.target_overrides.qualified_opportunities) : '');
      setBookedOverride(w.target_overrides.calls_booked != null ? String(w.target_overrides.calls_booked) : '');
    });
    return () => {
      cancelled = true;
    };
  }, [orgId, weekStart, data]);

  const numOrNull = (v: string) => (v.trim() === '' ? null : Math.max(0, Number(v) || 0));

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await updateCoachWeek(orgId, weekStart, {
        focus,
        pro_tip: tip,
        coach_note: note,
        target_overrides: { qualified_opportunities: numOrNull(oppOverride), calls_booked: numOrNull(bookedOverride) },
      });
      onSaved();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <div>
        <label className={labelCls}>Week</label>
        <select className={input} value={weekStart} onChange={(e) => setWeekStart(e.target.value)}>
          {data.weeks.map((w) => (
            <option key={w.week_start} value={w.week_start}>
              M{w.month_index} · W{w.week_in_month} — {shortDate(w.week_start)}
              {w.week_start === data.current_week_start ? ' (this week)' : ''}
            </option>
          ))}
        </select>
      </div>
      {detail ? (
        <>
          <div>
            <label className={labelCls}>Weekly focus</label>
            <textarea className={input} rows={2} maxLength={4000} value={focus} onChange={(e) => setFocus(e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Pro tip</label>
            <input className={input} maxLength={1000} value={tip} onChange={(e) => setTip(e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Note to client</label>
            <textarea className={input} rows={2} maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelCls}>
                Opportunities target <span className="text-gray-400">(model: {detail.targets.qualified_opportunities ?? '—'})</span>
              </label>
              <input className={input} inputMode="decimal" placeholder="auto" value={oppOverride} onChange={(e) => setOppOverride(e.target.value)} />
            </div>
            <div>
              <label className={labelCls}>
                Calls booked target <span className="text-gray-400">(model: {detail.targets.calls_booked ?? '—'})</span>
              </label>
              <input className={input} inputMode="decimal" placeholder="auto" value={bookedOverride} onChange={(e) => setBookedOverride(e.target.value)} />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => void save()} disabled={busy} className={`${btn} glass-button text-white`}>
              {busy ? 'Saving…' : 'Save week'}
            </button>
            {err ? <span className="text-xs text-red-600 dark:text-red-300">{err}</span> : null}
          </div>
          <p className="text-xs text-gray-500">Add, tick or remove this week&apos;s tasks in the live view below.</p>
        </>
      ) : (
        <p className="text-sm text-gray-500">Loading week…</p>
      )}
    </div>
  );
}

/** Coach-side editor for an org's 6-month roadmap (owner org dashboard). */
export default function ClientRoadmapEditor({ orgId }: { orgId: string }) {
  const [data, setData] = useState<RoadmapView | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [s, setS] = useState<Settings>(settingsFrom(null));
  const [templates, setTemplates] = useState<Array<{ key: string; name: string; months: number }>>([]);
  const [templateKey, setTemplateKey] = useState('');
  const [confirmTemplate, setConfirmTemplate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [open, setOpen] = useState(true);

  const load = useCallback(async () => {
    try {
      const r = await getRoadmap({ orgId });
      const v = hasRoadmap(r) ? r : null;
      setData(v);
      setS(settingsFrom(v));
    } catch {
      setMsg({ ok: false, text: 'Could not load the roadmap.' });
    } finally {
      setLoaded(true);
    }
  }, [orgId]);

  useEffect(() => {
    void load();
    void listRoadmapTemplates()
      .then((t) => {
        setTemplates(t);
        if (t[0]) setTemplateKey((k) => k || t[0].key);
      })
      .catch(() => setTemplates([]));
  }, [load]);

  const refresh = async () => {
    await load();
    setReloadKey((k) => k + 1);
  };

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      await refresh();
      setMsg({ ok: true, text: ok });
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  };

  const saveSettings = () =>
    act(async () => {
      const rates: Partial<Record<RateKey, number>> = {};
      for (const k of RATES_BY_MODE[s.funnel_mode]) {
        const v = Number(s.rates[k]);
        if (s.rates[k] && Number.isFinite(v) && v > 0) rates[k] = v;
      }
      await upsertRoadmap(orgId, {
        title: s.title.trim() || '6-Month Growth Roadmap',
        start_date: s.start_date,
        duration_months: s.duration_months,
        baseline_monthly_revenue_cents: toCents(s.baseline),
        target_monthly_revenue_cents: toCents(s.target),
        aov_cents: toCents(s.aov),
        funnel_mode: s.funnel_mode,
        rates,
      });
    }, data ? 'Settings saved.' : 'Roadmap created as a draft. Apply a template next.');

  const r = data?.roadmap;
  const published = r?.status === 'published';

  return (
    <section className={`${card} p-4 space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 text-left" aria-expanded={open}>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 digitized-text">Client roadmap</h3>
          {r ? (
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                published
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                  : 'border-gray-300 dark:border-white/20 text-gray-600 dark:text-gray-300'
              }`}
            >
              {published ? 'Published' : 'Draft — hidden from client'}
            </span>
          ) : null}
          <span className="text-xs text-gray-400">{open ? '▾' : '▸'}</span>
        </button>
        {r ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void act(() => setPublished(orgId, !published), published ? 'Unpublished — the client no longer sees it.' : 'Published — the client can see it now.')}
              className={published ? btnGhost : `${btn} glass-button text-white`}
            >
              {published ? 'Unpublish' : 'Publish to client'}
            </button>
          </div>
        ) : null}
      </div>

      {msg ? <p className={`text-xs ${msg.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-600 dark:text-red-300'}`}>{msg.text}</p> : null}

      {open && loaded ? (
        <>
          <div className="grid gap-4 xl:grid-cols-2">
            <div className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Program settings</h4>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className={labelCls}>Title</label>
                  <input className={input} maxLength={160} value={s.title} onChange={(e) => setS({ ...s, title: e.target.value })} />
                </div>
                <div>
                  <label className={labelCls}>Start date</label>
                  <input type="date" className={input} value={s.start_date} onChange={(e) => setS({ ...s, start_date: e.target.value })} />
                </div>
                <div>
                  <label className={labelCls}>Months</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    className={input}
                    value={s.duration_months}
                    onChange={(e) => setS({ ...s, duration_months: Math.min(12, Math.max(1, Number(e.target.value) || 6)) })}
                  />
                </div>
                <div>
                  <label className={labelCls}>Current revenue ($/mo)</label>
                  <input className={input} inputMode="numeric" value={s.baseline} onChange={(e) => setS({ ...s, baseline: e.target.value })} />
                </div>
                <div>
                  <label className={labelCls}>Goal by final month ($/mo)</label>
                  <input className={input} inputMode="numeric" value={s.target} onChange={(e) => setS({ ...s, target: e.target.value })} />
                </div>
                <div>
                  <label className={labelCls}>Average order value ($)</label>
                  <input className={input} inputMode="numeric" value={s.aov} onChange={(e) => setS({ ...s, aov: e.target.value })} />
                </div>
                <div>
                  <label className={labelCls}>Funnel</label>
                  <select className={input} value={s.funnel_mode} onChange={(e) => setS({ ...s, funnel_mode: e.target.value as FunnelMode })}>
                    <option value="organic_dm">Organic DM</option>
                    <option value="paid_vsl">Paid VSL</option>
                  </select>
                </div>
              </div>
              <div>
                <p className={labelCls}>Funnel rates (%)</p>
                <div className="grid gap-2 grid-cols-2 sm:grid-cols-3">
                  {RATES_BY_MODE[s.funnel_mode].map((k) => (
                    <div key={k}>
                      <label className="block text-[11px] text-gray-500 mb-0.5">{RATE_LABELS[k]}</label>
                      <input
                        className={input}
                        inputMode="decimal"
                        value={s.rates[k] ?? ''}
                        onChange={(e) => setS({ ...s, rates: { ...s.rates, [k]: e.target.value } })}
                      />
                    </div>
                  ))}
                </div>
              </div>
              <button type="button" disabled={busy} onClick={() => void saveSettings()} className={`${btn} glass-button text-white`}>
                {r ? 'Save settings' : 'Create roadmap'}
              </button>
            </div>

            {r && data ? (
              <div className="space-y-4">
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Plan</h4>
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="flex-1 min-w-[12rem]">
                      <label className={labelCls}>Template</label>
                      <select className={input} value={templateKey} onChange={(e) => { setTemplateKey(e.target.value); setConfirmTemplate(false); }}>
                        {templates.map((t) => (
                          <option key={t.key} value={t.key}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    {confirmTemplate ? (
                      <>
                        <button
                          type="button"
                          disabled={busy || !templateKey}
                          onClick={() => {
                            setConfirmTemplate(false);
                            void act(() => applyTemplate(orgId, templateKey), 'Template applied. Client-added tasks were kept.');
                          }}
                          className={`${btn} bg-amber-500 text-white`}
                        >
                          Replace coach tasks
                        </button>
                        <button type="button" onClick={() => setConfirmTemplate(false)} className={btnGhost}>
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button type="button" disabled={busy || !templateKey} onClick={() => setConfirmTemplate(true)} className={btnGhost}>
                        Apply template
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void act(() => rampGoals(orgId), 'Monthly goals re-ramped from current revenue to the goal.')}
                      className={btnGhost}
                      title="Recompute each month's revenue goal from current revenue up to the final-month goal"
                    >
                      Ramp goals
                    </button>
                  </div>
                  {confirmTemplate ? (
                    <p className="text-xs text-amber-700 dark:text-amber-300">
                      Applying replaces every month&apos;s phase, focus, goals and coach tasks. Tasks the client added are kept.
                    </p>
                  ) : null}
                  {r.template_key ? <p className="text-xs text-gray-500">Built from: {templates.find((t) => t.key === r.template_key)?.name ?? r.template_key}</p> : null}
                </div>
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Edit a week</h4>
                  <WeekEditor orgId={orgId} data={data} onSaved={() => void refresh()} />
                </div>
              </div>
            ) : null}
          </div>

          {data ? (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Monthly goals</h4>
              <div className="grid gap-3 lg:grid-cols-2">
                {data.months.map((m) => (
                  <MonthEditor key={m.month_index} orgId={orgId} month={m} onSaved={() => void refresh()} />
                ))}
              </div>
            </div>
          ) : null}

          {data ? (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Live view (what the client sees)</h4>
              <ClientRoadmapView orgId={orgId} reloadKey={reloadKey} />
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
