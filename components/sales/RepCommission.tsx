'use client';

/** Shared pieces of the Rep Management tab: money formatting, the rate editor and a rep's payment list. */

import { Fragment, useEffect, useState } from 'react';
import { apiClient, type SalesCommissionLinesResponse, type SalesCommissionRep } from '@/lib/api';
import { formatApiError } from '@/lib/apiError';
import CreditFix from '@/components/sales/CreditFix';

const input =
  'w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2.5 py-1.5 text-sm text-gray-900 dark:text-gray-100';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const usdCents = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function money(cents: number | null | undefined, exact = false) {
  if (cents == null) return '—';
  return (exact ? usdCents : usd).format(cents / 100);
}

export function pct(v: number | null) {
  if (v == null) return '—';
  return `${Number.isInteger(v) ? v : Number(v.toFixed(2))}%`;
}

export function fmtDay(ymd: string) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg bg-gray-50 dark:bg-gray-800/50 px-3 py-2.5">
      <p className="text-xs font-medium text-gray-500 dark:text-gray-400">{label}</p>
      <p className="mt-0.5 text-xl font-bold tabular-nums text-gray-900 dark:text-gray-100">{value}</p>
      {sub ? <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{sub}</p> : null}
    </div>
  );
}

const RATE_RE = /^\d{1,3}(\.\d{1,2})?$/;
const validRate = (v: string) => v.trim() === '' || (RATE_RE.test(v.trim()) && Number(v) <= 100);

/** Rate editor for one rep (admins). First rate covers all history; changes start today by default. */
export function RateEditor({
  rep,
  today,
  onSaved,
  onCancel,
}: {
  rep: SalesCommissionRep;
  today: string;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const firstRate = rep.closer_pct == null && rep.setter_pct == null;
  const [closer, setCloser] = useState(rep.closer_pct == null ? '' : String(rep.closer_pct));
  const [setter, setSetter] = useState(rep.setter_pct == null ? '' : String(rep.setter_pct));
  const [mode, setMode] = useState<'all' | 'from'>(firstRate ? 'all' : 'from');
  const [from, setFrom] = useState(today);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ratesOk = validRate(closer) && validRate(setter);
  const canSave = ratesOk && (mode === 'all' || /^\d{4}-\d{2}-\d{2}$/.test(from)) && !saving;

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      await apiClient.setSalesCommissionRate(rep.rep_user_id, {
        closer_pct: Number(closer || 0),
        setter_pct: Number(setter || 0),
        all_history: mode === 'all',
        effective_from: mode === 'from' ? from : null,
      });
      onSaved();
    } catch (e) {
      setError(formatApiError(e));
      setSaving(false);
    }
  };

  return (
    <form
      className="grid grid-cols-2 sm:grid-cols-[repeat(4,minmax(0,1fr))_auto] gap-3 items-end"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onCancel();
      }}
    >
      <label className="text-xs font-medium text-gray-600 dark:text-gray-400">
        Closer %
        <input
          className={`${input} mt-1`}
          inputMode="decimal"
          value={closer}
          onChange={(e) => setCloser(e.target.value)}
          placeholder="0"
          aria-invalid={!validRate(closer)}
          autoFocus
        />
      </label>
      <label className="text-xs font-medium text-gray-600 dark:text-gray-400">
        Setter %
        <input
          className={`${input} mt-1`}
          inputMode="decimal"
          value={setter}
          onChange={(e) => setSetter(e.target.value)}
          placeholder="0"
          aria-invalid={!validRate(setter)}
        />
      </label>
      <label className="text-xs font-medium text-gray-600 dark:text-gray-400">
        Applies to
        <select className={`${input} mt-1`} value={mode} onChange={(e) => setMode(e.target.value as 'all' | 'from')}>
          <option value="all">All payments</option>
          <option value="from">Payments from…</option>
        </select>
      </label>
      <label className={`text-xs font-medium text-gray-600 dark:text-gray-400 ${mode === 'all' ? 'invisible' : ''}`}>
        Starting
        <input type="date" className={`${input} mt-1`} value={from} onChange={(e) => setFrom(e.target.value)} />
      </label>
      <div className="col-span-2 sm:col-span-1 flex gap-2">
        <button
          type="submit"
          disabled={!canSave}
          className="rounded-lg bg-primary-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg px-3 py-1.5 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
        >
          Cancel
        </button>
      </div>
      <p className="col-span-full text-xs text-gray-500 dark:text-gray-400" aria-live="polite">
        {mode === 'all'
          ? 'Recalculates every past payout for this rep at these rates.'
          : 'Payments before this date keep the rate that applied then.'}
        {!ratesOk ? (
          <span className="ml-1 text-rose-600 dark:text-rose-400">Rates are 0–100, up to two decimals.</span>
        ) : null}
        {error ? <span className="ml-1 text-rose-600 dark:text-rose-400">{error}</span> : null}
      </p>
    </form>
  );
}

export function PaymentLines({
  repId,
  start,
  end,
  version,
  admin = false,
  onCreditChanged,
}: {
  repId: string;
  start?: string;
  end: string;
  version: number;
  /** Admins get a "Fix credit" control on each deal. */
  admin?: boolean;
  onCreditChanged?: () => void;
}) {
  const [data, setData] = useState<SalesCommissionLinesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The deal being fixed: client + close day.
  const [fixing, setFixing] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setData(null);
    setError(null);
    apiClient
      .getSalesCommissionLines({ rep_user_id: repId, start, end })
      .then((d) => {
        if (live) setData(d);
      })
      .catch((e) => {
        if (live) setError(formatApiError(e));
      });
    return () => {
      live = false;
    };
  }, [repId, start, end, version]);

  if (error) return <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>;
  if (!data) return <p className="text-sm text-gray-500 animate-pulse">Loading payments…</p>;
  if (data.lines.length === 0) return <p className="text-sm text-gray-500">No attributed payments in this range.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-xs">
        <thead>
          <tr className="text-gray-500 dark:text-gray-400">
            <th className="py-1 pr-3 text-left font-medium">Paid</th>
            <th className="py-1 pr-3 text-left font-medium">Client</th>
            <th className="py-1 pr-3 text-left font-medium">As</th>
            <th className="py-1 pr-3 text-left font-medium">Source</th>
            <th className="py-1 pr-3 text-right font-medium">Cash</th>
            <th className="py-1 pr-3 text-right font-medium">Rate</th>
            <th className="py-1 text-right font-medium">Earned</th>
            {admin ? (
              <th className="py-1 pl-3 font-medium">
                <span className="sr-only">Credit</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody className="text-gray-700 dark:text-gray-300">
          {data.lines.map((l) => {
            const deal = `${l.client_id}|${l.close_day}`;
            return (
            <Fragment key={`${l.source}-${l.payment_id}-${l.role}`}>
            <tr>
              <td className="py-1 pr-3 whitespace-nowrap">{fmtDay(l.day)}</td>
              <td className="py-1 pr-3">
                {l.client_name}
                <span className="text-gray-400"> · closed {fmtDay(l.close_day)}</span>
              </td>
              <td className="py-1 pr-3 capitalize">{l.role}</td>
              <td className="py-1 pr-3 capitalize">{l.source}</td>
              <td className="py-1 pr-3 text-right tabular-nums">{money(l.cash_cents, true)}</td>
              <td className="py-1 pr-3 text-right tabular-nums">{pct(l.pct)}</td>
              <td className="py-1 text-right tabular-nums font-medium">{money(l.payout_cents, true)}</td>
              {admin ? (
                <td className="py-1 pl-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => setFixing(fixing === deal ? null : deal)}
                    aria-expanded={fixing === deal}
                    className="font-medium text-primary-700 dark:text-primary-300 hover:underline"
                  >
                    Fix credit
                  </button>
                </td>
              ) : null}
            </tr>
            {fixing === deal ? (
              <tr>
                <td colSpan={8} className="py-2">
                  <CreditFix
                    clientId={l.client_id}
                    closeDay={l.close_day}
                    onCancel={() => setFixing(null)}
                    onSaved={() => {
                      setFixing(null);
                      onCreditChanged?.();
                    }}
                  />
                </td>
              </tr>
            ) : null}
            </Fragment>
            );
          })}
        </tbody>
      </table>
      {data.truncated ? (
        <p className="mt-2 text-xs text-gray-500">
          Showing the latest {data.lines.length} of {data.total} payments. Narrow the date range to see the rest.
        </p>
      ) : null}
    </div>
  );
}
