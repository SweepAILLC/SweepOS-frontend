'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import TerminalUnifiedTrendChart from '@/components/terminal/TerminalUnifiedTrendChart';
import HomeKpiSnapshot from '@/components/terminal/HomeKpiSnapshot';
import UpcomingAppointmentsList from '@/components/terminal/UpcomingAppointmentsList';
import TerminalKpiRow from '@/components/terminal/TerminalKpiRow';
import TerminalFinanceCollapsibles from '@/components/terminal/TerminalFinanceCollapsibles';
import TerminalBookingsTable from '@/components/terminal/TerminalBookingsTable';
import Tabs from '@/components/ui/primitives/Tabs';
import { PremiumReveal } from '@/components/ui/PremiumMotion';
import { TERMINAL_STAGGER } from '@/lib/premiumMotion';
import { parseHomeSub, type HomeSub } from '@/lib/navSubs';
import { TerminalCalendarProvider } from '@/contexts/TerminalCalendarContext';
import { DateRangeProvider } from '@/contexts/DateRangeContext';
import PageDateRange from '@/components/ui/PageDateRange';
import { useLoading } from '@/contexts/LoadingContext';
import { apiClient } from '@/lib/api';
import {
  checkCalendarWebhookAndRefresh,
  checkStripeWebhookAndRefresh,
  consumeTerminalSyncOnLoad,
  runTerminalDataRefresh,
} from '@/lib/terminalRefresh';

const LeadsBySource = dynamic(() => import('@/components/terminal/LeadsBySource'), {
  loading: () => (
    <div className="glass-card p-4 sm:p-6 min-h-[280px]">
      <div className="premium-shimmer h-5 w-36 rounded mb-4 bg-gray-200/60 dark:bg-white/[0.06]" />
      <div className="premium-shimmer h-[220px] rounded-lg bg-gray-200/40 dark:bg-white/[0.04]" />
    </div>
  ),
  ssr: false,
});

interface TerminalDashboardProps {
  /** @deprecated Priorities panel removed — prop ignored. */
  showPriorities?: boolean;
  /** User can open Sales (call_library); gates the KPI snapshot's Full KPIs link. */
  canOpenSales?: boolean;
}

/** Home is three sections under one date range, so no single screen runs thousands of pixels. */
const HOME_SECTIONS: ReadonlyArray<{ key: HomeSub; label: string }> = [
  { key: 'overview', label: 'Overview' },
  { key: 'money', label: 'Money' },
  { key: 'bookings', label: 'Bookings' },
];

export default function TerminalDashboard({ canOpenSales = false }: TerminalDashboardProps) {
  const { setLoading: setGlobalLoading } = useLoading();
  const router = useRouter();
  const initialSyncStarted = useRef(false);

  // ?tab=terminal&sub=money|bookings; Overview keeps the bare URL.
  const section = parseHomeSub(router.query.tab === 'terminal' ? router.query.sub : undefined);

  // A section mounts the first time it is opened and then stays mounted (hidden when
  // another is open). Remounting on every switch refetched each section's data, and
  // Bookings' event types go through to Cal.com/Calendly, which rate-limit per account.
  // Kept sections still refresh on the existing triggers: the 15 s change check below,
  // Refresh, and the data-updated events after a booking or payment change.
  const [opened, setOpened] = useState<ReadonlySet<HomeSub>>(() => new Set([section]));
  useEffect(() => {
    setOpened((prev) => (prev.has(section) ? prev : new Set(prev).add(section)));
  }, [section]);
  const isMounted = (key: HomeSub) => key === section || opened.has(key);
  const openSection = (next: HomeSub) => {
    void router.replace(
      next === 'overview' ? { pathname: '/' } : { pathname: '/', query: { tab: 'terminal', sub: next } },
      undefined,
      { shallow: true }
    );
  };

  useEffect(() => {
    setGlobalLoading(false);
  }, [setGlobalLoading]);

  /** Warm terminal summary; chart fetches its own monthly trends. */
  useEffect(() => {
    void apiClient.getTerminalSummary(false);
    void apiClient
      .getOutreachInbox({ include_performance: false, include_automations: true, limit: 50 })
      .catch(() => {});
  }, []);

  /** New session after login: full sync once. Webhook poll: sync when server data is newer. */
  useEffect(() => {
    let cancelled = false;

    const runIfNewSession = () => {
      if (initialSyncStarted.current || cancelled) return;
      if (!consumeTerminalSyncOnLoad()) return;
      initialSyncStarted.current = true;
      void runTerminalDataRefresh({ reason: 'new_session', force: true });
    };

    runIfNewSession();

    const checkWebhook = async () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      try {
        const [stripeChanged] = await Promise.all([
          checkStripeWebhookAndRefresh(),
          checkCalendarWebhookAndRefresh(),
        ]);
        // Calendar poll already dispatches chart refresh events (no Stripe required).
        // Full Terminal refresh stays Stripe-gated only for payment sync.
        if (stripeChanged) {
          await runTerminalDataRefresh({ reason: 'webhook' });
        }
      } catch {
        /* ignore */
      }
    };

    void checkWebhook();
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        runIfNewSession();
        void checkWebhook();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    const interval = setInterval(checkWebhook, 15_000);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      clearInterval(interval);
    };
  }, []);

  return (
    <DateRangeProvider storageKey="terminal" defaultPreset="this_month">
    <TerminalCalendarProvider>
      <div className="space-y-4 sm:space-y-6 min-w-0 max-w-full">
        {/* One date range for all of Home: every metric, chart and table follows it. */}
        <div className="flex flex-wrap items-start justify-between gap-3 min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-gray-100 truncate min-w-0">
            Home
          </h2>
          <PageDateRange />
        </div>

        <Tabs
          items={HOME_SECTIONS}
          value={section}
          onChange={openSection}
          label="Home sections"
          idPrefix="home-tab"
          panelIdPrefix="home-panel"
        />

        {/* Every panel element always exists (so aria-controls resolves); its content mounts on first open. */}
        <div
          id="home-panel-overview"
          role="tabpanel"
          aria-labelledby="home-tab-overview"
          hidden={section !== 'overview'}
          className="space-y-4 sm:space-y-6 min-w-0"
        >
          {isMounted('overview') && (
            <>
              <PremiumReveal delayMs={TERMINAL_STAGGER.kpiRow}>
                <TerminalKpiRow />
              </PremiumReveal>

              {/* Two rows, each a wide card beside a narrow one. Within a row both cards share the
                  wide card's height: the narrow card fills it and scrolls inside if it runs longer. */}
              <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-4 sm:gap-6 min-w-0">
                <PremiumReveal delayMs={TERMINAL_STAGGER.heroChart} className="min-w-0">
                  <TerminalUnifiedTrendChart />
                </PremiumReveal>
                <PremiumReveal delayMs={TERMINAL_STAGGER.sidebar} className="relative min-w-0">
                  <div className="glass-card p-4 min-w-0 flex flex-col lg:absolute lg:inset-0">
                    <div className="mb-3 flex items-baseline justify-between gap-2">
                      <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                        Next up
                        <span
                          className="ml-1.5 text-xs font-normal text-gray-500 dark:text-gray-400"
                          title="Upcoming bookings aren't filtered by the date range"
                        >
                          · not date-filtered
                        </span>
                      </h3>
                      <button
                        type="button"
                        onClick={() => openSection('bookings')}
                        className="text-xs font-medium text-primary-600 hover:underline dark:text-primary-400"
                      >
                        All bookings
                      </button>
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto">
                      <UpcomingAppointmentsList />
                    </div>
                  </div>
                </PremiumReveal>
              </div>

              {/* Min height keeps Leads by Source readable while the snapshot loads or is empty. */}
              <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:min-h-[22rem] gap-4 sm:gap-6 min-w-0">
                <PremiumReveal delayMs={TERMINAL_STAGGER.heroChart + 40} className="min-w-0">
                  <HomeKpiSnapshot canOpenSales={canOpenSales} className="h-full" />
                </PremiumReveal>
                <PremiumReveal delayMs={TERMINAL_STAGGER.sidebar + 40} className="relative min-w-0">
                  <div className="h-full lg:absolute lg:inset-0 overflow-y-auto rounded-xl">
                    <LeadsBySource />
                  </div>
                </PremiumReveal>
              </div>
            </>
          )}
        </div>

        <div id="home-panel-money" role="tabpanel" aria-labelledby="home-tab-money" hidden={section !== 'money'} className="min-w-0">
          {isMounted('money') && <TerminalFinanceCollapsibles />}
        </div>

        <div id="home-panel-bookings" role="tabpanel" aria-labelledby="home-tab-bookings" hidden={section !== 'bookings'} className="min-w-0">
          {isMounted('bookings') && <TerminalBookingsTable />}
        </div>
      </div>
    </TerminalCalendarProvider>
    </DateRangeProvider>
  );
}
