import { useState } from 'react';
import { formatKpiValue, trendClass, trendOf } from '@/lib/kpiFormat';
import type { FunnelScorecard, FunnelScorecardGroup, FunnelScorecardMetric } from '@/types/funnel';
import { PencilIcon } from '@/components/ui/primitives/icons';

/**
 * The Google Sheet, in the app: one unified table, no group-header divider rows —
 * every metric is a plain row, in the backend's fixed order, sharing one
 * Metric/Benchmark/week header. The ad-performance breakdown (creatives, campaign
 * toggle) is a slide-over (FunnelAdPerformanceDrawer) opened from the scorecard header,
 * not rows inside it.
 * Weeks are Mon-Sun columns, and the Benchmark column (average of the range's
 * complete weeks, or of the compare range's weeks when the date filter's compare
 * is on) sits next to the header.
 * Every week cell carries a green/red arrow against that benchmark; the current
 * week is shown muted, with no arrow, since its counts are still partial. Weeks that
 * haven't started yet still get a column (muted, labeled "upcoming") so the grid's
 * column count always matches the full month.
 * Count rows (leads, calls, cash, spend...) can be clicked and typed over per week;
 * rates and costs recompute from the edited counts on reload.
 */

function weekHeader(mondayYmd: string): string {
  const [y, m, d] = mondayYmd.split('-').map(Number);
  const start = new Date(y, m - 1, d);
  const end = new Date(y, m - 1, d + 6);
  const fmt = (x: Date) => x.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `${fmt(start)} – ${fmt(end)}`;
}

/** Click-to-edit week cell for count rows. Enter saves, Escape cancels, empty reverts to computed. */
function EditableValue({
  metric,
  index,
  onSave,
}: {
  metric: FunnelScorecardMetric;
  index: number;
  onSave: (value: number | null) => Promise<void>;
}) {
  const value = metric.values[index];
  const overridden = metric.overridden?.[index] === true;
  const original = metric.original?.[index] ?? null;
  const writtenByAgent = overridden && metric.source?.[index] === 'mcp_agent';
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = () => {
    setDraft(value == null ? '' : String(value));
    setError(null);
    setEditing(true);
  };

  const commit = async () => {
    const raw = draft.trim().replace(/[$,]/g, '');
    let next: number | null = null;
    if (raw !== '') {
      const n = Number(raw);
      const whole = metric.format === 'int';
      if (!Number.isFinite(n) || n < 0 || (whole && !Number.isInteger(n))) {
        setError(whole ? 'Whole number' : 'Number ≥ 0');
        return;
      }
      next = n;
    } else if (!overridden) {
      setEditing(false);
      return;
    }
    if (next !== null && next === value) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await onSave(next);
      setEditing(false);
    } catch {
      setError('Save failed');
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <span className="inline-flex flex-col items-end">
        <input
          autoFocus
          value={draft}
          disabled={saving}
          inputMode="decimal"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void commit()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void commit();
            if (e.key === 'Escape') setEditing(false);
          }}
          placeholder={overridden ? 'empty = computed' : ''}
          className="w-24 rounded border border-primary-400 bg-white dark:bg-gray-900 px-1.5 py-0.5 text-right tabular-nums text-sm"
        />
        {error ? <span className="text-xs text-red-500">{error}</span> : null}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={start}
      title={
        overridden
          ? writtenByAgent
            ? `Set by an automated agent. Calculated: ${formatKpiValue(original, metric.format)}. Click to change; clear to revert.`
            : `Edited by hand. Calculated: ${formatKpiValue(original, metric.format)}. Click to change; clear to revert.`
          : 'Click to edit this week'
      }
      className={`rounded px-1 -mx-1 underline decoration-dotted underline-offset-2 hover:bg-primary-500/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500 ${
        overridden
          ? writtenByAgent
            ? 'decoration-cyan-400'
            : 'decoration-primary-500'
          : 'decoration-gray-400 dark:decoration-gray-500'
      }`}
    >
      {formatKpiValue(value, metric.format)}
      {overridden ? (
        <span
          className={`ml-0.5 align-super text-xs ${writtenByAgent ? 'text-cyan-500' : 'text-primary-600 dark:text-primary-400'}`}
          aria-label={writtenByAgent ? 'set by an automated agent' : 'edited'}
        >
          {writtenByAgent ? 'auto' : <PencilIcon className="inline h-2.5 w-2.5" />}
        </span>
      ) : null}
    </button>
  );
}

/** One metric row within the shared table — same row shape whether it's a sheet metric or a folded-in per-campaign row. */
function MetricRow({
  metric: m,
  group,
  weeks,
  modelValue,
  benchmarkTint,
  model,
  onEditCell,
}: {
  metric: FunnelScorecardMetric;
  group: FunnelScorecardGroup;
  weeks: FunnelScorecard['weeks'];
  modelValue: (key: string) => number | null;
  benchmarkTint: string;
  model: { name: string; values: Record<string, number | null> } | null;
  onEditCell?: (weekStart: string, metricKey: string, value: number | null) => Promise<void>;
}) {
  const modeled = modelValue(m.key);
  // Priority: the snapshot's own number, else the usual benchmark (the compare
  // range's average when the date filter's compare is on), else — when that's
  // undefined (e.g. the compare period logged no spend) — this range's own
  // complete-week average, so a metric with real current data never shows blank.
  const usedModelFallback = model != null && modeled == null && m.benchmark != null;
  const usedRangeFallback = modeled == null && m.benchmark == null && m.range_average != null;
  const benchmark = modeled ?? m.benchmark ?? m.range_average;
  const fellBack = usedModelFallback || usedRangeFallback;
  const rowDim = !m.editable && group !== 'economics';
  const rowReadOnly = !m.editable;
  const rowTitle = rowReadOnly ? 'Calculated from other rows — not directly editable' : undefined;
  return (
    <tr
      className={rowDim ? 'bg-black/[0.035] dark:bg-white/[0.035] hover:bg-black/[0.06] dark:hover:bg-white/[0.06]' : 'hover:bg-white/[0.03]'}
    >
      <th
        scope="row"
        title={rowTitle}
        className={`sticky left-0 z-10 text-left font-normal py-1 pr-3 pl-1 border-t border-white/5 whitespace-nowrap ${
          rowDim
            ? 'bg-gray-50 dark:bg-gray-900 text-gray-500 dark:text-gray-400'
            : 'bg-white dark:bg-gray-950 text-gray-800 dark:text-gray-200'
        }`}
      >
        {m.label}
      </th>
      <td
        title={
          usedModelFallback
            ? "Not in the snapshot — benchmark shown"
            : usedRangeFallback
              ? "No data in the compare period — this range's average shown"
              : rowTitle
        }
        className={`text-right py-1 px-2 tabular-nums font-medium border-t border-white/5 ${benchmarkTint} ${
          fellBack ? 'italic opacity-70' : rowDim ? 'opacity-70' : ''
        }`}
      >
        {formatKpiValue(benchmark, m.format)}
      </td>
      {weeks.map((w, i) => {
        const value = m.values[i];
        const trend = w.in_progress ? null : trendOf(value, benchmark);
        const arrow = trend === 'up' ? '▲' : trend === 'down' ? '▼' : null;
        return (
          <td
            key={w.week_start}
            title={rowTitle}
            className={`text-right py-1 px-2 tabular-nums border-t border-white/5 whitespace-nowrap ${
              rowDim
                ? 'text-gray-500 dark:text-gray-400'
                : w.in_progress
                ? 'text-gray-400 dark:text-gray-500'
                : 'text-gray-900 dark:text-gray-100'
            }`}
          >
            {onEditCell && m.editable ? (
              <EditableValue metric={m} index={i} onSave={(next) => onEditCell(w.week_start, m.key, next)} />
            ) : (
              formatKpiValue(value, m.format)
            )}
            {arrow && trend ? (
              <span
                className={`ml-1 text-xs ${trendClass(trend, m.better)}`}
                aria-label={trend === 'up' ? 'above benchmark' : 'below benchmark'}
              >
                {arrow}
              </span>
            ) : (
              <span className="ml-1 inline-block w-[0.7em]" aria-hidden />
            )}
          </td>
        );
      })}
    </tr>
  );
}

interface FunnelScorecardGridProps {
  scorecard: FunnelScorecard | null;
  loading: boolean;
  /** Compare range label when the date filter's compare is on (benchmark = its average week). */
  compareLabel?: string | null;
  /**
   * A funnel snapshot standing in for the averages: one modeled week per metric key.
   * Metrics the model leaves null keep their historic benchmark.
   */
  model?: { name: string; values: Record<string, number | null> } | null;
  /** Save a hand edit for one count-row cell (null reverts it). Omit to make the grid read-only. */
  onEditCell?: (weekStart: string, metricKey: string, value: number | null) => Promise<void>;
}

export default function FunnelScorecardGrid({
  scorecard,
  loading,
  compareLabel = null,
  model = null,
  onEditCell,
}: FunnelScorecardGridProps) {
  if (!scorecard || scorecard.weeks.length === 0) {
    if (loading) {
      // Hold roughly the table's height so the page doesn't jump when the rows arrive.
      return (
        <div className="space-y-2 py-2 min-h-[36rem]" role="status" aria-label="Loading scorecard">
          {Array.from({ length: 14 }, (_, i) => (
            <div key={i} className="h-7 rounded bg-gray-200/60 dark:bg-white/5 animate-pulse motion-reduce:animate-none" />
          ))}
        </div>
      );
    }
    return (
      <p className="px-1 py-6 text-center text-sm text-gray-500 dark:text-gray-400">
        No complete or in-progress weeks start in this date range.
      </p>
    );
  }

  const { weeks, metrics, benchmark_weeks: benchmarkWeeks } = scorecard;
  const fromCompare = scorecard.benchmark_source === 'compare';
  const modelValue = (key: string): number | null => (model ? model.values[key] ?? null : null);
  // One name ("Benchmark") and one accent, whether it's the range average, the compare range or a snapshot.
  const benchmarkTint = 'bg-primary-500/10 text-primary-800 dark:text-primary-200';
  const stickyCell = 'sticky left-0 z-10 bg-white dark:bg-gray-950';

  return (
    <div className={loading ? 'opacity-60 transition-opacity' : ''}>
      {onEditCell ? (
        <p className="mb-2 text-xs text-gray-600 dark:text-gray-300">
          Click an underlined number to correct that week; rates recompute from it. Numbers without an underline are
          calculated from the counts and can&apos;t be edited.
        </p>
      ) : null}
      <div className="overflow-x-auto rounded-lg border border-black/5 dark:border-white/10">
        <table className="w-full text-sm border-separate border-spacing-0">
          <thead>
            <tr className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
              <th scope="col" className={`${stickyCell} text-left font-medium py-1.5 pr-3 pl-1 whitespace-nowrap`}>
                Metric
              </th>
              <th
                scope="col"
                className={`text-right font-semibold py-1.5 px-2 whitespace-nowrap ${benchmarkTint}`}
                title={
                  model
                    ? `Snapshot "${model.name}" as one modeled week (monthly model × 7 / days in month)`
                    : fromCompare
                    ? `Average week of the compare range (${compareLabel ?? ''}), ${benchmarkWeeks} week${benchmarkWeeks === 1 ? '' : 's'}`
                    : `Average of ${benchmarkWeeks} complete week${benchmarkWeeks === 1 ? '' : 's'} in this range`
                }
              >
                Benchmark
                <div className="text-xs font-normal normal-case tracking-normal max-w-[8rem] truncate ml-auto">
                  {model
                    ? model.name
                    : fromCompare ? `compare · ${benchmarkWeeks} wk${benchmarkWeeks === 1 ? '' : 's'}` : `avg of ${benchmarkWeeks} wk${benchmarkWeeks === 1 ? '' : 's'}`}
                </div>
              </th>
              {weeks.map((w) => (
                <th
                  key={w.week_start}
                  scope="col"
                  className={`text-right font-medium py-1.5 px-2 whitespace-nowrap ${w.in_progress ? 'text-gray-400 dark:text-gray-500' : ''}`}
                >
                  {weekHeader(w.week_start)}
                  {w.not_started ? (
                    <div className="text-xs font-normal normal-case tracking-normal">upcoming</div>
                  ) : w.in_progress ? (
                    <div className="text-xs font-normal normal-case tracking-normal">in progress</div>
                  ) : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {metrics.map((m) => (
              <MetricRow
                key={m.key}
                metric={m}
                group={m.group}
                weeks={weeks}
                modelValue={modelValue}
                benchmarkTint={benchmarkTint}
                model={model}
                onEditCell={onEditCell}
              />
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
        {model
          ? `Benchmark is snapshot "${model.name}" scaled to one week, so each arrow reads "vs plan". Italic values aren't in the snapshot and use the historic average. `
          : fromCompare
          ? `Benchmark is the average week of the compare range (${compareLabel ?? ''}), so each arrow reads "vs then". `
          : 'Benchmark is the average of each complete week in this date range. '}
        Columns are every Mon–Sun week that starts in the range. Costs are green when below the benchmark; ad spend is
        neutral. Weeks where a metric can&apos;t be computed (e.g. CAC with no spend) are skipped.
      </p>
    </div>
  );
}
