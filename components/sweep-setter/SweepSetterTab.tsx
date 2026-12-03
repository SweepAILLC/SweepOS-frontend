'use client';

import { useCallback, useEffect, useState } from 'react';
import { DateRangeProvider } from '@/contexts/DateRangeContext';
import { apiClient } from '@/lib/api';
import type { SweepSetterStatus } from '@/types/sweepSetter';
import SweepSetterDashboard from './SweepSetterDashboard';
import SweepSetterOffer from './SweepSetterOffer';

// While provisioning (~15 min) re-check this often; the backend throttles partner calls.
const PROVISIONING_POLL_MS = 15000;

function Provisioning({ host }: { host: string | null }) {
  return (
    <div className="glass-card rounded-2xl border border-violet-500/30 p-6 max-w-xl space-y-3">
      <div className="flex items-center gap-3">
        <span className="h-3 w-3 rounded-full bg-violet-500 animate-pulse" aria-hidden />
        <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Building your SWEEP Setter</h1>
      </div>
      <p className="text-sm text-gray-600 dark:text-gray-300">
        Payment received. Your setter{host ? ` at ${host}` : ''} is being set up and is usually live within about 15
        minutes. This page updates on its own; once it&apos;s live, use Setup link to connect Instagram and
        your calendar.
      </p>
    </div>
  );
}

function Failed({ error }: { error: string | null }) {
  return (
    <div className="glass-card rounded-2xl border border-red-400/40 p-6 max-w-xl space-y-2">
      <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Setup hit a problem</h1>
      <p className="text-sm text-gray-600 dark:text-gray-300">
        Your payment went through, but your setter could not be created yet. It retries automatically; if this
        message stays, contact Sweep support and we&apos;ll finish it by hand.
      </p>
      {error ? <p className="text-xs text-gray-500 dark:text-gray-400 break-words">{error}</p> : null}
    </div>
  );
}

export default function SweepSetterTab() {
  return (
    <DateRangeProvider storageKey="sweep-setter" defaultPreset="last_90" defaultCompare={null}>
      <SweepSetterTabInner />
    </DateRangeProvider>
  );
}

function SweepSetterTabInner() {
  const [status, setStatus] = useState<SweepSetterStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Owner preview: start on the dashboard, toggle to the sales page and back.
  const [ownerView, setOwnerView] = useState<'dashboard' | 'offer'>('dashboard');

  const load = useCallback(async () => {
    try {
      setStatus(await apiClient.getSweepSetterStatus());
      setError(null);
    } catch {
      setError('Could not load SWEEP Setter.');
    }
  }, []);

  useEffect(() => {
    void load();
    // Returning from Stripe Checkout in another tab: pick up the new state.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  const waiting = status?.status === 'provisioning' || status?.status === 'failed';
  useEffect(() => {
    if (!waiting) return;
    const id = window.setInterval(() => void load(), PROVISIONING_POLL_MS);
    return () => window.clearInterval(id);
  }, [waiting, load]);

  if (error && !status) {
    return (
      <div className="glass-card rounded-xl border border-red-400/40 p-4 text-sm text-red-700 dark:text-red-300">
        {error}{' '}
        <button type="button" className="underline" onClick={() => void load()}>
          Retry
        </button>
      </div>
    );
  }
  if (!status) {
    return <div className="text-sm text-gray-500 p-4">Loading…</div>;
  }
  // Owners can always flip to the sales page and back, whatever the org's state.
  if (status.can_preview && ownerView === 'offer') {
    return <SweepSetterOffer status={status} onViewDashboard={() => setOwnerView('dashboard')} />;
  }
  const toOffer = status.can_preview ? () => setOwnerView('offer') : undefined;
  if (status.status === 'live' || status.status === 'paused' || status.closeloop_connected) {
    return <SweepSetterDashboard status={status} onViewOffer={toOffer} />;
  }
  if (status.status === 'provisioning') return <Provisioning host={status.host} />;
  if (status.status === 'failed') return <Failed error={status.last_error} />;
  if (status.can_preview) return <SweepSetterDashboard status={status} onViewOffer={toOffer} />;
  return <SweepSetterOffer status={status} />;
}
