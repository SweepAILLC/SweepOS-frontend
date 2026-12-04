'use client';

import { useMemo } from 'react';
import type { KpiDailyEntry, MetricThreshold } from '@/types/kpi';
import {
  DEFAULT_THRESHOLDS,
  METRIC_TO_THRESHOLD,
  formatKpiValue,
  kpiTierBadgeClass,
  kpiTierDotClass,
  tierForMetric,
} from '@/lib/kpiBenchmarks';

interface Props {
  entries: KpiDailyEntry[];
  thresholds: Record<string, MetricThreshold>;
  /** Inclusive YYYY-MM-DD window; entries outside it are ignored. */
  start: string;
  end: string;
}

type Totals = {
  outreach_sent: number;
  respondents: number;
  calls_booked: number;
  calls_taken: number;
  closes: number;
};

/**
 * The calendar's "Color by" rate metrics as range-level tiles, shaded with the same
 * benchmark tiers (strong / okay / weak). Rates are ratios of the range's sums
 * (same formulas as backend schemas/kpi.compute_rates), not averages of daily %s.
 */
const TILES: Array<{
  id: 'outreach_reply_pct' | 'convo_to_booking_pct' | 'show_up_pct' | 'closing_rate_pct';
  label: string;
  num: keyof Totals;
  den: keyof Totals;
  numLabel: string;
  denLabel: string;
}> = [
  { id: 'outreach_reply_pct', label: 'Reply %', num: 'respondents', den: 'outreach_sent', numLabel: 'replies', denLabel: 'outreach' },
  { id: 'convo_to_booking_pct', label: 'Convo→Book %', num: 'calls_booked', den: 'respondents', numLabel: 'booked', denLabel: 'leads' },
  { id: 'show_up_pct', label: 'Show-up %', num: 'calls_taken', den: 'calls_booked', numLabel: 'showed', denLabel: 'booked' },
  { id: 'closing_rate_pct', label: 'Close %', num: 'closes', den: 'calls_taken', numLabel: 'closes', denLabel: 'calls taken' },
];

export default function KpiRateTiles({ entries, thresholds, start, end }: Props) {
  const totals = useMemo<Totals>(() => {
    const t: Totals = { outreach_sent: 0, respondents: 0, calls_booked: 0, calls_taken: 0, closes: 0 };
    for (const e of entries) {
      const d = String(e.entry_date).slice(0, 10);
      if (d < start || d > end) continue;
      t.outreach_sent += e.outreach_sent ?? 0;
      t.respondents += e.respondents ?? 0;
      t.calls_booked += e.calls_booked ?? 0;
      t.calls_taken += e.calls_taken ?? 0;
      t.closes += e.closes ?? 0;
    }
    return t;
  }, [entries, start, end]);

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {TILES.map((tile) => {
        const den = totals[tile.den];
        const num = totals[tile.num];
        const pct = den > 0 ? (num / den) * 100 : null;
        const tier = tierForMetric(tile.id, pct, thresholds);
        const key = METRIC_TO_THRESHOLD[tile.id];
        const band = thresholds[key] ?? DEFAULT_THRESHOLDS[key];
        return (
          <div
            key={tile.id}
            className={`glass-card rounded-xl border border-white/10 p-3 ${tier ? kpiTierBadgeClass(tier) : ''}`}
            title={band ? `Target ${band.okay_min}–${band.strong_min}%+` : undefined}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-gray-600 dark:text-gray-300">{tile.label}</p>
              <span className={`h-2.5 w-2.5 rounded-full ${kpiTierDotClass(tier)}`} aria-hidden />
            </div>
            <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100">
              {formatKpiValue(pct == null ? null : Math.round(pct * 10) / 10, 'pct')}
            </p>
            <p className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
              {num.toLocaleString()} {tile.numLabel} / {den.toLocaleString()} {tile.denLabel}
            </p>
            {band ? (
              <p className="text-[10px] text-gray-500 dark:text-gray-400">
                Target {band.okay_min}–{band.strong_min}%{tier ? ` · ${tier}` : ''}
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
