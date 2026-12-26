'use client';

import Link from 'next/link';
import { useState } from 'react';
import KpiCommandCenterPanel from '@/components/kpi/KpiCommandCenterPanel';
import FunnelSnapshotPicker from '@/components/funnels/FunnelSnapshotPicker';
import CommonClientQuestions from '@/components/sales/CommonClientQuestions';
import DmStallPointsCard from '@/components/sales/DmStallPointsCard';
import type { FunnelSimulatorScenario } from '@/types/funnelSimulator';

/**
 * Sales Dashboard → DMs: the organic DM funnel's daily KPIs (the same entries, calendar, grid,
 * rate tiles and needs-attention column as Funnels → Organic, without the team cards, which
 * live in Rep Management), then what prospects ask in DMs and where those threads stall.
 *
 * Funnels → Organic stays as the place teams enter KPIs by hand until Instagram DMs can be
 * connected and the numbers pull in automatically; both read and write the same entries.
 */
export default function DmSalesDashboard() {
  const [model, setModel] = useState<FunnelSimulatorScenario | null>(null);
  return (
    <div className="space-y-6">
      <div className="glass-card rounded-xl border border-white/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11px] text-gray-500 dark:text-gray-400">
          <span className="font-semibold uppercase tracking-wide">Financial model</span>
          {model ? ' · targets show under each month in Grid view' : ' · pick a snapshot to compare against'}
          <span className="mx-1.5">·</span>
          Same daily numbers as{' '}
          <Link
            href={{ pathname: '/', query: { tab: 'funnels', channel: 'organic' } }}
            shallow
            className="text-primary-600 dark:text-primary-400 hover:underline"
          >
            Funnels → Organic
          </Link>
        </div>
        <FunnelSnapshotPicker mode="organic_dm" funnelId={null} noneLabel="No model" onChange={setModel} />
      </div>

      <KpiCommandCenterPanel
        variant="organic"
        hideTeam
        organicModel={model}
        title="DM KPIs"
        subtitle="Daily DM activity for the selected dates: outreach, conversations, follow-ups, bookings and closes. Team cards are in Rep Management."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <CommonClientQuestions source="dm" />
        <DmStallPointsCard />
      </div>
    </div>
  );
}
