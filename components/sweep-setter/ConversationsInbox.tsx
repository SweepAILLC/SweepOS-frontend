'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '@/lib/api';
import type {
  InboxFilter,
  InboxStats,
  InboxThread,
  InboxThreadDetail,
  InstagramDmStatus,
  ThreadSource,
} from '@/types/instagramInbox';
import type { SweepSetterStatus } from '@/types/sweepSetter';

const PAGE = 50;
const STATS_DAYS = 30;

const FILTERS: { key: InboxFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'awaiting_reply', label: 'Waiting on a reply' },
  { key: 'ads', label: 'From ads' },
];

const SOURCE_LABEL: Record<ThreadSource, string> = {
  ad: 'Ad',
  link: 'Link',
  story: 'Story reply',
  dm: 'DM',
};

const SOURCE_CLASS: Record<ThreadSource, string> = {
  ad: 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
  link: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
  story: 'bg-pink-500/10 text-pink-700 dark:text-pink-300',
  dm: 'bg-gray-500/10 text-gray-600 dark:text-gray-300',
};

const STARTED_FROM: Record<ThreadSource, string> = {
  ad: 'Started from an ad',
  link: 'Started from a link',
  story: 'Started from a story reply',
  dm: 'Started as a direct message',
};

function ago(iso: string | null): string {
  if (!iso) return '';
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

function windowLeft(iso: string | null): string | null {
  if (!iso) return null;
  const mins = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (mins <= 0) return null;
  return mins < 60 ? `${mins}m left to reply` : `${Math.floor(mins / 60)}h left to reply`;
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function name(t: InboxThread): string {
  return t.participant_username ? `@${t.participant_username}` : 'Instagram user';
}

function fmtMinutes(m: number | null): string {
  if (m == null) return '—';
  if (m < 60) return `${Math.round(m)} min`;
  return `${(m / 60).toFixed(1)} h`;
}

/** Above the inbox: what the org misses without automation, and the way to SWEEP Setter. */
function SetterBanner({
  stats,
  setter,
  onOpenSetter,
}: {
  stats: InboxStats | null;
  setter: SweepSetterStatus | null;
  onOpenSetter: () => void;
}) {
  const automated = !!setter && (setter.status === 'live' || setter.closeloop_connected);
  if (automated) {
    return (
      <div className="glass-card rounded-xl border border-emerald-500/30 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-gray-700 dark:text-gray-200">
          <span className="mr-2 inline-block h-2 w-2 rounded-full bg-emerald-500 align-middle" aria-hidden />
          SWEEP Setter is answering your Instagram DMs.
        </p>
        <button type="button" onClick={onOpenSetter} className="text-sm font-semibold text-violet-600 dark:text-violet-300 hover:underline">
          View setter results
        </button>
      </div>
    );
  }
  const waiting = stats?.awaiting_reply ?? 0;
  const missed = stats?.missed_windows ?? 0;
  return (
    <div className="glass-card rounded-xl border border-violet-500/30 p-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div className="space-y-1">
        <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">
          {waiting > 0
            ? `${waiting} ${waiting === 1 ? 'lead is' : 'leads are'} waiting on a reply`
            : 'Every DM answered in minutes, around the clock'}
        </p>
        <p className="text-xs text-gray-600 dark:text-gray-300">
          {stats && stats.threads > 0
            ? `Last ${stats.days} days: ${stats.threads} conversations, ${missed} missed the 24-hour reply window, ${stats.ad_threads_awaiting_reply} from ads still unanswered, median first reply ${fmtMinutes(stats.median_first_reply_minutes)}.`
            : 'SWEEP Setter replies, qualifies and books calls from your DMs.'}
        </p>
      </div>
      <button
        type="button"
        onClick={onOpenSetter}
        className="shrink-0 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700"
      >
        Let SWEEP Setter answer them
      </button>
    </div>
  );
}

function ThreadRow({ t, active, onOpen }: { t: InboxThread; active: boolean; onOpen: () => void }) {
  const left = t.awaiting_reply ? windowLeft(t.window_closes_at) : null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`w-full text-left px-4 py-3 border-b border-gray-200/60 dark:border-white/5 transition-colors ${
        active ? 'bg-violet-500/10' : 'hover:bg-gray-500/5'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm font-medium text-gray-900 dark:text-gray-100">{name(t)}</span>
        <span className="shrink-0 text-xs text-gray-500">{ago(t.last_message_at)}</span>
      </div>
      <p className="mt-0.5 truncate text-xs text-gray-600 dark:text-gray-400">
        {t.last_direction === 'outbound' ? 'You: ' : ''}
        {t.last_message_preview || 'No text (photo, voice note or sticker)'}
      </p>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {t.source_type ? (
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${SOURCE_CLASS[t.source_type]}`}>{SOURCE_LABEL[t.source_type]}</span>
        ) : null}
        {t.awaiting_reply ? (
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
              left ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-red-500/10 text-red-700 dark:text-red-300'
            }`}
          >
            {left ?? 'Reply window missed'}
          </span>
        ) : null}
      </div>
    </button>
  );
}

function ThreadView({ detail, loading }: { detail: InboxThreadDetail | null; loading: boolean }) {
  if (loading && !detail) return <div className="p-6 text-sm text-gray-500">Loading conversation…</div>;
  if (!detail) return <div className="p-6 text-sm text-gray-500">Pick a conversation to read it.</div>;
  const t = detail.thread;
  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-gray-200/60 dark:border-white/5 px-4 py-3">
        <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">{name(t)}</p>
        <p className="text-xs text-gray-500">
          {t.source_type ? STARTED_FROM[t.source_type] : ''}
          {t.source_type === 'ad' && t.ad_id ? ` (ad ${t.ad_id})` : ''}
          {t.message_count ? ` · ${t.message_count} messages` : ''}
        </p>
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto p-4">
        {detail.messages.map((m) => (
          <div key={m.id} className={`flex ${m.direction === 'outbound' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm ${
                m.direction === 'outbound'
                  ? 'bg-violet-600 text-white'
                  : 'bg-gray-100 text-gray-900 dark:bg-white/10 dark:text-gray-100'
              }`}
            >
              <p className="whitespace-pre-wrap break-words">{m.text || <em className="opacity-70">{m.message_type || 'attachment'}</em>}</p>
              <p className={`mt-1 text-[10px] ${m.direction === 'outbound' ? 'text-violet-100' : 'text-gray-500'}`}>{fmtTime(m.sent_at)}</p>
            </div>
          </div>
        ))}
      </div>
      <p className="border-t border-gray-200/60 dark:border-white/5 px-4 py-2 text-[11px] text-gray-500">
        Read-only. Reply from Instagram, or let SWEEP Setter reply for you.
      </p>
    </div>
  );
}

export default function ConversationsInbox({
  setter,
  onOpenSetter,
}: {
  setter: SweepSetterStatus | null;
  onOpenSetter: () => void;
}) {
  const [dm, setDm] = useState<InstagramDmStatus | null>(null);
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [threads, setThreads] = useState<InboxThread[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<InboxStats | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<InboxThreadDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .getInstagramDmStatus()
      .then(setDm)
      .catch(() => setDm({ connected: false, configured: false, login_type: null, ig_username: null }));
    apiClient.getInstagramInboxStats(STATS_DAYS).then(setStats).catch(() => setStats(null));
  }, []);

  const loadThreads = useCallback(async (f: InboxFilter, offset: number) => {
    setLoading(true);
    try {
      const page = await apiClient.getInstagramInboxThreads({ filter: f, limit: PAGE, offset });
      setThreads((prev) => (offset ? [...prev, ...page.items] : page.items));
      setTotal(page.total);
      setError(null);
    } catch {
      setError('Could not load conversations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadThreads(filter, 0);
  }, [filter, loadThreads]);

  useEffect(() => {
    if (!selected) {
      setDetail(null);
      return;
    }
    let live = true;
    setDetailLoading(true);
    apiClient
      .getInstagramInboxThread(selected)
      .then((d) => {
        if (live) setDetail(d);
      })
      .catch(() => {
        if (live) setDetail(null);
      })
      .finally(() => {
        if (live) setDetailLoading(false);
      });
    return () => {
      live = false;
    };
  }, [selected]);

  const notConnected = dm !== null && !dm.connected;

  return (
    <div className="space-y-4">
      <SetterBanner stats={stats} setter={setter} onOpenSetter={onOpenSetter} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Conversations</h2>
          <p className="text-xs text-gray-500">
            {dm?.ig_username ? `Instagram DMs for @${dm.ig_username}` : 'Instagram DMs'}
            {total ? ` · ${total} ${total === 1 ? 'conversation' : 'conversations'}` : ''}
          </p>
        </div>
        <div className="flex gap-1 rounded-lg bg-gray-500/10 p-1">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => {
                setSelected(null);
                setFilter(f.key);
              }}
              className={`rounded-md px-3 py-1 text-xs font-medium ${
                filter === f.key ? 'bg-white text-gray-900 shadow-sm dark:bg-white/15 dark:text-white' : 'text-gray-600 dark:text-gray-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {notConnected && threads.length === 0 ? (
        <div className="glass-card rounded-xl p-6 text-sm text-gray-600 dark:text-gray-300">
          Instagram DMs are not connected for this workspace yet. Once Instagram is connected under Integrations,
          new DMs appear here within seconds.
        </div>
      ) : (
        <div className="glass-card grid overflow-hidden rounded-xl md:grid-cols-[minmax(260px,340px)_1fr]" style={{ minHeight: 480 }}>
          <div className="max-h-[640px] overflow-y-auto border-b md:border-b-0 md:border-r border-gray-200/60 dark:border-white/5">
            {error ? (
              <div className="p-4 text-sm text-red-600 dark:text-red-400">
                {error}{' '}
                <button type="button" className="underline" onClick={() => void loadThreads(filter, 0)}>
                  Retry
                </button>
              </div>
            ) : null}
            {!error && !loading && threads.length === 0 ? (
              <div className="p-4 text-sm text-gray-500">
                {filter === 'all' ? 'No conversations yet.' : 'Nothing here right now.'}
              </div>
            ) : null}
            {threads.map((t) => (
              <ThreadRow key={t.id} t={t} active={t.id === selected} onOpen={() => setSelected(t.id)} />
            ))}
            {threads.length < total ? (
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadThreads(filter, threads.length)}
                className="w-full px-4 py-3 text-xs font-medium text-violet-600 hover:underline disabled:opacity-50"
              >
                {loading ? 'Loading…' : 'Load more'}
              </button>
            ) : null}
          </div>
          <div className="max-h-[640px] min-h-[320px]">
            <ThreadView detail={detail} loading={detailLoading} />
          </div>
        </div>
      )}
    </div>
  );
}
