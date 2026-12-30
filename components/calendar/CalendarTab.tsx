'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { TerminalCalendarProvider, useTerminalCalendar } from '@/contexts/TerminalCalendarContext';
import { DateRangeProvider } from '@/contexts/DateRangeContext';
import TerminalBookingsTable from '@/components/terminal/TerminalBookingsTable';
import Tabs from '@/components/ui/primitives/Tabs';
import PageDateRange from '@/components/ui/PageDateRange';
import { TableSkeletonPremium } from '@/components/ui/PremiumMotion';

export type CalendarView = 'week' | 'month' | 'list';

const VIEW_STORAGE_KEY = 'calendar_view';

// FullCalendar touches the DOM on import; load it only in the browser, only when the tab opens.
const CalendarGrid = dynamic(() => import('@/components/calendar/CalendarGrid'), {
  ssr: false,
  loading: () => (
    <div className="glass-card p-6">
      <TableSkeletonPremium rows={6} columns={7} />
    </div>
  ),
});

function readSavedView(): CalendarView {
  if (typeof window === 'undefined') return 'week';
  const saved = localStorage.getItem(VIEW_STORAGE_KEY);
  return saved === 'month' || saved === 'list' ? saved : 'week';
}

function CalendarTabBody() {
  const { connectedProvider, statusLoading } = useTerminalCalendar();
  const [view, setView] = useState<CalendarView>(readSavedView);

  const changeView = (next: CalendarView) => {
    setView(next);
    localStorage.setItem(VIEW_STORAGE_KEY, next);
  };

  return (
    <div className="space-y-4 min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900 dark:text-gray-100">Calendar</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Every booking and check-in, from Cal.com, Calendly, GHL and manual entries.
          </p>
        </div>
        <Tabs
          items={[
            { key: 'week', label: 'Week' },
            { key: 'month', label: 'Month' },
            { key: 'list', label: 'List' },
          ]}
          value={view}
          onChange={changeView}
          label="Calendar view"
        />
      </div>

      {!statusLoading && !connectedProvider && (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          No calendar connected: only manual check-ins show here.{' '}
          <Link href="/?tab=settings&section=integrations" className="text-primary-600 dark:text-primary-400 hover:underline">
            Connect Cal.com, Calendly or GHL
          </Link>
        </p>
      )}

      {view === 'list' ? (
        <>
          <div className="flex justify-end">
            <PageDateRange caption="Filters past bookings" />
          </div>
          <TerminalBookingsTable />
        </>
      ) : (
        <CalendarGrid view={view} />
      )}
    </div>
  );
}

/** Calendar tab: week and month grids plus the bookings list, all over `client_check_ins`. */
export default function CalendarTab() {
  return (
    <DateRangeProvider storageKey="calendar" defaultPreset="this_month">
      <TerminalCalendarProvider>
        <CalendarTabBody />
      </TerminalCalendarProvider>
    </DateRangeProvider>
  );
}
