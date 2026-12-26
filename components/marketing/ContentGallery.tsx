'use client';

import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import {
  apiClient,
  InstagramGallery,
  InstagramGalleryFilter,
  InstagramGalleryPost,
  InstagramGallerySort,
  InstagramPostCard,
} from '@/lib/api';
import { formatApiError } from '@/lib/apiError';

const PAGE_SIZE = 24;
const TRANSCRIBABLE_FORMATS = new Set(['reel', 'reels', 'video']);

const FILTERS: { key: InstagramGalleryFilter; label: string }[] = [
  { key: 'all', label: 'All posts' },
  { key: 'top', label: 'Top performers' },
  { key: 'under', label: 'Underperformers' },
  { key: 'growth', label: 'Drove growth' },
  { key: 'transcribed', label: 'Transcribed' },
];

const SORTS: { key: InstagramGallerySort; label: string }[] = [
  { key: 'newest', label: 'Newest' },
  { key: 'oldest', label: 'Oldest' },
  { key: 'best', label: 'Best performing' },
  { key: 'worst', label: 'Worst performing' },
];

function fmtNum(n?: number | null): string {
  if (n == null || Number.isNaN(n)) return '—';
  if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function fmtDate(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}Z`);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function growthTitle(post: InstagramGalleryPost): string {
  const g = post.growth;
  if (!g) return '';
  const lines = [...g.reasons];
  if (g.source === 'jev' && g.probability != null) lines.unshift(`Jev: ${Math.round(g.probability * 100)}% likely it drove growth`);
  const ev = g.evidence;
  if (ev.organic_clients_after) {
    lines.push(`${ev.organic_clients_after} organic client(s) bought within 14 days (${ev.other_posts_in_window} other posts in that time)`);
  }
  return lines.join('\n');
}

/** One post: thumbnail, tier and growth badges, metrics, and the transcript button. */
export function PostMediaCard({ post }: { post: InstagramPostCard | InstagramGalleryPost }) {
  const g = post as InstagramGalleryPost;
  const tier = g.tier ?? null;
  const [imgFailed, setImgFailed] = useState(false);
  const [transcript, setTranscript] = useState<string | null>(post.transcript ?? null);
  const [transcriptStatus, setTranscriptStatus] = useState<string | null | undefined>(post.transcript_status);
  const [transcribing, setTranscribing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [transcriptNote, setTranscriptNote] = useState<string | null>(null);
  const border =
    tier === 'top'
      ? 'border-amber-400/70 ring-1 ring-amber-400/40 hover:ring-amber-400/60'
      : tier === 'under'
        ? 'border-rose-400/25 hover:ring-rose-400/30'
        : 'border-gray-200/40 dark:border-gray-700/40 hover:ring-primary-400/30';
  const showImg = Boolean(post.thumbnail_url) && !imgFailed;
  const canTranscribe = Boolean(post.id) && TRANSCRIBABLE_FORMATS.has((post.format_bucket || '').toLowerCase());
  const posted = fmtDate(g.posted_at);

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setTranscriptNote('Could not copy — select manually');
      setTimeout(() => setTranscriptNote(null), 3000);
    }
  };

  const handleTranscriptClick = async (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (transcript && transcriptStatus === 'ok') {
      await copyText(transcript);
      return;
    }
    if (!post.id || transcribing) return;
    setTranscribing(true);
    setTranscriptNote(null);
    try {
      const res = await apiClient.postInstagramTranscribeMedia(post.id);
      setTranscriptStatus(res.status);
      setTranscript(res.transcript ?? null);
      if (res.status === 'ok' && res.transcript) {
        await copyText(res.transcript);
      } else {
        setTranscriptNote(res.error || 'Could not transcribe this reel');
        setTimeout(() => setTranscriptNote(null), 3000);
      }
    } catch {
      setTranscriptNote('Transcription failed');
      setTimeout(() => setTranscriptNote(null), 3000);
    } finally {
      setTranscribing(false);
    }
  };

  const transcriptLabel = copied
    ? 'Copied!'
    : transcribing
      ? 'Transcribing…'
      : transcriptNote
        ? transcriptNote
        : transcript && transcriptStatus === 'ok'
          ? 'Copy transcript'
          : 'Transcribe';

  return (
    <a
      href={post.permalink || '#'}
      target="_blank"
      rel="noreferrer"
      className={`group glass-card rounded-xl overflow-hidden border ${border} hover:ring-2 transition block`}
    >
      <div className="relative w-full aspect-[4/5] bg-gray-200 dark:bg-gray-800">
        {showImg ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={post.thumbnail_url!}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-3 text-center">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{post.format_bucket || 'post'}</span>
            <span className="text-xs text-gray-500 line-clamp-4">{post.hook_text || post.caption || 'Open on Instagram'}</span>
          </div>
        )}
        <div className="absolute top-2 left-2 right-2 flex items-start justify-between gap-1 pointer-events-none">
          {tier === 'top' ? (
            <span className="rounded-full bg-amber-400 text-amber-950 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide shadow">
              Top{g.rank ? ` #${g.rank}` : ''}
            </span>
          ) : tier === 'under' ? (
            <span className="rounded-full bg-rose-500/90 text-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide shadow">
              Under
            </span>
          ) : (
            <span />
          )}
          {g.growth?.drove_growth ? (
            <span
              title={growthTitle(g)}
              className="pointer-events-auto rounded-full bg-emerald-500 text-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide shadow"
            >
              Drove growth{g.growth.source === 'jev' ? ' · Jev' : ''}
            </span>
          ) : null}
        </div>
      </div>
      <div className="p-3 space-y-1.5">
        <p className="text-[10px] uppercase tracking-wide text-gray-500 font-semibold">
          {post.format_bucket || 'post'}
          {post.engagement_rate_pct != null ? ` · ${post.engagement_rate_pct.toFixed(1)}% eng` : ''}
          {posted ? ` · ${posted}` : ''}
        </p>
        <p className="text-sm font-medium text-gray-900 dark:text-gray-100 line-clamp-3 leading-snug">
          {post.hook_text || post.caption || 'Untitled'}
        </p>
        <p className="text-[11px] text-gray-500">
          {fmtNum(post.reach)} reach · {fmtNum(post.saved)} saves · {fmtNum(post.views)} views
        </p>
        {g.growth?.drove_growth && g.growth.reasons.length ? (
          <p className="text-[11px] text-emerald-700 dark:text-emerald-300 line-clamp-2">{g.growth.reasons[0]}</p>
        ) : null}
        {canTranscribe && (
          <button
            type="button"
            onClick={handleTranscriptClick}
            disabled={transcribing}
            className="mt-1 w-full truncate rounded-md border border-gray-300/50 dark:border-white/15 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-gray-600 dark:text-gray-300 hover:bg-gray-100/60 dark:hover:bg-white/5 disabled:opacity-50"
          >
            {transcriptLabel}
          </button>
        )}
      </div>
    </a>
  );
}

/** Every post in the date range: filter by tier or growth, sort, load more. */
export default function ContentGallery({
  range,
  reloadKey,
}: {
  range: { start?: string; end: string };
  reloadKey?: string | null;
}) {
  const [filter, setFilter] = useState<InstagramGalleryFilter>('all');
  const [sort, setSort] = useState<InstagramGallerySort>('newest');
  const [data, setData] = useState<InstagramGallery | null>(null);
  const [items, setItems] = useState<InstagramGalleryPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  const { start, end } = range;

  const fetchPage = useCallback(
    async (offset: number) => {
      const id = ++requestId.current;
      if (offset === 0) setLoading(true);
      else setLoadingMore(true);
      setError(null);
      try {
        const res = await apiClient.getInstagramPosts({ start, end }, { sort, tier: filter, offset, limit: PAGE_SIZE });
        if (id !== requestId.current) return;
        setData(res);
        setItems((prev) => (offset === 0 ? res.items : [...prev, ...res.items]));
      } catch (e) {
        if (id === requestId.current) setError(formatApiError(e));
      } finally {
        if (id === requestId.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [start, end, sort, filter]
  );

  useEffect(() => {
    void fetchPage(0);
  }, [fetchPage, reloadKey]);

  const counts = data?.counts;
  const hasMore = data ? items.length < data.total : false;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">All posts</h3>
          <p className="text-[11px] text-gray-500">
            Top performers are the best fifth by engagement in this range. New videos are transcribed automatically; older
            ones on demand.
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
          Sort
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as InstagramGallerySort)}
            className="rounded-md border border-gray-300/60 dark:border-white/15 bg-white/70 dark:bg-gray-900/70 px-2 py-1 text-xs"
          >
            {SORTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter posts">
        {FILTERS.map((f) => {
          const active = filter === f.key;
          return (
            <button
              key={f.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(f.key)}
              className={`rounded-full px-3 py-1 text-xs font-medium border transition ${
                active
                  ? 'bg-primary-600 text-white border-primary-600'
                  : 'border-gray-300/60 dark:border-white/15 text-gray-700 dark:text-gray-300 hover:bg-gray-100/60 dark:hover:bg-white/5'
              }`}
            >
              {f.label}
              {counts ? <span className={`ml-1.5 ${active ? 'text-white/80' : 'text-gray-500'}`}>{counts[f.key]}</span> : null}
            </button>
          );
        })}
      </div>

      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="glass-card rounded-xl aspect-[4/6] animate-pulse" />
          ))}
        </div>
      ) : items.length ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
          {items.map((p) => (
            <PostMediaCard key={p.id} post={p} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-gray-500">
          {filter === 'all' ? 'No posts in this period yet.' : 'No posts match this filter in this period.'}
        </p>
      )}

      {hasMore ? (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => void fetchPage(items.length)}
            disabled={loadingMore}
            className="rounded-md border border-gray-300/60 dark:border-white/15 px-4 py-1.5 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-100/60 dark:hover:bg-white/5 disabled:opacity-50"
          >
            {loadingMore ? 'Loading…' : `Load more (${data!.total - items.length} left)`}
          </button>
        </div>
      ) : null}
    </section>
  );
}
