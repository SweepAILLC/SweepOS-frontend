'use client';

import Link from 'next/link';
import { useRouter } from 'next/router';
import { useCallback, useEffect, useState } from 'react';
import {
  apiClient,
  type SalesCloserForms,
  type SalesDashboardObjection,
  type SalesDashboardResponse,
  type SalesDashboardWeakness,
} from '@/lib/api';
import { formatApiError } from '@/lib/apiError';
import { useDateRange } from '@/contexts/DateRangeContext';
import CommonClientQuestions from '@/components/sales/CommonClientQuestions';
import DmSalesDashboard from '@/components/sales/DmSalesDashboard';

const card = 'rounded-xl border border-gray-200 dark:border-gray-700/70 bg-white/80 dark:bg-gray-900/40 p-4';

function callHref(callId: string) {
  return `/?tab=call_library&sub=library&call=${encodeURIComponent(callId)}`;
}

function fmtDate(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}


function DealsStall({ forms, unlinkedCloser }: { forms: SalesCloserForms; unlinkedCloser: boolean }) {
  const open = forms.outcomes.filter((o) => o.outcome !== 'closed' && o.count > 0);
  const openCount = open.reduce((n, o) => n + o.count, 0);
  const stalls = forms.recent_stalls.filter((s) => s.stall_point);
  const empty = unlinkedCloser
    ? 'No calendar calls linked to this closer, so their forms can’t be told apart.'
    : forms.total === 0
      ? 'No closer forms yet. They fill in as sales calls are analyzed.'
      : openCount > 0
        ? `${openCount} didn’t close, but no stall point was recorded on those calls.`
        : 'No stalled deals in this range.';
  return (
    <section className={card}>
      <SectionTitle
        title="Where deals stall"
        hint="The AI fills a closer form for every analyzed sales call: outcome, objection and the real reason it didn't close. A closer's Close Survey confirms it."
      />
      <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
        {forms.total} form{forms.total === 1 ? '' : 's'} · {forms.ai_filled} filled by AI · {forms.confirmed} confirmed by a closer
        {open.length > 0 ? ` · ${open.map((o) => `${o.count} ${o.label.toLowerCase()}`).join(' · ')}` : ''}
      </p>
      {forms.stall_stages.length > 0 ? (
        <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
          Weakest stage on unclosed calls: {forms.stall_stages.map((s) => `${s.label} ${s.count}`).join(' · ')}
        </p>
      ) : null}
      {stalls.length === 0 ? (
        <p className="text-sm text-gray-500">{empty}</p>
      ) : (
        <ul className="divide-y divide-gray-100 dark:divide-gray-800">
          {stalls.map((s) => (
            <li key={s.form_id} className="py-2.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500 dark:text-gray-400">
                <span className="font-medium text-gray-800 dark:text-gray-200">{s.client_name ?? 'Lead'}</span>
                {s.call_at ? <span>{fmtDate(s.call_at)}</span> : null}
                <span className="rounded-full bg-gray-100 dark:bg-gray-800 px-2 py-0.5">{s.outcome_label}</span>
                {s.objection ? <span className="rounded-full bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 px-2 py-0.5">{s.objection}</span> : null}
                {s.stall_stage ? <span>Weakest: {s.stall_stage}</span> : null}
                {s.confirmed ? <span className="text-emerald-600 dark:text-emerald-400">Confirmed</span> : null}
              </div>
              <p className="mt-1 text-sm text-gray-800 dark:text-gray-200">{s.stall_point}</p>
              {s.next_move ? <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">Next: {s.next_move}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'bad' }) {
  return (
    <div className={card}>
      <p className="text-xs font-medium text-gray-500 dark:text-gray-400">{label}</p>
      <p
        className={`mt-1 text-2xl font-bold tabular-nums ${
          tone === 'bad' ? 'text-rose-600 dark:text-rose-400' : 'text-gray-900 dark:text-gray-100'
        }`}
      >
        {value}
      </p>
      {sub ? <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{sub}</p> : null}
    </div>
  );
}

function Bar({ value, max, tone = 'violet' }: { value: number; max: number; tone?: 'violet' | 'rose' }) {
  const w = max > 0 ? Math.max(4, Math.round((value / max) * 100)) : 0;
  return (
    <div className="h-2 w-full rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
      <div
        className={`h-full rounded-full ${tone === 'rose' ? 'bg-rose-500/80' : 'bg-primary-500/80'}`}
        style={{ width: `${w}%` }}
      />
    </div>
  );
}

function SectionTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-3">
      <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">{title}</h3>
      {hint ? <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{hint}</p> : null}
    </div>
  );
}

function ObjectionRow({ o, max }: { o: SalesDashboardObjection; max: number }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <button type="button" onClick={() => setOpen((v) => !v)} className="w-full text-left" aria-expanded={open}>
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-sm font-medium text-gray-900 dark:text-gray-100">{o.label}</span>
          <span className="text-sm tabular-nums text-gray-700 dark:text-gray-300">{o.count}×</span>
        </div>
        <div className="mt-1.5">
          <Bar value={o.count} max={max} />
        </div>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          On {o.call_count} lost call{o.call_count === 1 ? '' : 's'}
          {o.classification.fear > 0 ? ` · ${o.classification.fear} fear-based` : ''}
        </p>
      </button>
      {open && o.examples.length > 0 ? (
        <ul className="mt-2 space-y-2">
          {o.examples.map((ex, i) => (
            <li key={`${ex.call_id}-${i}`} className="rounded-lg bg-gray-50 dark:bg-gray-800/60 px-3 py-2 text-xs">
              {ex.quote ? <p className="italic text-gray-800 dark:text-gray-200">“{ex.quote}”</p> : null}
              {ex.summary ? <p className="mt-0.5 text-gray-600 dark:text-gray-400">{ex.summary}</p> : null}
              <p className="mt-1 text-gray-500 dark:text-gray-500">
                <Link href={callHref(ex.call_id)} className="text-primary-600 dark:text-primary-400 hover:underline">
                  {ex.call_title || 'Open call'}
                </Link>
                {ex.meeting_at ? ` · ${fmtDate(ex.meeting_at)}` : ''}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function WeaknessRow({ w, max }: { w: SalesDashboardWeakness; max: number }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <button type="button" onClick={() => setOpen((v) => !v)} className="w-full text-left" aria-expanded={open}>
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-sm font-medium text-gray-900 dark:text-gray-100">{w.label}</span>
          <span className="text-sm tabular-nums text-gray-700 dark:text-gray-300">
            {w.count}× <span className="text-xs text-gray-500">across {w.call_count} call{w.call_count === 1 ? '' : 's'}</span>
          </span>
        </div>
        <div className="mt-1.5">
          <Bar value={w.count} max={max} tone="rose" />
        </div>
      </button>
      {open && w.examples.length > 0 ? (
        <ul className="mt-2 space-y-2">
          {w.examples.map((ex, i) => (
            <li key={`${ex.call_id}-${i}`} className="rounded-lg bg-gray-50 dark:bg-gray-800/60 px-3 py-2 text-xs">
              <p className="font-medium text-gray-800 dark:text-gray-200">{ex.title}</p>
              {ex.detail ? <p className="mt-0.5 text-gray-600 dark:text-gray-400">{ex.detail}</p> : null}
              {ex.quote ? <p className="mt-1 italic text-gray-700 dark:text-gray-300">“{ex.quote}”</p> : null}
              <p className="mt-1 text-gray-500">
                <Link href={callHref(ex.call_id)} className="text-primary-600 dark:text-primary-400 hover:underline">
                  {ex.call_title || 'Open call'}
                </Link>
                {ex.timestamp ? ` · ${ex.timestamp}` : ''}
                {ex.meeting_at ? ` · ${fmtDate(ex.meeting_at)}` : ''}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

type Channel = 'calls' | 'dms';

const CHANNELS: { id: Channel; label: string }[] = [
  { id: 'calls', label: 'Calls' },
  { id: 'dms', label: 'DMs' },
];

function parseChannel(raw: unknown): Channel {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return v === 'dms' ? 'dms' : 'calls';
}

/** Sales Dashboard: Calls (analyzed sales calls) or DMs (Instagram DM KPIs and signals). */
export default function SalesDashboard() {
  const router = useRouter();
  const channel = parseChannel(router.query.salesChannel);
  const pick = (next: Channel) => {
    if (next === channel) return;
    const query = { ...router.query };
    if (next === 'dms') query.salesChannel = 'dms';
    else delete query.salesChannel;
    void router.replace({ pathname: router.pathname, query }, undefined, { shallow: true });
  };
  // Wait for the query, so a ?salesChannel=dms link never shows (and loads) Calls first.
  if (!router.isReady) return null;
  return (
    <div className="space-y-6">
      <div
        className="flex gap-1 p-1 rounded-xl bg-gray-100/80 dark:bg-gray-800/60 w-fit"
        role="tablist"
        aria-label="Sales channel"
      >
        {CHANNELS.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={channel === c.id}
            onClick={() => pick(c.id)}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              channel === c.id
                ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 shadow-sm'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>
      {channel === 'dms' ? <DmSalesDashboard /> : <CallsDashboard />}
    </div>
  );
}

function CallsDashboard() {
  // Range comes from the tab header's shared date picker (PageDateRange).
  const { params } = useDateRange();
  const { start, end } = params;
  const [data, setData] = useState<SalesDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await apiClient.getSalesDashboard({ start, end }));
    } catch (e) {
      setError(formatApiError(e));
    } finally {
      setLoading(false);
    }
  }, [start, end]);

  useEffect(() => {
    void load();
  }, [load]);

  const t = data?.totals;
  const pc = data?.payment_close ?? null;
  const maxObj = Math.max(0, ...(data?.objections ?? []).map((o) => o.count));
  const maxWeak = Math.max(0, ...(data?.weaknesses ?? []).map((w) => w.count));
  const maxStage = Math.max(0, ...(data?.hang_ups.by_stage ?? []).map((s) => s.count));
  const worstStage = (data?.hang_ups.by_stage ?? []).reduce<{ label: string; count: number } | null>(
    (best, s) => (s.count > 0 && (!best || s.count > best.count) ? s : best),
    null
  );

  return (
    <div className="space-y-6">
      {error ? (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      ) : null}

      {loading && !data ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 animate-pulse">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-gray-200 dark:bg-gray-800" />
          ))}
        </div>
      ) : null}

      {data && t && t.sales_calls === 0 ? (
        <div className={`${card} text-sm text-gray-600 dark:text-gray-400`}>
          No analyzed sales calls in this window yet. Sales calls synced from Fathom get a full audit in the{' '}
          <Link href="/?tab=call_library&sub=library" className="text-primary-600 dark:text-primary-400 underline">
            Call Library
          </Link>
          ; once they finish, objections and weaknesses roll up here.
        </div>
      ) : null}

      {data && t && t.sales_calls > 0 ? (
        <div className={`space-y-6 ${loading ? 'opacity-60 transition-opacity' : ''}`}>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat
              label="Total issues"
              value={String(t.total_issues)}
              sub={`${t.weaknesses_flagged} weakness${t.weaknesses_flagged === 1 ? '' : 'es'} + ${t.objections_raised} objection${t.objections_raised === 1 ? '' : 's'} on lost calls`}
              tone={t.total_issues > 0 ? 'bad' : undefined}
            />
            <Stat
              label="Sales calls analyzed"
              value={String(t.sales_calls)}
              sub={`${t.closed} read as closed · ${t.not_closed} didn't`}
            />
            <Stat
              label="Close rate"
              value={pc?.close_rate_pct == null ? '—' : `${Math.round(pc.close_rate_pct)}%`}
              sub={
                pc
                  ? `${pc.closed} closed of ${pc.calls_taken} call${pc.calls_taken === 1 ? '' : 's'} taken${t.avg_call_score == null ? '' : ` · avg score ${Math.round(t.avg_call_score)}`}`
                  : data?.salesperson
                    ? 'No calendar calls linked to this closer'
                    : 'Close rate unavailable'
              }
            />
            <Stat
              label="Objections on lost calls"
              value={String(t.objections_raised)}
              sub={
                t.not_closed
                  ? `${(t.objections_raised / t.not_closed).toFixed(1)} per call that didn't close`
                  : 'Every analyzed call closed'
              }
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className={card}>
              <SectionTitle
                title="Most common objections"
                hint="Objections from prospects who didn't buy. Objections on closed deals were overcome, so they're left out. Click one for the prospect's words."
              />
              {data.objections.length === 0 ? (
                <p className="text-sm text-gray-500">No objections on calls that didn&apos;t close.</p>
              ) : (
                <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                  {data.objections.map((o) => (
                    <ObjectionRow key={o.key} o={o} max={maxObj} />
                  ))}
                </ul>
              )}
            </section>

            <section className={card}>
              <SectionTitle
                title="Where calls got hung up"
                hint={`${t.not_closed} call${t.not_closed === 1 ? '' : 's'} didn't close. Each is counted at its lowest-scoring stage.`}
              />
              {worstStage ? (
                <p className="mb-3 text-sm text-gray-700 dark:text-gray-300">
                  Most stalls happen in <span className="font-semibold">{worstStage.label.toLowerCase()}</span>.
                </p>
              ) : null}
              <ul className="space-y-3">
                {data.hang_ups.by_stage.map((s) => {
                  const avg = data.stage_scores.find((x) => x.stage === s.stage)?.avg_score;
                  return (
                    <li key={s.stage}>
                      <div className="flex items-baseline justify-between text-sm">
                        <span className="font-medium text-gray-900 dark:text-gray-100">{s.label}</span>
                        <span className="tabular-nums text-gray-700 dark:text-gray-300">
                          {s.count} stall{s.count === 1 ? '' : 's'}
                          {avg != null ? <span className="text-xs text-gray-500"> · avg {Math.round(avg)}/100</span> : null}
                        </span>
                      </div>
                      <div className="mt-1.5">
                        <Bar value={s.count} max={maxStage} tone="rose" />
                      </div>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
                {data.hang_ups.calls_with_unhandled_objection} call
                {data.hang_ups.calls_with_unhandled_objection === 1 ? '' : 's'} had at least one objection left unhandled.
              </p>
              {data.hang_ups.missed_steps.length > 0 ? (
                <div className="mt-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-2">
                    Objection steps skipped most
                  </p>
                  <ul className="space-y-1">
                    {data.hang_ups.missed_steps.map((m) => (
                      <li key={m.step} className="flex justify-between gap-3 text-sm text-gray-700 dark:text-gray-300">
                        <span>{m.step}</span>
                        <span className="tabular-nums text-gray-500">{m.count}×</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>
          </div>

          {data.closer_forms ? (
            <DealsStall forms={data.closer_forms} unlinkedCloser={Boolean(data.salesperson) && !data.payment_close} />
          ) : null}

          <CommonClientQuestions source="calls" />

          <section className={card}>
            <SectionTitle
              title="Recurring closer weaknesses"
              hint="Weaknesses from every closer's call audits, grouped into patterns. Each closer's own list is under Rep Management. Click one for the moments behind it."
            />
            {data.weaknesses.length === 0 ? (
              <p className="text-sm text-gray-500">No weaknesses flagged.</p>
            ) : (
              <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                {data.weaknesses.map((w) => (
                  <WeaknessRow key={`${w.key}-${w.label}`} w={w} max={maxWeak} />
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
