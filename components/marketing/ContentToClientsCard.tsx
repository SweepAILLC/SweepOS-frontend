'use client';

import { useEffect, useMemo, useState } from 'react';
import { apiClient, type ContentAttribution, type ContentAttributionLag } from '@/lib/api';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

const fmtNum = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}K` : `${Math.round(n)}`;
const fmtMoney = (cents: number) =>
  `$${(cents / 100).toLocaleString(undefined, { maximumFractionDigits: cents >= 100_000 ? 0 : 2 })}`;
const fmtWeek = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

const TARGET_LABEL: Record<ContentAttribution['target']['source'], string> = {
  coach: 'set by your coach',
  history: 'your usual pace',
  starter: 'starter target until there are 4 weeks of posting history',
};

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg bg-gray-50 dark:bg-white/[0.04] px-3 py-2 min-w-0">
      <p className="text-base font-bold tabular-nums text-gray-900 dark:text-gray-100 truncate">{value}</p>
      <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">{label}</p>
      {sub ? <p className="text-[10px] text-gray-400 truncate">{sub}</p> : null}
    </div>
  );
}

type LineMetric = 'views' | 'reach' | 'saved' | 'engagement_rate_pct';

const LINE_METRICS: { id: LineMetric; label: string; button: string; color: string }[] = [
  { id: 'views', label: 'Views', button: 'Views', color: '#38bdf8' },
  { id: 'reach', label: 'Reach', button: 'Reach', color: '#22d3ee' },
  { id: 'saved', label: 'Saves', button: 'Saves', color: '#f472b6' },
  { id: 'engagement_rate_pct', label: 'Engagement rate', button: 'Eng rate', color: '#fbbf24' },
];

const fmtMetric = (metric: LineMetric, v: number) => (metric === 'engagement_rate_pct' ? `${v.toFixed(1)}%` : fmtNum(v));

function lagSentence(what: string, lag: ContentAttributionLag | null, minWeeks: number, minClients: number): string {
  if (!lag) return `Not enough data yet to link ${what} to clients (needs ${minWeeks}+ weeks and ${minClients}+ organic clients).`;
  if (lag.strength === 'none') return `No clear link yet between ${what} and new organic clients.`;
  const when = lag.lag_weeks === 0 ? 'the same week' : `about ${lag.lag_weeks} week${lag.lag_weeks === 1 ? '' : 's'} later`;
  return `${what[0].toUpperCase()}${what.slice(1)} show a ${lag.strength} link with new organic clients ${when}.`;
}

/** Content volume and a chosen post metric (views, reach, saves, engagement rate) next to organic new clients. Shown on Marketing Intel → Organic. */
export default function ContentToClientsCard({ range }: { range: { start?: string; end: string } }) {
  const [data, setData] = useState<ContentAttribution | null>(null);
  const [error, setError] = useState(false);
  const [lineMetric, setLineMetric] = useState<LineMetric>('views');
  const line = LINE_METRICS.find((m) => m.id === lineMetric) ?? LINE_METRICS[0];

  useEffect(() => {
    let live = true;
    setError(false);
    apiClient
      .getContentAttribution(range)
      .then((d) => {
        if (live) setData(d);
      })
      .catch(() => {
        if (live) setError(true);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range.start, range.end]);

  const series = useMemo(
    () =>
      (data?.weeks || []).map((w) => ({
        week: fmtWeek(w.week_start),
        posts: w.posts,
        views: w.views,
        reach: w.reach,
        saved: w.saved,
        engagement_rate_pct: w.engagement_rate_pct,
        clients: w.organic_clients,
        provisional: w.provisional,
        inProgress: w.in_progress,
      })),
    [data]
  );

  if (error) return <section className="glass-card rounded-xl p-4 text-sm text-gray-500">Could not load content → clients right now.</section>;
  if (!data) return <section className="glass-card rounded-xl p-4 text-sm text-gray-500">Loading content → clients…</section>;

  const { totals, target, consistency, on_vs_off_target: cmp, lag, survey } = data;
  const empty = totals.posts === 0 && totals.organic_clients === 0;
  const perWeek = Number.isInteger(target.posts_per_week) ? String(target.posts_per_week) : target.posts_per_week.toFixed(1);

  return (
    <section className="glass-card rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Content → clients</h3>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">
            Posts and {line.label.toLowerCase()} each week next to new organic clients. Shows what moves together, not proof of cause.
          </p>
        </div>
        <p className="text-[11px] text-gray-500 dark:text-gray-400">
          Target <span className="font-semibold text-gray-700 dark:text-gray-200">{perWeek} {target.posts_per_week === 1 ? 'post' : 'posts'}/week</span> · {TARGET_LABEL[target.source]}
        </p>
      </div>

      {empty ? (
        <p className="text-sm text-gray-500">Weekly posts and organic clients will show here once Instagram has synced and the first organic client closes.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            <Tile label="Posts per organic client" value={totals.posts_per_client != null ? String(totals.posts_per_client) : '—'} sub={`${totals.posts} posts · ${totals.organic_clients} clients`} />
            <Tile label="Views per organic client" value={totals.views_per_client != null ? fmtNum(totals.views_per_client) : '—'} sub={`${fmtNum(totals.views)} views`} />
            <Tile label="New-client cash per 1K views" value={totals.cash_per_1k_views_cents != null ? fmtMoney(totals.cash_per_1k_views_cents) : '—'} sub={`${fmtMoney(totals.new_client_cash_cents)} first-30-day cash`} />
            <Tile
              label="Weeks on target"
              value={consistency.pct != null ? `${Math.round(consistency.pct)}%` : '—'}
              sub={consistency.weeks ? `${consistency.weeks_on_target}/${consistency.weeks} weeks · streak ${consistency.streak_weeks}` : 'No full weeks yet'}
            />
            <Tile label="Organic clients" value={String(totals.organic_clients)} sub={`${data.window.start} to ${data.window.end}`} />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-1" role="group" aria-label="Metric plotted on the line">
            {LINE_METRICS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setLineMetric(m.id)}
                aria-pressed={lineMetric === m.id}
                className={`text-[10px] px-2 py-1 rounded-md font-semibold ${
                  lineMetric === m.id ? 'bg-violet-500/20 text-violet-700 dark:text-violet-300' : 'text-gray-500 hover:bg-gray-500/10'
                }`}
              >
                {m.button}
              </button>
            ))}
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={series} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-gray-200 dark:stroke-white/10" />
                <XAxis dataKey="week" tick={{ fontSize: 11 }} className="fill-gray-500" />
                <YAxis yAxisId="count" allowDecimals={false} tick={{ fontSize: 11 }} className="fill-gray-500" width={28} />
                <YAxis yAxisId="metric" orientation="right" tickFormatter={(v: number) => fmtMetric(lineMetric, v)} tick={{ fontSize: 11 }} className="fill-gray-500" width={40} />
                <Tooltip
                  contentStyle={{ backgroundColor: 'rgba(17, 24, 39, 0.95)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, fontSize: 12 }}
                  labelStyle={{ color: '#e5e7eb' }}
                  labelFormatter={(label, payload) => {
                    const row = payload?.[0]?.payload as { provisional?: boolean; inProgress?: boolean } | undefined;
                    return `Week of ${label}${row?.inProgress ? ' (in progress)' : row?.provisional ? ' (views still settling)' : ''}`;
                  }}
                  formatter={(v: number, name: string) => [name === line.label ? fmtMetric(lineMetric, Number(v || 0)) : Number(v || 0), name]}
                />
                <ReferenceLine yAxisId="count" y={target.posts_per_week} stroke="#a78bfa" strokeDasharray="4 4" />
                <Bar yAxisId="count" dataKey="posts" name="Posts" fill="#a78bfa" radius={[3, 3, 0, 0]} maxBarSize={22}>
                  {series.map((row) => (
                    <Cell key={row.week} fill={row.posts >= target.posts_per_week ? '#8b5cf6' : '#c4b5fd'} fillOpacity={row.provisional ? 0.55 : 1} />
                  ))}
                </Bar>
                <Line
                  yAxisId="metric"
                  type="monotone"
                  dataKey={lineMetric}
                  name={line.label}
                  stroke={line.color}
                  strokeWidth={2}
                  dot={{ r: 2.5, fill: line.color }}
                  activeDot={{ r: 4 }}
                  connectNulls
                />
                <Line yAxisId="count" type="monotone" dataKey="clients" name="Organic clients" stroke="#10b981" strokeWidth={0} dot={{ r: 4, fill: '#10b981' }} activeDot={{ r: 5 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <p className="text-[10px] text-gray-400">
            Bars: posts (dark = on target, dashed line = target, faded = views still settling). Line: {lineMetric === 'engagement_rate_pct' ? 'median engagement rate' : line.label.toLowerCase()} on that week&apos;s posts. Green dots: new organic clients.
          </p>

          <ul className="space-y-1.5 text-sm text-gray-700 dark:text-gray-200">
            <li>
              {cmp ? (
                <>
                  After on-target weeks you averaged <span className="font-semibold">{cmp.clients_per_week_after_on_target}</span> organic clients a week over the next{' '}
                  {cmp.follow_weeks} weeks, vs <span className="font-semibold">{cmp.clients_per_week_after_off_target}</span> after off-target weeks ({cmp.on_target_weeks} vs{' '}
                  {cmp.off_target_weeks} weeks compared).
                </>
              ) : (
                'Needs at least 3 on-target and 3 off-target weeks, each with a month of follow-up, to compare consistent and inconsistent posting.'
              )}
            </li>
            <li>{lagSentence('posts', lag.posts, lag.min_weeks, lag.min_clients)}</li>
            {lag.views ? <li>{lagSentence('views', lag.views, lag.min_weeks, lag.min_clients)}</li> : null}
          </ul>

          {survey.responses ? (
            <div className="rounded-lg border border-gray-200 dark:border-white/10 px-3 py-2 space-y-1">
              <p className="text-xs text-gray-600 dark:text-gray-300">
                From {survey.responses} onboarding survey{survey.responses === 1 ? '' : 's'}:
                {survey.median_days_following_before_buying != null ? (
                  <>
                    {' '}clients followed for a median of <span className="font-semibold">{survey.median_days_following_before_buying} days</span> before buying
                  </>
                ) : null}
                {survey.named_content_pct != null ? (
                  <>
                    {survey.median_days_following_before_buying != null ? ';' : ''} <span className="font-semibold">{Math.round(survey.named_content_pct)}%</span> named content that helped them decide.
                  </>
                ) : null}
              </p>
              {survey.quotes.length ? (
                <ul className="space-y-0.5">
                  {survey.quotes.map((q, i) => (
                    <li key={i} className="text-xs italic text-gray-500 dark:text-gray-400 line-clamp-2">
                      &ldquo;{q}&rdquo;
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
