'use client';

import { useEffect, useState } from 'react';
import { apiClient, type OrgSalesContentTheme } from '@/lib/api';
import { formatApiError } from '@/lib/apiError';

const card = 'rounded-xl border border-gray-200 dark:border-gray-700/70 bg-white/80 dark:bg-gray-900/40 p-4';

function fmtDate(iso: string | null | undefined) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function ThemeRow({ t, max }: { t: OrgSalesContentTheme; max: number }) {
  const [open, setOpen] = useState(false);
  const w = max > 0 ? Math.max(4, Math.round((t.distinct_client_count / max) * 100)) : 0;
  const won = t.closed_won_count ?? 0;
  const first = fmtDate(t.first_seen_at);
  const last = fmtDate(t.last_seen_at);
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <button type="button" onClick={() => setOpen((v) => !v)} className="w-full text-left" aria-expanded={open}>
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-sm font-medium text-gray-900 dark:text-gray-100">{t.label}</span>
          <span className="text-sm tabular-nums text-gray-700 dark:text-gray-300">
            {t.distinct_client_count} clients
          </span>
        </div>
        <div className="mt-1.5 h-2 w-full rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
          <div className="h-full rounded-full bg-amber-500/80" style={{ width: `${w}%` }} />
        </div>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          {t.occurrence_count} mention{t.occurrence_count === 1 ? '' : 's'}
          {won > 0 ? ` · came up on ${won} won deal${won === 1 ? '' : 's'}` : ''}
          {first && last ? ` · ${first} to ${last}` : last ? ` · last ${last}` : ''}
        </p>
      </button>
      {open && t.sample_quotes.length > 0 ? (
        <ul className="mt-2 space-y-1.5">
          {t.sample_quotes.map((q, i) => (
            <li key={i} className="rounded-lg bg-gray-50 dark:bg-gray-800/60 px-3 py-2 text-xs italic text-gray-800 dark:text-gray-200">
              “{q}”
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/**
 * Objection themes that recur across several clients' calls, org-wide. Moved here from the
 * Intelligence tab. Not tied to the dashboard's date range or closer filter.
 */
export default function RecurringObjectionThemes() {
  const [themes, setThemes] = useState<OrgSalesContentTheme[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiClient
      .getOrgSalesContentThemes({ detail: true })
      .then((res) => {
        if (cancelled) return;
        const rows = Array.isArray(res?.themes) ? res.themes : [];
        setThemes(rows.filter((t) => t.kind !== 'question'));
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(formatApiError(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const max = Math.max(0, ...(themes || []).map((t) => t.distinct_client_count));

  return (
    <section className={card}>
      <div className="mb-3">
        <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">Recurring objections across clients</h3>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
          Concerns raised by several different clients on their calls in the last 120 days, whatever range is picked
          above. Click one for their words.
        </p>
      </div>
      {error ? (
        <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>
      ) : themes == null ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : themes.length === 0 ? (
        <p className="text-sm text-gray-500">
          None yet. A theme shows here once three or more clients have raised it.
        </p>
      ) : (
        <ul className="divide-y divide-gray-100 dark:divide-gray-800">
          {themes.map((t) => (
            <ThemeRow key={t.theme_key} t={t} max={max} />
          ))}
        </ul>
      )}
    </section>
  );
}
