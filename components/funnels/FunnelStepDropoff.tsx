import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiClient } from '@/lib/api';
import type { FunnelAnalytics, StepCount } from '@/types/funnel';

/**
 * Step-by-step drop-off for one funnel: a bar per tracked step (Settings → Steps),
 * sized against the largest step, with the share lost between each pair labelled.
 * Counts unique visitors; falls back to raw events when the funnel's events carry
 * no visitor_id (older snippets), and says so.
 */

interface FunnelStepDropoffProps {
  funnelId: string;
  start?: string;
  end: string;
  /** Bumped by the dashboard's reload; forces a fresh fetch past the cache. */
  reloadKey?: number;
  /** Opens the funnel's settings, where stage and test hosts live. */
  onOpenSettings?: () => void;
}

function pct(v: number | null | undefined): string {
  return v == null ? '—' : `${v.toFixed(0)}%`;
}

/** Snippet events (video_play, vsl_50, …) are dashboard KPIs, not drop-off steps. */
function isVideoTrackingStep(eventName: string | undefined): boolean {
  return /_(?:play|pause|watch_heartbeat|complete|25|50|75|90|100)$/i.test(eventName ?? '');
}

export default function FunnelStepDropoff({ funnelId, start, end, reloadKey = 0, onOpenSettings }: FunnelStepDropoffProps) {
  const [analytics, setAnalytics] = useState<FunnelAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiClient
      .getFunnelAnalytics(funnelId, undefined, reloadKey > 0, { start, end })
      .then((res: unknown) => {
        if (!cancelled) setAnalytics(res as FunnelAnalytics);
      })
      .catch(() => {
        if (!cancelled) setError('Failed to load step counts');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [funnelId, start, end, reloadKey]);

  const steps: StepCount[] | null = analytics ? analytics.step_counts ?? [] : null;
  const view = useMemo(() => {
    const funnelSteps = (analytics?.step_counts ?? []).filter((s) => !isVideoTrackingStep(s.event_name));
    if (!funnelSteps.length) return null;
    const byVisitor = funnelSteps.some((s) => (s.unique_visitors ?? 0) > 0);
    const valueOf = (s: StepCount) => (byVisitor ? s.unique_visitors ?? 0 : s.count);
    const rows = funnelSteps.map((s, i) => {
      const value = valueOf(s);
      const prev = i > 0 ? valueOf(funnelSteps[i - 1]) : null;
      const kept = prev ? (value / prev) * 100 : null;
      return { step: s, value, kept, lost: kept == null ? null : Math.max(0, 100 - kept) };
    });
    // The leak worth fixing first: the largest share lost between two steps.
    let worst = -1;
    rows.forEach((r, i) => {
      if (r.lost != null && r.lost > 0 && (worst < 0 || r.lost > (rows[worst].lost ?? 0))) worst = i;
    });
    return {
      byVisitor,
      rows,
      worst,
      top: rows[0].value,
      max: Math.max(...rows.map((r) => r.value), 1),
      total: rows.reduce((n, r) => n + r.value, 0),
    };
  }, [analytics]);

  if (loading && !steps) {
    return <p className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">Loading…</p>;
  }
  if (error) {
    return <p className="py-6 text-center text-sm text-red-500">{error}</p>;
  }

  const hidden = analytics?.hidden_test_events ?? 0;
  const withNotes = (body: ReactNode) => (
    <>
      {analytics?.steps_note && !analytics.range_before_steps_change ? (
        <p className="mb-3 text-xs text-gray-600 dark:text-gray-300">{analytics.steps_note}</p>
      ) : null}
      {body}
      {hidden > 0 ? (
        <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
          {hidden.toLocaleString()} test event{hidden === 1 ? '' : 's'} hidden from this range.{' '}
          {onOpenSettings ? (
            <button type="button" onClick={onOpenSettings} className="underline hover:text-gray-700 dark:hover:text-gray-200">
              Stage and test hosts
            </button>
          ) : null}
        </p>
      ) : null}
    </>
  );

  if (!view) {
    return (
      <p className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">
        No steps defined for this funnel yet. Add them under Settings → Steps.
      </p>
    );
  }
  if (analytics?.range_before_steps_change) {
    return withNotes(
      <p className="py-6 text-center text-sm text-gray-600 dark:text-gray-300">{analytics.steps_note}</p>
    );
  }
  if (view.total === 0) {
    return withNotes(
      <p className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">
        No step events in this range. Check that the tracking snippet fires each step&apos;s event name.
      </p>
    );
  }

  return withNotes(
    <div className={loading ? 'opacity-60 transition-opacity' : ''}>
      <ol>
        {view.rows.map((r, i) => {
          const name = r.step.label || r.step.event_name;
          const ofTop = view.top > 0 ? (r.value / view.top) * 100 : null;
          const isWorst = i === view.worst;
          return (
            <li key={`${r.step.step_order}-${r.step.event_name}`}>
              {r.lost != null ? (
                <div
                  className={`flex items-center gap-1.5 py-1 pl-[7.75rem] text-xs tabular-nums ${
                    isWorst ? 'text-red-500 font-semibold' : 'text-gray-500 dark:text-gray-400'
                  }`}
                >
                  <span aria-hidden>↓</span>
                  <span>
                    {pct(r.lost)} drop-off · {pct(r.kept)} continue
                    {isWorst ? ' · biggest leak' : ''}
                  </span>
                </div>
              ) : null}
              <div className="flex items-center gap-3">
                <div
                  className="w-[7rem] shrink-0 truncate text-sm text-gray-800 dark:text-gray-200"
                  title={r.step.label ? `${r.step.label} (${r.step.event_name})` : r.step.event_name}
                >
                  <span className="mr-1 tabular-nums text-gray-400 dark:text-gray-500">{i + 1}.</span>
                  {name}
                </div>
                <div className="h-6 flex-1 rounded bg-white/5">
                  <div
                    className={`h-full rounded ${isWorst ? 'bg-red-500/70' : 'bg-primary-500/80'}`}
                    style={{ width: `${(r.value / view.max) * 100}%` }}
                  />
                </div>
                <div className="w-[7.5rem] shrink-0 text-right text-sm tabular-nums text-gray-900 dark:text-gray-100">
                  {r.value.toLocaleString()}
                  <span className="ml-1.5 text-xs text-gray-500 dark:text-gray-400">{pct(ofTop)}</span>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
        {view.byVisitor
          ? 'Unique visitors who fired each step’s event in this range. The % beside each count is its share of step 1; the biggest leak is the largest share lost between two steps.'
          : 'Counting raw events: this funnel’s events carry no visitor_id, so refreshes and repeat visits count more than once.'}
      </p>
    </div>
  );
}
