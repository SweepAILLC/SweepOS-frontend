'use client';

import Link from 'next/link';
import { useRouter } from 'next/router';
import { Fragment, useCallback, useEffect, useState } from 'react';
import {
  apiClient,
  type SalesDashboardRep,
  type SalesRepProfile,
  type SalesRepProfilesResponse,
} from '@/lib/api';
import { formatApiError } from '@/lib/apiError';
import { useDateRange } from '@/contexts/DateRangeContext';
import { money, pct, PaymentLines, RateEditor, Tile } from '@/components/sales/RepCommission';
import TeamOverviewView from '@/components/team/TeamOverviewView';
import { addDays } from '@/lib/dateRange';

const card = 'rounded-xl border border-gray-200 dark:border-gray-700/70 bg-white/80 dark:bg-gray-900/40 p-4';
const label = 'text-xs font-medium text-gray-500 dark:text-gray-400';

function callHref(callId: string) {
  return `/?tab=call_library&sub=library&call=${encodeURIComponent(callId)}`;
}

function fmtDate(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function Score({ v }: { v: number | null | undefined }) {
  if (v == null) return <span className="text-gray-400">—</span>;
  const n = Math.round(v);
  const tone =
    n >= 75
      ? 'text-emerald-600 dark:text-emerald-400'
      : n >= 50
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-rose-600 dark:text-rose-400';
  return <span className={`tabular-nums font-semibold ${tone}`}>{n}</span>;
}

function RoleChip({ role }: { role: 'closer' | 'setter' }) {
  const tone =
    role === 'closer'
      ? 'bg-primary-500/10 text-primary-700 dark:text-primary-300'
      : 'bg-sky-500/10 text-sky-700 dark:text-sky-300';
  return (
    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${tone}`}>
      {role}
    </span>
  );
}

/** Payment-based close rate for a scorecard, or a dash when the rep has no linked calls. */
function payClose(s: SalesDashboardRep): string {
  const v = s.payment_close?.close_rate_pct;
  return v == null ? '—' : `${Math.round(v)}%`;
}

/** A closer's scorecard: results, stage scores, weak spots and recent calls in the range. */
function Scorecard({ s }: { s: SalesDashboardRep }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div>
          <p className={label}>Sales calls</p>
          <p className="text-lg font-bold tabular-nums text-gray-900 dark:text-gray-100">{s.sales_calls}</p>
        </div>
        <div>
          <p className={label} title="Clients who paid or were marked closed, over sales calls this rep hosted and took in the range (capped at 100%)">Close rate</p>
          <p className="text-lg font-bold tabular-nums text-gray-900 dark:text-gray-100">
            {payClose(s)}
            {s.payment_close ? (
              <span className="ml-1 text-xs font-normal text-gray-500">
                ({s.payment_close.closed} of {s.payment_close.calls_taken} taken)
              </span>
            ) : null}
          </p>
        </div>
        <div>
          <p className={label}>Avg call score</p>
          <p className="text-lg">
            <Score v={s.avg_call_score} />
          </p>
        </div>
        <div>
          <p className={label}>Issues per call</p>
          <p className="text-lg font-bold tabular-nums text-gray-900 dark:text-gray-100">{s.issues_per_call ?? '—'}</p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3 rounded-lg bg-gray-50 dark:bg-gray-800/50 px-3 py-2.5 text-sm">
        {(
          [
            ['Discovery', s.stage_scores.discovery],
            ['Pitch', s.stage_scores.pitch],
            ['Objections', s.stage_scores.objections],
          ] as const
        ).map(([name, v]) => (
          <div key={name}>
            <p className={label}>{name}</p>
            <Score v={v} />
          </div>
        ))}
      </div>

      <ul className="space-y-1 text-sm text-gray-700 dark:text-gray-300">
        {s.weakest_stage ? (
          <li>
            Weakest stage: <span className="font-medium">{s.weakest_stage}</span>
            {s.top_hang_up ? <> · lost calls stall at {s.top_hang_up.toLowerCase()}</> : null}
          </li>
        ) : null}
        {s.top_weakness ? (
          <li>
            Top weakness: <span className="font-medium">{s.top_weakness.label}</span> ({s.top_weakness.count})
          </li>
        ) : null}
        {s.top_objection ? (
          <li>
            Top objection on lost calls: <span className="font-medium">{s.top_objection.label}</span> (
            {s.top_objection.count})
          </li>
        ) : null}
      </ul>

      {s.recent_calls.length ? (
        <div>
          <p className={`${label} mb-1`}>Recent calls</p>
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {s.recent_calls.map((c) => (
              <li key={c.call_id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                <Link
                  href={callHref(c.call_id)}
                  className="min-w-0 truncate text-primary-700 dark:text-primary-300 hover:underline"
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
        </div>
      ) : null}
    </div>
  );
}

function Profile({
  p,
  admin,
  today,
  start,
  end,
  onSaved,
  embedded = false,
}: {
  p: SalesRepProfile;
  admin: boolean;
  today: string;
  start?: string;
  end: string;
  onSaved: () => void;
  /** Inside an admin table row: no card frame and no name/payout header (the row shows them). */
  embedded?: boolean;
}) {
  const c = p.commission;
  const [editing, setEditing] = useState(false);
  const [showPayments, setShowPayments] = useState(false);
  const [version, setVersion] = useState(0);
  const noRate = c.closer_pct == null && c.setter_pct == null;

  return (
    <section className={embedded ? 'px-1 pb-2' : card} aria-label={p.name}>
      {embedded ? null : (
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">{p.name}</h3>
            {p.roles.map((r) => (
              <RoleChip key={r} role={r} />
            ))}
          </div>
          {p.email ? <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{p.email}</p> : null}
        </div>
        <div className="text-right">
          <p className={label}>Payout</p>
          <p className="text-xl font-bold tabular-nums text-gray-900 dark:text-gray-100">
            {money(c.payout_cents, true)}
          </p>
          {c.rate_changed_in_range ? (
            <p
              className="text-[11px] text-amber-600 dark:text-amber-400"
              title="This rep's rate changed during the range; each payment uses the rate in force on its day."
            >
              rate changed in range
            </p>
          ) : null}
        </div>
      </div>
      )}

      <div className={`${embedded ? '' : 'mt-4 '}grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]`}>
        <div className="space-y-3">
          <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Cash attributed</h4>
          <div className="grid grid-cols-2 gap-3">
            <Tile
              label="As closer"
              value={money(c.closer_cash_cents)}
              sub={`${c.closer_clients} client${c.closer_clients === 1 ? '' : 's'} · ${pct(c.closer_pct)}`}
            />
            <Tile
              label="As setter"
              value={money(c.setter_cash_cents)}
              sub={`${c.setter_clients} client${c.setter_clients === 1 ? '' : 's'} · ${pct(c.setter_pct)}`}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <button
              type="button"
              onClick={() => setShowPayments((v) => !v)}
              aria-expanded={showPayments}
              className="font-medium text-primary-700 dark:text-primary-300 hover:underline"
            >
              {showPayments ? 'Hide payments' : 'Show payments'}
            </button>
            {admin && !editing ? (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="rounded-lg border border-gray-200 dark:border-gray-700 px-2.5 py-1 text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
              >
                {noRate ? 'Set rates' : 'Edit rates'}
              </button>
            ) : null}
          </div>
          {editing ? (
            <RateEditor
              rep={c}
              today={today}
              onCancel={() => setEditing(false)}
              onSaved={() => {
                setEditing(false);
                setVersion((v) => v + 1);
                onSaved();
              }}
            />
          ) : null}
        </div>

        <div className="space-y-3 lg:border-l lg:border-gray-100 lg:dark:border-gray-800 lg:pl-4">
          <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Closer scorecard</h4>
          {p.scorecard ? (
            <Scorecard s={p.scorecard} />
          ) : (
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {p.roles.includes('closer')
                ? 'No analyzed sales calls in this date range.'
                : 'Not a closer in this date range. A scorecard shows once they take analyzed sales calls.'}
            </p>
          )}
        </div>
      </div>
      {showPayments ? (
        <div className="mt-4 border-t border-gray-100 dark:border-gray-800 pt-3">
          <h4 className="mb-2 text-sm font-semibold text-gray-900 dark:text-gray-100">Payments</h4>
          <PaymentLines
            repId={p.rep_user_id}
            start={start}
            end={end}
            version={version}
            admin={admin}
            onCreditChanged={() => {
              setVersion((v) => v + 1);
              onSaved();
            }}
          />
        </div>
      ) : null}
    </section>
  );
}

/**
 * Rep Management: one profile per sales rep with the cash attributed to them, their commission
 * and, for closers, their scorecard. Admins see every rep and edit rates; members see themselves.
 */
function RepTable({
  profiles,
  today,
  start,
  end,
  onSaved,
}: {
  profiles: SalesRepProfile[];
  today: string;
  start?: string;
  end: string;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const th = 'px-3 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap';
  const thNum = `${th} text-right`;
  const td = 'px-3 py-3 text-sm text-gray-900 dark:text-gray-100 whitespace-nowrap';
  const tdNum = `${td} text-right tabular-nums`;

  return (
    <section className={`${card} p-0 overflow-x-auto`} aria-label="Sales reps">
      <table className="min-w-full">
        <thead className="border-b border-gray-200 dark:border-gray-700/70">
          <tr>
            <th className={th}>Rep</th>
            <th className={thNum}>Cash as closer</th>
            <th className={thNum}>Cash as setter</th>
            <th className={thNum}>Payout</th>
            <th className={thNum}>Sales calls</th>
            <th className={thNum} title="Clients who paid or were marked closed, over sales calls this rep hosted and took in the range (capped at 100%)">Close rate</th>
            <th className={thNum}>Avg score</th>
            <th className={th}>
              <span className="sr-only">Details</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
          {profiles.map((p) => {
            const c = p.commission;
            const sc = p.scorecard;
            const isOpen = open.has(p.rep_user_id);
            return (
              <Fragment key={p.rep_user_id}>
                <tr
                  onClick={() => toggle(p.rep_user_id)}
                  className={`cursor-pointer hover:bg-gray-50 dark:hover:bg-white/5 ${
                    isOpen ? 'bg-primary-500/5 dark:bg-primary-400/5' : ''
                  }`}
                >
                  <td className={td}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggle(p.rep_user_id);
                      }}
                      className="flex items-center gap-2 text-left"
                    >
                      <span className="font-semibold">{p.name}</span>
                      {p.roles.map((r) => (
                        <RoleChip key={r} role={r} />
                      ))}
                    </button>
                    {p.email ? (
                      <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate max-w-[16rem]">{p.email}</p>
                    ) : null}
                  </td>
                  <td className={tdNum}>
                    {money(c.closer_cash_cents)}
                    <span className="block text-[11px] text-gray-500 dark:text-gray-400">{pct(c.closer_pct)}</span>
                  </td>
                  <td className={tdNum}>
                    {money(c.setter_cash_cents)}
                    <span className="block text-[11px] text-gray-500 dark:text-gray-400">{pct(c.setter_pct)}</span>
                  </td>
                  <td className={`${tdNum} font-semibold`}>{money(c.payout_cents, true)}</td>
                  <td className={tdNum}>{sc ? sc.sales_calls : '—'}</td>
                  <td className={tdNum}>{sc ? payClose(sc) : '—'}</td>
                  <td className={tdNum}>{sc ? <Score v={sc.avg_call_score} /> : '—'}</td>
                  <td className={`${td} text-gray-400`} aria-hidden>
                    <svg
                      className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </td>
                </tr>
                {isOpen ? (
                  <tr>
                    <td colSpan={8} className="px-3 pt-1 pb-3 bg-primary-500/5 dark:bg-primary-400/5">
                      <Profile p={p} admin today={today} start={start} end={end} onSaved={onSaved} embedded />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export default function RepManagement() {
  const router = useRouter();
  const { params, today } = useDateRange();
  const { start, end } = params;
  const [data, setData] = useState<SalesRepProfilesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await apiClient.getSalesRepProfiles({ start, end }));
    } catch (e) {
      setError(formatApiError(e));
    } finally {
      setLoading(false);
    }
  }, [start, end]);

  useEffect(() => {
    void load();
  }, [load]);

  const admin = !!data?.can_edit;
  const t = data?.totals;

  return (
    <div className="space-y-4">
      {error ? (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      ) : null}

      {loading && !data ? (
        <div className="space-y-3 animate-pulse">
          <div className="h-20 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <div className="h-56 rounded-xl bg-gray-200 dark:bg-gray-800" />
        </div>
      ) : null}

      {data && t ? (
        <div className={`space-y-4 ${loading ? 'opacity-60 transition-opacity' : ''}`}>
          {admin ? (
            <div
              className={`${card} grid grid-cols-1 gap-3 ${
                data.ai_setter_connected || (t.ai_set_cash_cents ?? 0) > 0 ? 'sm:grid-cols-4' : 'sm:grid-cols-3'
              }`}
            >
              <Tile label="Attributed cash" value={money(t.attributed_cash_cents)} sub="Each payment counted once" />
              <Tile label="Commission payout" value={money(t.payout_cents, true)} sub="At each rep's rates" />
              <Tile
                label="Unattributed cash"
                value={money(t.unattributed_cash_cents)}
                sub="From clients with no logged close yet"
              />
              {data.ai_setter_connected || (t.ai_set_cash_cents ?? 0) > 0 ? (
                <Tile
                  label="Set by SWEEP Setter (AI)"
                  value={money(t.ai_set_cash_cents)}
                  sub={`${t.ai_set_clients ?? 0} client${t.ai_set_clients === 1 ? '' : 's'} · no setter commission`}
                />
              ) : null}
            </div>
          ) : null}

          {data.profiles.length === 0 ? (
            <div className={`${card} text-sm text-gray-600 dark:text-gray-400`}>
              No sales reps yet. A rep shows here once they set or close a deal, take an analyzed sales call, or get a
              commission rate.
            </div>
          ) : admin ? (
            <RepTable profiles={data.profiles} today={today} start={start} end={end} onSaved={() => void load()} />
          ) : (
            data.profiles.map((p) => (
              <Profile
                key={p.rep_user_id}
                p={p}
                admin={admin}
                today={today}
                start={start}
                end={end}
                onSaved={() => void load()}
              />
            ))
          )}

          {admin && data.unmatched_closers.length ? (
            <section className={card}>
              <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">Closers not on your team</h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 mb-3">
                Names from call audits that don&apos;t match a team member. Invite them, or connect their Fathom so their
                calls link to them.
              </p>
              <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                {data.unmatched_closers.map((s) => (
                  <li key={s.name} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="font-medium text-gray-900 dark:text-gray-100">{s.name}</span>
                    <span className="flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400">
                      <span>
                        {s.sales_calls} call{s.sales_calls === 1 ? '' : 's'}
                      </span>
                      <Score v={s.avg_call_score} />
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}

      {/* Team KPIs and accountability (EOD logging, targets, needs attention) for the same dates.
          Moved here from the organic KPI view so the Sales Dashboard's DMs tab stays org-level. */}
      <section aria-label="Team KPIs" className="space-y-3">
        <div>
          <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">Team KPIs</h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            Each team member&apos;s daily KPI logging and results for the dates above, with who needs attention.
          </p>
        </div>
        <TeamOverviewView
          // "All time" has no start: show the year ending on the range's end, like the KPI views.
          range={end ? { start: start ?? addDays(end, -364), end } : null}
          onOpenRoster={() =>
            void router.push({ pathname: '/', query: { tab: 'settings', section: 'team' } }, undefined, {
              shallow: true,
            })
          }
        />
      </section>
    </div>
  );
}
