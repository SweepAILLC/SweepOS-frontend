'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from '@/lib/api';
import { formatApiError } from '@/lib/apiError';
import { isOrgAdminRole } from '@/lib/tabAccess';
import type {
  MessagingAngle,
  MessagingAngleDetail,
  MessagingChannel,
  MessagingPillar,
  MessagingMatrixResponse,
  MessagingProspectTheme,
} from '@/types/messagingMatrix';

const PILLAR_LABEL: Record<MessagingPillar | 'all', string> = {
  all: 'Overall',
  growth: 'Growth',
  organic: 'Organic',
  paid: 'Paid',
};

const PILLAR_HINT: Record<MessagingPillar | 'all', string> = {
  all: 'Growth, organic and paid blended equally. An angle is not marked down for a channel it was never used in.',
  growth: 'Did its posts grow the business: a follower jump after it, organic buyers soon after.',
  organic: 'Engagement of its posts against your other posts.',
  paid: 'What its ads earned: cash collected per dollar spent, else cost per booked call or per result.',
};

const STAGE_LABEL: Record<string, string> = {
  unaware: 'Unaware',
  problem_aware: 'Problem aware',
  solution_aware: 'Solution aware',
  product_aware: 'Product aware',
  most_aware: 'Most aware',
};

const POLL_MS = 4000;

const DEMAND_HINT =
  "How many DM threads and calls have raised this angle's questions and objections, counted over each theme's history. Only themes raised in the last 90 days count. Not part of the overall score.";

function scoreTone(score: number | null): string {
  if (score == null) return 'text-gray-400 dark:text-gray-500';
  if (score >= 65) return 'text-emerald-700 dark:text-emerald-300';
  if (score <= 40) return 'text-red-600 dark:text-red-300';
  return 'text-gray-800 dark:text-gray-200';
}

function Score({ value, samples }: { value: number | null; samples?: number }) {
  return (
    <span className={`tabular-nums font-semibold ${scoreTone(value)}`}>
      {value == null ? '—' : Math.round(value)}
      {samples != null && value != null ? (
        <span className="ml-1 text-[10px] font-normal text-gray-500 dark:text-gray-400">({samples})</span>
      ) : null}
    </span>
  );
}

function DemandCell({ angle }: { angle: MessagingAngle }) {
  const d = angle.demand;
  if (!d || d.total === 0) {
    return <span className="tabular-nums text-gray-400 dark:text-gray-500">—</span>;
  }
  const parts = [
    d.threads ? `${d.threads} DM thread${d.threads === 1 ? '' : 's'}` : null,
    d.calls ? `${d.calls} call${d.calls === 1 ? '' : 's'}` : null,
  ].filter(Boolean);
  return (
    <span className="tabular-nums font-semibold text-primary-700 dark:text-primary-300" title={parts.join(' · ')}>
      {d.total}
      <span className="ml-1 text-[10px] font-normal text-gray-500 dark:text-gray-400">
        ({d.themes} theme{d.themes === 1 ? '' : 's'})
      </span>
    </span>
  );
}

function ThemeBadges({ theme }: { theme: MessagingProspectTheme }) {
  return (
    <>
      <span
        className={`px-1.5 py-0.5 rounded-full font-semibold ${
          theme.channel === 'dm'
            ? 'bg-primary-500/15 text-primary-800 dark:text-primary-200'
            : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
        }`}
      >
        {theme.channel === 'dm' ? 'DMs' : 'Calls'}
      </span>
      <span className="px-1.5 py-0.5 rounded-full bg-gray-200/70 dark:bg-gray-700/70 text-gray-700 dark:text-gray-300">
        {theme.kind === 'question' ? 'Question' : 'Objection'}
      </span>
      <span className="text-gray-500 dark:text-gray-400 tabular-nums">
        {theme.count} {theme.channel === 'dm' ? `thread${theme.count === 1 ? '' : 's'}` : `call${theme.count === 1 ? '' : 's'}`}
      </span>
    </>
  );
}

/** Themes prospects keep raising that no angle answers yet, with "Add as angle" for admins. */
function GapsList({
  gaps,
  isAdmin,
  onAdded,
}: {
  gaps: MessagingProspectTheme[];
  isAdmin: boolean;
  onAdded: (angleId: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const add = async (themeId: string) => {
    setBusy(themeId);
    setError(null);
    try {
      const angle = await apiClient.addMessagingGapAsAngle(themeId);
      onAdded(angle.id);
    } catch (e) {
      setError(formatApiError(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="glass-card rounded-xl p-4 space-y-3">
      <div>
        <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Prospects ask about this, no content yet</h4>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
          Questions and objections from your calls and DMs that none of your angles answer.
        </p>
      </div>
      <ul className="space-y-2">
        {gaps.map((g) => (
          <li key={g.theme_id} className="flex flex-wrap items-start justify-between gap-3 border-t border-gray-200/50 dark:border-gray-700/50 pt-2 first:border-0 first:pt-0">
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-sm font-medium text-gray-900 dark:text-gray-100 break-words">{g.label}</p>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <ThemeBadges theme={g} />
              </div>
              {g.sample_quote ? (
                <p className="text-xs italic text-gray-600 dark:text-gray-400 break-words">“{g.sample_quote}”</p>
              ) : null}
            </div>
            {isAdmin ? (
              <button
                type="button"
                onClick={() => void add(g.theme_id)}
                disabled={busy != null}
                className="shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold border border-primary-500/50 text-primary-700 dark:text-primary-300 hover:bg-primary-500/10 disabled:opacity-50"
              >
                {busy === g.theme_id ? 'Adding…' : 'Add as angle'}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {error ? <p className="text-sm text-red-600 dark:text-red-300">{error}</p> : null}
    </div>
  );
}

function money(cents: unknown): string | null {
  return typeof cents === 'number' ? `$${(cents / 100).toLocaleString(undefined, { maximumFractionDigits: 0 })}` : null;
}

function metricLine(m: Record<string, unknown>): string {
  const parts: string[] = [];
  if (typeof m.views === 'number') parts.push(`${m.views.toLocaleString()} views`);
  if (typeof m.engagement_rate_pct === 'number') parts.push(`${m.engagement_rate_pct.toFixed(1)}% engagement`);
  const spend = money(m.spend_cents);
  if (spend) parts.push(`${spend} spend`);
  if (typeof m.booked_calls === 'number' && m.booked_calls > 0) parts.push(`${m.booked_calls} booked calls`);
  if (typeof m.results === 'number') parts.push(`${m.results} results`);
  return parts.join(' · ');
}

function AngleDetailPanel({
  angleId,
  isAdmin,
  onArchived,
}: {
  angleId: string;
  isAdmin: boolean;
  onArchived: () => void;
}) {
  const [detail, setDetail] = useState<MessagingAngleDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    apiClient
      .getMessagingAngle(angleId)
      .then((d) => {
        if (alive) setDetail(d);
      })
      .catch((e) => {
        if (alive) setError(formatApiError(e));
      });
    return () => {
      alive = false;
    };
  }, [angleId]);

  const recreate = async (channel: MessagingChannel) => {
    setBusy(channel);
    setError(null);
    try {
      const draft = await apiClient.recreateMessagingAngle(angleId, channel);
      setDetail((d) => (d ? { ...d, last_draft: draft } : d));
    } catch (e) {
      setError(formatApiError(e));
    } finally {
      setBusy(null);
    }
  };

  const archive = async () => {
    setBusy('archive');
    try {
      await apiClient.setMessagingAngleStatus(angleId, 'archived');
      onArchived();
    } catch (e) {
      setError(formatApiError(e));
      setBusy(null);
    }
  };

  if (!detail) {
    return <div className="px-4 py-3 text-sm text-gray-500 dark:text-gray-400">{error || 'Loading evidence…'}</div>;
  }

  const draft = detail.last_draft;
  const facts: [string, string | null][] = [
    ['Speaks to', detail.persona],
    ['Promise', detail.promise],
    ['Hook', detail.hook_mechanic ? detail.hook_mechanic.replace('_', ' ') : null],
  ];
  return (
    <div className="px-4 py-4 space-y-4 bg-gray-50/60 dark:bg-gray-900/30">
      {detail.reasoning ? (
        <p className="text-sm text-gray-800 dark:text-gray-200 leading-relaxed">{detail.reasoning}</p>
      ) : (
        <p className="text-sm italic text-gray-500 dark:text-gray-400">No reasoning yet. It is written on the next refresh.</p>
      )}

      <div className="grid gap-3 sm:grid-cols-3 text-sm">
        {facts.map(([label, value]) =>
          value ? (
            <div key={label} className="min-w-0">
              <p className="text-[10px] uppercase tracking-wide text-gray-500 font-semibold">{label}</p>
              <p className="text-gray-800 dark:text-gray-200 break-words">{value}</p>
            </div>
          ) : null,
        )}
      </div>

      {detail.prospect_themes?.length ? (
        <div className="space-y-2">
          <p className="text-[10px] uppercase tracking-wide text-gray-500 font-semibold">
            What prospects ask ({detail.prospect_themes.length})
          </p>
          <ul className="space-y-1.5">
            {detail.prospect_themes.map((t) => (
              <li key={t.theme_id} className="text-sm space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-sm font-medium text-gray-800 dark:text-gray-200 mr-1">{t.label}</span>
                  <ThemeBadges theme={t} />
                </div>
                {t.sample_quote ? (
                  <p className="text-xs italic text-gray-600 dark:text-gray-400 break-words">“{t.sample_quote}”</p>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="space-y-2">
        <p className="text-[10px] uppercase tracking-wide text-gray-500 font-semibold">Evidence ({detail.sources.length})
          {detail.growth_posts ? (
            <span className="ml-2 normal-case tracking-normal text-emerald-600 dark:text-emerald-400">
              {detail.growth_posts} drove growth
            </span>
          ) : null}
        </p>
        {detail.sources.length === 0 ? (
          <p className="text-sm italic text-gray-500 dark:text-gray-400">
            No reels or ads use this angle yet. Recreate drafts one from what prospects ask.
          </p>
        ) : null}
        <ul className="space-y-2">
          {detail.sources.map((s) => (
            <li key={`${s.source_type}-${s.source_id}`} className="glass-card rounded-lg p-3 flex gap-3">
              {s.thumbnail_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.thumbnail_url} alt="" className="w-12 h-12 rounded object-cover shrink-0" />
              ) : null}
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="px-1.5 py-0.5 rounded-full bg-gray-200/70 dark:bg-gray-700/70 text-gray-700 dark:text-gray-300 font-semibold">
                    {s.source_type === 'instagram' ? 'Organic' : 'Paid'}
                  </span>
                  <span className="text-gray-500 dark:text-gray-400">
                    Score <Score value={s.item_score} />
                  </span>
                  {s.drove_growth ? (
                    <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold">
                      Drove growth
                    </span>
                  ) : null}
                  {s.url ? (
                    <a href={s.url} target="_blank" rel="noreferrer" className="text-primary-600 dark:text-primary-400 underline">
                      Open post
                    </a>
                  ) : (
                    <span className="text-gray-500 dark:text-gray-400 truncate">{s.title}</span>
                  )}
                </div>
                {s.quote ? <p className="text-sm text-gray-800 dark:text-gray-200 italic break-words">“{s.quote}”</p> : null}
                <p className="text-[11px] text-gray-500 dark:text-gray-400">{metricLine(s.metrics)}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      {draft ? (
        <div className="glass-card rounded-lg p-3 space-y-2 border border-amber-400/40">
          <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
            Draft for {draft.channel === 'paid' ? 'a Meta ad' : 'an Instagram reel'} · not approved · review before using
          </p>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-gray-500 font-semibold">Hooks</p>
            <ol className="list-decimal pl-5 text-sm text-gray-800 dark:text-gray-200 space-y-0.5">
              {draft.hooks.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ol>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-gray-500 font-semibold">Outline</p>
            <ol className="list-decimal pl-5 text-sm text-gray-800 dark:text-gray-200 space-y-0.5">
              {draft.outline.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ol>
          </div>
          {draft.cta ? <p className="text-sm text-gray-800 dark:text-gray-200">CTA: {draft.cta}</p> : null}
        </div>
      ) : null}

      {error ? <p className="text-sm text-red-600 dark:text-red-300">{error}</p> : null}

      {isAdmin ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void recreate('organic')}
            disabled={busy != null}
            className="px-3 py-1.5 rounded-lg text-sm font-semibold bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50"
          >
            {busy === 'organic' ? 'Drafting…' : 'Recreate as reel'}
          </button>
          <button
            type="button"
            onClick={() => void recreate('paid')}
            disabled={busy != null}
            className="px-3 py-1.5 rounded-lg text-sm font-semibold border border-primary-500/50 text-primary-700 dark:text-primary-300 hover:bg-primary-500/10 disabled:opacity-50"
          >
            {busy === 'paid' ? 'Drafting…' : 'Recreate as ad'}
          </button>
          <button
            type="button"
            onClick={() => void archive()}
            disabled={busy != null}
            className="px-3 py-1.5 rounded-lg text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-200/60 dark:hover:bg-gray-700/60 disabled:opacity-50"
          >
            Archive angle
          </button>
        </div>
      ) : null}
    </div>
  );
}

function AngleRows({
  angle,
  open,
  onToggle,
  detail,
}: {
  angle: MessagingAngle;
  open: boolean;
  onToggle: () => void;
  detail: React.ReactNode;
}) {
  return (
    <>
      <tr
        className={`border-b border-gray-200/40 dark:border-gray-700/40 cursor-pointer hover:bg-primary-500/5 ${
          open ? 'bg-primary-500/5' : ''
        }`}
        onClick={onToggle}
      >
        <td className="px-4 py-2.5">
          <button
            type="button"
            aria-expanded={open}
            className="text-left font-semibold text-gray-900 dark:text-gray-100"
            onClick={(e) => {
              e.stopPropagation();
              onToggle();
            }}
          >
            {angle.name}
          </button>
          {angle.awareness_stage ? (
            <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded-full bg-gray-200/70 dark:bg-gray-700/70 text-gray-600 dark:text-gray-300 whitespace-nowrap">
              {STAGE_LABEL[angle.awareness_stage] ?? angle.awareness_stage}
            </span>
          ) : null}
        </td>
        <td className="px-3 py-2.5 text-right">
          <Score value={angle.growth_score} samples={angle.growth_samples} />
        </td>
        <td className="px-3 py-2.5 text-right">
          <Score value={angle.organic_score} samples={angle.organic_samples} />
        </td>
        <td className="px-3 py-2.5 text-right">
          <Score value={angle.paid_score} samples={angle.paid_samples} />
        </td>
        <td className="px-4 py-2.5 text-right text-base">
          <Score value={angle.overall_score} />
        </td>
        <td className="px-4 py-2.5 text-right">
          <DemandCell angle={angle} />
        </td>
      </tr>
      {open ? (
        <tr>
          <td colSpan={6} className="p-0">
            {detail}
          </td>
        </tr>
      ) : null}
    </>
  );
}

export default function MessagingMatrixSection() {
  const [data, setData] = useState<MessagingMatrixResponse | null>(null);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [channel, setChannel] = useState<MessagingPillar | 'all'>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const pollRef = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiClient.getMessagingMatrix(channel === 'all' ? {} : { channel });
      setData(res);
      setError(null);
      return res;
    } catch (e) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      if (status === 403) setLocked(true); // not a consulting-tier org
      else setError(formatApiError(e));
      return null;
    }
  }, [channel]);

  const stopPolling = useCallback(() => {
    if (pollRef.current != null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const startPolling = useCallback(() => {
    stopPolling();
    setRefreshing(true);
    pollRef.current = window.setInterval(async () => {
      try {
        const st = await apiClient.getMessagingMatrixStatus();
        if (st.state !== 'queued' && st.state !== 'running') {
          stopPolling();
          setRefreshing(false);
          if (st.state === 'failed') setError(st.error || 'Refresh failed. Try again.');
          await load();
        }
      } catch {
        stopPolling();
        setRefreshing(false);
      }
    }, POLL_MS);
  }, [load, stopPolling]);

  useEffect(() => {
    void load().then((res) => {
      const state = res?.refresh?.state;
      if (state === 'queued' || state === 'running') startPolling();
    });
    return stopPolling;
  }, [load, startPolling, stopPolling]);

  useEffect(() => {
    apiClient
      .getCurrentUser()
      .then((user) => setIsAdmin(isOrgAdminRole((user as { role?: string })?.role || '')))
      .catch(() => setIsAdmin(false));
  }, []);

  const refresh = async () => {
    setError(null);
    try {
      await apiClient.refreshMessagingMatrix();
      startPolling();
    } catch (e) {
      setError(formatApiError(e));
    }
  };

  if (locked) {
    return (
      <section className="space-y-2">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Messaging Matrix</h3>
        <div className="glass-card rounded-xl px-4 py-3 text-sm text-gray-700 dark:text-gray-300">
          The Messaging Matrix is available on consulting plans. It scores the angles in your reels and Meta ads
          by how that content actually performed.
        </div>
      </section>
    );
  }

  const angles: MessagingAngle[] = data?.angles ?? [];
  const gaps: MessagingProspectTheme[] = data?.gaps ?? [];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Messaging Matrix</h3>
          <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
            The angles in your transcribed reels and Meta ads, scored by how that content actually performed. Open one
            to see the proof and recreate it.
          </p>
        </div>
        {isAdmin ? (
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={refreshing}
            className="px-3 py-1.5 rounded-lg text-sm font-semibold bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50 shrink-0"
          >
            {refreshing ? 'Analyzing…' : 'Refresh'}
          </button>
        ) : null}
      </div>

      <div className="flex gap-1.5" role="tablist" aria-label="Score channel">
        {(['all', 'growth', 'organic', 'paid'] as const).map((c) => (
          <button
            key={c}
            type="button"
            role="tab"
            aria-selected={channel === c}
            onClick={() => setChannel(c)}
            className={`px-3 py-1 rounded-full text-xs font-semibold ${
              channel === c ? 'bg-primary-600 text-white' : 'bg-gray-200/70 dark:bg-gray-700/70 text-gray-700 dark:text-gray-300'
            }`}
          >
            {PILLAR_LABEL[c]}
          </button>
        ))}
      </div>

      {error ? (
        <div className="glass-card border border-red-500/30 text-red-700 dark:text-red-300 px-4 py-3 rounded-xl text-sm">{error}</div>
      ) : null}

      {!data ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">Loading messaging matrix…</p>
      ) : angles.length === 0 && gaps.length > 0 && !refreshing ? null : angles.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400 italic">
          {refreshing
            ? 'Reading your transcripts and ads. This can take a few minutes.'
            : 'No scored angles yet. Refresh to analyze your transcribed reels and ads with at least $50 spend.'}
        </p>
      ) : (
        <div className="glass-card rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wide text-gray-500 border-b border-gray-200/60 dark:border-gray-700/60">
                  <th className="px-4 py-2 font-semibold">Angle</th>
                  <th className="px-3 py-2 font-semibold text-right" title={PILLAR_HINT.growth}>Growth</th>
                  <th className="px-3 py-2 font-semibold text-right" title={PILLAR_HINT.organic}>Organic</th>
                  <th className="px-3 py-2 font-semibold text-right" title={PILLAR_HINT.paid}>Paid</th>
                  <th className="px-4 py-2 font-semibold text-right" title={PILLAR_HINT.all}>Overall</th>
                  <th className="px-4 py-2 font-semibold text-right" title={data.demand_note ?? DEMAND_HINT}>
                    Demand
                  </th>
                </tr>
              </thead>
              <tbody>
                {angles.map((a) => {
                  const open = openId === a.id;
                  return (
                    <AngleRows
                      key={a.id}
                      angle={a}
                      open={open}
                      onToggle={() => setOpenId(open ? null : a.id)}
                      detail={
                        open ? (
                          <AngleDetailPanel
                            angleId={a.id}
                            isAdmin={isAdmin}
                            onArchived={() => {
                              setOpenId(null);
                              void load();
                            }}
                          />
                        ) : null
                      }
                    />
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="px-4 py-2 text-[11px] text-gray-500 dark:text-gray-400 border-t border-gray-200/60 dark:border-gray-700/60">
            {data.score_note} Numbers in brackets are how many posts or ads back the score.
          </p>
        </div>
      )}

      {data && gaps.length > 0 ? (
        <GapsList
          gaps={gaps}
          isAdmin={isAdmin}
          onAdded={(angleId) => {
            setOpenId(angleId);
            // New gap angles are unscored, so only the Overall list shows them. Switching the
            // channel reloads through the effect; reload here only when it is already 'all'.
            if (channel === 'all') void load();
            else setChannel('all');
          }}
        />
      ) : null}
    </section>
  );
}
