/**
 * Snapshot planner math (break-even, spend vs profit, goal path) — mirrors backend app/services/scale_planner.py so sliders
 * update live. Keep the two in step.
 *
 * profit(S)       = (S * ROAS + recurring) * (1 - v) - S - F
 * break-even(S)   = (1 + F / S) / (1 - v)        (covers fixed costs at this spend)
 * marginal BE     = 1 / (1 - v)                  (the next ad dollar pays for itself)
 * ROAS(S)         = ROAS0 * (S / S0) ^ -decay    (ROAS falls as spend grows; default 0.5)
 */

export const DEFAULT_DECAY = 0.5;
export const DEFAULT_WORST_RATIO = 0.5;

function frac(pct: number | null | undefined): number {
  if (pct == null || !Number.isFinite(pct)) return 0;
  return Math.max(0, Math.min(pct, 99)) / 100;
}

export function breakEvenRoas(monthlySpend: number, fixedMonthly: number, variablePct: number | null): number | null {
  const v = frac(variablePct);
  if (!(monthlySpend > 0) || v >= 1) return null;
  return (1 + Math.max(fixedMonthly || 0, 0) / monthlySpend) / (1 - v);
}

export function marginalBreakEvenRoas(variablePct: number | null): number {
  return 1 / (1 - frac(variablePct));
}

export function monthlyProfit(
  monthlySpend: number,
  roas: number,
  fixedMonthly: number,
  variablePct: number | null,
  recurringCash = 0
): number {
  const v = frac(variablePct);
  return (monthlySpend * roas + (recurringCash || 0)) * (1 - v) - monthlySpend - (fixedMonthly || 0);
}

export function roasAtSpend(spend: number, baseSpend: number, baseRoas: number, decay: number | null): number {
  if (!(spend > 0) || !(baseSpend > 0)) return baseRoas;
  const d = decay == null ? DEFAULT_DECAY : Math.max(0, decay);
  return baseRoas * Math.pow(spend / baseSpend, -d);
}

export type GapZone = 'losing' | 'danger' | 'hold' | 'push';

export function gapZone(roas: number | null, breakeven: number | null): { gapPct: number; zone: GapZone } | null {
  if (roas == null || breakeven == null || !(breakeven > 0)) return null;
  const gap = (roas - breakeven) / breakeven;
  const zone: GapZone = gap < 0 ? 'losing' : gap < 0.1 ? 'danger' : gap < 0.5 ? 'hold' : 'push';
  return { gapPct: Math.round(gap * 1000) / 10, zone };
}

/** Months of fixed + living costs to keep in reserve, by risk tolerance (backend FLOOR_MONTHS). */
export const FLOOR_MONTHS = { conservative: 9, balanced: 6, aggressive: 3 } as const;

/** Largest month-over-month spend step to suggest, by risk tolerance (backend MAX_STEP). */
export const MAX_STEP = { conservative: 1.5, balanced: 2, aggressive: 4 } as const;

export type SpendAction = 'cut' | 'hold' | 'scale' | 'unknown';

export interface SpendAdvice {
  action: SpendAction;
  /** Short instruction for the badge: "Cut spend", "Keep spend", "Scale spend". */
  label: string;
  /** The one thing to do, with the number. */
  headline: string;
  /** Why, and what moves you to the next step. */
  steps: string[];
}

function perDay(n: number): string {
  return `${usd0(n)}/day`;
}

/**
 * Plain-language spend advice. Same thresholds as the backend's verdict
 * (scale_planner.readiness): return under break-even + 10% or under 3 months of cash
 * means cut; under the cash floor for the risk level or under break-even + 50% means
 * keep; otherwise scale.
 */
export function spendAdvice(p: {
  monthlySpend: number;
  roas: number | null;
  breakeven: number | null;
  runwayMonths: number | null;
  cushion: number | null;
  monthlyBurn: number;
  risk?: keyof typeof FLOOR_MONTHS;
  /** Suggested daily spend when cutting or scaling (backend's, or the plan's profit peak). */
  targetDaily: number | null;
  /** Actuals: a 0x return usually means sales aren't tracked to the ads. */
  actuals?: boolean;
}): SpendAdvice {
  const risk = p.risk ?? 'balanced';
  const floor = FLOOR_MONTHS[risk] ?? 6;
  const now = p.monthlySpend / 30;
  const { roas, breakeven: be, runwayMonths: rw, cushion, monthlyBurn: burn } = p;
  if (!(p.monthlySpend > 0) || roas == null || be == null || !(be > 0)) {
    return {
      action: 'unknown',
      label: 'Need more data',
      headline: p.actuals
        ? 'Log your ad spend and the cash it brings in for 4 weeks to get advice.'
        : 'Fill in daily ad spend, CPC and the funnel rates to get advice.',
      steps: [],
    };
  }
  const gap = (roas - be) / be;
  const back = `Every $1 in ads brings back $${roas.toFixed(2)}. You need $${be.toFixed(2)} to break even.`;
  const saveTo = (months: number) => (cushion != null ? Math.max(0, months * burn - cushion) : null);

  if (gap < 0.1) {
    const target = p.targetDaily != null && p.targetDaily < now ? p.targetDaily : now / 2;
    if (p.actuals && roas === 0) {
      return {
        action: 'cut',
        label: 'Cut spend',
        headline: `Cut spend to ${perDay(target)} until sales from these ads show up here.`,
        steps: [
          `You spend ${usd0(p.monthlySpend)} a month on ads and $0 in sales is tagged to them.`,
          "If ad leads are buying, fix tracking or tag those buyers to this funnel. If not, the ads aren't working yet.",
        ],
      };
    }
    const moreCash = Math.max(0, 1.1 * be * p.monthlySpend - roas * p.monthlySpend);
    return {
      action: 'cut',
      label: 'Cut spend',
      headline: `Cut spend to ${perDay(target)}.`,
      steps: [
        back,
        `To keep spending ${perDay(now)}, bring in ${usd0(moreCash)} more a month: raise your close rate or price, or cut costs.`,
      ],
    };
  }
  if (rw != null && rw < 3) {
    return {
      action: 'cut',
      label: 'Cut spend',
      headline: `Cut spend and save cash. You only have ${rw.toFixed(1)} months of costs in the bank.`,
      steps: [`Save ${usd0(saveTo(3))} more to reach 3 months, and ${usd0(saveTo(floor))} more before you scale.`],
    };
  }
  if (rw != null && rw < floor) {
    return {
      action: 'hold',
      label: 'Keep spend',
      headline: `Keep spend at ${perDay(now)}. Save ${usd0(saveTo(floor))} more before you scale.`,
      steps: [back, `You have ${rw.toFixed(1)} months of costs saved. ${floor} months is the safe minimum at your risk level.`],
    };
  }
  if (gap < 0.5) {
    return {
      action: 'hold',
      label: 'Keep spend',
      headline: `Keep spend at ${perDay(now)}. Get each $1 to bring back $${(1.5 * be).toFixed(2)} before you scale.`,
      steps: [back, 'Raise your close rate, show rate or price to get there.'],
    };
  }
  const cap = now * (MAX_STEP[risk] ?? 2);
  const target = p.targetDaily != null ? Math.min(p.targetDaily, cap) : cap;
  if (!(target > now * 1.05)) {
    return {
      action: 'hold',
      label: 'Keep spend',
      headline: `Keep spend at ${perDay(now)}. Spending more here wouldn't add profit.`,
      steps: [back],
    };
  }
  const steps = [
    back,
    `Raise it over a week. If your cost per booked call climbs as fast as spend, go back to ${perDay(now)}.`,
  ];
  if (rw == null) steps.push('Add your cash reserves under "Your business" so this can be checked against a bad month.');
  return { action: 'scale', label: 'Scale spend', headline: `Raise spend to ${perDay(target)}.`, steps };
}

export const ZONE_STYLE: Record<GapZone, { label: string; cls: string; hint: string }> = {
  losing: {
    label: 'Losing money',
    cls: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-400/40',
    hint: 'Cut spend, or raise close rate or price.',
  },
  danger: {
    label: 'Barely breaking even',
    cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-400/40',
    hint: 'One bad week loses money. Cut spend until it improves.',
  },
  hold: {
    label: 'Profitable',
    cls: 'bg-sky-500/15 text-sky-800 dark:text-sky-200 border-sky-400/40',
    hint: 'Keep spend steady and improve the funnel before scaling.',
  },
  push: {
    label: 'Ready to scale',
    cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-400/40',
    hint: 'Plenty of margin. You can raise spend.',
  },
};

/** Coefficient of variation (stdev / mean) of the positive values, as a percent. */
export function volatilityPct(values: Array<number | null | undefined>): number | null {
  const clean = values.filter((v): v is number => v != null && Number.isFinite(v) && v > 0);
  if (clean.length < 2) return null;
  const mean = clean.reduce((a, b) => a + b, 0) / clean.length;
  if (!(mean > 0)) return null;
  const variance = clean.reduce((a, b) => a + (b - mean) ** 2, 0) / clean.length;
  return Math.round((Math.sqrt(variance) / mean) * 1000) / 10;
}

export interface PlannerInputs {
  monthlySpend: number;
  roas: number;
  fixedMonthly: number;
  variablePct: number | null;
  recurringCash: number;
  decay: number | null;
  /** worst ROAS as a share of current (0–1). */
  worstRatio: number;
}

export interface SweepPoint {
  multiple: number;
  spend: number;
  daily: number;
  roas: number;
  breakeven: number | null;
  profit: number;
  worstProfit: number;
}

export const SWEEP_MULTIPLES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6];

/** Profit at multiples of current spend, with ROAS decaying as spend grows. */
export function spendSweep(p: PlannerInputs, multiples = SWEEP_MULTIPLES): SweepPoint[] {
  return multiples.map((m) => {
    const spend = p.monthlySpend * m;
    const roas = roasAtSpend(spend, p.monthlySpend, p.roas, p.decay);
    return {
      multiple: m,
      spend,
      daily: spend / 30,
      roas,
      breakeven: breakEvenRoas(spend, p.fixedMonthly, p.variablePct),
      profit: monthlyProfit(spend, roas, p.fixedMonthly, p.variablePct, p.recurringCash),
      worstProfit: monthlyProfit(spend, roas * p.worstRatio, p.fixedMonthly, p.variablePct, p.recurringCash),
    };
  });
}

/**
 * Spend that maximises monthly profit under ROAS decay (0 < d < 1):
 * dP/dS = 0  =>  S* = ((1 - v) * ROAS0 * (1 - d) * S0^d) ^ (1 / d).
 * Null when decay is 0 (profit grows without bound) or ≥ 1 (any extra spend loses).
 */
export function profitMaxSpend(p: PlannerInputs): number | null {
  const d = p.decay == null ? DEFAULT_DECAY : p.decay;
  if (!(d > 0) || d >= 1 || !(p.monthlySpend > 0) || !(p.roas > 0)) return null;
  const v = frac(p.variablePct);
  const s = Math.pow((1 - v) * p.roas * (1 - d) * Math.pow(p.monthlySpend, d), 1 / d);
  return Number.isFinite(s) && s > 0 ? s : null;
}

export interface GoalMonth {
  month: number;
  spend: number;
  daily: number;
  roas: number;
  cash: number;
  profit: number;
  /** Reserves after this month's profit or loss. */
  cushion: number | null;
}

export interface GoalPlan {
  months: GoalMonth[];
  /** First month (1-based) whose profit reaches the goal, or null. */
  hitsGoalAt: number | null;
  lowestCushion: number | null;
  peakProfit: number;
}

/** Grow spend by `growthPct` every month for `months` months from today's numbers. */
export function projectGoal(
  p: PlannerInputs,
  opts: { growthPct: number; months: number; goalProfit: number; startCushion: number | null }
): GoalPlan {
  const out: GoalMonth[] = [];
  let cushion = opts.startCushion;
  let hitsGoalAt: number | null = null;
  let lowest: number | null = cushion;
  let peak = -Infinity;
  for (let i = 1; i <= opts.months; i += 1) {
    const spend = p.monthlySpend * Math.pow(1 + opts.growthPct / 100, i);
    const roas = roasAtSpend(spend, p.monthlySpend, p.roas, p.decay);
    const profit = monthlyProfit(spend, roas, p.fixedMonthly, p.variablePct, p.recurringCash);
    if (cushion != null) {
      cushion += profit;
      lowest = lowest == null ? cushion : Math.min(lowest, cushion);
    }
    if (hitsGoalAt == null && profit >= opts.goalProfit) hitsGoalAt = i;
    peak = Math.max(peak, profit);
    out.push({ month: i, spend, daily: spend / 30, roas, cash: spend * roas, profit, cushion });
  }
  return { months: out, hitsGoalAt, lowestCushion: lowest, peakProfit: peak };
}

/** Smallest monthly growth % (0–300, steps of 5) that reaches the goal within `months`, or null. */
export function growthNeeded(
  p: PlannerInputs,
  opts: { months: number; goalProfit: number }
): number | null {
  for (let g = 0; g <= 300; g += 5) {
    const plan = projectGoal(p, { growthPct: g, months: opts.months, goalProfit: opts.goalProfit, startCushion: null });
    if (plan.hitsGoalAt != null) return g;
  }
  return null;
}

export function usd0(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—';
  const sign = n < 0 ? '−' : '';
  return `${sign}$${Math.abs(Math.round(n)).toLocaleString()}`;
}

export function ratio2(n: number | null | undefined): string {
  return n == null || !Number.isFinite(n) ? '—' : `${n.toFixed(2)}x`;
}
