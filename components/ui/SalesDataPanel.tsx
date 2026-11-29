'use client';

import CallLibraryPanel from '@/components/ui/CallLibraryPanel';
import PageDateRange from '@/components/ui/PageDateRange';
import SalesDashboard from '@/components/sales/SalesDashboard';
import { DateRangeProvider } from '@/contexts/DateRangeContext';

export type SalesDataSub = 'dashboard' | 'library';

export function parseSalesDataSub(raw: string | string[] | undefined): SalesDataSub {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return v === 'library' ? 'library' : 'dashboard';
}

/** Sales Data tab (?tab=call_library). Sub-view comes from the sidebar group (?sub=dashboard|library). */
export default function SalesDataPanel({ sub }: { sub: SalesDataSub }) {
  if (sub === 'library') return <CallLibraryPanel />;
  return (
    // The shared date-range filter (same picker as Funnels / Ads); every card on the dashboard reads it.
    <DateRangeProvider storageKey="sales-dashboard" defaultPreset="last_90" defaultCompare={null}>
      <div className="max-w-6xl mx-auto w-full px-1 pb-12 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Sales Data</p>
            <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Sales Dashboard</h2>
            <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
              Most common objections, where sales calls stalled, and the weaknesses that keep showing up, compiled
              from every analyzed sales call in the Call Library.
            </p>
          </div>
          <PageDateRange caption="Applies to every call on this dashboard" />
        </div>
        <SalesDashboard />
      </div>
    </DateRangeProvider>
  );
}
