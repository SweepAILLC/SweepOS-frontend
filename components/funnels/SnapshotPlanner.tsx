'use client';

import { useMemo } from 'react';
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ZONE_STYLE,
  spendAdvice,
  type SpendAction,
  type SpendAdvice,
  breakEvenRoas,
  gapZone,
  growthNeeded,
  marginalBreakEvenRoas,
  monthlyProfit,
  profitMaxSpend,
  projectGoal,
  ratio2,
  spendSweep,
  usd0,
  type PlannerInputs,
} from '@/lib/scalePlanner';
import type { ScaleFunnelSlice, ScaleReadinessResponse } from '@/types/businessEconomics';

/**
 * The planner half of a paid snapshot: break-even, spend vs profit and the goal path,
 * all driven by the snapshot's modeled spend and ROAS. Math lives in lib/scalePlanner.ts
 * (mirrors backend app/services/scale_planner.py).
 */

const PROFIT_COLOR = '#10b981';
const WORST_COLOR = '#f59e0b';
const CUSHION_COLOR = '#6366f1';
const GRID_STROKE = 'rgba(148, 163, 184, 0.2)';
const AXIS_TICK = { fill: '#94a3b8', fontSize: 11 };
// The tooltip box is always white, so pin its text dark: the label otherwise inherits
// the page's light dark-mode text and disappears.
const TOOLTIP_STYLE = {
  contentStyle: {
    borderRadius: 8,
    border: '1px solid rgba(148,163,184,0.3)',
    fontSize: 12,
    backgroundColor: '#ffffff',
    color: '#111827',
  },
  labelStyle: { color: '#111827', fontWeight: 600, marginBottom: 4 },
};

const ACTION_STYLE: Record<SpendAction, string> = {
  cut: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-400/40',
  hold: 'bg-sky-500/15 text-sky-800 dark:text-sky-200 border-sky-400/40',
  scale: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-400/40',
  unknown: 'bg-gray-500/15 text-gray-700 dark:text-gray-300 border-gray-400/40',
};

function AdviceBlock({ title, note, advice }: { title: string; note: string; advice: SpendAdvice }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`inline-flex items-center rounded-full border px-3 py-1 text-sm font-semibold ${ACTION_STYLE[advice.action]}`}>
          {advice.label}
        </span>
        <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">{title}</span>
        <span className="text-[11px] text-gray-500 dark:text-gray-400">{note}</span>
      </div>
      <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">{advice.headline}</p>
      {advice.steps.length ? (
        <ul className="list-disc pl-5 text-xs text-gray-600 dark:text-gray-400 space-y-0.5">
          {advice.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'good' | 'bad' }) {
  const toneCls =
    tone === 'good'
      ? 'text-emerald-600 dark:text-emerald-400'
      : tone === 'bad'
        ? 'text-red-600 dark:text-red-400'
        : 'text-gray-900 dark:text-white';
  return (
    <div className="glass-panel rounded-lg px-3 py-2 min-w-0">
      <div className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-gray-400 truncate">{label}</div>
      <div className={`text-lg font-bold tabular-nums truncate ${toneCls}`}>{value}</div>
      {sub ? <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate">{sub}</div> : null}
    </div>
  );
}

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="glass-card rounded-xl border border-white/10 p-4 min-w-0">
      <div className="mb-3 min-w-0">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">{title}</h3>
        {subtitle ? <p className="text-xs text-gray-500 dark:text-gray-400">{subtitle}</p> : null}
      </div>
      {children}
    </section>
  );
}

export function SnapshotVerdict({
  readiness,
  plan,
  onEditBusiness,
}: {
  readiness: ScaleReadinessResponse | null;
  /** The same advice for this snapshot's modeled numbers. */
  plan: SpendAdvice | null;
  onEditBusiness: () => void;
}) {
  const r = readiness?.readiness;
  const now: SpendAdvice = r
    ? spendAdvice({
        monthlySpend: r.monthly_spend,
        roas: r.current_roas,
        breakeven: r.breakeven_roas,
        runwayMonths: r.runway_months,
        cushion: r.cushion,
        monthlyBurn: r.monthly_burn,
        risk: r.risk_tolerance,
        targetDaily: r.recommended_daily_spend,
        actuals: true,
      })
    : { action: 'unknown', label: 'Need more data', headline: 'Log your ad spend and the cash it brings in for 4 weeks to get advice.', steps: [] };
  return (
    <section className="glass-card rounded-xl border border-white/10 p-4">
      <div className="flex flex-col lg:flex-row gap-4">
        <div className="flex-1 min-w-0 space-y-4">
          <AdviceBlock title="What to do now" note="Based on your real results, last 4 weeks" advice={now} />
          {plan ? <AdviceBlock title="If this snapshot comes true" note="Based on the numbers below" advice={plan} /> : null}
          {readiness && !readiness.configured ? (
            <p className="text-xs text-amber-700 dark:text-amber-300">
              Add your cash reserves and costs so this advice is accurate.{' '}
              <button type="button" className="underline font-semibold" onClick={onEditBusiness}>
                Add business numbers
              </button>
            </p>
          ) : null}
        </div>
        <div className="grid grid-cols-2 gap-2 lg:w-[22rem] content-start">
          <Stat label="Spending now" value={`${usd0((readiness?.trailing.monthly_spend ?? 0) / 30)}/day`} sub="last 4 weeks" />
          <Stat
            label="Suggested spend"
            value={r?.recommended_daily_spend != null ? `${usd0(r.recommended_daily_spend)}/day` : '—'}
            sub={r?.recommended_expected_profit != null ? `${usd0(r.recommended_expected_profit)}/mo profit` : undefined}
          />
          <Stat
            label="If it goes badly"
            value={usd0(r?.recommended_worst_profit)}
            sub="profit in a bad month"
            tone={(r?.recommended_worst_profit ?? 0) >= 0 ? 'good' : 'bad'}
          />
          <Stat
            label="Cash lasts"
            value={r?.runway_months != null ? `${r.runway_months} months` : '—'}
            sub={`aim for ${r?.reserve_floor_months ?? 6}+ months`}
          />
        </div>
      </div>
    </section>
  );
}

export default function SnapshotPlanner({
  inputs,
  cushion,
  slice,
  targetCostPerCall,
  goalProfit,
  goalMonths,
  growthPct,
  onGoalChange,
}: {
  inputs: PlannerInputs;
  /** Cash reserves + tax set-aside; null when unknown (members, or not set). */
  cushion: number | null;
  /** This funnel's actuals (consistency card). */
  slice: ScaleFunnelSlice | null;
  targetCostPerCall: number | null;
  goalProfit: number | null;
  goalMonths: number;
  growthPct: number;
  onGoalChange: (patch: { goalProfit?: number | null; goalMonths?: number; growthPct?: number }) => void;
}) {
  const be = breakEvenRoas(inputs.monthlySpend, inputs.fixedMonthly, inputs.variablePct);
  const zone = gapZone(inputs.roas, be);
  const profitNow = monthlyProfit(inputs.monthlySpend, inputs.roas, inputs.fixedMonthly, inputs.variablePct, inputs.recurringCash);
  const sweep = useMemo(() => spendSweep(inputs), [inputs]);
  const peakSpend = profitMaxSpend(inputs);
  const plan = useMemo(
    () => projectGoal(inputs, { growthPct, months: goalMonths, goalProfit: goalProfit ?? Infinity, startCushion: cushion }),
    [inputs, growthPct, goalMonths, goalProfit, cushion]
  );
  const needed = useMemo(
    () => (goalProfit != null ? growthNeeded(inputs, { months: goalMonths, goalProfit }) : null),
    [inputs, goalProfit, goalMonths]
  );
  const volatility = slice?.cost_per_booking_volatility_pct ?? null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Card title="Break-even" subtitle="What each $1 in ads must bring back so you don't lose money">
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Break-even" value={be != null ? `$${be.toFixed(2)}` : '—'} sub="back per $1, at this spend" />
            <Stat
              label="Extra $1 pays off at"
              value={`$${marginalBreakEvenRoas(inputs.variablePct).toFixed(2)}`}
              sub="back per extra $1"
            />
            <Stat label="Back per $1" value={`$${inputs.roas.toFixed(2)}`} sub={slice?.roas != null ? `real: $${slice.roas.toFixed(2)}` : undefined} />
            <Stat label="Profit / month" value={usd0(profitNow)} tone={profitNow >= 0 ? 'good' : 'bad'} />
          </div>
          {zone ? (
            <div className={`mt-3 rounded-lg border px-3 py-2 text-sm ${ZONE_STYLE[zone.zone].cls}`}>
              <span className="font-semibold">
                {ZONE_STYLE[zone.zone].label} · {zone.gapPct > 0 ? '+' : ''}
                {zone.gapPct}% vs break-even
              </span>
              <div className="text-xs opacity-90">{ZONE_STYLE[zone.zone].hint}</div>
            </div>
          ) : null}
        </Card>

        <div className="xl:col-span-2 min-w-0">
          <Card title="How much to spend" subtitle="Profit at each daily budget. Each extra dollar brings back a bit less.">
            <div className="flex flex-wrap gap-x-4 gap-y-1 mb-2 text-xs text-gray-600 dark:text-gray-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-3 h-0.5" style={{ backgroundColor: PROFIT_COLOR }} /> Expected profit
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-3 border-t-2 border-dashed" style={{ borderColor: WORST_COLOR }} /> Worst case
              </span>
              {peakSpend ? (
                <span>
                  Most profit at about <strong className="tabular-nums">{usd0(peakSpend / 30)}/day</strong>. Don&apos;t go past it.
                </span>
              ) : null}
            </div>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={sweep} margin={{ left: 0, right: 12, top: 16, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID_STROKE} />
                  <XAxis
                    dataKey="daily"
                    type="number"
                    domain={['dataMin', 'dataMax']}
                    tick={AXIS_TICK}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => usd0(Number(v))}
                  />
                  <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={(v) => usd0(Number(v))} width={72} />
                  <Tooltip
                    {...TOOLTIP_STYLE}
                    labelFormatter={(_l, payload) => {
                      const p = payload?.[0]?.payload as (typeof sweep)[number] | undefined;
                      if (!p) return '';
                      return `Spend ${usd0(p.daily)}/day · each $1 brings back $${p.roas.toFixed(2)} · break-even $${p.breakeven != null ? p.breakeven.toFixed(2) : '—'}`;
                    }}
                    formatter={(value: number, name: string) => [usd0(value), name]}
                  />
                  <ReferenceLine y={0} stroke="#94a3b8" />
                  <ReferenceLine
                    x={inputs.monthlySpend / 30}
                    stroke={CUSHION_COLOR}
                    strokeDasharray="4 4"
                    label={{ value: 'snapshot', position: 'top', fill: CUSHION_COLOR, fontSize: 11 }}
                  />
                  <Line type="monotone" dataKey="profit" name="Expected profit" stroke={PROFIT_COLOR} strokeWidth={2} dot={{ r: 3 }} />
                  <Line
                    type="monotone"
                    dataKey="worstProfit"
                    name="Worst case"
                    stroke={WORST_COLOR}
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <details className="mt-2 text-xs">
              <summary className="cursor-pointer text-gray-600 dark:text-gray-300">Show table</summary>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-right tabular-nums">
                  <thead className="text-gray-500 dark:text-gray-400">
                    <tr>
                      <th className="text-left font-medium py-1">Spend</th>
                      <th className="font-medium">/ day</th>
                      <th className="font-medium">ROAS</th>
                      <th className="font-medium">Break-even</th>
                      <th className="font-medium">Profit</th>
                      <th className="font-medium">Worst case</th>
                    </tr>
                  </thead>
                  <tbody className="text-gray-800 dark:text-gray-200">
                    {sweep.map((p) => (
                      <tr key={p.multiple} className={p.multiple === 1 ? 'font-semibold' : ''}>
                        <td className="text-left py-0.5">{p.multiple}x</td>
                        <td>{usd0(p.daily)}</td>
                        <td>{ratio2(p.roas)}</td>
                        <td>{ratio2(p.breakeven)}</td>
                        <td className={p.profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
                          {usd0(p.profit)}
                        </td>
                        <td className={p.worstProfit >= 0 ? '' : 'text-red-600 dark:text-red-400'}>{usd0(p.worstProfit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </Card>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 min-w-0">
          <Card title="Path to your goal" subtitle="Raise spend by the same % each month and see when you hit your profit goal">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
              <label className="block min-w-0">
                <span className="block text-[11px] uppercase tracking-wide text-gray-500 dark:text-gray-400">Monthly profit goal</span>
                <div className="mt-1 flex items-center rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 focus-within:ring-2 focus-within:ring-indigo-500">
                  <span className="pl-2 text-xs text-gray-500">$</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    value={goalProfit ?? ''}
                    onChange={(e) => {
                      const n = e.target.value.trim() === '' ? null : Number(e.target.value);
                      onGoalChange({ goalProfit: n != null && Number.isFinite(n) ? n : null });
                    }}
                    className="w-full min-w-0 bg-transparent px-2 py-1.5 text-sm tabular-nums text-gray-900 dark:text-gray-100 outline-none"
                  />
                </div>
              </label>
              <label className="block">
                <span className="block text-[11px] uppercase tracking-wide text-gray-500 dark:text-gray-400">Within</span>
                <select
                  value={goalMonths}
                  onChange={(e) => onGoalChange({ goalMonths: Number(e.target.value) })}
                  className="mt-1 w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-sm text-gray-900 dark:text-gray-100"
                >
                  {[3, 6, 9, 12].map((m) => (
                    <option key={m} value={m}>
                      {m} months
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="block text-[11px] uppercase tracking-wide text-gray-500 dark:text-gray-400">
                  Spend growth: {growthPct}% / month
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={growthPct}
                  onChange={(e) => onGoalChange({ growthPct: Number(e.target.value) })}
                  className="mt-2 w-full accent-indigo-500"
                  aria-label="Monthly spend growth"
                />
              </label>
            </div>
            {goalProfit != null ? (
              <p className="mb-2 text-sm text-gray-700 dark:text-gray-200">
                {needed != null ? (
                  <>
                    Growing spend <strong>{needed}% a month</strong> reaches {usd0(goalProfit)}/mo profit within {goalMonths} months.
                    {plan?.hitsGoalAt ? ` At ${growthPct}%, you get there in month ${plan.hitsGoalAt}.` : ` ${growthPct}% isn't enough.`}
                  </>
                ) : (
                  <>
                    {usd0(goalProfit)}/mo isn&apos;t reachable in {goalMonths} months at this ROAS decay. Profit peaks around{' '}
                    {usd0(plan?.peakProfit)}. Improve the funnel rates or costs, not just spend.
                  </>
                )}
              </p>
            ) : null}
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={plan?.months ?? []} margin={{ left: 0, right: 12, top: 8, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID_STROKE} />
                  <XAxis dataKey="month" tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={(m) => `M${m}`} />
                  <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={(v) => usd0(Number(v))} width={72} />
                  <Tooltip
                    {...TOOLTIP_STYLE}
                    labelFormatter={(m, payload) => {
                      const p = payload?.[0]?.payload as { daily: number; roas: number } | undefined;
                      return `Month ${m}${p ? ` · spend ${usd0(p.daily)}/day · each $1 brings back $${p.roas.toFixed(2)}` : ''}`;
                    }}
                    formatter={(value: number, name: string) => [usd0(value), name]}
                  />
                  <ReferenceLine y={0} stroke="#94a3b8" />
                  {goalProfit != null ? <ReferenceLine y={goalProfit} stroke={PROFIT_COLOR} strokeDasharray="4 4" /> : null}
                  <Line type="monotone" dataKey="profit" name="Monthly profit" stroke={PROFIT_COLOR} strokeWidth={2} dot={{ r: 3 }} />
                  {cushion != null ? (
                    <Line type="monotone" dataKey="cushion" name="Cash cushion" stroke={CUSHION_COLOR} strokeWidth={2} dot={false} />
                  ) : null}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            {plan && cushion != null && plan.lowestCushion != null ? (
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                Cash cushion starts at {usd0(cushion)} and is lowest at {usd0(plan.lowestCushion)} on this path.
              </p>
            ) : null}
          </Card>
        </div>

        <Card title="How steady your results are" subtitle="How much your cost per booked call changes week to week">
          <Stat
            label="Cost per booking volatility"
            value={volatility != null ? `±${volatility}%` : '—'}
            sub={`${slice?.weeks_with_spend ?? 0} weeks with spend`}
          />
          <p className="mt-3 text-xs text-gray-600 dark:text-gray-400">
            {volatility == null
              ? 'Needs at least two weeks with ad spend and bookings.'
              : volatility <= 25
                ? 'Stable. Well-run call funnels hold within about ±20%, so you can plan spend with confidence.'
                : volatility <= 60
                  ? 'Moderate swings. Judge pushes over 7+ days, not single days.'
                  : 'Very volatile. Size pushes off the worst week, not the average.'}
          </p>
          {targetCostPerCall != null ? (
            <p className="mt-2 text-xs text-gray-600 dark:text-gray-400">
              Target cost per booked call: <strong>{usd0(targetCostPerCall)}</strong>. Ads that spend 3x this with no result get a
              Kill alert in Marketing Intel → Ads.
            </p>
          ) : null}
        </Card>
      </div>
    </div>
  );
}
