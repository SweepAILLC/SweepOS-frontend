'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  apiClient,
  type SalesDashboardObjection,
  type SalesDashboardResponse,
  type SalesDashboardWeakness,
} from '@/lib/api';
import { formatApiError } from '@/lib/apiError';
import { useDateRange } from '@/contexts/DateRangeContext';
import RecurringObjectionThemes from '@/components/sales/RecurringObjectionThemes';
import RepScorecards from '@/components/sales/RepScorecards';

const card = 'rounded-xl border border-gray-200 dark:border-gray-700/70 bg-white/80 dark:bg-gray-900/40 p-4';

function callHref(callId: string) {
  return `/?tab=call_library&sub=library&call=${encodeURIComponent(callId)}`;
}

function fmtDate(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function pct(n: number, d: number) {
  return d > 0 ? Math.round((n / d) * 100) : 0;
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
        className={`h-full rounded-full ${tone === 'rose' ? 'bg-rose-500/80' : 'bg-violet-500/80'}`}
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
  const handledPct = pct(o.handled_well, o.count);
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
          Handled well {handledPct}% · on {o.on_closed_calls} closed call{o.on_closed_calls === 1 ? '' : 's'}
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
                <span className={ex.handled_well ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                  {ex.handled_well ? 'Handled' : 'Not handled'}
                </span>
                {' · '}
                <Link href={callHref(ex.call_id)} className="text-violet-600 dark:text-violet-400 hover:underline">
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
                <Link href={callHref(ex.call_id)} className="text-violet-600 dark:text-violet-400 hover:underline">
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

export default function SalesDashboard() {
  // Range comes from the tab header's shared date picker (PageDateRange).
  const { params } = useDateRange();
  const { start, end } = params;
  const [salesperson, setSalesperson] = useState('');
  const [data, setData] = useState<SalesDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await apiClient.getSalesDashboard({ start, end, salesperson: salesperson || undefined }));
    } catch (e) {
      setError(formatApiError(e));
    } finally {
      setLoading(false);
    }
  }, [start, end, salesperson]);

  useEffect(() => {
    void load();
  }, [load]);

  const t = data?.totals;
  const maxObj = Math.max(0, ...(data?.objections ?? []).map((o) => o.count));
  const maxWeak = Math.max(0, ...(data?.weaknesses ?? []).map((w) => w.count));
  const maxStage = Math.max(0, ...(data?.hang_ups.by_stage ?? []).map((s) => s.count));
  const worstStage = (data?.hang_ups.by_stage ?? []).reduce<{ label: string; count: number } | null>(
    (best, s) => (s.count > 0 && (!best || s.count > best.count) ? s : best),
    null
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        {(data?.salespeople.length ?? 0) > 1 || salesperson ? (
          <select
            value={salesperson}
            onChange={(e) => setSalesperson(e.target.value)}
            className="text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2.5 py-1.5 text-gray-800 dark:text-gray-200"
            aria-label="Closer"
          >
            <option value="">All closers</option>
            {(data?.salespeople ?? []).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        ) : null}
      </div>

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
          <Link href="/?tab=call_library&sub=library" className="text-violet-600 dark:text-violet-400 underline">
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
              sub={`${t.weaknesses_flagged} weaknesses + ${t.objections_unhandled} unhandled objections`}
              tone={t.total_issues > 0 ? 'bad' : undefined}
            />
            <Stat
              label="Sales calls analyzed"
              value={String(t.sales_calls)}
              sub={`${t.closed} closed · ${t.not_closed} didn't`}
            />
            <Stat
              label="Close rate"
              value={t.close_rate == null ? '—' : `${Math.round(t.close_rate * 100)}%`}
              sub={t.avg_call_score == null ? undefined : `Avg call score ${Math.round(t.avg_call_score)}`}
            />
            <Stat
              label="Objections handled well"
              value={t.objections_raised ? `${pct(t.objections_handled_well, t.objections_raised)}%` : '—'}
              sub={`${t.objections_handled_well} of ${t.objections_raised} raised · counts only when the deal closed on that call`}
            />
          </div>

          {data.reps.length ? (
            <div className={card}>
              <SectionTitle
                title="Closer scorecards"
                hint="Each closer's average scores (0-100) and results for this date range. Click a closer to see their own report."
              />
              <RepScorecards reps={data.reps} selected={salesperson} onSelect={setSalesperson} />
            </div>
          ) : null}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className={card}>
              <SectionTitle
                title="Most common objections"
                hint="Every objection raised on an analyzed sales call. Click one for the prospect's words."
              />
              {data.objections.length === 0 ? (
                <p className="text-sm text-gray-500">No objections recorded.</p>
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

          {!salesperson ? <RecurringObjectionThemes /> : null}

          <section className={card}>
            <SectionTitle
              title={data.salesperson ? `${data.salesperson}'s recurring weaknesses` : 'Recurring closer weaknesses'}
              hint="Weaknesses from each call's audit, grouped into patterns. Click one for the moments behind it."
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
