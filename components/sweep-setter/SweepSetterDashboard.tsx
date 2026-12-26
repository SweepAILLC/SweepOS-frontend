'use client';

import { useEffect, useMemo, useState } from 'react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts';
import PageDateRange from '@/components/ui/PageDateRange';
import { useDateRange } from '@/contexts/DateRangeContext';
import { apiClient } from '@/lib/api';
import type { SweepSetterDashboard as Dashboard, SweepSetterStatus } from '@/types/sweepSetter';

const STAGE_COLORS: Record<string, string> = {
  invited: '#0ea5e9',
  booked: '#a855f7',
  showed_up: '#14b8a6',
  closed: '#22c55e',
};

const LINE = '#a866ff';
const AXIS_TICK = { fontSize: 11, fill: '#9ca3af' };

function pct(n: number, d: number): string {
  if (!d) return '0%';
  return `${Math.round((n / d) * 100)}%`;
}

const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });

function fmtUsd(v: number | null): string {
  if (v == null) return '—';
  return v.toLocaleString(undefined, { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function ExternalIcon() {
  return (
    <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 4h6v6M10 14L20 4M19 13v6a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1h6" />
    </svg>
  );
}

function fmtDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export default function SweepSetterDashboard({
  status,
  onViewOffer,
}: {
  status: SweepSetterStatus;
  /** Owner preview only: switch to the sales page. */
  onViewOffer?: () => void;
}) {
  // The tab's shared date range (header picker); all-time is off, the API caps at 366 days.
  const { params } = useDateRange();
  const { start, end } = params;
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiClient
      .getSweepSetterDashboard({ start, end })
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((e: { response?: { data?: { detail?: string } } }) => {
        if (!cancelled) setError(e?.response?.data?.detail || 'Could not load SWEEP Setter stats.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [start, end]);

  const ticks = useMemo(() => {
    const s = data?.series ?? [];
    if (s.length < 3) return s.map((p) => p.date);
    return [s[0].date, s[Math.floor(s.length / 2)].date, s[s.length - 1].date];
  }, [data]);

  const isLive = status.status === 'live' || status.status === 'paused';
  // Admins/owners of a live setter get a one-click (2-minute) sign-in; everyone else
  // opens the dashboard URL and signs in there.
  const oneClick = status.can_manage && isLive;

  /** Open the tab synchronously (popup blockers), then point it at a freshly minted link. */
  const openMinted = async (mint: () => Promise<{ url: string }>, fallback: string | null, failMsg: string) => {
    const win = window.open('about:blank', '_blank');
    if (win) win.opener = null;
    setLinkBusy(true);
    setLinkError(null);
    try {
      const { url } = await mint();
      if (win) win.location.href = url;
      else window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      if (fallback && win) win.location.href = fallback;
      else {
        win?.close();
        setLinkError(failMsg);
      }
    } finally {
      setLinkBusy(false);
    }
  };

  const openConversations = () =>
    openMinted(
      () => apiClient.createSweepSetterLoginLink(),
      status.dashboard_url,
      'Could not open your conversations. Try again in a minute.',
    );
  const openSetupLink = () =>
    openMinted(
      () => apiClient.createSweepSetterSetupLink(),
      null,
      'Could not create a setup link. Try again in a minute.',
    );

  const total = data?.total_leads ?? 0;
  const stages = data?.stages ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900 dark:text-gray-100">SWEEP Setter</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Your AI setter&apos;s leads and pipeline{status.host ? ` · ${status.host}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-start justify-end gap-2">
          {onViewOffer ? (
            <button
              type="button"
              onClick={onViewOffer}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-white/10 hover:bg-white/15 text-gray-800 dark:text-gray-100 border border-white/10"
            >
              View sales page
            </button>
          ) : null}
          {oneClick ? (
            <button
              type="button"
              onClick={openSetupLink}
              disabled={linkBusy}
              className="px-3 py-1.5 text-xs font-medium rounded-lg text-gray-600 dark:text-gray-300 hover:bg-white/10 disabled:opacity-50"
              title="A 7-day sign-in link: connect Instagram and your calendar, train your voice"
            >
              Setup link
            </button>
          ) : null}
          {oneClick ? (
            <button
              type="button"
              onClick={openConversations}
              disabled={linkBusy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-primary-600 hover:bg-primary-700 text-white disabled:opacity-50"
              title="Open your setter's conversation dashboard"
            >
              {linkBusy ? 'Opening…' : 'Open conversations'}
              <ExternalIcon />
            </button>
          ) : status.dashboard_url ? (
            <a
              href={status.dashboard_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-primary-600 hover:bg-primary-700 text-white"
              title="Open the conversation dashboard (sign in there)"
            >
              Open conversations
              <ExternalIcon />
            </a>
          ) : null}
          <PageDateRange allowAllTime={false} />
        </div>
      </div>

      {linkError ? <p className="text-xs text-red-500">{linkError}</p> : null}

      {data?.source === 'none' ? (
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Nothing connected. Numbers appear here once Closeloop is connected (Settings → Integrations) or a SWEEP
          Setter goes live.
        </p>
      ) : data?.source === 'sample' ? (
        <div className="glass-card rounded-xl border border-primary-500/30 p-3 text-sm text-primary-800 dark:text-primary-200">
          Owner preview. This organization has nothing connected, so these are sample numbers.
        </div>
      ) : data?.source === 'closeloop' ? (
        <p className="text-xs text-gray-500 dark:text-gray-400">
          From your Closeloop integration (Settings → Integrations). Closes and AI usage aren&apos;t included in
          Closeloop&apos;s public stats.
        </p>
      ) : null}

      {status.status === 'paused' ? (
        <div className="glass-card rounded-xl border border-amber-400/40 p-3 text-sm text-amber-800 dark:text-amber-200">
          Your setter is paused because the last payment did not go through. It replies again as soon as a payment
          succeeds.
        </div>
      ) : null}

      {error ? (
        <div className="glass-card rounded-xl border border-red-400/40 p-4 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      ) : null}

      <section className="glass-card rounded-xl border border-white/10 p-5">
        <div className="flex items-baseline gap-2">
          <span className="text-4xl font-bold tabular-nums text-gray-900 dark:text-gray-100">
            {loading && !data ? '—' : total.toLocaleString()}
          </span>
          <span className="text-sm text-gray-500 dark:text-gray-400">Total Leads</span>
        </div>
        <div className="h-48 mt-3">
          {data && data.series.length ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.series} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
                <defs>
                  <linearGradient id="sweepSetterLeads" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={LINE} stopOpacity={0.35} />
                    <stop offset="100%" stopColor={LINE} stopOpacity={0.12} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="date"
                  ticks={ticks}
                  tickFormatter={fmtDay}
                  tick={AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                  interval="preserveStartEnd"
                />
                <Tooltip
                  labelFormatter={(v) => fmtDay(String(v))}
                  formatter={(v) => [Number(v).toLocaleString(), 'Leads']}
                  contentStyle={{
                    background: '#111827',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                  labelStyle={{ color: '#e5e7eb' }}
                />
                <Area
                  type="monotone"
                  dataKey="leads"
                  stroke={LINE}
                  strokeWidth={2}
                  fill="url(#sweepSetterLeads)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-sm text-gray-500">
              {loading ? 'Loading…' : 'No leads in this range yet.'}
            </div>
          )}
        </div>
      </section>

      <section className="glass-card rounded-xl border border-white/10 p-5">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Pipeline</h2>
          <span className="text-[11px] text-gray-500 dark:text-gray-400">% = conversion from previous stage</span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-y-5">
          {stages.map((s, i) => {
            const prev = i === 0 ? total : stages[i - 1].count;
            const ofLeads = total ? Math.min(100, (s.count / total) * 100) : 0;
            const color = STAGE_COLORS[s.key] ?? LINE;
            return (
              <div
                key={s.key}
                className={`px-4 border-white/10 ${i % 2 === 1 ? 'border-l' : ''} ${i === 2 ? 'lg:border-l' : ''}`}
              >
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} aria-hidden />
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-300">{s.label}</span>
                </div>
                <p className="mt-1 text-3xl font-bold tabular-nums text-gray-900 dark:text-gray-100">
                  {s.count.toLocaleString()}
                </p>
                <p className="mt-0.5 text-xs tabular-nums text-gray-500 dark:text-gray-400">
                  <span className="text-gray-700 dark:text-gray-200">→ {pct(s.count, prev)}</span> ·{' '}
                  {pct(s.count, total)} of leads
                </p>
                <div className="mt-2 h-1 rounded-full bg-white/10 overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${ofLeads}%`, background: color }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {data ? (
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: 'Conversations', value: data.conversations.toLocaleString() },
            { label: 'AI active', value: data.ai_active.toLocaleString() },
            { label: 'Handed off to you', value: data.handed_off.toLocaleString() },
            { label: 'Lead quality', value: data.lead_quality == null ? '—' : data.lead_quality.toFixed(1) },
          ].map((t) => (
            <div key={t.label} className="glass-card rounded-xl border border-white/10 p-3">
              <p className="text-xs text-gray-500 dark:text-gray-400">{t.label}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">{t.value}</p>
            </div>
          ))}
        </section>
      ) : null}

      {data?.ai_usage ? (
        <section className="glass-card rounded-xl border border-white/10 p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">AI usage</h2>
            <span className="text-[11px] text-gray-500 dark:text-gray-400">Selected range · cost is an estimate</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {[
              { label: 'Estimated cost', value: fmtUsd(data.ai_usage.estimated_cost_usd), strong: true },
              { label: 'AI calls', value: data.ai_usage.calls.toLocaleString() },
              { label: 'Input tokens', value: compact.format(data.ai_usage.input_tokens) },
              { label: 'Output tokens', value: compact.format(data.ai_usage.output_tokens) },
              { label: 'Cache reads', value: compact.format(data.ai_usage.cache_read_tokens) },
              { label: 'Cache writes', value: compact.format(data.ai_usage.cache_write_tokens) },
            ].map((t) => (
              <div key={t.label}>
                <p className="text-xs text-gray-500 dark:text-gray-400">{t.label}</p>
                <p
                  className={`mt-1 tabular-nums text-gray-900 dark:text-gray-100 ${
                    t.strong ? 'text-2xl font-bold' : 'text-lg font-semibold'
                  }`}
                >
                  {t.value}
                </p>
              </div>
            ))}
          </div>
          {data.ai_usage.calls > 0 && data.ai_usage.estimated_cost_usd != null ? (
            <p className="mt-3 text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
              ≈ {fmtUsd(data.ai_usage.estimated_cost_usd / data.ai_usage.calls)} per AI call
              {data.total_leads ? ` · ${fmtUsd(data.ai_usage.estimated_cost_usd / data.total_leads)} per lead` : ''}
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
