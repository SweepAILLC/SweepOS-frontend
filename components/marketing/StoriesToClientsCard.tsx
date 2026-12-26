'use client';

import { useEffect, useMemo, useState } from 'react';
import { apiClient, type ContentAttributionLag, type StoryAttribution } from '@/lib/api';
import { Bar, CartesianGrid, Cell, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const fmtNum = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}K` : `${Math.round(n)}`;
const fmtWeek = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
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

type LineMetric = 'story_views' | 'story_replies';

const LINE_METRICS: { id: LineMetric; label: string; button: string; color: string }[] = [
  { id: 'story_views', label: 'Story views', button: 'Views', color: '#38bdf8' },
  { id: 'story_replies', label: 'Story replies', button: 'Replies', color: '#f472b6' },
];

function lagSentence(what: string, lag: ContentAttributionLag | null, minWeeks: number, minClients: number): string {
  if (!lag) return `Not enough data yet to link ${what} to clients (needs ${minWeeks}+ weeks of stories and ${minClients}+ organic clients).`;
  if (lag.strength === 'none') return `No clear link yet between ${what} and new organic clients.`;
  const when = lag.lag_weeks === 0 ? 'the same week' : `about ${lag.lag_weeks} week${lag.lag_weeks === 1 ? '' : 's'} later`;
  return `${what[0].toUpperCase()}${what.slice(1)} show a ${lag.strength} link with new organic clients ${when} (r = ${lag.r}).`;
}

/** Stories posted and story views (or replies) each week next to new organic clients. Shown on Organic → Stories. */
export default function StoriesToClientsCard({ range }: { range: { start?: string; end: string } }) {
  const [data, setData] = useState<StoryAttribution | null>(null);
  const [error, setError] = useState(false);
  const [lineMetric, setLineMetric] = useState<LineMetric>('story_views');
  const line = LINE_METRICS.find((m) => m.id === lineMetric) ?? LINE_METRICS[0];

  useEffect(() => {
    let live = true;
    setError(false);
    apiClient
      .getStoryAttribution(range)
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
        // Weeks before capture have no data: leave them blank instead of plotting zeros.
        stories: w.before_capture ? null : w.stories,
        story_views: w.before_capture ? null : w.story_views,
        story_replies: w.before_capture ? null : w.story_replies,
        // Frames whose reply count Meta did not return: that week's replies are a minimum.
        repliesUnknown: w.story_replies_unknown ?? 0,
        clients: w.organic_clients,
        inProgress: w.in_progress,
        beforeCapture: w.before_capture,
        partialCapture: !!w.partial_capture,
      })),
    [data]
  );

  if (error) return <section className="glass-card rounded-xl p-4 text-sm text-gray-500">Could not load stories → clients right now.</section>;
  if (!data) return <section className="glass-card rounded-xl p-4 text-sm text-gray-500">Loading stories → clients…</section>;

  const { totals, lag } = data;
  const since = data.capturing_since ? fmtWeek(data.capturing_since) : null;

  return (
    <section className="glass-card rounded-xl p-4 space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Stories → clients</h3>
        <p className="text-[11px] text-gray-500 dark:text-gray-400">
          Stories posted and {line.label.toLowerCase()} each week next to new organic clients. Shows what moves together, not proof of
          cause.
        </p>
      </div>

      {!since ? (
        <p className="text-sm text-gray-500">Weekly stories and organic clients will show here once the first story has been captured.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Tile
              label="Stories per organic client"
              value={totals.stories_per_client != null ? String(totals.stories_per_client) : '—'}
              sub={`${totals.stories} stories · ${totals.organic_clients} clients`}
            />
            <Tile
              label="Story views per organic client"
              value={totals.story_views_per_client != null ? fmtNum(totals.story_views_per_client) : '—'}
              sub={`${fmtNum(totals.story_views)} views`}
            />
            <Tile
              label="Story replies"
              value={`${fmtNum(totals.story_replies)}${totals.story_replies_unknown ? '+' : ''}`}
              sub={
                totals.story_replies_unknown
                  ? `Opt-ins in the range · reply count not available from Meta for ${totals.story_replies_unknown} ${totals.story_replies_unknown === 1 ? 'story' : 'stories'}`
                  : 'Opt-ins in the range'
              }
            />
            <Tile label="Organic clients" value={String(totals.organic_clients)} sub={`Since stories capture began ${since}`} />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-1" role="group" aria-label="Metric plotted on the line">
            {LINE_METRICS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setLineMetric(m.id)}
                aria-pressed={lineMetric === m.id}
                className={`text-[10px] px-2 py-1 rounded-md font-semibold ${
                  lineMetric === m.id ? 'bg-primary-500/20 text-primary-700 dark:text-primary-300' : 'text-gray-500 hover:bg-gray-500/10'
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
                <YAxis yAxisId="metric" orientation="right" tickFormatter={(v: number) => fmtNum(v)} tick={{ fontSize: 11 }} className="fill-gray-500" width={40} />
                <Tooltip
                  contentStyle={{ backgroundColor: 'rgba(17, 24, 39, 0.95)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, fontSize: 12 }}
                  labelStyle={{ color: '#e5e7eb' }}
                  labelFormatter={(label, payload) => {
                    const row = payload?.[0]?.payload as
                      | { inProgress?: boolean; beforeCapture?: boolean; partialCapture?: boolean }
                      | undefined;
                    return `Week of ${label}${
                      row?.beforeCapture
                        ? ' (before stories were captured)'
                        : row?.partialCapture
                          ? ' (capture began mid-week)'
                          : row?.inProgress
                            ? ' (in progress)'
                            : ''
                    }`;
                  }}
                  formatter={(v, name, item) => {
                    if (v == null) return ['—', name];
                    const unknown = (item?.payload as { repliesUnknown?: number } | undefined)?.repliesUnknown ?? 0;
                    return [item?.dataKey === 'story_replies' && unknown ? `${Number(v)}+` : Number(v), name];
                  }}
                />
                <Bar yAxisId="count" dataKey="stories" name="Stories posted" fill="#a78bfa" radius={[3, 3, 0, 0]} maxBarSize={22}>
                  {series.map((row) => (
                    <Cell key={row.week} fill="#8b5cf6" fillOpacity={row.inProgress ? 0.55 : 1} />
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
                />
                <Line yAxisId="count" type="monotone" dataKey="clients" name="Organic clients" stroke="#10b981" strokeWidth={0} dot={{ r: 4, fill: '#10b981' }} activeDot={{ r: 5 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <p className="text-[10px] text-gray-400">
            Bars: story frames posted (faded = week in progress). Line: {line.label.toLowerCase()} on that week&apos;s stories. Green dots: new
            organic clients. Weeks before {since} have no story data and are left out of the links below
            {series.some((r) => r.partialCapture) ? ', as is the week capture began, which holds only part of its stories' : ''}.
          </p>

          <ul className="space-y-1.5 text-sm text-gray-700 dark:text-gray-200">
            <li>{lagSentence('stories posted', lag.stories, lag.min_weeks, lag.min_clients)}</li>
            {lag.story_views ? <li>{lagSentence('story views', lag.story_views, lag.min_weeks, lag.min_clients)}</li> : null}
            {lag.story_replies ? <li>{lagSentence('story replies', lag.story_replies, lag.min_weeks, lag.min_clients)}</li> : null}
            {lag.story_replies_withheld ? (
              <li className="text-gray-500 dark:text-gray-400">
                No link for story replies: Meta did not return reply counts for some stories (it hides counts under 5), so
                some weeks&apos; replies are unknown.
              </li>
            ) : null}
          </ul>
        </>
      )}
    </section>
  );
}
