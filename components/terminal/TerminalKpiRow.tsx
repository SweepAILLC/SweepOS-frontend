'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from '@/lib/api';
import {
  CALENDAR_BOOKINGS_UPDATED_EVENT,
  MANUAL_PAYMENT_CREATED_EVENT,
  STRIPE_DATA_UPDATED_EVENT,
  TERMINAL_DATA_REFRESHED_EVENT,
} from '@/lib/cache';
import { runTerminalDataRefresh, notifyTerminalChartsRefreshed } from '@/lib/terminalRefresh';
import type { StripeSummary, FinancesCombinedSummary, TerminalSummaryForWidgets } from '@/types/integration';
import type { CalendarTrendSummary } from '@/lib/dashboardTimeRange';
import { mapCalendarTrendSummaryFromApi } from '@/lib/dashboardTimeRange';
import { formatRange, pctChange } from '@/lib/dateRange';
import { useTerminalCalendar } from '@/contexts/TerminalCalendarContext';
import { useDateRange } from '@/contexts/DateRangeContext';
import { KpiGridSkeleton, PremiumReveal } from '@/components/ui/PremiumMotion';
import { COLUMN_STAGGER_MS } from '@/lib/premiumMotion';

function formatCurrency(amount: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

function TrendBadge({ pct, suffix = '%', title }: { pct: number | null | undefined; suffix?: string; title?: string }) {
  if (pct == null || Number.isNaN(pct)) return null;
  const positive = pct >= 0;
  return (
    <span
      title={title}
      className={`text-[10px] font-medium tabular-nums shrink-0 leading-none ${
        positive ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'
      }`}
    >
      {positive ? '+' : ''}
      {pct.toFixed(1)}
      {suffix}
    </span>
  );
}

function KpiTile({
  label,
  value,
  trendPct,
  trendSuffix = '%',
  trendTitle,
  sub,
  now = false,
}: {
  label: string;
  value: string;
  trendPct?: number | null;
  trendSuffix?: string;
  trendTitle?: string;
  sub?: string;
  /** Point-in-time metric: not filtered by the page's date range. */
  now?: boolean;
}) {
  return (
    <div className="h-full bg-gray-50 dark:bg-gray-700/50 rounded-md px-2 py-1.5 sm:px-2.5 sm:py-2 min-w-0 overflow-hidden">
      <div className="flex items-baseline gap-1 min-w-0">
        <div className="text-sm sm:text-base font-bold text-gray-900 dark:text-gray-100 tabular-nums truncate min-w-0 leading-tight">
          {value}
        </div>
        <TrendBadge pct={trendPct} suffix={trendSuffix} title={trendTitle} />
      </div>
      <div className="text-[10px] sm:text-[11px] text-gray-600 dark:text-gray-400 mt-0.5 leading-snug line-clamp-2 flex items-center gap-1" title={label}>
        <span className="truncate">{label}</span>
        {now ? (
          <span
            className="shrink-0 rounded px-1 text-[9px] font-semibold uppercase tracking-wide bg-gray-200 text-gray-600 dark:bg-white/10 dark:text-gray-300"
            title="Current value — not affected by the date range"
          >
            Now
          </span>
        ) : null}
      </div>
      {sub && (
        <div className="text-[10px] text-gray-500 dark:text-gray-500 mt-0.5 truncate leading-snug" title={sub}>
          {sub}
        </div>
      )}
    </div>
  );
}

export default function TerminalKpiRow() {
  const { connectedProvider } = useTerminalCalendar();
  const { range, params, compare } = useDateRange();
  const [financesSummary, setFinancesSummary] = useState<FinancesCombinedSummary | null>(null);
  const [terminalSummary, setTerminalSummary] = useState<TerminalSummaryForWidgets | null>(null);
  const [stripeSummary, setStripeSummary] = useState<StripeSummary | null>(null);
  // Ad spend summed across every funnel (incl. unassigned spend) for the range and the compare range.
  const [adSpend, setAdSpend] = useState<number | null>(null);
  const [priorAdSpend, setPriorAdSpend] = useState<number | null>(null);
  const [adSpendFailed, setAdSpendFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [calendarTrendSummary, setCalendarTrendSummary] = useState<CalendarTrendSummary | null>(null);
  const [calendarPrior, setCalendarPrior] = useState<CalendarTrendSummary | null>(null);
  const [activeClientsCount, setActiveClientsCount] = useState<number | null>(null);

  const hasLoadedOnce = useRef(false);
  const win = { ...params, ...compare };
  const winKey = JSON.stringify(win);
  const compareLabel = range.compare ? `vs ${formatRange(range.compare.start, range.compare.end)}` : undefined;

  const loadKpis = useCallback(async (opts?: { silent?: boolean; forceRefresh?: boolean }) => {
    if (!opts?.silent && !hasLoadedOnce.current) setLoading(true);
    setLoadError(null);
    const w = JSON.parse(winKey) as typeof win;
    const bustTerminalCache = opts?.forceRefresh === true || opts?.silent === true;

    // Spend is logged per week (Monday key); "All time" has no start, so read from 2000.
    const [finRes, stripeRes, terminalRes, spendRes, priorSpendRes] = await Promise.allSettled([
      apiClient.getFinancesSummary(true, w),
      apiClient.getStripeSummary(undefined, true, w),
      apiClient.getTerminalSummary(bustTerminalCache),
      apiClient.getFunnelAdSpendTotal({ start: w.start ?? '2000-01-01', end: w.end }),
      w.compare_start && w.compare_end
        ? apiClient.getFunnelAdSpendTotal({ start: w.compare_start, end: w.compare_end })
        : Promise.resolve(null),
    ]);
    setAdSpend(spendRes.status === 'fulfilled' ? spendRes.value : null);
    setAdSpendFailed(spendRes.status === 'rejected');
    setPriorAdSpend(
      priorSpendRes.status === 'fulfilled' && priorSpendRes.value != null ? priorSpendRes.value : null,
    );

    const finSum = finRes.status === 'fulfilled' ? (finRes.value as FinancesCombinedSummary) : null;
    setFinancesSummary(finSum);
    const stripeSum = stripeRes.status === 'fulfilled' ? (stripeRes.value as StripeSummary) : null;
    setStripeSummary(stripeSum);
    const termSum = terminalRes.status === 'fulfilled' ? (terminalRes.value as TerminalSummaryForWidgets) : null;
    setTerminalSummary(termSum);
    setActiveClientsCount(termSum && typeof termSum.active_clients_count === 'number' ? termSum.active_clients_count : null);

    if (!finSum && !stripeSum && !termSum) {
      setLoadError('Could not load revenue metrics. Check Stripe/Whop connections.');
    }
    hasLoadedOnce.current = true;
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- winKey captures the window
  }, [winKey]);

  useEffect(() => {
    hasLoadedOnce.current = false;
    void loadKpis();
  }, [loadKpis]);

  useEffect(() => {
    const handler = () => void loadKpis({ silent: true, forceRefresh: true });
    window.addEventListener(STRIPE_DATA_UPDATED_EVENT, handler);
    window.addEventListener(TERMINAL_DATA_REFRESHED_EVENT, handler);
    window.addEventListener(CALENDAR_BOOKINGS_UPDATED_EVENT, handler);
    window.addEventListener(MANUAL_PAYMENT_CREATED_EVENT, handler);
    return () => {
      window.removeEventListener(STRIPE_DATA_UPDATED_EVENT, handler);
      window.removeEventListener(TERMINAL_DATA_REFRESHED_EVENT, handler);
      window.removeEventListener(CALENDAR_BOOKINGS_UPDATED_EVENT, handler);
      window.removeEventListener(MANUAL_PAYMENT_CREATED_EVENT, handler);
    };
  }, [loadKpis]);

  const handleRefreshAll = async () => {
    if (syncing) return;
    setSyncing(true);
    setSyncError(null);
    try {
      const result = await runTerminalDataRefresh({ reason: 'manual', force: true });
      await loadKpis({ forceRefresh: true });
      notifyTerminalChartsRefreshed();
      if (!result.ok) {
        setSyncError('Some integrations failed to sync. Metrics may be partial.');
      }
    } catch {
      setSyncError('Refresh failed. Try again in a moment.');
    } finally {
      setSyncing(false);
    }
  };

  const loadCalendarTrendSummary = useCallback(
    async (forceRefresh?: boolean) => {
      if (!connectedProvider) {
        setCalendarTrendSummary(null);
        setCalendarPrior(null);
        return;
      }
      const w = JSON.parse(winKey) as typeof win;
      const [cur, prior] = await Promise.allSettled([
        apiClient.getCalendarTrendSummary({ start: w.start, end: w.end }, forceRefresh),
        w.compare_start && w.compare_end
          ? apiClient.getCalendarTrendSummary({ start: w.compare_start, end: w.compare_end }, forceRefresh)
          : Promise.resolve(null),
      ]);
      setCalendarTrendSummary(cur.status === 'fulfilled' && cur.value ? mapCalendarTrendSummaryFromApi(cur.value) : null);
      setCalendarPrior(prior.status === 'fulfilled' && prior.value ? mapCalendarTrendSummaryFromApi(prior.value) : null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- winKey captures the window
    [connectedProvider, winKey],
  );

  useEffect(() => {
    void loadCalendarTrendSummary();
  }, [loadCalendarTrendSummary]);

  useEffect(() => {
    const handler = () => void loadCalendarTrendSummary(true);
    window.addEventListener(CALENDAR_BOOKINGS_UPDATED_EVENT, handler);
    window.addEventListener(TERMINAL_DATA_REFRESHED_EVENT, handler);
    return () => {
      window.removeEventListener(CALENDAR_BOOKINGS_UPDATED_EVENT, handler);
      window.removeEventListener(TERMINAL_DATA_REFRESHED_EVENT, handler);
    };
  }, [loadCalendarTrendSummary]);

  // ▲▼ only when compare is on — the compare window is what they're measured against.
  const hasCompare = Boolean(range.compare);
  const combinedCash = financesSummary
    ? financesSummary.combined.last_30_days_revenue ?? 0
    : stripeSummary?.last_30_days_revenue ?? 0;
  const priorCash = financesSummary?.prior_period_revenue ?? null;
  const cashTrendPct = hasCompare ? pctChange(combinedCash, priorCash) : null;

  // AOV counts first-time payments only (one per client, their earliest charge) so
  // renewals/upsells don't dilute it. Falls back to all payments until the API returns the new fields.
  const hasFirstTimeAov = financesSummary?.aov_first_time_order_count != null;
  const aovOrderCount = hasFirstTimeAov
    ? financesSummary?.aov_first_time_order_count ?? 0
    : financesSummary?.combined.last_30_days_order_count ?? 0;
  const aovRevenue = hasFirstTimeAov ? financesSummary?.aov_first_time_revenue ?? 0 : combinedCash;
  const aovValue = aovOrderCount > 0 ? aovRevenue / aovOrderCount : null;
  const priorFtOrders = hasFirstTimeAov
    ? financesSummary?.prior_period_aov_first_time_order_count ?? 0
    : financesSummary?.prior_period_order_count ?? 0;
  const priorFtRevenue = hasFirstTimeAov
    ? financesSummary?.prior_period_aov_first_time_revenue ?? null
    : priorCash;
  const priorAov = priorFtOrders > 0 && priorFtRevenue != null ? priorFtRevenue / priorFtOrders : null;
  const aovTrendPct = hasCompare ? pctChange(aovValue, priorAov) : null;

  const ppDelta = (cur: number | null | undefined, prev: number | null | undefined) =>
    hasCompare && cur != null && prev != null ? cur - prev : null;
  const calendarCloseRateTrendPp = ppDelta(calendarTrendSummary?.closeRatePct, calendarPrior?.closeRatePct);
  const calendarShowUpTrendPp = ppDelta(calendarTrendSummary?.showUpRatePct, calendarPrior?.showUpRatePct);

  const mrr = stripeSummary?.total_mrr ?? terminalSummary?.mrr?.current_mrr ?? 0;

  // Blended ROAS: all cash collected (Stripe + Whop + Manual) ÷ ad spend across every paid
  // funnel with scorecard edits applied (the "All paid funnels" figure), both for the selected
  // range. No spend shows "—", never infinity. When only Stripe cash loaded, the ratio would
  // understate ROAS, so it shows "—" too.
  const fullCash = financesSummary != null;
  const roas = fullCash && adSpend != null && adSpend > 0 ? combinedCash / adSpend : null;
  const priorRoas =
    fullCash && priorAdSpend != null && priorAdSpend > 0 && priorCash != null ? priorCash / priorAdSpend : null;
  const roasSub = adSpendFailed
    ? "Couldn't load ad spend"
    : !fullCash
      ? 'Needs Stripe + Whop + Manual cash'
      : adSpend != null && adSpend > 0
        ? `${formatCurrency(combinedCash)} cash ÷ ${formatCurrency(adSpend)} ad spend (weeks starting in range)`
        : adSpend === 0
          ? 'No ad spend in weeks starting in this range'
          : undefined;
  const roasTrendPct = hasCompare ? pctChange(roas, priorRoas) : null;

  return (
    <div className="glass-card p-3 sm:p-4 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Key metrics</h3>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleRefreshAll()}
            disabled={syncing || loading}
            className="inline-flex items-center gap-1.5 text-sm glass-button-secondary rounded-md px-3 py-1 hover:bg-white/20 disabled:opacity-60"
            title="Sync payments, calendar events, and refresh all metrics"
          >
            <svg
              className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`}
              viewBox="0 0 20 20"
              fill="currentColor"
              aria-hidden
            >
              <path
                fillRule="evenodd"
                d="M15.312 11.424a5.5 5.5 0 01-9.201 2.466 1 1 0 11-1.731-1.003 7.5 7.5 0 0012.548-3.364 1 1 0 11-1.616.901zM4.687 8.576a5.5 5.5 0 019.201-2.466 1 1 0 111.731 1.003 7.5 7.5 0 01-12.548 3.364 1 1 0 111.616-.901z"
                clipRule="evenodd"
              />
            </svg>
            {syncing ? 'Syncing…' : 'Refresh'}
          </button>
        </div>
      </div>

      {syncError && !syncing && (
        <p className="text-xs text-amber-600 dark:text-amber-400 mb-3">{syncError}</p>
      )}

      {loadError && !loading && (
        <p className="text-xs text-amber-600 dark:text-amber-400 mb-3">{loadError}</p>
      )}

      {loading && !hasLoadedOnce.current ? (
        <KpiGridSkeleton />
      ) : (
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2 min-w-0">
        {(
          [
            {
              key: 'cash',
              tile: (
                <KpiTile
                  label="Cash collected"
                  value={formatCurrency(combinedCash)}
                  trendPct={cashTrendPct}
                  trendTitle={compareLabel}
                  sub={financesSummary ? 'Stripe + Whop + Manual' : 'Stripe only'}
                />
              ),
            },
            {
              key: 'roas',
              tile: (
                <KpiTile
                  label="Blended ROAS"
                  value={roas != null ? `${roas.toFixed(2)}x` : '—'}
                  trendPct={roasTrendPct}
                  trendTitle={compareLabel}
                  sub={roasSub}
                />
              ),
            },
            {
              key: 'mrr',
              tile: (
                <KpiTile
                  label="MRR"
                  value={formatCurrency(mrr)}
                  trendPct={hasCompare ? stripeSummary?.mrr_change_percent : null}
                  trendTitle="MRR change over the selected range"
                  now
                />
              ),
            },
            {
              key: 'ltv',
              tile: (
                <KpiTile
                  label="Avg LTV"
                  value={
                    stripeSummary?.average_client_ltv != null
                      ? formatCurrency(stripeSummary.average_client_ltv)
                      : '—'
                  }
                  sub="Avg total spend"
                  now
                />
              ),
            },
            {
              key: 'active_clients',
              tile: (
                <KpiTile
                  label="Active Clients"
                  value={activeClientsCount != null ? String(activeClientsCount) : '—'}
                  sub="Active + offboarding"
                  now
                />
              ),
            },
            {
              key: 'aov',
              tile: (
                <KpiTile
                  label="AOV"
                  value={aovValue != null ? formatCurrency(aovValue) : '—'}
                  trendPct={aovTrendPct}
                  trendTitle={compareLabel}
                  sub={
                    aovOrderCount > 0
                      ? `${aovOrderCount} payment${aovOrderCount === 1 ? '' : 's'} · Stripe + Whop + Manual`
                      : financesSummary
                        ? 'Stripe + Whop + Manual'
                        : undefined
                  }
                />
              ),
            },
            {
              key: 'close',
              tile: (
                <KpiTile
                  label="Sales close rate"
                  value={
                    calendarTrendSummary?.closeRatePct != null
                      ? `${calendarTrendSummary.closeRatePct}%`
                      : '—'
                  }
                  trendPct={calendarCloseRateTrendPp}
                  trendSuffix=" pp"
                  trendTitle={compareLabel}
                  sub={
                    calendarTrendSummary && calendarTrendSummary.showedUpCount > 0
                      ? `${calendarTrendSummary.closedSalesCount} closed of ${calendarTrendSummary.showedUpCount} calls taken`
                      : undefined
                  }
                />
              ),
            },
            {
              key: 'showup',
              tile: (
                <KpiTile
                  label="Show-up rate"
                  value={
                    calendarTrendSummary?.showUpRatePct != null
                      ? `${calendarTrendSummary.showUpRatePct}%`
                      : '—'
                  }
                  trendPct={calendarShowUpTrendPp}
                  trendSuffix=" pp"
                  trendTitle={compareLabel}
                  sub={
                    calendarTrendSummary && calendarTrendSummary.attendanceEligiblePast > 0
                      ? `${calendarTrendSummary.showedUpCount} taken of ${calendarTrendSummary.attendanceEligiblePast} booked`
                      : undefined
                  }
                />
              ),
            },
          ] as const
        ).map((item, i) => (
          <PremiumReveal key={item.key} delayMs={i * COLUMN_STAGGER_MS} className="h-full">
            {item.tile}
          </PremiumReveal>
        ))}
      </div>
      )}
    </div>
  );
}
