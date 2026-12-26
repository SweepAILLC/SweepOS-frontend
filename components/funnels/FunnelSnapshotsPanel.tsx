'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiClient } from '@/lib/api';
import { formatApiError } from '@/lib/apiError';
import {
  calculateOrganicDm,
  calculatePaidVsl,
  defaultPlannerInputs,
  defaultSimulatorInputs,
  formatNum,
  formatRoas,
  formatUsd,
  legacyPlannerCosts,
  parseNumInput,
  scenarioInScope,
  scenarioInputs,
} from '@/lib/funnelSimulator';
import {
  DEFAULT_DECAY,
  DEFAULT_WORST_RATIO,
  ZONE_STYLE,
  breakEvenRoas,
  gapZone,
  monthlyProfit,
  profitMaxSpend,
  spendAdvice,
  ratio2,
  usd0,
  type PlannerInputs,
} from '@/lib/scalePlanner';
import BusinessEconomicsSettings from '@/components/ui/BusinessEconomicsSettings';
import SnapshotPlanner, { SnapshotVerdict } from '@/components/funnels/SnapshotPlanner';
import { activeSnapshotId } from '@/components/funnels/FunnelSnapshotPicker';
import type {
  BaselineField,
  FunnelSimulatorBaselines,
  FunnelSimulatorScenario,
  OrganicDmInputs,
  PaidVslInputs,
  SimulatorInputs,
  SimulatorMode,
  SnapshotPlannerInputs,
} from '@/types/funnelSimulator';
import type { BusinessEconomics, ScaleReadinessResponse } from '@/types/businessEconomics';

/**
 * Snapshots (Funnels tab): one tool per funnel for modeling it and planning how far to scale it.
 *
 * Paid: funnel stages (daily spend → CPC → LP conv → book → show → close → cash per close) give
 * a modeled spend and ROAS, which drive the planner (break-even, spend vs profit with ROAS decay,
 * goal path). Costs come from business economics: fixed costs, variable % and decay are shared by
 * every funnel, so saving a snapshot writes them back and the next snapshot starts with them.
 * Organic: the reverse model from a cash goal to daily conversations.
 *
 * A saved snapshot is also what the scorecard's "Compare to" and the organic grid read.
 */

const LOOKBACK_DAYS = 30;

type Props = {
  mode: SimulatorMode;
  /** Paid: the funnel. Organic: null. */
  funnelId: string | null;
  /** Open with this snapshot (e.g. the one the scorecard compares to). */
  initialScenarioId?: string;
  onSaved?: (row: FunnelSimulatorScenario) => void;
  onDeleted?: (id: string) => void;
};

function applyHistoric(inputs: SimulatorInputs, baselines: FunnelSimulatorBaselines): SimulatorInputs {
  const f = baselines.fields;
  const paid = { ...inputs.paid };
  const organic = { ...inputs.organic };
  if (f.show_pct.value != null) {
    paid.showPct = f.show_pct.value;
    organic.showPct = f.show_pct.value;
  }
  if (f.close_pct.value != null) {
    paid.closePct = f.close_pct.value;
    organic.closePct = f.close_pct.value;
  }
  if (f.aov.value != null) {
    paid.aov = f.aov.value;
    organic.aov = f.aov.value;
  }
  if (f.book_call_pct.value != null) paid.bookCallPct = f.book_call_pct.value;
  if (f.lp_conv_pct.value != null) paid.lpConvPct = f.lp_conv_pct.value;
  if (f.convo_to_book_pct.value != null) organic.convoToBookPct = f.convo_to_book_pct.value;
  if (f.pitch_to_book_pct.value != null) organic.pitchToBookPct = f.pitch_to_book_pct.value;
  return { ...inputs, paid, organic };
}

/** Business numbers win over a snapshot's copy: they're shared facts, not what-ifs. */
function withBusiness(p: SnapshotPlannerInputs, econ: BusinessEconomics | null): SnapshotPlannerInputs {
  if (!econ) return p;
  return {
    ...p,
    fixedMonthly: econ.fixed_monthly_costs ?? p.fixedMonthly,
    variablePct: econ.variable_cost_pct ?? p.variablePct,
    decay: econ.roas_decay ?? p.decay,
  };
}

function round(n: number | null | undefined, digits = 0): number | null {
  if (n == null || !Number.isFinite(n)) return null;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

/** A worst week of 0x usually means no cash logged yet, not a real result: leave it blank. */
function positiveOrNull(n: number | null): number | null {
  return n != null && n > 0 ? n : null;
}

function fieldHint(field: BaselineField | undefined): string | undefined {
  if (!field) return undefined;
  if (field.value != null && field.sample_n != null && field.sample_d != null) {
    return `Historic ${field.sample_n} / ${field.sample_d}`;
  }
  if (field.missing_reason) return field.missing_reason;
  return undefined;
}

/** "2026-11-24" → "Nov 24", parsed as a local date (a bare ISO date would parse as UTC). */
function formatDay(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function NumField({
  label,
  value,
  onChange,
  prefix,
  suffix,
  placeholder,
  hint,
}: {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  prefix?: string;
  suffix?: string;
  placeholder?: string;
  hint?: string;
}) {
  // Keep the raw text so partial decimals ("1.", "0.0") survive re-render;
  // resync only when the value changes from outside (snapshot load, reset).
  const [draft, setDraft] = useState(value == null ? '' : String(value));
  useEffect(() => {
    if (parseNumInput(draft) !== value) setDraft(value == null ? '' : String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <label className="block min-w-0">
      <span className="block text-[11px] font-medium text-gray-500 dark:text-gray-400 mb-1 truncate">{label}</span>
      <div className="flex items-center rounded-lg bg-gray-100 dark:bg-white/10 border border-gray-200/80 dark:border-white/10 focus-within:ring-2 focus-within:ring-primary-500/40">
        {prefix ? <span className="pl-2.5 text-xs text-gray-400">{prefix}</span> : null}
        <input
          type="text"
          inputMode="decimal"
          value={draft}
          placeholder={placeholder ? `e.g. ${placeholder}` : undefined}
          onChange={(e) => {
            const raw = e.target.value;
            if (!/^[\d,]*\.?\d*$/.test(raw.trim())) return;
            setDraft(raw);
            onChange(parseNumInput(raw));
          }}
          className="w-full min-w-0 bg-transparent px-2.5 py-1.5 text-sm text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none"
        />
        {suffix ? <span className="pr-2.5 text-xs text-gray-400">{suffix}</span> : null}
      </div>
      {hint ? <p className="mt-0.5 text-[10px] text-gray-400">{hint}</p> : null}
    </label>
  );
}

function OutRow({ label, value, emphasize, positive }: { label: string; value: string; emphasize?: boolean; positive?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <span className="text-xs text-gray-500 dark:text-gray-400">{label}</span>
      <span
        className={`text-sm tabular-nums ${
          positive
            ? 'font-semibold text-emerald-600 dark:text-emerald-400'
            : emphasize
              ? 'font-semibold text-gray-900 dark:text-gray-50'
              : 'text-gray-800 dark:text-gray-200'
        }`}
      >
        {value}
      </span>
    </div>
  );
}

function KpiCard({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'good' | 'bad' }) {
  return (
    <div className="rounded-lg border border-gray-200/60 dark:border-white/10 bg-white/70 dark:bg-white/5 px-3 py-2.5 min-w-0">
      <p className="text-[10px] uppercase tracking-wide text-gray-500 dark:text-gray-400 digitized-text truncate">{label}</p>
      <p
        className={`mt-1 text-xl font-semibold tabular-nums truncate ${
          tone === 'good'
            ? 'text-emerald-600 dark:text-emerald-400'
            : tone === 'bad'
              ? 'text-red-600 dark:text-red-400'
              : 'text-gray-900 dark:text-gray-50'
        }`}
      >
        {value}
      </p>
      {sub ? <p className="text-[10px] text-gray-500 dark:text-gray-400 truncate">{sub}</p> : null}
    </div>
  );
}

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="glass-card rounded-xl border border-white/10 p-4 min-w-0">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 digitized-text">{title}</h3>
      {subtitle ? <p className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">{subtitle}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

export default function FunnelSnapshotsPanel({ mode, funnelId, initialScenarioId, onSaved, onDeleted }: Props) {
  const isPaid = mode === 'paid_vsl';
  const scope = useMemo(() => ({ mode, funnelId }), [mode, funnelId]);
  const [inputs, setInputs] = useState<SimulatorInputs>(defaultSimulatorInputs);
  const [planner, setPlanner] = useState<SnapshotPlannerInputs>(defaultPlannerInputs);
  const [baselines, setBaselines] = useState<FunnelSimulatorBaselines | null>(null);
  const [econ, setEcon] = useState<BusinessEconomics | null>(null);
  const [readiness, setReadiness] = useState<ScaleReadinessResponse | null>(null);
  const [restricted, setRestricted] = useState(false);
  const [scenarios, setScenarios] = useState<FunnelSimulatorScenario[]>([]);
  const [scenarioId, setScenarioId] = useState('');
  const [scenarioName, setScenarioName] = useState('Untitled');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [businessOpen, setBusinessOpen] = useState(false);
  const [businessKey, setBusinessKey] = useState(0);
  // Latest loaded context, for "New snapshot" after the first load.
  const ctx = useRef<{ baselines: FunnelSimulatorBaselines | null; econ: BusinessEconomics | null; readiness: ScaleReadinessResponse | null }>({
    baselines: null,
    econ: null,
    readiness: null,
  });

  const slice = readiness?.funnel ?? null;

  /** A fresh snapshot: this funnel's 30-day rates, its actual daily spend, the business's costs. */
  const freshInputs = useCallback(
    (b: FunnelSimulatorBaselines | null, e: BusinessEconomics | null, r: ScaleReadinessResponse | null) => {
      let next = defaultSimulatorInputs();
      if (b) next = applyHistoric(next, b);
      const f = r?.funnel ?? null;
      if (f && f.monthly_spend > 0) next.paid.dailyAdSpend = round(f.monthly_spend / 30);
      const p = withBusiness(
        {
          ...defaultPlannerInputs(),
          fixedSharePct: f ? f.spend_share_pct : 100,
          worstRoas: positiveOrNull(round(f?.worst_week_roas, 2)),
        },
        e
      );
      return { inputs: next, planner: p };
    },
    []
  );

  const applyScenario = useCallback((row: FunnelSimulatorScenario, e: BusinessEconomics | null, r: ScaleReadinessResponse | null) => {
    const next = scenarioInputs(row);
    // Snapshots saved before the merge have no planner block: map their old cost lines.
    const base: SnapshotPlannerInputs = next.planner ?? {
      ...defaultPlannerInputs(),
      ...legacyPlannerCosts(next.paid),
      fixedSharePct: r?.funnel ? r.funnel.spend_share_pct : 100,
      worstRoas: positiveOrNull(round(r?.funnel?.worst_week_roas, 2)),
    };
    setInputs(next);
    setPlanner(withBusiness(base, e));
    setScenarioId(row.id);
    setScenarioName(row.name);
  }, []);

  const startNew = useCallback(() => {
    const { baselines: b, econ: e, readiness: r } = ctx.current;
    const fresh = freshInputs(b, e, r);
    setInputs(fresh.inputs);
    setPlanner(fresh.planner);
    setScenarioId('');
    setScenarioName('Untitled');
  }, [freshInputs]);

  const loadReadiness = useCallback(async () => {
    if (!isPaid || !funnelId) return;
    try {
      const r = await apiClient.getScaleReadiness(undefined, funnelId);
      setReadiness(r);
      ctx.current.readiness = r;
    } catch {
      /* keep the last verdict */
    }
  }, [isPaid, funnelId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setSavedNote(null);
    setSaveError(null);
    Promise.allSettled([
      apiClient.listFunnelSimulatorScenarios(),
      apiClient.getFunnelSimulatorBaselines({ days: LOOKBACK_DAYS, mtd: false, funnel_id: funnelId }),
      isPaid ? apiClient.getBusinessEconomics() : Promise.resolve(null),
      isPaid && funnelId ? apiClient.getScaleReadiness(undefined, funnelId) : Promise.resolve(null),
    ]).then(([s, b, e, r]) => {
      if (cancelled) return;
      const rows = s.status === 'fulfilled' ? s.value.filter((row) => scenarioInScope(row, scope)) : [];
      const bv = b.status === 'fulfilled' ? b.value : null;
      const ev = e.status === 'fulfilled' ? e.value : null;
      const rv = r.status === 'fulfilled' ? r.value : null;
      const denied = [e, r].some((x) => x.status === 'rejected' && (x.reason as any)?.response?.status === 403);
      if (b.status === 'rejected') setLoadError(formatApiError(b.reason, 'Could not load historic averages.'));
      ctx.current = { baselines: bv, econ: ev, readiness: rv };
      setScenarios(rows);
      setBaselines(bv);
      setEcon(ev);
      setReadiness(rv);
      setRestricted(denied);
      // The one the scorecard compares to; else the one remembered for this funnel.
      const wantId = initialScenarioId || activeSnapshotId(mode, funnelId);
      const preferred = wantId ? rows.find((row) => row.id === wantId) : undefined;
      if (preferred) applyScenario(preferred, ev, rv);
      else {
        const fresh = freshInputs(bv, ev, rv);
        setInputs(fresh.inputs);
        setPlanner(fresh.planner);
        setScenarioId('');
        setScenarioName('Untitled');
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
    // initialScenarioId only matters on the first load for this funnel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, funnelId]);

  // The panel stays mounted while the scorecard is showing, so a snapshot picked there
  // in Compare to has to be applied here too (before, the panel remounted and read it).
  const lastInitialId = useRef(initialScenarioId);
  useEffect(() => {
    if (loading || lastInitialId.current === initialScenarioId) return;
    lastInitialId.current = initialScenarioId;
    if ((initialScenarioId || '') === scenarioId) return;
    const row = initialScenarioId ? scenarios.find((r) => r.id === initialScenarioId) : undefined;
    if (row) applyScenario(row, econ, readiness);
    else startNew();
    // Reacts to the picked id only; the rest is read as of that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialScenarioId, loading]);

  const paidOut = useMemo(() => calculatePaidVsl(inputs.paid), [inputs.paid]);
  const organicOut = useMemo(() => calculateOrganicDm(inputs.organic), [inputs.organic]);

  function patchPaid(patch: Partial<PaidVslInputs>) {
    setInputs((prev) => ({ ...prev, paid: { ...prev.paid, ...patch } }));
  }
  function patchOrganic(patch: Partial<OrganicDmInputs>) {
    setInputs((prev) => ({ ...prev, organic: { ...prev.organic, ...patch } }));
  }
  function patchPlanner(patch: Partial<SnapshotPlannerInputs>) {
    setPlanner((prev) => ({ ...prev, ...patch }));
  }

  // Living costs count toward break-even when the business says so (owners/admins only see them).
  const livingInFixed = econ?.include_living_in_breakeven ? econ.living_expenses ?? 0 : 0;
  const businessFixed = (planner.fixedMonthly ?? 0) + livingInFixed;
  const sharePct = Math.max(0, Math.min(planner.fixedSharePct ?? 100, 100));
  const funnelFixed = (businessFixed * sharePct) / 100;

  const plannerInputs: PlannerInputs | null = useMemo(() => {
    const spend = paidOut.monthlyAdSpend;
    const revenue = paidOut.revenue;
    if (spend == null || spend <= 0 || revenue == null || revenue <= 0) return null;
    const roas = revenue / spend;
    const worst = planner.worstRoas;
    return {
      monthlySpend: spend,
      roas,
      fixedMonthly: funnelFixed,
      variablePct: planner.variablePct,
      // Renewals belong to the business, not one funnel's ads.
      recurringCash: 0,
      decay: planner.decay ?? DEFAULT_DECAY,
      worstRatio: worst != null && worst >= 0 ? Math.min(1, worst / roas) : DEFAULT_WORST_RATIO,
    };
  }, [paidOut.monthlyAdSpend, paidOut.revenue, funnelFixed, planner.variablePct, planner.decay, planner.worstRoas]);

  const be = plannerInputs ? breakEvenRoas(plannerInputs.monthlySpend, plannerInputs.fixedMonthly, plannerInputs.variablePct) : null;
  const zone = plannerInputs ? gapZone(plannerInputs.roas, be) : null;
  const profit = plannerInputs
    ? monthlyProfit(plannerInputs.monthlySpend, plannerInputs.roas, plannerInputs.fixedMonthly, plannerInputs.variablePct, 0)
    : null;
  const variableCost =
    paidOut.revenue != null ? (paidOut.revenue * Math.max(0, Math.min(planner.variablePct ?? 0, 99))) / 100 : null;
  const cushion =
    econ && (econ.cash_reserves != null || econ.tax_reserve != null) ? (econ.cash_reserves ?? 0) + (econ.tax_reserve ?? 0) : null;

  // Runway uses the business's monthly burn (fixed + living), same as the actuals verdict.
  const burn = (planner.fixedMonthly ?? 0) + (econ?.living_expenses ?? 0);
  const runway = cushion != null && burn > 0 ? cushion / burn : null;
  const peak = plannerInputs ? profitMaxSpend(plannerInputs) : null;
  const plan = plannerInputs
    ? spendAdvice({
        monthlySpend: plannerInputs.monthlySpend,
        roas: plannerInputs.roas,
        breakeven: be,
        runwayMonths: runway,
        cushion,
        monthlyBurn: burn,
        risk: econ?.risk_tolerance ?? 'balanced',
        targetDaily: peak != null ? peak / 30 : null,
      })
    : null;

  // Same comparison syncBusiness() uses, so the warning shows exactly when Save will write org-wide costs.
  const orgCostsChanged =
    isPaid &&
    !restricted &&
    econ != null &&
    (planner.fixedMonthly !== econ.fixed_monthly_costs ||
      planner.variablePct !== econ.variable_cost_pct ||
      planner.decay !== econ.roas_decay);

  /** Write business-wide numbers back so every funnel's next snapshot starts with them. */
  async function syncBusiness(): Promise<boolean> {
    if (!isPaid || restricted || !econ) return false;
    const patch: Record<string, number | null> = {};
    if (planner.fixedMonthly !== econ.fixed_monthly_costs) patch.fixed_monthly_costs = planner.fixedMonthly;
    if (planner.variablePct !== econ.variable_cost_pct) patch.variable_cost_pct = planner.variablePct;
    if (planner.decay !== econ.roas_decay) patch.roas_decay = planner.decay;
    if (!Object.keys(patch).length) return false;
    const row = await apiClient.putBusinessEconomics(patch);
    setEcon(row);
    ctx.current.econ = row;
    setBusinessKey((k) => k + 1);
    void loadReadiness();
    return true;
  }

  async function save(asNew: boolean) {
    let name = scenarioName.trim() || 'Untitled';
    if (asNew) {
      const typed = window.prompt('Snapshot name', `${name} copy`);
      if (!typed?.trim()) return;
      name = typed.trim();
    }
    if (isPaid && planner.variablePct != null && planner.variablePct > 95) {
      setSaveError('Variable costs must be under 95% of revenue.');
      return;
    }
    if (isPaid && planner.decay != null && planner.decay > 2) {
      setSaveError('ROAS decay must be between 0 and 2.');
      return;
    }
    setSaving(true);
    setSaveError(null);
    setSavedNote(null);
    const payload = {
      name,
      mode,
      funnel_id: funnelId,
      lookback_days: LOOKBACK_DAYS,
      inputs: isPaid ? { ...inputs, planner } : { paid: inputs.paid, organic: inputs.organic },
    };
    try {
      const row =
        scenarioId && !asNew
          ? await apiClient.updateFunnelSimulatorScenario(scenarioId, payload)
          : await apiClient.createFunnelSimulatorScenario(payload);
      setScenarios((prev) => (prev.some((s) => s.id === row.id) ? prev.map((s) => (s.id === row.id ? row : s)) : [row, ...prev]));
      setScenarioId(row.id);
      setScenarioName(row.name);
      onSaved?.(row);
      try {
        const synced = await syncBusiness();
        setSavedNote(synced ? 'Saved · business costs updated for every funnel' : 'Saved');
      } catch (err: unknown) {
        setSaveError(formatApiError(err, 'Snapshot saved, but the business costs could not be updated.'));
      }
    } catch (err: unknown) {
      setSaveError(formatApiError(err, 'Failed to save snapshot.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!scenarioId) return;
    if (!window.confirm('Delete this snapshot?')) return;
    setSaving(true);
    try {
      await apiClient.deleteFunnelSimulatorScenario(scenarioId);
      setScenarios((prev) => prev.filter((s) => s.id !== scenarioId));
      onDeleted?.(scenarioId);
      startNew();
    } catch {
      setSaveError('Failed to delete snapshot.');
    } finally {
      setSaving(false);
    }
  }

  const f = baselines?.fields;

  if (loading) {
    return <div className="glass-card rounded-xl border border-white/10 p-6 text-sm text-gray-500">Loading snapshots…</div>;
  }

  return (
    <div className="space-y-4">
      {/* Snapshot bar */}
      <div className="glass-card rounded-xl border border-white/10 px-3 py-2.5 flex flex-wrap items-center gap-2">
        <select
          value={scenarioId}
          onChange={(e) => {
            const row = scenarios.find((s) => s.id === e.target.value);
            if (row) applyScenario(row, econ, readiness);
            else startNew();
          }}
          aria-label="Snapshot"
          className="text-xs rounded-md bg-white/80 dark:bg-black/30 border border-gray-200 dark:border-white/10 px-2 py-1.5 text-gray-800 dark:text-gray-100 min-w-[9rem] max-w-[14rem]"
        >
          <option value="">New snapshot</option>
          {scenarios.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <input
          value={scenarioName}
          onChange={(e) => setScenarioName(e.target.value)}
          placeholder="Snapshot name"
          aria-label="Snapshot name"
          className="text-xs rounded-md bg-white/80 dark:bg-black/30 border border-gray-200 dark:border-white/10 px-2 py-1.5 text-gray-800 dark:text-gray-100 w-40"
        />
        <button
          type="button"
          onClick={() => void save(false)}
          disabled={saving}
          className="px-2.5 py-1.5 text-[11px] font-semibold rounded-md bg-primary-600 hover:bg-primary-700 text-white disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save snapshot'}
        </button>
        <button
          type="button"
          onClick={() => void save(true)}
          disabled={saving}
          className="px-2.5 py-1.5 text-[11px] font-semibold rounded-md text-gray-600 dark:text-gray-300 hover:bg-gray-200/60 dark:hover:bg-white/10"
        >
          Save as
        </button>
        {scenarioId ? (
          <button
            type="button"
            onClick={() => void handleDelete()}
            disabled={saving}
            className="px-2.5 py-1.5 text-[11px] font-semibold rounded-md text-rose-500 hover:bg-rose-500/10"
          >
            Delete
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => baselines && setInputs((prev) => applyHistoric(prev, baselines))}
          disabled={!baselines}
          title={baselines ? `Average window ${baselines.lookback_start} → ${baselines.lookback_end}` : undefined}
          className="ml-auto px-2.5 py-1.5 text-[11px] font-semibold rounded-md border border-primary-400/40 text-primary-700 dark:text-primary-300 hover:bg-primary-500/10 disabled:opacity-50"
        >
          Use 30-day averages
        </button>
        {baselines ? (
          <span className="w-full text-xs text-gray-500 dark:text-gray-400">
            Historic rates are the last 30 days ({formatDay(baselines.lookback_start)} – {formatDay(baselines.lookback_end)}),
            not the date range picked for the rest of this page.
          </span>
        ) : null}
        {orgCostsChanged ? (
          <span className="w-full text-xs text-amber-700 dark:text-amber-300">
            Saving also updates fixed costs, variable costs and drop-off for every funnel in this business.
          </span>
        ) : null}
        {savedNote ? <span className="w-full text-[11px] text-emerald-600 dark:text-emerald-400">{savedNote}</span> : null}
        {saveError ? <span className="w-full text-[11px] text-rose-500">{saveError}</span> : null}
        {loadError ? <span className="w-full text-[11px] text-amber-600">{loadError}</span> : null}
      </div>

      {isPaid ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            <KpiCard label="Monthly revenue" value={formatUsd(paidOut.revenue)} sub={`${formatNum(paidOut.sales)} sales`} />
            <KpiCard
              label="Monthly profit"
              value={profit == null ? '—' : usd0(profit)}
              sub="after ad spend, fixed and variable costs"
              tone={profit == null ? undefined : profit >= 0 ? 'good' : 'bad'}
            />
            <KpiCard label="Back per $1 in ads" value={paidOut.roas != null ? `$${paidOut.roas.toFixed(2)}` : '—'} sub={slice?.roas != null ? `real: $${slice.roas.toFixed(2)}` : undefined} />
            <KpiCard
              label="Need per $1 to break even"
              value={be != null ? `$${be.toFixed(2)}` : '—'}
              sub={zone ? ZONE_STYLE[zone.zone].label : undefined}
              tone={zone ? (zone.gapPct >= 0 ? 'good' : 'bad') : undefined}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <Section title="Ads">
              <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3 gap-3">
                <NumField
                  label="Daily ad spend"
                  prefix="$"
                  placeholder="300"
                  value={inputs.paid.dailyAdSpend}
                  onChange={(v) => patchPaid({ dailyAdSpend: v })}
                  hint={slice && slice.monthly_spend > 0 ? `Actual ${usd0(slice.monthly_spend / 30)}/day` : undefined}
                />
                <NumField label="CPC" prefix="$" placeholder="2.70" value={inputs.paid.cpc} onChange={(v) => patchPaid({ cpc: v })} />
                <NumField
                  label="Landing page conv."
                  suffix="%"
                  placeholder="7"
                  value={inputs.paid.lpConvPct}
                  onChange={(v) => patchPaid({ lpConvPct: v })}
                  hint={fieldHint(f?.lp_conv_pct)}
                />
              </div>
              <div className="mt-3 border-t border-gray-200/50 dark:border-white/10 pt-2 space-y-0.5">
                <OutRow label="Monthly ad spend" value={formatUsd(paidOut.monthlyAdSpend)} />
                <OutRow label="Daily visitors" value={formatNum(paidOut.dailyVisitors, 0)} />
                <OutRow label="Cost per lead" value={formatUsd(paidOut.cpl, { cents: true })} />
                <OutRow label="Leads / mo" value={formatNum(paidOut.monthlyLeads, 0)} />
              </div>
            </Section>

            <Section title="Sales funnel">
              <div className="grid grid-cols-2 gap-3">
                <NumField
                  label="% Book call"
                  suffix="%"
                  placeholder="30"
                  value={inputs.paid.bookCallPct}
                  onChange={(v) => patchPaid({ bookCallPct: v })}
                  hint={fieldHint(f?.book_call_pct) || 'New funnel leads who booked'}
                />
                <NumField
                  label="% Show"
                  suffix="%"
                  placeholder="60"
                  value={inputs.paid.showPct}
                  onChange={(v) => patchPaid({ showPct: v })}
                  hint={fieldHint(f?.show_pct)}
                />
                <NumField
                  label="% Close"
                  suffix="%"
                  placeholder="40"
                  value={inputs.paid.closePct}
                  onChange={(v) => patchPaid({ closePct: v })}
                  hint={fieldHint(f?.close_pct)}
                />
                <NumField
                  label="Cash per close"
                  prefix="$"
                  placeholder="6000"
                  value={inputs.paid.aov}
                  onChange={(v) => patchPaid({ aov: v })}
                  hint={fieldHint(f?.aov)}
                />
              </div>
              <div className="mt-3 border-t border-gray-200/50 dark:border-white/10 pt-2 space-y-0.5">
                <OutRow label="Booked calls / mo" value={formatNum(paidOut.booked, 0)} />
                <OutRow label="Live calls / mo" value={formatNum(paidOut.showed, 0)} />
                <OutRow label="Sales / mo" value={formatNum(paidOut.sales)} emphasize />
                <OutRow label="Cost per call" value={formatUsd(paidOut.costPerCall)} />
                <OutRow label="CPA" value={formatUsd(paidOut.cpa)} />
              </div>
            </Section>

            <Section
              title="Costs & scale"
              subtitle={
                restricted
                  ? 'Only owners and admins can change business costs. This snapshot keeps its own copy.'
                  : 'Fixed costs, variable % and drop-off are shared by every funnel.'
              }
            >
              <div className="grid grid-cols-2 gap-3">
                <NumField
                  label="Business fixed costs / mo"
                  prefix="$"
                  placeholder="10000"
                  value={planner.fixedMonthly}
                  onChange={(v) => patchPlanner({ fixedMonthly: v })}
                  hint={livingInFixed > 0 ? `+ ${usd0(livingInFixed)} living costs` : 'Software, team, rent'}
                />
                <NumField
                  label="This funnel's share"
                  suffix="%"
                  placeholder="100"
                  value={planner.fixedSharePct}
                  onChange={(v) => patchPlanner({ fixedSharePct: v })}
                  hint={slice ? `Actual share of paid spend: ${slice.spend_share_pct}%` : undefined}
                />
                <NumField
                  label="Variable costs"
                  suffix="%"
                  placeholder="15"
                  value={planner.variablePct}
                  onChange={(v) => patchPlanner({ variablePct: v })}
                  hint="Commission + processor + delivery"
                />
                <NumField
                  label="Worst week: back per $1"
                  suffix="x"
                  value={planner.worstRoas}
                  onChange={(v) => patchPlanner({ worstRoas: v })}
                  hint={slice?.worst_week_roas != null ? `Real worst week: $${slice.worst_week_roas.toFixed(2)}` : 'Blank = assume it halves'}
                />
                <NumField
                  label="Drop-off as spend grows"
                  placeholder={String(DEFAULT_DECAY)}
                  value={planner.decay}
                  onChange={(v) => patchPlanner({ decay: v })}
                  hint="0.5 is typical. Higher = returns fall faster."
                />
                <NumField
                  label="Days in month"
                  placeholder="30"
                  value={inputs.paid.daysInMonth}
                  onChange={(v) => patchPaid({ daysInMonth: v ?? 30 })}
                />
              </div>
              <div className="mt-3 border-t border-gray-200/50 dark:border-white/10 pt-2 space-y-0.5">
                <OutRow label="Fixed costs on this funnel" value={usd0(funnelFixed)} />
                <OutRow label="Variable costs" value={formatUsd(variableCost)} />
              </div>
            </Section>
          </div>

          {/* The model comes first; advice from real results follows it. */}
          {restricted ? null : <SnapshotVerdict readiness={readiness} plan={plan} onEditBusiness={() => setBusinessOpen(true)} />}

          {plannerInputs ? (
            <SnapshotPlanner
              inputs={plannerInputs}
              cushion={cushion}
              slice={slice}
              targetCostPerCall={readiness?.target_cost_per_call ?? null}
              goalProfit={planner.goalProfit}
              goalMonths={planner.goalMonths}
              growthPct={planner.growthPct}
              onGoalChange={patchPlanner}
            />
          ) : (
            <p className="glass-card rounded-xl border border-white/10 p-4 text-sm text-gray-500 dark:text-gray-400">
              Enter daily ad spend, CPC and the funnel rates to see break-even, spend vs profit and the goal path.
            </p>
          )}

          {restricted ? null : (
            <section className="glass-card rounded-xl border border-white/10">
              <button
                type="button"
                onClick={() => setBusinessOpen((o) => !o)}
                aria-expanded={businessOpen}
                className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-gray-900 dark:text-gray-100">Your business</span>
                  <span className="block text-xs text-gray-500 dark:text-gray-400 truncate">
                    Reserves, living costs, risk tolerance and target cost per call. Saved for every funnel.
                  </span>
                </span>
                <span className="text-xs text-gray-500" aria-hidden>
                  {businessOpen ? '▲' : '▼'}
                </span>
              </button>
              {businessOpen ? (
                <div className="border-t border-white/10 px-4 py-4">
                  <BusinessEconomicsSettings
                    key={businessKey}
                    embedded
                    onSaved={(row) => {
                      setEcon(row);
                      ctx.current.econ = row;
                      setPlanner((p) => withBusiness(p, row));
                      void loadReadiness();
                    }}
                  />
                </div>
              ) : null}
            </section>
          )}
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            <KpiCard label="Cash goal" value={formatUsd(organicOut.ccGoal)} />
            <KpiCard label="Closes needed" value={formatNum(organicOut.closesNeeded)} />
            <KpiCard label="Convos / day" value={formatNum(organicOut.dailyConvos)} />
            <KpiCard label="Bookings / day" value={formatNum(organicOut.dailyBookings)} />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <Section title="Goals">
              <div className="flex gap-1 mb-3">
                {(
                  [
                    ['cash', 'Cash collected'],
                    ['commission', 'Commission'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => patchOrganic({ goalMode: id })}
                    className={`px-2 py-1 text-[11px] font-semibold rounded ${
                      inputs.organic.goalMode === id ? 'bg-primary-500/20 text-primary-800 dark:text-primary-200' : 'text-gray-500'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {inputs.organic.goalMode === 'commission' ? (
                <div className="space-y-3">
                  <NumField
                    label="Monthly commission goal"
                    prefix="$"
                    placeholder="5000"
                    value={inputs.organic.commissionGoal}
                    onChange={(v) => patchOrganic({ commissionGoal: v })}
                  />
                  <NumField
                    label="Commission %"
                    suffix="%"
                    placeholder="5"
                    value={inputs.organic.commissionPct}
                    onChange={(v) => patchOrganic({ commissionPct: v })}
                  />
                </div>
              ) : (
                <NumField
                  label="Monthly cash-collected goal"
                  prefix="$"
                  placeholder="100000"
                  value={inputs.organic.cashCollectedGoal}
                  onChange={(v) => patchOrganic({ cashCollectedGoal: v })}
                />
              )}
              <div className="mt-3 space-y-3">
                <NumField
                  label="AOV / cash per close"
                  prefix="$"
                  placeholder="3500"
                  value={inputs.organic.aov}
                  onChange={(v) => patchOrganic({ aov: v })}
                  hint={fieldHint(f?.aov)}
                />
                <NumField
                  label="Days in month"
                  placeholder="30"
                  value={inputs.organic.daysInMonth}
                  onChange={(v) => patchOrganic({ daysInMonth: v ?? 30 })}
                />
              </div>
              <div className="mt-3 border-t border-gray-200/50 dark:border-white/10 pt-2 space-y-0.5">
                <OutRow label="CC goal" value={formatUsd(organicOut.ccGoal)} emphasize />
                <OutRow label="Closes needed" value={formatNum(organicOut.closesNeeded)} emphasize />
              </div>
            </Section>
            <Section title="Conversion rates">
              <div className="space-y-3">
                <NumField
                  label="Convo → Book"
                  suffix="%"
                  placeholder="5"
                  value={inputs.organic.convoToBookPct}
                  onChange={(v) => patchOrganic({ convoToBookPct: v })}
                  hint={fieldHint(f?.convo_to_book_pct)}
                />
                <NumField
                  label="Pitch → Book"
                  suffix="%"
                  placeholder="80"
                  value={inputs.organic.pitchToBookPct}
                  onChange={(v) => patchOrganic({ pitchToBookPct: v })}
                  hint={fieldHint(f?.pitch_to_book_pct)}
                />
                <NumField
                  label="Qualified bookings"
                  suffix="%"
                  placeholder="100"
                  value={inputs.organic.qualifiedBookingsPct}
                  onChange={(v) => patchOrganic({ qualifiedBookingsPct: v })}
                />
                <NumField
                  label="Show-up"
                  suffix="%"
                  placeholder="90"
                  value={inputs.organic.showPct}
                  onChange={(v) => patchOrganic({ showPct: v })}
                  hint={fieldHint(f?.show_pct)}
                />
                <NumField
                  label="Close"
                  suffix="%"
                  placeholder="50"
                  value={inputs.organic.closePct}
                  onChange={(v) => patchOrganic({ closePct: v })}
                  hint={fieldHint(f?.close_pct)}
                />
              </div>
            </Section>
            <Section title="Required activity" subtitle="Back-solved with show × close.">
              <div className="space-y-0.5">
                <OutRow label="Convos / mo" value={formatNum(organicOut.convos, 0)} emphasize />
                <OutRow label="Calls pitched / mo" value={formatNum(organicOut.callsPitched)} />
                <OutRow label="Calls booked / mo" value={formatNum(organicOut.callsBooked)} />
                <OutRow label="Calls taken / mo" value={formatNum(organicOut.callsTaken)} />
                <OutRow label="Convos / day" value={formatNum(organicOut.dailyConvos)} emphasize />
                <OutRow label="Pitches / day" value={formatNum(organicOut.dailyPitched)} />
                <OutRow label="Bookings / day" value={formatNum(organicOut.dailyBookings)} />
              </div>
              <div className="mt-4 pt-3 border-t border-gray-200/50 dark:border-white/10">
                <NumField
                  label="Forward check: daily convos"
                  placeholder="37"
                  value={inputs.organic.dailyConvosOverride}
                  onChange={(v) => patchOrganic({ dailyConvosOverride: v })}
                  hint="Optional: project closes from actual daily volume"
                />
                {inputs.organic.dailyConvosOverride != null ? (
                  <div className="mt-2 space-y-0.5">
                    <OutRow label="Projected booked" value={formatNum(organicOut.forwardBooked)} />
                    <OutRow label="Projected sales" value={formatNum(organicOut.forwardSales)} />
                    <OutRow label="Projected revenue" value={formatUsd(organicOut.forwardRevenue)} positive />
                  </div>
                ) : null}
              </div>
            </Section>
          </div>
        </>
      )}
    </div>
  );
}
