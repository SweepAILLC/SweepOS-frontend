'use client';

import { useCallback, useEffect, useState } from 'react';
import { DateRangeProvider } from '@/contexts/DateRangeContext';
import { apiClient } from '@/lib/api';
import type { SweepSetterStatus } from '@/types/sweepSetter';
import ConversationsInbox from './ConversationsInbox';
import SweepSetterDashboard from './SweepSetterDashboard';
import SweepSetterOffer from './SweepSetterOffer';
import { threadIdFromUrl } from '@/lib/inboxLink';

// While provisioning (~15 min) re-check this often; the backend throttles partner calls.
const PROVISIONING_POLL_MS = 15000;

function Provisioning({ host, demo }: { host: string | null; demo: boolean }) {
  return (
    <div className="glass-card rounded-2xl border border-primary-500/30 p-6 max-w-xl space-y-3">
      <div className="flex items-center gap-3">
        <span className="h-3 w-3 rounded-full bg-primary-500 animate-pulse" aria-hidden />
        <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Building your SWEEP Setter</h1>
      </div>
      <p className="text-sm text-gray-600 dark:text-gray-300">
        {demo ? 'Demo started.' : 'Payment received.'} Your setter{host ? ` at ${host}` : ''} is being set up and is usually live within about 15
        minutes. This page updates on its own; once it&apos;s live, use Setup link to connect Instagram and
        your calendar.
      </p>
    </div>
  );
}

function Failed({ error, demo }: { error: string | null; demo: boolean }) {
  return (
    <div className="glass-card rounded-2xl border border-red-400/40 p-6 max-w-xl space-y-2">
      <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Setup hit a problem</h1>
      <p className="text-sm text-gray-600 dark:text-gray-300">
        {demo
          ? 'The demo setter could not be created yet. It retries automatically; fix the error below, or reset the demo.'
          : 'Your payment went through, but your setter could not be created yet. It retries automatically; if this message stays, contact Sweep support and we\u2019ll finish it by hand.'}
      </p>
      {error ? <p className="text-xs text-gray-500 dark:text-gray-400 break-words">{error}</p> : null}
    </div>
  );
}

/** Owner-only strip above a setter started without payment, with a two-click reset. */
function DemoBar({ onReset }: { onReset: () => Promise<void> }) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const reset = async () => {
    if (!armed) {
      setArmed(true);
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await onReset();
    } catch {
      setErr('Reset failed. Try again.');
      setArmed(false);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-primary-500/40 bg-primary-500/5 px-4 py-2 text-xs text-gray-700 dark:text-gray-300">
      <span>Owner demo: this setter was started without payment.</span>
      <span className="flex items-center gap-3">
        {err ? <span className="text-red-600 dark:text-red-400">{err}</span> : null}
        {armed && !busy ? (
          <button type="button" onClick={() => setArmed(false)} className="hover:underline">
            Keep it
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => void reset()}
          disabled={busy}
          className="font-semibold text-red-600 dark:text-red-400 hover:underline disabled:opacity-50"
        >
          {busy ? 'Resetting…' : armed ? 'Delete setter and reset' : 'Reset demo'}
        </button>
      </span>
    </div>
  );
}

type View = 'setter' | 'conversations';

/** Setter (results or sales page) and the read-only Instagram inbox that sells it. */
function ViewSwitch({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  const opts: { key: View; label: string }[] = [
    { key: 'setter', label: 'SWEEP Setter' },
    { key: 'conversations', label: 'Conversations' },
  ];
  return (
    <div className="mb-4 inline-flex gap-1 rounded-lg bg-gray-500/10 p-1" role="tablist">
      {opts.map((o) => (
        <button
          key={o.key}
          type="button"
          role="tab"
          aria-selected={view === o.key}
          onClick={() => onChange(o.key)}
          className={`rounded-md px-3 py-1.5 text-sm font-medium ${
            view === o.key ? 'bg-white text-gray-900 shadow-sm dark:bg-white/15 dark:text-white' : 'text-gray-600 dark:text-gray-300'
          }`}
        >
          {o.label}
        </button>
      ))}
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
  // A link to one DM thread lands on the Conversations inbox.
  const [view, setView] = useState<View>(() => (threadIdFromUrl() ? 'conversations' : 'setter'));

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
  // Only a visible tab re-checks. A failed setup is retried by the worker every 10 minutes
  // (FAILED_REFRESH_EVERY), so it is checked once a minute rather than every 15 s.
  const pollMs = status?.status === 'failed' ? 60_000 : PROVISIONING_POLL_MS;
  useEffect(() => {
    if (!waiting) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, pollMs);
    return () => window.clearInterval(id);
  }, [waiting, pollMs, load]);

  const startDemo = useCallback(async () => {
    await apiClient.startSweepSetterDemo();
    setOwnerView('dashboard');
    await load();
  }, [load]);

  const resetDemo = useCallback(async () => {
    await apiClient.resetSweepSetterDemo();
    setOwnerView('offer');
    await load();
  }, [load]);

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
  const body =
    view === 'conversations' ? (
      <ConversationsInbox setter={status} onOpenSetter={() => setView('setter')} />
    ) : (
      route(status)
    );
  return (
    <div>
      {status.can_preview && status.demo ? <DemoBar onReset={resetDemo} /> : null}
      <ViewSwitch view={view} onChange={setView} />
      {body}
    </div>
  );

  function route(st: SweepSetterStatus) {
    // Owners can always flip to the sales page and back, whatever the org's state.
    if (st.can_preview && ownerView === 'offer') {
      return (
        <SweepSetterOffer
          status={st}
          onViewDashboard={() => setOwnerView('dashboard')}
          onStartDemo={startDemo}
        />
      );
    }
    const toOffer = st.can_preview ? () => setOwnerView('offer') : undefined;
    if (st.status === 'live' || st.status === 'paused' || st.closeloop_connected) {
      return <SweepSetterDashboard status={st} onViewOffer={toOffer} />;
    }
    if (st.status === 'provisioning') return <Provisioning host={st.host} demo={st.demo} />;
    if (st.status === 'failed') return <Failed error={st.last_error} demo={st.demo} />;
    if (st.can_preview) return <SweepSetterDashboard status={st} onViewOffer={toOffer} />;
    return <SweepSetterOffer status={st} />;
  }
}
