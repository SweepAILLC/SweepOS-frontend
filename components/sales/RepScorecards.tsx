'use client';

import Link from 'next/link';
import type { SalesDashboardRep } from '@/lib/api';

function scoreTone(v: number | null | undefined) {
  if (v == null) return 'text-gray-400 dark:text-gray-500';
  if (v >= 75) return 'text-emerald-600 dark:text-emerald-400';
  if (v >= 50) return 'text-amber-600 dark:text-amber-400';
  return 'text-rose-600 dark:text-rose-400';
}

function Score({ v }: { v: number | null | undefined }) {
  return <span className={`tabular-nums font-semibold ${scoreTone(v)}`}>{v == null ? '—' : Math.round(v)}</span>;
}

function fmtDate(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function rate(n: number, d: number) {
  return d > 0 ? `${Math.round((n / d) * 100)}%` : '—';
}

/**
 * Per-closer scorecards for the Sales Dashboard. Rows compare every rep in the date range;
 * clicking a rep scopes the whole dashboard to their calls (the parent's closer filter).
 */
export default function RepScorecards({
  reps,
  selected,
  onSelect,
}: {
  reps: SalesDashboardRep[];
  selected: string;
  onSelect: (name: string) => void;
}) {
  const current = reps.find((r) => !r.unassigned && r.name.toLowerCase() === selected.toLowerCase()) ?? null;
  const th = 'px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400';
  const td = 'px-3 py-2.5 text-sm text-gray-800 dark:text-gray-200 whitespace-nowrap';

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto -mx-4 px-4">
        <table className="min-w-full">
          <thead className="border-b border-gray-200 dark:border-gray-800">
            <tr>
              <th className={th}>Closer</th>
              <th className={th}>Calls</th>
              <th className={th}>Close rate</th>
              <th className={th}>Call score</th>
              <th className={th}>Discovery</th>
              <th className={th}>Pitch</th>
              <th className={th}>Objections</th>
              <th className={th}>Obj. handled</th>
              <th className={th}>Issues / call</th>
              <th className={th}>Top weakness</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {reps.map((r) => {
              const active = current?.name === r.name;
              const clickable = !r.unassigned;
              return (
                <tr
                  key={r.name}
                  onClick={clickable ? () => onSelect(active ? '' : r.name) : undefined}
                  className={`${clickable ? 'cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/50' : ''} ${
                    active ? 'bg-violet-50 dark:bg-violet-500/10' : ''
                  }`}
                  title={clickable ? (active ? 'Show all closers' : `Show ${r.name}'s report`) : 'Calls with no closer named in the audit'}
                >
                  <td className={`${td} font-medium ${r.unassigned ? 'text-gray-500 dark:text-gray-400 italic' : ''}`}>
                    {r.name}
                  </td>
                  <td className={`${td} tabular-nums`}>{r.sales_calls}</td>
                  <td className={`${td} tabular-nums`}>
                    {r.close_rate == null ? '—' : `${Math.round(r.close_rate * 100)}%`}
                    <span className="text-xs text-gray-500 dark:text-gray-400"> ({r.closed})</span>
                  </td>
                  <td className={td}>
                    <Score v={r.avg_call_score} />
                  </td>
                  <td className={td}>
                    <Score v={r.stage_scores.discovery} />
                  </td>
                  <td className={td}>
                    <Score v={r.stage_scores.pitch} />
                  </td>
                  <td className={td}>
                    <Score v={r.stage_scores.objections} />
                  </td>
                  <td className={`${td} tabular-nums`}>
                    {rate(r.objections_handled_well, r.objections_raised)}
                    <span className="text-xs text-gray-500 dark:text-gray-400">
                      {' '}
                      ({r.objections_handled_well}/{r.objections_raised})
                    </span>
                  </td>
                  <td className={`${td} tabular-nums`}>{r.issues_per_call ?? '—'}</td>
                  <td className={`${td} max-w-[14rem] truncate`}>
                    {r.top_weakness ? `${r.top_weakness.label} (${r.top_weakness.count})` : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {current ? (
        <div className="rounded-lg border border-violet-500/30 bg-violet-500/5 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-gray-800 dark:text-gray-200">
              <span className="font-semibold">{current.name}</span>
              {current.weakest_stage ? <> · weakest stage: {current.weakest_stage}</> : null}
              {current.top_hang_up ? <> · lost calls stall at: {current.top_hang_up}</> : null}
              {current.top_objection ? (
                <>
                  {' '}
                  · top objection: {current.top_objection.label} ({current.top_objection.count})
                </>
              ) : null}
            </p>
            <button
              type="button"
              onClick={() => onSelect('')}
              className="text-xs font-medium text-violet-700 dark:text-violet-300 underline"
            >
              Show all closers
            </button>
          </div>
          {current.recent_calls.length ? (
            <ul className="divide-y divide-violet-500/10">
              {current.recent_calls.map((c) => (
                <li key={c.call_id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                  <Link
                    href={`/?tab=call_library&sub=library&call=${encodeURIComponent(c.call_id)}`}
                    className="min-w-0 truncate text-violet-700 dark:text-violet-300 hover:underline"
                  >
                    {c.call_title || 'Untitled call'}
                  </Link>
                  <span className="flex shrink-0 items-center gap-3 text-xs text-gray-500 dark:text-gray-400">
                    <span>{fmtDate(c.meeting_at)}</span>
                    <span className={c.deal_closed ? 'text-emerald-600 dark:text-emerald-400' : ''}>
                      {c.deal_closed ? 'Closed' : 'Not closed'}
                    </span>
                    <Score v={c.call_score} />
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="text-xs text-gray-500 dark:text-gray-400">
            The rest of this dashboard is now showing {current.name}&apos;s calls only.
          </p>
        </div>
      ) : null}
    </div>
  );
}
