'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { apiClient } from '@/lib/api';
import { clearThreadIdFromUrl, threadIdFromUrl } from '@/lib/inboxLink';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import {
  INBOX_STAGES,
  type InboxAssigneeFilter,
  type InboxAttachment,
  type InboxStage,
  type InboxStats,
  type InboxThread,
  type InboxThreadDetail,
  type InstagramDmStatus,
  type LeadOffPreview,
  type ThreadSource,
} from '@/types/instagramInbox';
import type { SweepSetterStatus } from '@/types/sweepSetter';
import type { TeamMember } from '@/types/team';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { CopilotPanel, PlaybookDrawer, SuggestionChips, useThreadCopilot } from './ConversationCopilot';
import type { ThreadCopilotState } from './ConversationCopilot';
import ThreadClientLink from './ThreadClientLink';

const PAGE = 50;
const STATS_DAYS = 30;
/** Background refresh of the open thread and of the list (new DMs arrive by webhook within seconds). */
export const THREAD_POLL_MS = 8_000;
/** Width of the copilot column on wide screens, in px. */
const COPILOT_WIDTH = 320;
const LIST_POLL_MS = 20_000;
/** The API returns at most 100 threads per request. */
const MAX_POLL_ROWS = 100;
/** The owner filter is remembered per browser. */
const ASSIGNEE_FILTER_KEY = 'ig-inbox-assignee-filter';

/** Everything the list can be narrowed by, apart from the search text. */
interface InboxFilters {
  lead: 'all' | 'leads' | 'not_leads';
  status: 'all' | 'unread' | 'awaiting_reply';
  fromAds: boolean;
  stages: InboxStage[];
  tags: string[];
  assignee: InboxAssigneeFilter;
}

const NO_FILTERS: InboxFilters = { lead: 'all', status: 'all', fromAds: false, stages: [], tags: [], assignee: '' };

const LEAD_OPTIONS: { key: InboxFilters['lead']; label: string }[] = [
  { key: 'all', label: 'Everyone' },
  { key: 'leads', label: 'Leads' },
  { key: 'not_leads', label: 'Not leads' },
];

const STATUS_OPTIONS: { key: InboxFilters['status']; label: string }[] = [
  { key: 'all', label: 'Any' },
  { key: 'unread', label: 'Unread' },
  { key: 'awaiting_reply', label: 'Needs reply' },
];

/** The list request for these filters. */
function threadParams(f: InboxFilters, search: string) {
  return {
    filter: f.status,
    // Ads are about leads, like unread and needs reply, unless Not leads is picked.
    lead: f.lead === 'all' ? f.fromAds || undefined : f.lead === 'leads',
    from_ads: f.fromAds || undefined,
    q: search || undefined,
    stage: f.stages.length ? f.stages : undefined,
    tag: f.tags.length ? f.tags : undefined,
    assignee: f.assignee || undefined,
  };
}

/** Where a thread stands for the team: new and unopened, opened but unanswered, answered, or not a lead. */
type ReplyState = 'unread' | 'needs_reply' | 'replied' | 'not_lead';

function replyState(t: InboxThread): ReplyState {
  if (!t.is_lead) return 'not_lead';
  if (t.unread) return 'unread';
  return t.awaiting_reply ? 'needs_reply' : 'replied';
}

const REPLY_STATE_CHIP: Record<ReplyState, { label: string; className: string }> = {
  unread: { label: 'New', className: 'bg-primary-600 text-white' },
  needs_reply: { label: 'Needs reply', className: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  replied: { label: 'Replied', className: 'bg-gray-500/10 text-gray-500 dark:text-gray-400' },
  not_lead: { label: 'Not a lead', className: 'bg-gray-500/10 text-gray-500 dark:text-gray-400' },
};

function profileUrl(username: string): string {
  return `https://www.instagram.com/${encodeURIComponent(username.replace(/^@/, ''))}/`;
}

const SOURCE_LABEL: Record<ThreadSource, string> = {
  ad: 'Ad',
  link: 'Link',
  story: 'Story reply',
  dm: 'DM',
};

const SOURCE_CLASS: Record<ThreadSource, string> = {
  ad: 'bg-primary-500/10 text-primary-700 dark:text-primary-300',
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

const STAGE_LABEL = Object.fromEntries(INBOX_STAGES.map((s) => [s.key, s.label])) as Record<InboxStage, string>;
const STAGE_CLASS: Record<InboxStage, string> = {
  cold_lead: 'bg-slate-500/10 text-slate-700 dark:text-slate-300',
  engaged_lead: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
  booked: 'bg-primary-500/10 text-primary-700 dark:text-primary-300',
  no_show: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  no_close: 'bg-red-500/10 text-red-700 dark:text-red-300',
  closed: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
};
const MAX_TEXT = 1000;
/** Tags shown on a list row; the rest are counted. */
const ROW_TAGS = 2;

/** Tags every workspace starts with; shown as one-click chips on each thread. */
const DEFAULT_TAGS = ['Pitched'];
const COPILOT_HIDDEN_KEY = 'sweep.inbox.copilotHidden';

/** What a message without text shows in the thread list. */
const MEDIA_LABEL: Record<string, string> = {
  audio: 'Voice message',
  image: 'Photo',
  video: 'Video',
  file: 'File',
  share: 'Shared a post',
  ig_post: 'Shared a post',
  ig_reel: 'Shared a reel',
  reel: 'Shared a reel',
  story_mention: 'Mentioned you in their story',
  story_reply: 'Replied to your story',
  template: 'Link',
  like_heart: '❤️',
  fallback: 'Link',
  unavailable: 'Attachment',
  unsupported: 'Message only visible on Instagram',
  media: 'Attachment',
};

/** The newest page from a poll, merged into what is open: older pages the user loaded stay,
 * messages filled in since (repaired attachments) are replaced, new ones are added. */
export function mergeNewest(prev: InboxThreadDetail, page: InboxThreadDetail): InboxThreadDetail {
  const fresh = new Map(page.messages.map((m) => [m.id, m]));
  let changed = false;
  const messages = prev.messages.map((m) => {
    const f = fresh.get(m.id);
    if (f && JSON.stringify(f) !== JSON.stringify(m)) {
      changed = true;
      return f;
    }
    return m;
  });
  const have = new Set(messages.map((m) => m.id));
  for (const m of page.messages) {
    if (!have.has(m.id)) {
      messages.push(m);
      changed = true;
    }
  }
  if (!changed && JSON.stringify(prev.thread) === JSON.stringify({ ...prev.thread, ...page.thread })) return prev;
  return {
    thread: { ...prev.thread, ...page.thread },
    messages,
    has_more: prev.messages.length ? prev.has_more : page.has_more,
  };
}

function toggled<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

/** One choice out of a few, as a segmented control. */
function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-0.5 rounded-lg bg-gray-500/10 p-0.5">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          aria-pressed={value === o.key}
          onClick={() => {
            if (value !== o.key) onChange(o.key);
          }}
          className={`flex-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium ${
            value === o.key ? 'bg-white text-gray-900 shadow-sm dark:bg-white/15 dark:text-white' : 'text-gray-600 dark:text-gray-300'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Search, the one menu that holds every filter, and a removable chip for each filter that is on. */
function InboxFilterBar({
  query,
  onQuery,
  filters,
  onChange,
  knownTags,
  team,
  unread,
}: {
  query: string;
  onQuery: (q: string) => void;
  filters: InboxFilters;
  onChange: (next: InboxFilters) => void;
  knownTags: string[];
  team: InboxTeam;
  unread: number;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const set = (patch: Partial<InboxFilters>) => onChange({ ...filters, ...patch });
  // Picked tags stay listed even when no thread on screen carries them any more.
  const tagOptions = Array.from(new Set([...knownTags, ...filters.tags])).sort((a, b) => a.localeCompare(b));
  const ownerLabel =
    filters.assignee === 'me'
      ? 'Mine'
      : filters.assignee === 'unassigned'
        ? 'Unassigned'
        : (team.labels[filters.assignee] ?? 'One teammate');
  const on: { key: string; label: string; off: Partial<InboxFilters> }[] = [
    ...(filters.lead !== 'all' ? [{ key: 'lead', label: filters.lead === 'leads' ? 'Leads' : 'Not leads', off: { lead: 'all' as const } }] : []),
    ...(filters.status !== 'all'
      ? [{ key: 'status', label: filters.status === 'unread' ? 'Unread' : 'Needs reply', off: { status: 'all' as const } }]
      : []),
    ...(filters.fromAds ? [{ key: 'ads', label: 'From ads', off: { fromAds: false } }] : []),
    ...(filters.assignee ? [{ key: 'owner', label: ownerLabel, off: { assignee: '' } }] : []),
    ...filters.stages.map((k) => ({ key: `stage:${k}`, label: STAGE_LABEL[k], off: { stages: toggled(filters.stages, k) } })),
    ...filters.tags.map((t) => ({ key: `tag:${t}`, label: t, off: { tags: toggled(filters.tags, t) } })),
  ];
  const heading = 'pb-1 text-[11px] font-semibold text-gray-500 dark:text-gray-400';
  const pill = (active: boolean) =>
    `rounded-full border px-2 py-0.5 text-xs ${
      active
        ? 'border-primary-500 bg-primary-500/15 font-medium text-primary-700 dark:text-primary-200'
        : 'border-gray-300/70 text-gray-600 hover:border-primary-400 dark:border-white/15 dark:text-gray-300'
    }`;
  return (
    <div ref={box} className="sticky top-0 z-10 space-y-1.5 border-b border-gray-200/60 bg-white/95 p-2 backdrop-blur dark:border-white/5 dark:bg-gray-900/95">
      <div className="flex gap-1.5">
        <input
          type="search"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder="Search name, tag or message"
          aria-label="Search conversations"
          className="min-w-0 flex-1 rounded-lg border border-gray-300/70 bg-white px-3 py-1.5 text-xs text-gray-900 focus:border-primary-500 focus:outline-none dark:border-white/15 dark:bg-white/5 dark:text-gray-100"
        />
        <button
          ref={button}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
            on.length
              ? 'border-primary-400 bg-primary-500/10 text-primary-700 dark:border-primary-400/60 dark:text-primary-200'
              : 'border-gray-300/70 text-gray-700 hover:bg-gray-500/5 dark:border-white/15 dark:text-gray-200'
          }`}
        >
          Filters
          {on.length ? <span className="rounded-full bg-primary-600 px-1.5 text-[10px] font-semibold text-white">{on.length}</span> : null}
        </button>
      </div>
      {on.length ? (
        <div className="flex flex-wrap items-center gap-1">
          {on.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-label={`Remove filter ${f.label}`}
              onClick={() => set(f.off)}
              className="inline-flex max-w-full items-center gap-1 rounded-full bg-primary-500/10 px-2 py-0.5 text-[11px] font-medium text-primary-700 hover:bg-primary-500/20 dark:text-primary-200"
            >
              <span className="truncate">{f.label}</span>
              <span aria-hidden>×</span>
            </button>
          ))}
          <button type="button" onClick={() => onChange(NO_FILTERS)} className="px-1 text-[11px] text-gray-500 hover:underline">
            Clear all
          </button>
        </div>
      ) : null}
      {open ? (
        <div
          role="dialog"
          aria-label="Filter conversations"
          className="absolute inset-x-2 top-10 max-h-[22rem] space-y-3 overflow-y-auto rounded-lg border border-gray-200 bg-white p-3 shadow-xl dark:border-white/10 dark:bg-gray-900"
        >
          <div>
            <p className={heading}>Show</p>
            <Segmented label="Show" options={LEAD_OPTIONS} value={filters.lead} onChange={(lead) => set({ lead })} />
          </div>
          <div>
            <p className={heading}>Status{unread ? ` · ${unread} unread` : ''}</p>
            <Segmented label="Status" options={STATUS_OPTIONS} value={filters.status} onChange={(status) => set({ status })} />
            {filters.lead === 'all' && (filters.status !== 'all' || filters.fromAds) ? (
              <p className="pt-1 text-[11px] text-gray-500">Counts leads only. Pick Not leads to see the others.</p>
            ) : null}
          </div>
          <div>
            <label htmlFor="ig-inbox-owner" className={`block ${heading}`}>
              Owner
            </label>
            <select
              id="ig-inbox-owner"
              value={filters.assignee}
              onChange={(e) => set({ assignee: e.target.value })}
              className="w-full rounded-lg border border-gray-300/70 bg-white px-2 py-1.5 text-xs text-gray-700 dark:border-white/15 dark:bg-gray-900 dark:text-gray-200"
            >
              <option value="">Anyone</option>
              <option value="me">Mine</option>
              <option value="unassigned">Unassigned</option>
              {team.members
                .filter((m) => m.user_id !== team.meId)
                .map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {team.labels[m.user_id] ?? m.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <p className={heading}>Pipeline stage</p>
            <div className="flex flex-wrap gap-1">
              {INBOX_STAGES.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  aria-pressed={filters.stages.includes(s.key)}
                  onClick={() => set({ stages: toggled(filters.stages, s.key) })}
                  className={pill(filters.stages.includes(s.key))}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className={heading}>Source and tags</p>
            <div className="flex flex-wrap gap-1">
              <button type="button" aria-pressed={filters.fromAds} onClick={() => set({ fromAds: !filters.fromAds })} className={pill(filters.fromAds)}>
                From ads
              </button>
              {tagOptions.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={filters.tags.includes(tag)}
                  onClick={() => set({ tags: toggled(filters.tags, tag) })}
                  className={`max-w-full truncate ${pill(filters.tags.includes(tag))}`}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function previewText(t: InboxThread): string {
  if (t.last_message_preview) return t.last_message_preview;
  return (t.last_message_type && MEDIA_LABEL[t.last_message_type]) || 'Attachment';
}

/** Photo, video, voice note or file, fetched through the backend when the thread is open. */
function MediaAttachment({
  threadId,
  messageId,
  a,
  outbound,
}: {
  threadId: string;
  messageId: string;
  a: InboxAttachment;
  outbound: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [kind, setKind] = useState<string>('');
  const [failed, setFailed] = useState<string | null>(null);
  // Fetched only once it scrolls near the screen: a long thread does not download every file.
  const holder = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = holder.current;
    if (!el || visible) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setVisible(true);
      },
      { rootMargin: '300px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let live = true;
    let objectUrl: string | null = null;
    apiClient
      .getInstagramDmMedia(threadId, messageId, a.index)
      .then((blob) => {
        if (!live) return;
        objectUrl = URL.createObjectURL(blob);
        setKind(blob.type);
        setUrl(objectUrl);
      })
      .catch((e) => {
        if (!live) return;
        const status = (e as { response?: { status?: number } })?.response?.status;
        setFailed(status === 410 ? 'No longer available on Instagram' : 'Could not load attachment');
      });
    return () => {
      live = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [visible, threadId, messageId, a.index]);

  const label = MEDIA_LABEL[a.type] || 'Attachment';
  if (failed) return <p className="text-xs italic opacity-70">{label}: {failed}</p>;
  if (!url) {
    return (
      <div ref={holder}>
        <p className="text-xs italic opacity-70">Loading {label.toLowerCase()}…</p>
      </div>
    );
  }
  if (kind.startsWith('image/')) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className="block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={a.title || label} className="max-h-72 max-w-full rounded-lg object-contain" />
      </a>
    );
  }
  if (kind.startsWith('video/')) {
    return a.type === 'audio' ? (
      <audio controls src={url} className="w-64 max-w-full" />
    ) : (
      <video controls src={url} className="max-h-72 max-w-full rounded-lg" />
    );
  }
  if (kind.startsWith('audio/')) return <audio controls src={url} className="w-64 max-w-full" />;
  return (
    <a
      href={url}
      download="instagram-attachment"
      className={`text-xs underline ${outbound ? 'text-primary-100' : 'text-primary-700 dark:text-primary-300'}`}
    >
      Download {label.toLowerCase()}
    </a>
  );
}

/** Transcript under a voice note: made on request (Whisper), then kept. */
function VoiceTranscript({
  threadId,
  messageId,
  initial,
  outbound,
}: {
  threadId: string;
  messageId: string;
  initial: string | null;
  outbound: boolean;
}) {
  const [text, setText] = useState<string | null>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (text !== null) {
    return (
      <p className={`mt-1.5 border-l-2 pl-2 text-xs italic ${outbound ? 'border-white/40' : 'border-gray-300 dark:border-white/20'}`}>
        {text || '(no speech)'}
      </p>
    );
  }
  return (
    <div className="mt-1">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            setText((await apiClient.transcribeInstagramDm(threadId, messageId)).transcript);
          } catch (e) {
            setError(apiError(e, 'Could not transcribe.'));
          } finally {
            setBusy(false);
          }
        }}
        className={`text-[11px] font-semibold underline disabled:opacity-60 ${outbound ? 'text-primary-100' : 'text-primary-700 dark:text-primary-300'}`}
      >
        {busy ? 'Transcribing…' : 'Transcribe'}
      </button>
      {error ? <p className="text-[11px] text-red-600 dark:text-red-300">{error}</p> : null}
    </div>
  );
}

function MessageAttachments({
  threadId,
  messageId,
  items,
  outbound,
  transcript,
}: {
  threadId: string;
  messageId: string;
  items: InboxAttachment[];
  outbound: boolean;
  transcript: string | null;
}) {
  return (
    <div className="space-y-1.5">
      {items.map((a) => {
        if (a.type === 'template') {
          return (
            <div key={a.index} className={`rounded-lg border px-2.5 py-1.5 text-xs ${outbound ? 'border-white/30' : 'border-gray-300/70 dark:border-white/15'}`}>
              <p className="font-semibold">{a.title || 'Link'}</p>
              {a.link ? (
                <a href={a.link} target="_blank" rel="noopener noreferrer nofollow" className="break-all underline opacity-90">
                  {a.link.replace(/^https:\/\//, '').slice(0, 60)}
                </a>
              ) : null}
            </div>
          );
        }
        if (a.type === 'like_heart') return <span key={a.index} className="text-2xl">❤️</span>;
        if (!a.has_media) {
          const label = MEDIA_LABEL[a.type] || 'Attachment';
          return (
            <div key={a.index} className={`rounded-lg border px-2.5 py-1.5 text-xs ${outbound ? 'border-white/30' : 'border-gray-300/70 dark:border-white/15'}`}>
              <p className="font-semibold">{label}</p>
              {a.title ? <p className="mt-0.5 line-clamp-3 opacity-90">{a.title}</p> : null}
              {a.link ? (
                <a href={a.link} target="_blank" rel="noopener noreferrer nofollow" className="mt-1 inline-block font-semibold underline">
                  Open on Instagram
                </a>
              ) : null}
            </div>
          );
        }
        return (
          <div key={a.index}>
            {['share', 'ig_post', 'ig_reel', 'reel', 'story_mention', 'story'].includes(a.type) ? (
              <p className="mb-1 text-[11px] opacity-80">{a.type === 'story' ? 'Your story' : MEDIA_LABEL[a.type]}{a.title ? `: ${a.title}` : ''}</p>
            ) : null}
            <MediaAttachment threadId={threadId} messageId={messageId} a={a} outbound={outbound} />
            {a.type === 'audio' ? (
              <VoiceTranscript threadId={threadId} messageId={messageId} initial={transcript} outbound={outbound} />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function apiError(e: unknown, fallback: string): string {
  const detail = (e as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  return typeof detail === 'string' ? detail : fallback;
}

export function ago(iso: string | null): string {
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
        <button type="button" onClick={onOpenSetter} className="text-sm font-semibold text-primary-600 dark:text-primary-300 hover:underline">
          View setter results
        </button>
      </div>
    );
  }
  const waiting = stats?.awaiting_reply ?? 0;
  const missed = stats?.missed_windows ?? 0;
  return (
    <div className="glass-card rounded-xl border border-primary-500/30 p-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div className="space-y-1">
        <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">
          {waiting > 0
            ? `${waiting} ${waiting === 1 ? 'lead is' : 'leads are'} waiting on a reply`
            : 'Every DM answered in minutes, around the clock'}
        </p>
        <p className="text-xs text-gray-600 dark:text-gray-300">
          {stats && stats.threads > 0
            ? `Last ${stats.days} days: ${stats.threads} ${stats.threads === 1 ? 'conversation' : 'conversations'}, ${missed} missed the 24-hour reply window, ${stats.ad_threads_awaiting_reply} from ads still unanswered, median first reply ${fmtMinutes(stats.median_first_reply_minutes)}.`
            : 'SWEEP Setter replies, qualifies and books calls from your DMs.'}
        </p>
      </div>
      <button
        type="button"
        onClick={onOpenSetter}
        className="shrink-0 rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700"
      >
        Let SWEEP Setter answer them
      </button>
    </div>
  );
}

/** The org's members, who is signed in, and whether they can assign anyone (admin/owner). */
export interface InboxTeam {
  members: TeamMember[];
  byId: Record<string, TeamMember>;
  /** Display name, with the email added when two members share a name. */
  labels: Record<string, string>;
  meId: string | null;
  isAdmin: boolean;
}

export const EMPTY_TEAM: InboxTeam = { members: [], byId: {}, labels: {}, meId: null, isAdmin: false };

export async function loadInboxTeam(): Promise<InboxTeam> {
  try {
    const [members, me] = await Promise.all([apiClient.getTeamMembers(), apiClient.getCurrentUser()]);
    const meId = (me as { id?: string | null } | null)?.id ? String((me as { id: string }).id) : null;
    const byId = Object.fromEntries(members.map((m) => [m.user_id, m]));
    const role = meId ? byId[meId]?.access_role : undefined;
    return { members, byId, labels: memberLabels(members), meId, isAdmin: role === 'admin' || role === 'owner' };
  } catch {
    return EMPTY_TEAM;
  }
}

export async function loadInboxTags(): Promise<string[]> {
  try {
    const r = await apiClient.getInstagramInboxTags();
    return Array.from(new Set([...DEFAULT_TAGS, ...r.tags]));
  } catch {
    return DEFAULT_TAGS;
  }
}

function memberLabels(members: TeamMember[]): Record<string, string> {
  const counts: Record<string, number> = {};
  for (const m of members) counts[m.name] = (counts[m.name] ?? 0) + 1;
  return Object.fromEntries(
    members.map((m) => [m.user_id, counts[m.name] > 1 && m.email ? `${m.name} (${m.email})` : m.name]),
  );
}

function initials(full: string): string {
  const parts = full.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

function firstName(full: string): string {
  return full.replace(/@.*/, '').split(/\s+/)[0] || full;
}

const AVATAR_CLASSES = [
  'bg-primary-500/15 text-primary-700 dark:text-primary-300',
  'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  'bg-teal-500/15 text-teal-700 dark:text-teal-300',
];

function avatarClass(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return AVATAR_CLASSES[h % AVATAR_CLASSES.length];
}

function Avatar({ member, size = 'sm' }: { member: TeamMember; size?: 'xs' | 'sm' }) {
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${avatarClass(member.user_id)} ${
        size === 'xs' ? 'h-4 w-4 text-[8px]' : 'h-5 w-5 text-[9px]'
      }`}
    >
      {initials(member.name)}
    </span>
  );
}

/** Thread owner (its setter): one chip in the header with a team picker, never a tag. */
function OwnerChip({
  thread,
  team,
  onChange,
}: {
  thread: InboxThread;
  team: InboxTeam;
  onChange: (patch: Partial<InboxThread>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const ownerId = thread.assignee_user_id ?? null;
  const owner = ownerId ? team.byId[ownerId] : undefined;
  const mine = !!ownerId && ownerId === team.meId;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    setOpen(false);
    setError(null);
  }, [thread.id]);

  const assign = async (userId: string | null) => {
    setBusy(true);
    setError(null);
    try {
      const t = await apiClient.setInstagramThreadAssignee(thread.id, userId);
      onChange({ assignee_user_id: t.assignee_user_id ?? null });
      setOpen(false);
    } catch (e) {
      setError(apiError(e, 'Could not change the owner.'));
    } finally {
      setBusy(false);
    }
  };

  const me = team.meId ? team.byId[team.meId] : undefined;
  const others = team.members.filter((m) => m.user_id !== team.meId);
  const optionClass =
    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-gray-700 hover:bg-gray-500/10 disabled:opacity-50 dark:text-gray-200';
  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={
          owner
            ? `Owned by ${team.labels[owner.user_id] ?? owner.name}: credited as setter if this lead books`
            : 'Give this conversation an owner'
        }
        className={`inline-flex items-center gap-1.5 rounded-full py-0.5 pr-2 text-xs font-medium transition-colors ${
          owner
            ? 'bg-gray-500/5 pl-0.5 text-gray-700 hover:bg-gray-500/10 dark:text-gray-200'
            : 'border border-dashed border-gray-300 pl-2 text-gray-500 hover:border-primary-400 hover:text-primary-700 dark:border-white/20 dark:text-gray-400'
        }`}
      >
        {owner ? <Avatar member={owner} /> : null}
        {owner ? (mine ? 'You' : firstName(owner.name)) : ownerId ? 'Former member' : 'Assign'}
      </button>
      {open ? (
        <div
          role="listbox"
          aria-label="Conversation owner"
          className="absolute right-0 top-full z-30 mt-1 w-56 rounded-lg border border-gray-200 bg-white p-1 shadow-xl dark:border-white/10 dark:bg-gray-900"
        >
          <p className="px-2 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-400">Owner (setter)</p>
          {team.isAdmin ? (
            <>
              <div className="max-h-56 overflow-y-auto">
                {[...(me ? [me] : []), ...others].map((m) => (
                  <button
                    key={m.user_id}
                    type="button"
                    disabled={busy}
                    title={team.labels[m.user_id] ?? m.name}
                    onClick={() => void assign(m.user_id)}
                    className={optionClass}
                  >
                    <Avatar member={m} />
                    <span className="min-w-0 flex-1 truncate">
                      {team.labels[m.user_id] ?? m.name}
                      {m.user_id === team.meId ? ' (you)' : ''}
                    </span>
                    {m.user_id === ownerId ? <span aria-label="current owner">✓</span> : null}
                  </button>
                ))}
              </div>
              {ownerId ? (
                <button type="button" disabled={busy} onClick={() => void assign(null)} className={`${optionClass} text-gray-500`}>
                  Unassign
                </button>
              ) : null}
            </>
          ) : !ownerId ? (
            <button
              type="button"
              disabled={busy || !team.meId}
              onClick={() => team.meId && void assign(team.meId)}
              className={optionClass}
            >
              {me ? <Avatar member={me} /> : null} Assign to me
            </button>
          ) : mine ? (
            <button type="button" disabled={busy} onClick={() => void assign(null)} className={optionClass}>
              Unassign me
            </button>
          ) : (
            <p className="px-2 py-1.5 text-xs text-gray-500">
              {owner ? `${owner.name} owns this conversation.` : 'A teammate owns this conversation.'} Ask an admin to
              reassign it.
            </p>
          )}
          {error ? <p className="px-2 py-1 text-[11px] text-red-600 dark:text-red-400">{error}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

function ThreadRow({
  t,
  active,
  onOpen,
  owner,
  onDelete,
}: {
  t: InboxThread;
  active: boolean;
  onOpen: () => void;
  owner?: TeamMember;
  /** Shows a delete button on the right of the row (admins). */
  onDelete?: () => void;
}) {
  const state = replyState(t);
  const left = t.awaiting_reply && t.is_lead ? windowLeft(t.window_closes_at) : null;
  const unread = state === 'unread';
  const chip = REPLY_STATE_CHIP[state];
  const row = (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${name(t)}, ${chip.label}`}
      className={`relative w-full text-left px-4 py-3 border-b border-gray-200/60 dark:border-white/5 transition-colors ${
        active ? 'bg-primary-500/15' : unread ? 'bg-primary-500/[0.05] hover:bg-primary-500/10' : 'hover:bg-gray-500/5'
      } ${state === 'not_lead' ? 'opacity-60' : ''}`}
    >
      {unread ? <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-primary-500" /> : null}
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          {unread ? <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-primary-500" /> : null}
          <span
            className={`truncate text-sm ${
              unread ? 'font-bold text-gray-900 dark:text-white' : 'font-medium text-gray-900 dark:text-gray-100'
            }`}
          >
            {name(t)}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {owner ? (
            <span title={`Owner: ${owner.name}`}>
              <Avatar member={owner} size="xs" />
            </span>
          ) : null}
          <span className={`text-xs ${unread ? 'font-semibold text-primary-700 dark:text-primary-300' : 'text-gray-500'}`}>
            {ago(t.last_message_at)}
          </span>
        </span>
      </div>
      <p
        className={`mt-0.5 truncate text-xs ${
          unread ? 'font-medium text-gray-900 dark:text-gray-100' : 'text-gray-600 dark:text-gray-400'
        }`}
      >
        {t.last_direction === 'outbound' ? 'You: ' : ''}
        {previewText(t)}
      </p>
      <div className={`mt-1.5 flex min-h-[1.25rem] flex-wrap items-center gap-1.5 ${onDelete ? 'pr-7' : ''}`}>
        {state === 'replied' ? null : (
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${chip.className}`}>{chip.label}</span>
        )}
        {t.source_type && t.source_type !== 'dm' ? (
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${SOURCE_CLASS[t.source_type]}`}>{SOURCE_LABEL[t.source_type]}</span>
        ) : null}
        {t.stage ? (
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${STAGE_CLASS[t.stage]}`}>{STAGE_LABEL[t.stage]}</span>
        ) : null}
        {t.pitch_ready && !t.tags.some((tag) => tag.toLowerCase() === 'pitched') ? (
          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
            Ready to pitch
          </span>
        ) : null}
        {t.tags.slice(0, ROW_TAGS).map((tag) => (
          <span key={tag} className="rounded border border-gray-300/70 px-1.5 py-0.5 text-[10px] text-gray-600 dark:border-white/15 dark:text-gray-300">
            {tag}
          </span>
        ))}
        {t.tags.length > ROW_TAGS ? (
          <span title={t.tags.slice(ROW_TAGS).join(', ')} className="text-[10px] text-gray-500">
            +{t.tags.length - ROW_TAGS}
          </span>
        ) : null}
        {t.awaiting_reply && t.is_lead ? (
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
              left ? 'bg-gray-500/10 text-gray-600 dark:text-gray-300' : 'bg-red-500/10 text-red-700 dark:text-red-300'
            }`}
          >
            {left ?? 'Reply window missed'}
          </span>
        ) : null}
      </div>
    </button>
  );
  if (!onDelete) return row;
  return (
    <div className="relative">
      {row}
      <button
        type="button"
        onClick={onDelete}
        aria-label={`Delete the conversation with ${name(t)}`}
        title="Delete conversation"
        className="absolute bottom-1.5 right-2 rounded-md p-1.5 text-gray-500 transition-colors hover:bg-red-500/10 hover:text-red-600 focus-visible:text-red-600 dark:text-gray-400 dark:hover:text-red-400 dark:focus-visible:text-red-400"
      >
        <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
          <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
        </svg>
      </button>
    </div>
  );
}

/** Stage picker and custom tags for one thread. */
function ThreadTags({
  thread,
  knownTags,
  onChange,
  pitchReady,
}: {
  thread: InboxThread;
  knownTags: string[];
  onChange: (patch: Partial<InboxThread>) => void;
  /** The copilot's awareness checklist is complete: the Pitched tag lights up green. */
  pitchReady?: boolean;
}) {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setStage = async (stage: InboxStage) => {
    setBusy(true);
    setError(null);
    try {
      const t = await apiClient.setInstagramThreadStage(thread.id, stage);
      onChange({ stage: t.stage, client_id: t.client_id, client_name: t.client_name });
    } catch (e) {
      setError(apiError(e, 'Could not move the lead in the pipeline.'));
    } finally {
      setBusy(false);
    }
  };

  const saveTags = async (tags: string[]) => {
    setBusy(true);
    setError(null);
    try {
      const r = await apiClient.setInstagramThreadTags(thread.id, tags);
      onChange({ tags: r.tags });
    } catch (e) {
      setError(apiError(e, 'Could not save tags.'));
    } finally {
      setBusy(false);
    }
  };

  const addTag = () => {
    const tag = draft.trim();
    setDraft('');
    if (!tag || thread.tags.some((t) => t.toLowerCase() === tag.toLowerCase())) return;
    void saveTags([...thread.tags, tag]);
  };

  const stageColumn = INBOX_STAGES.find((s) => s.key === thread.stage)?.column;
  const quickTags = DEFAULT_TAGS.filter((d) => !thread.tags.some((t) => t.toLowerCase() === d.toLowerCase()));
  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {thread.is_lead ? (
          <select
            value={thread.stage ?? ''}
            disabled={busy}
            onChange={(e) => {
              if (e.target.value) void setStage(e.target.value as InboxStage);
            }}
            aria-label="Pipeline stage"
            title={stageColumn ? `In Pipeline: ${stageColumn}` : 'Put this lead in a Pipeline column'}
            className={`cursor-pointer rounded-full border-0 py-0.5 pl-2.5 pr-7 text-[11px] font-semibold focus:ring-1 focus:ring-primary-500 disabled:opacity-60 ${
              thread.stage ? STAGE_CLASS[thread.stage] : 'bg-gray-500/10 text-gray-600 dark:text-gray-300'
            }`}
          >
            {!thread.stage ? <option value="">Set stage</option> : null}
            {INBOX_STAGES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        ) : null}
        {thread.tags.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded border border-gray-300/70 px-1.5 py-0.5 text-[11px] text-gray-700 dark:border-white/15 dark:text-gray-200"
          >
            {tag}
            <button
              type="button"
              disabled={busy}
              aria-label={`Remove tag ${tag}`}
              onClick={() => void saveTags(thread.tags.filter((t) => t !== tag))}
              className="text-gray-400 hover:text-gray-700 dark:hover:text-white"
            >
              ×
            </button>
          </span>
        ))}
        {quickTags.map((tag) => {
          const ready = pitchReady && tag === 'Pitched';
          return (
            <button
              key={tag}
              type="button"
              disabled={busy}
              onClick={() => void saveTags([...thread.tags, tag])}
              title={ready ? 'Every awareness stage is met: ready to pitch' : undefined}
              className={`rounded border px-1.5 py-0.5 text-[11px] disabled:opacity-60 ${
                ready
                  ? 'border-emerald-500 bg-emerald-500/10 font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
                  : 'border-dashed border-gray-300 text-gray-500 hover:border-primary-400 hover:text-primary-700 dark:border-white/20 dark:text-gray-400'
              }`}
            >
              + {tag}
              {ready ? ' · ready to pitch' : ''}
            </button>
          );
        })}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addTag();
            }
          }}
          onBlur={addTag}
          list="ig-inbox-tags"
          maxLength={32}
          placeholder="+ Add tag"
          aria-label="Add a tag"
          className="w-24 rounded border border-transparent bg-transparent px-1 py-0.5 text-[11px] text-gray-700 placeholder:text-gray-400 focus:border-gray-300 focus:outline-none dark:text-gray-200"
        />
        <datalist id="ig-inbox-tags">
          {knownTags.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      </div>
      {error ? <p className="text-[11px] text-red-600 dark:text-red-400">{error}</p> : null}
    </div>
  );
}

/** Reply box: Meta allows any reply for 24 hours, a person-written reply up to 7 days, then nothing. */
function Composer({
  thread,
  setterLive,
  onSent,
  text,
  setText,
  copilot,
}: {
  thread: InboxThread;
  setterLive: boolean;
  onSent: (m: InboxThreadDetail['messages'][number], body: string) => void;
  text: string;
  setText: (v: string) => void;
  copilot: ThreadCopilotState;
}) {
  const [sending, setSending] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  // After 24 hours a reply goes out with Meta's HUMAN_AGENT tag, which is only for messages a
  // person writes: AI suggestions are offered only inside the 24-hour window.
  const suggestOk = thread.reply_window === 'open';
  const suggestions = suggestOk && copilot.data?.thread_id === thread.id ? copilot.data.suggestions : [];
  const pick = (value: string) => {
    setText(value);
    window.requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(value.length, value.length);
    });
  };
  const [error, setError] = useState<string | null>(null);

  if (thread.reply_window === 'closed') {
    return (
      <p className="border-t border-gray-200/60 dark:border-white/5 px-4 py-3 text-[11px] text-gray-500">
        {thread.last_inbound_at
          ? 'More than 7 days since their last message. Instagram only lets you reply once they message you again.'
          : 'They have not messaged you yet. Instagram only lets you reply once they do.'}
      </p>
    );
  }

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      const m = await apiClient.sendInstagramDm(thread.id, body);
      onSent(m, body);
    } catch (e) {
      setError(apiError(e, 'Could not send the message.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="border-t border-gray-200/60 dark:border-white/5 p-3 space-y-1.5">
      <SuggestionChips
        threadId={thread.id}
        suggestions={suggestions}
        loading={suggestOk && (copilot.refreshing || copilot.loading)}
        onPick={pick}
      />
      <div className="flex items-end gap-2">
        <textarea
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            const n = Number(e.key);
            if (e.altKey && n >= 1 && n <= suggestions.length) {
              e.preventDefault();
              pick(suggestions[n - 1].text);
              return;
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          rows={2}
          maxLength={MAX_TEXT}
          placeholder={`Reply to ${name(thread)}`}
          aria-label="Reply"
          className="min-h-[2.5rem] flex-1 resize-none rounded-lg border border-gray-300/70 bg-white px-3 py-2 text-sm text-gray-900 focus:border-primary-500 focus:outline-none dark:border-white/15 dark:bg-white/5 dark:text-gray-100"
        />
        <button
          type="button"
          onClick={() => void send()}
          disabled={sending || !text.trim()}
          className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
        >
          {sending ? 'Sending…' : 'Send'}
        </button>
      </div>
      {error ? <p className="text-[11px] text-red-600 dark:text-red-400">{error}</p> : null}
      <p className="text-[11px] text-gray-500">
        {thread.reply_window === 'human_agent'
          ? 'Over 24 hours since their last message: sent as a personal reply, which Instagram allows for up to 7 days.'
          : 'Sends from your Instagram account.'}
        {setterLive ? ' Replying here pauses SWEEP Setter on this conversation.' : ''}
      </p>
    </div>
  );
}

/** Lead switch. Off (friends and family) keeps the chat out of KPIs. A Pipeline card that is only
 *  this chat's lead goes with it; a card the chat was linked to or combined with stays. */
function LeadToggle({
  thread,
  onChange,
  onNotice,
}: {
  thread: InboxThread;
  onChange: (patch: Partial<InboxThread>) => void;
  /** Says something above the list, for when this chat is no longer the open one. */
  onNotice?: (message: string) => void;
}) {
  /** What turning Lead off would do, asked before doing it. */
  const [confirming, setConfirming] = useState<LeadOffPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** The card Lead off just took this chat off, to put it back. */
  const [undoCard, setUndoCard] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The chat on screen, or null once it is closed. */
  const threadId = useRef<string | null>(thread.id);
  useEffect(() => {
    threadId.current = thread.id;
    setConfirming(null);
    setNote(null);
    setUndoCard(null);
    setError(null);
    return () => {
      threadId.current = null;
    };
  }, [thread.id]);
  // On a card again: undoing would take the chat off that one.
  useEffect(() => {
    if (!thread.client_id) return;
    setNote(null);
    setUndoCard(null);
  }, [thread.client_id]);

  /** Runs one request, then `done` for the messages here, unless the chat was closed meanwhile. */
  const run = async (request: () => Promise<() => void>, fallback: string) => {
    const id = thread.id;
    setBusy(true);
    setError(null);
    setNote(null);
    setUndoCard(null);
    try {
      const done = await request();
      if (threadId.current === id) done();
    } catch (e) {
      if (threadId.current === id) {
        setConfirming(null);
        setError(apiError(e, fallback));
      } else {
        onNotice?.(`${name(thread)}: ${apiError(e, fallback)}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const show = (t: InboxThread) =>
    onChange({ is_lead: t.is_lead, client_id: t.client_id, client_name: t.client_name, stage: t.stage });

  /** Changes Lead and returns what to say about it. mayRemoveCard: the person was told that the
   *  card goes; otherwise the server refuses to delete one. */
  const change = async (isLead: boolean, mayRemoveCard: boolean) => {
    const card = thread.client_id;
    const r = await apiClient.setInstagramThreadLead(thread.id, isLead, card, mayRemoveCard);
    show(r.thread);
    return () => {
      setConfirming(null);
      if (r.card_removed) setNote('Card removed from the Pipeline.');
      else if (r.card_kept_reason) {
        setNote('Their card is still on the Pipeline.');
        setUndoCard(card);
      }
    };
  };

  const apply = (isLead: boolean, mayRemoveCard = false) =>
    run(() => change(isLead, mayRemoveCard), 'Could not change Lead.');

  const undo = (card: string) =>
    run(async () => {
      const r = await apiClient.setInstagramThreadClient(thread.id, card, { refresh: [card] });
      show(r.thread);
      return () => undefined;
    }, 'Could not undo. Link the card again in the chat.');

  const onToggle = () => {
    if (confirming) {
      setConfirming(null);
      return;
    }
    if (!thread.is_lead) {
      void apply(true);
      return;
    }
    void run(async () => {
      const preview = await apiClient.previewInstagramLeadOff(thread.id);
      if (preview.card_removed || preview.card_kept_reason) {
        if (threadId.current !== thread.id) {
          onNotice?.(`${name(thread)} is still a lead. Open the chat and turn Lead off again to confirm.`);
        }
        return () => setConfirming(preview);
      }
      // No card at stake, so nothing to ask.
      return change(false, false);
    }, 'Could not change Lead.');
  };

  const who = thread.client_name || name(thread);
  return (
    // Below lg the question spans the chat header instead of hanging from the switch.
    <div className="flex flex-col items-end lg:relative">
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium text-gray-700 dark:text-gray-300">Lead</span>
        <button
          type="button"
          role="switch"
          aria-checked={thread.is_lead}
          aria-label="Lead"
          title={thread.is_lead ? 'Counts in KPIs and can go on the Pipeline' : 'Friend or family: left out of KPIs and the Pipeline'}
          disabled={busy}
          onClick={onToggle}
          className={`relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-60 ${
            thread.is_lead ? 'bg-primary-600' : 'bg-gray-300 dark:bg-white/20'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
              thread.is_lead ? 'translate-x-4' : 'translate-x-0'
            }`}
          />
        </button>
      </div>
      {confirming ? (
        <div
          role="group"
          aria-label="Turn Lead off"
          className="absolute inset-x-4 top-full z-30 mt-2 rounded-lg border border-gray-200 bg-white p-3 text-xs lg:left-auto lg:right-0 lg:w-64 shadow-xl dark:border-white/10 dark:bg-gray-900"
        >
          <p role="status" className="text-gray-700 dark:text-gray-200">
            {confirming.card_removed ? (
              <>
                <strong>{who}</strong> is on the Pipeline only because of this chat. Turning Lead off deletes that card.
              </>
            ) : (
              <>
                <strong>{who}</strong> stays on the Pipeline, because {confirming.card_kept_reason}. This chat is taken off the card.
              </>
            )}{' '}
            The chat stops counting in your KPIs.
          </p>
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" className="px-2 py-1 text-gray-600 hover:underline dark:text-gray-300" onClick={() => setConfirming(null)}>
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              className={`rounded-md px-2 py-1 font-semibold text-white disabled:opacity-60 ${
                confirming.card_removed ? 'bg-red-600 hover:bg-red-700' : 'bg-primary-600 hover:bg-primary-700'
              }`}
              onClick={() => void apply(false, confirming.card_removed)}
            >
              {confirming.card_removed ? 'Turn off and delete card' : 'Turn Lead off'}
            </button>
          </div>
        </div>
      ) : null}
      {note ? (
        <p role="status" className="mt-1 max-w-[16rem] text-right text-[11px] text-gray-500">
          {note}{' '}
          {undoCard ? (
            <button type="button" disabled={busy} onClick={() => void undo(undoCard)} className="font-semibold text-primary-600 hover:underline dark:text-primary-300">
              Undo
            </button>
          ) : null}
        </p>
      ) : null}
      {error ? <p role="alert" className="mt-1 max-w-[16rem] text-right text-[11px] text-red-600 dark:text-red-400">{error}</p> : null}
    </div>
  );
}

/** The conversation no longer exists for this workspace: someone deleted it. */
export function isGone(e: unknown): boolean {
  return (e as { response?: { status?: number } })?.response?.status === 404;
}

/** Confirms and deletes one conversation from Sweep. Lives beside the list, not in a row, so a list
 *  refresh that drops the row does not take the dialog with it. */
function DeleteThreadDialog({
  target,
  onClose,
  onDeleted,
}: {
  /** The conversation to delete; null keeps the dialog closed. */
  target: InboxThread | null;
  onClose: () => void;
  onDeleted: (id: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (target) setError(null);
  }, [target]);
  // Keeps the text in place while the dialog fades out.
  const last = useRef(target);
  if (target) last.current = target;
  const thread = last.current;
  if (!thread) return null;

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await apiClient.deleteInstagramThread(thread.id);
      onDeleted(thread.id);
      onClose();
    } catch (e) {
      // Someone else deleted it first: it is gone either way.
      if (isGone(e)) {
        onDeleted(thread.id);
        onClose();
      } else setError(apiError(e, 'Could not delete this conversation. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmDialog
      isOpen={target !== null}
      onClose={onClose}
      title={`Delete the conversation with ${name(thread)}?`}
      description={
        <>
          <p>
            Its messages, tags and copilot notes are removed from Sweep for your whole team, and it stops counting in your DM
            numbers for the last 45 days. This cannot be undone.
          </p>
          <p className="mt-2">
            The chat stays in Instagram{thread.client_id ? ', and their Pipeline card stays too' : ''}. If a new message is sent
            in it, the conversation shows here again with only the new messages.
          </p>
          {error ? (
            <p role="alert" className="mt-2 text-red-600 dark:text-red-400">
              {error}
            </p>
          ) : null}
        </>
      }
      confirmLabel="Delete conversation"
      busyLabel="Deleting…"
      variant="danger"
      busy={busy}
      onConfirm={remove}
    />
  );
}

export function ThreadView({
  detail,
  loading,
  unavailable = false,
  knownTags,
  setterLive,
  onThreadChange,
  onSent,
  onMarkUnread,
  copilot,
  copilotOpen,
  onOpenCopilot,
  onLoadOlder,
  team,
  onNotice,
  inDrawer = false,
}: {
  detail: InboxThreadDetail | null;
  loading: boolean;
  /** The selected thread could not be loaded (gone, or not this user's to see). */
  unavailable?: boolean;
  knownTags: string[];
  setterLive: boolean;
  onThreadChange: (patch: Partial<InboxThread>) => void;
  onSent: (m: InboxThreadDetail['messages'][number]) => void;
  onMarkUnread: () => void;
  copilot: ThreadCopilotState;
  copilotOpen: boolean;
  onOpenCopilot: () => void;
  onLoadOlder: () => Promise<void> | void;
  team: InboxTeam;
  /** Says something outside this chat, for when it is no longer the open one. */
  onNotice?: (message: string) => void;
  /** Shown inside the client's own drawer: no controls that could remove or swap that client's card. */
  inDrawer?: boolean;
}) {
  const endRef = useRef<HTMLDivElement | null>(null);
  const scroller = useRef<HTMLDivElement | null>(null);
  const topRef = useRef<HTMLDivElement | null>(null);
  const [olderLoading, setOlderLoading] = useState(false);
  // Scroll height before older messages were added on top, to keep the view where it was.
  const keepFrom = useRef<number | null>(null);
  const lastId = detail?.messages[detail.messages.length - 1]?.id;
  // The reply draft belongs to the thread: switching threads starts a fresh one.
  const openThreadId = useRef(detail?.thread.id);
  openThreadId.current = detail?.thread.id;
  const [draft, setDraft] = useState('');
  const threadId = detail?.thread.id;
  useEffect(() => {
    setDraft('');
  }, [threadId]);
  // Jump to the newest message when a thread opens or a new message arrives (not when older load).
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [lastId, threadId]);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && keepFrom.current !== null) {
      el.scrollTop += el.scrollHeight - keepFrom.current;
      keepFrom.current = null;
    }
  }, [detail?.messages.length]);
  const hasMore = !!detail?.has_more;
  useEffect(() => {
    const el = topRef.current;
    if (!el || !hasMore || olderLoading || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        setOlderLoading(true);
        keepFrom.current = scroller.current?.scrollHeight ?? null;
        Promise.resolve(onLoadOlder()).finally(() => setOlderLoading(false));
      },
      { root: scroller.current, rootMargin: '200px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, olderLoading, threadId, onLoadOlder]);
  if (loading && !detail) return <div className="p-6 text-sm text-gray-500">Loading conversation…</div>;
  if (!detail) {
    return (
      <div className="p-6 text-sm text-gray-500">
        {unavailable ? 'This conversation is not available.' : 'Pick a conversation to read it.'}
      </div>
    );
  }
  const t = detail.thread;
  return (
    <div className="flex h-full flex-col">
      <div className="relative border-b border-gray-200/60 dark:border-white/5 px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          {t.participant_username ? (
            <a
              href={profileUrl(t.participant_username)}
              target="_blank"
              rel="noopener noreferrer"
              title="Open their Instagram profile in a new tab"
              className="text-sm font-semibold text-gray-900 hover:text-primary-600 hover:underline dark:text-gray-100 dark:hover:text-primary-300"
            >
              {name(t)}
              <span aria-hidden className="ml-1 text-xs text-gray-400">↗</span>
              <span className="sr-only"> (opens Instagram in a new tab)</span>
            </a>
          ) : (
            <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">{name(t)}</p>
          )}
          <div className="flex items-center gap-3">
            {t.awaiting_reply && t.is_lead && !t.unread ? (
              <button type="button" onClick={onMarkUnread} className="text-xs font-medium text-primary-700 hover:underline dark:text-primary-300">
                Mark unread
              </button>
            ) : null}
            {t.is_lead ? <OwnerChip thread={t} team={team} onChange={onThreadChange} /> : null}
            {inDrawer ? null : <LeadToggle thread={t} onChange={onThreadChange} onNotice={onNotice} />}
            {!copilotOpen ? (
              <button
                type="button"
                onClick={onOpenCopilot}
                aria-label="Open the copilot"
                className="rounded-md px-2 py-0.5 text-xs font-medium text-primary-600 hover:bg-primary-500/10 dark:text-primary-300"
              >
                Copilot ⟨
              </button>
            ) : null}
          </div>
        </div>
        <p className="text-xs text-gray-500">
          {t.source_type ? STARTED_FROM[t.source_type] : ''}
          {t.source_type === 'ad' && t.ad_id ? ` (ad ${t.ad_id})` : ''}
          {t.message_count ? ` · ${t.message_count} messages` : ''}
          {detail.attribution ? <AttributionText attribution={detail.attribution} team={team} /> : null}
        </p>
        {inDrawer ? null : (
          <div className="mt-1.5">
            <ThreadClientLink thread={t} onChange={onThreadChange} />
          </div>
        )}
        <ThreadTags
          thread={t}
          knownTags={knownTags}
          onChange={onThreadChange}
          pitchReady={copilot.data?.thread_id === t.id ? copilot.data.pitch_ready : t.pitch_ready}
        />
      </div>
      <div ref={scroller} className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
        {hasMore ? (
          <div ref={topRef} className="py-1 text-center">
            <button
              type="button"
              disabled={olderLoading}
              onClick={() => {
                setOlderLoading(true);
                keepFrom.current = scroller.current?.scrollHeight ?? null;
                Promise.resolve(onLoadOlder()).finally(() => setOlderLoading(false));
              }}
              className="text-xs font-medium text-primary-600 hover:underline disabled:opacity-50 dark:text-primary-300"
            >
              {olderLoading ? 'Loading earlier messages…' : 'Load earlier messages'}
            </button>
          </div>
        ) : null}
        {loading && !detail.messages.length ? (
          <p className="text-center text-xs text-gray-500">Loading messages…</p>
        ) : null}
        {detail.messages.map((m) => (
          <div key={m.id} className={`flex ${m.direction === 'outbound' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm ${
                m.direction === 'outbound'
                  ? 'bg-primary-600 text-white'
                  : 'bg-gray-100 text-gray-900 dark:bg-white/10 dark:text-gray-100'
              }`}
            >
              {m.attachments.length ? (
                <MessageAttachments
                  threadId={t.id}
                  messageId={m.id}
                  items={m.attachments}
                  outbound={m.direction === 'outbound'}
                  transcript={m.transcript}
                />
              ) : null}
              {m.text ? (
                <p className={`whitespace-pre-wrap break-words ${m.attachments.length ? 'mt-1.5' : ''}`}>{m.text}</p>
              ) : !m.attachments.length ? (
                <em className="text-xs opacity-70">
                  {m.message_type === 'unsupported'
                    ? "Instagram didn't send this message's content (voice notes and some reels only come through live). Open the chat in Instagram to see it."
                    : `${(m.message_type && MEDIA_LABEL[m.message_type]) || 'Attachment'}${m.message_type === 'unavailable' ? ' (not available from Instagram)' : ''}`}
                </em>
              ) : null}
              <p className={`mt-1 text-[10px] ${m.direction === 'outbound' ? 'text-primary-100' : 'text-gray-500'}`}>{fmtTime(m.sent_at)}</p>
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <Composer
        thread={t}
        setterLive={setterLive}
        onSent={(m, body) => {
          // Another chat may be open by now, or a new reply started: clear only what was sent.
          if (openThreadId.current === t.id) setDraft((d) => (d.trim() === body ? '' : d));
          onSent(m);
        }}
        text={draft}
        setText={setDraft}
        copilot={copilot}
      />
    </div>
  );
}

/** " · Setter Ana · Closer Ben" on threads with a pipeline card. */
function AttributionText({
  attribution,
  team,
}: {
  attribution: NonNullable<InboxThreadDetail['attribution']>;
  team: InboxTeam;
}) {
  const short = (id: string | null) => (id ? (team.byId[id]?.name ?? 'Former member') : null);
  const full = (id: string | null) => (id ? (team.labels[id] ?? 'Former member') : '');
  const setter = short(attribution.setter_user_id);
  const closer = short(attribution.closer_user_id);
  if (!setter && !closer) return null;
  const why = "Setter: owner when the lead booked. Closer: from the Close Survey, else the booked call's host.";
  return (
    <span
      title={[setter ? `Setter: ${full(attribution.setter_user_id)}` : '', closer ? `Closer: ${full(attribution.closer_user_id)}` : '', why]
        .filter(Boolean)
        .join('\n')}
    >
      {setter ? ` · Setter ${setter}` : ''}
      {closer ? ` · Closer ${closer}` : ''}
    </span>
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
  const [filters, setFilters] = useState<InboxFilters>(NO_FILTERS);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [team, setTeam] = useState<InboxTeam>(EMPTY_TEAM);
  const [knownTags, setKnownTags] = useState<string[]>([]);
  const [threads, setThreads] = useState<InboxThread[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<InboxStats | null>(null);
  // A deep link (Content Studio evidence chip) opens its thread straight away.
  const [selected, setSelected] = useState<string | null>(() => threadIdFromUrl());
  useEffect(() => {
    clearThreadIdFromUrl();
  }, []);
  const [detail, setDetail] = useState<InboxThreadDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailUnavailable, setDetailUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Threads opened this session, so going back to one is instant (then refreshed).
  const detailCache = useRef(new Map<string, InboxThreadDetail>());
  const threadsRef = useRef<InboxThread[]>([]);
  threadsRef.current = threads;
  useEffect(() => {
    if (detail) detailCache.current.set(detail.thread.id, detail);
  }, [detail]);

  const loadOlder = useCallback(async () => {
    const d = detail;
    const first = d?.messages[0]?.id;
    if (!d || !first || !d.has_more) return;
    try {
      const page = await apiClient.getInstagramInboxThread(d.thread.id, { before: first });
      setDetail((prev) => {
        if (!prev || prev.thread.id !== d.thread.id) return prev;
        const have = new Set(prev.messages.map((m) => m.id));
        return {
          ...prev,
          messages: [...page.messages.filter((m) => !have.has(m.id)), ...prev.messages],
          has_more: page.has_more,
        };
      });
    } catch {
      /* the button stays; the next scroll or click tries again */
    }
  }, [detail]);

  useEffect(() => {
    apiClient
      .getInstagramDmStatus()
      .then(setDm)
      .catch(() => setDm({ connected: false, configured: false, login_type: null, ig_username: null }));
    apiClient.getInstagramInboxStats(STATS_DAYS).then(setStats).catch(() => setStats(null));
    void loadInboxTags().then(setKnownTags);
    const saved = window.localStorage.getItem(ASSIGNEE_FILTER_KEY);
    if (saved) setFilters((f) => ({ ...f, assignee: saved }));
    void loadInboxTeam().then(setTeam);
  }, []);

  // Search as the user types, without a request per keystroke.
  useEffect(() => {
    const id = window.setTimeout(() => setSearch(query.trim()), 300);
    return () => window.clearTimeout(id);
  }, [query]);

  // Latest list parameters, for the background poll (which must not restart on every change).
  const listParams = useRef({ filters, search, count: 0 });
  listParams.current = { filters, search, count: threads.length };
  // Counts deletions, so a list poll that started before one cannot put the conversation back.
  const deletions = useRef(0);
  const [deleting, setDeleting] = useState<InboxThread | null>(null);
  const closeDelete = useCallback(() => setDeleting(null), []);
  // The open conversation, read when a delete finishes: it may not be the deleted one.
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  /** About a chat that is no longer open. */
  const [chatNotice, setChatNotice] = useState<{ threadId: string; text: string } | null>(null);

  /** Re-read the top of the list and the stats without a spinner; keeps any extra pages already loaded. */
  const pollList = useCallback(async () => {
    const p = listParams.current;
    const deletionsBefore = deletions.current;
    try {
      const page = await apiClient.getInstagramInboxThreads({
        ...threadParams(p.filters, p.search),
        limit: Math.min(MAX_POLL_ROWS, Math.max(PAGE, p.count)),
        offset: 0,
      });
      // Ignore a poll that raced a filter or search change.
      const now = listParams.current;
      const changed = now.filters !== p.filters || now.search !== p.search;
      if (changed || deletions.current !== deletionsBefore) return;
      const fresh = new Set(page.items.map((t) => t.id));
      // With the whole list on this page, anything else still shown was deleted by a teammate.
      const more = page.total > page.items.length;
      setThreads((prev) => [
        ...page.items,
        ...(more ? prev.slice(page.items.length).filter((t) => !fresh.has(t.id)) : []),
      ]);
      setTotal(page.total);
      setError(null);
    } catch {
      // A missed poll is retried on the next tick.
    }
    apiClient.getInstagramInboxStats(STATS_DAYS).then(setStats).catch(() => undefined);
  }, []);

  /** A deleted conversation leaves the list, and closes if it is the open one. Clearing the selection also stops its poll,
   *  so if the lead writes again their message is not marked read by a tab that does not show it. */
  const dropThread = useCallback(
    (id: string, byTeammate: boolean) => {
      deletions.current += 1;
      setThreads((prev) => prev.filter((t) => t.id !== id));
      setTotal((n) => Math.max(0, n - 1));
      if (selectedRef.current === id) {
        setSelected(null);
        setDetail(null);
        setDetailLoading(false);
        setDetailUnavailable(byTeammate);
      } else if (!byTeammate && selectedRef.current === null) {
        // The open chat's poll saw our own delete first and took it for a teammate's.
        setDetailUnavailable(false);
      }
      detailCache.current.delete(id);
      void pollList();
    },
    [pollList],
  );
  const onDeleted = useCallback((id: string) => dropThread(id, false), [dropThread]);

  /** Ask the backend to pull recent threads from Instagram (it calls Meta at most every couple of minutes). */
  const refreshFromInstagram = useCallback(
    async (manual: boolean) => {
      setSyncing(true);
      if (manual) setSyncNote(null);
      try {
        const r = await apiClient.refreshInstagramInbox();
        if (r.stored || manual) await pollList();
        if (manual) {
          setSyncNote(
            !r.refreshed
              ? 'Checked Instagram a moment ago.'
              : r.stored
                ? `${r.stored} new ${r.stored === 1 ? 'message' : 'messages'} from Instagram.`
                : 'Up to date with Instagram.',
          );
        }
      } catch (e) {
        if (manual) setSyncNote(apiError(e, 'Could not reach Instagram. New DMs still arrive on their own.'));
      } finally {
        setSyncing(false);
      }
    },
    [pollList],
  );

  // Numbers each list request, so a slow answer for earlier filters cannot replace the current list.
  const listRequest = useRef(0);
  const loadThreads = useCallback(async (f: InboxFilters, q: string, offset: number) => {
    const request = ++listRequest.current;
    setLoading(true);
    try {
      const page = await apiClient.getInstagramInboxThreads({ ...threadParams(f, q), limit: PAGE, offset });
      if (request !== listRequest.current) return;
      setThreads((prev) => {
        if (!offset) return page.items;
        // A delete shifts the pages, so one asked for before it can repeat a row.
        const shown = new Set(prev.map((t) => t.id));
        return [...prev, ...page.items.filter((t) => !shown.has(t.id))];
      });
      setTotal(page.total);
      setError(null);
    } catch {
      if (request === listRequest.current) setError('Could not load conversations.');
    } finally {
      if (request === listRequest.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadThreads(filters, search, 0);
  }, [filters, search, loadThreads]);

  const changeFilters = (next: InboxFilters) => {
    setSelected(null);
    setFilters(next);
    window.localStorage.setItem(ASSIGNEE_FILTER_KEY, next.assignee);
  };
  const filtered =
    !!search || filters.lead !== 'all' || filters.status !== 'all' || filters.fromAds || !!filters.assignee || !!filters.stages.length || !!filters.tags.length;

  /** Setter/closer credit can move when the owner or the stage changes. */
  const refreshAttribution = useCallback((id: string) => {
    apiClient
      .getInstagramInboxThread(id)
      .then((d) =>
        setDetail((prev) => (prev && prev.thread.id === id ? { ...prev, attribution: d.attribution ?? null } : prev)),
      )
      .catch(() => undefined);
  }, []);

  const patchThread = useCallback((id: string, patch: Partial<InboxThread>) => {
    setThreads((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
    setDetail((d) => (d && d.thread.id === id ? { ...d, thread: { ...d.thread, ...patch } } : d));
    if ('is_lead' in patch) setChatNotice((n) => (n?.threadId === id ? null : n));
    if (patch.tags) {
      setKnownTags((prev) =>
        Array.from(new Set([...prev, ...(patch.tags ?? [])])).sort((a, b) => a.localeCompare(b)),
      );
    }
  }, []);

  const onSent = useCallback(
    (m: InboxThreadDetail['messages'][number]) => {
      // The open chat may have changed while the message was sending.
      setDetail((d) => (d && d.thread.id === selected ? { ...d, messages: [...d.messages, m] } : d));
      if (selected) {
        patchThread(selected, {
          last_direction: 'outbound',
          last_message_at: m.sent_at,
          last_message_preview: m.text,
          last_message_type: m.message_type,
          awaiting_reply: false,
          unread: false,
        });
      }
    },
    [selected, patchThread],
  );

  const setterLive = !!setter && (setter.status === 'live' || setter.closeloop_connected);

  // DM copilot: summary + checklist beside the open thread, suggestions above the reply box.
  const copilot = useThreadCopilot(
    detail?.thread.id ?? null,
    detail?.messages.length ?? 0,
    (id, ready) => patchThread(id, { pitch_ready: ready }),
    detail ? `${detail.thread.is_lead}:${detail.thread.stage === 'closed'}` : '',
  );
  const [copilotOpen, setCopilotOpen] = useState(true);
  const [playbookOpen, setPlaybookOpen] = useState(false);
  useEffect(() => {
    if (window.localStorage.getItem(COPILOT_HIDDEN_KEY) === '1') setCopilotOpen(false);
  }, []);
  // Wide screens: the copilot is a third column (open by default, choice remembered).
  // Narrower: it slides over the thread on demand, so nothing stacks below the fold.
  const wide = useMediaQuery('(min-width: 1280px)');
  const [overlayOpen, setOverlayOpen] = useState(false);
  const copilotVisible = wide ? copilotOpen : overlayOpen;
  const copilotShown = copilotVisible && !!detail;
  const toggleCopilot = (open: boolean) => {
    if (!wide) {
      setOverlayOpen(open);
      return;
    }
    setCopilotOpen(open);
    window.localStorage.setItem(COPILOT_HIDDEN_KEY, open ? '0' : '1');
  };

  // The inbox fills the rest of the screen, so the page itself never scrolls; each column
  // scrolls on its own. Small screens (stacked layout) keep normal page scrolling.
  const fits = useMediaQuery('(min-width: 768px)');
  const gridRef = useRef<HTMLDivElement>(null);
  const [gridHeight, setGridHeight] = useState<number | null>(null);
  useEffect(() => {
    const el = gridRef.current;
    if (!fits || !el) {
      setGridHeight(null);
      return;
    }
    // Fill to the bottom of the screen, then trim whatever still overflows (page padding,
    // min-height wrappers), so no fixed guess about the layout around the inbox.
    let frame = 0;
    const measure = () => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      const target = Math.max(420, Math.floor(window.innerHeight - top - 16));
      el.style.height = `${target}px`;
      const doc = document.scrollingElement || document.documentElement;
      const over = doc.scrollHeight - window.innerHeight;
      const next = over > 0 ? Math.max(420, target - over) : target;
      el.style.height = `${next}px`;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setGridHeight(next));
    };
    measure();
    window.addEventListener('resize', measure);
    const ro = typeof ResizeObserver !== 'undefined' && el.parentElement ? new ResizeObserver(measure) : null;
    if (ro && el.parentElement) ro.observe(el.parentElement);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
      ro?.disconnect();
    };
  }, [fits]);

  // Set when someone presses Mark unread on the open thread, so the thread poll does not read it again.
  const keptUnread = useRef(false);

  useEffect(() => {
    keptUnread.current = false;
    if (!selected) {
      setDetail(null);
      return;
    }
    let live = true;
    const markRead = (d: InboxThreadDetail) => {
      if (!d.thread.unread || keptUnread.current) return;
      // Reading the open thread reads it for the whole team.
      apiClient
        .setInstagramThreadRead(d.thread.id, true)
        .then(() => {
          patchThread(d.thread.id, { unread: false });
          setStats((s) => (s && s.unread ? { ...s, unread: s.unread - 1 } : s));
        })
        .catch(() => undefined);
    };
    setDetailLoading(true);
    setDetailUnavailable(false);
    // Show the thread at once: what was loaded before, else its header from the list.
    const cached = detailCache.current.get(selected);
    const row = threadsRef.current.find((x) => x.id === selected);
    setDetail(cached ?? (row ? { thread: row, messages: [], has_more: false } : null));
    apiClient
      .getInstagramInboxThread(selected)
      .then((d) => {
        if (!live) return;
        setDetail(d);
        markRead(d);
      })
      .catch((e) => {
        if (!live) return;
        if (isGone(e)) {
          dropThread(selected, true);
          return;
        }
        setDetail(null);
        setDetailUnavailable(true);
      })
      .finally(() => {
        if (live) setDetailLoading(false);
      });

    // New messages in the open thread (webhooks land within seconds) without reopening it.
    const id = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      apiClient
        .getInstagramInboxThread(selected)
        .then((d) => {
          if (!live) return;
          setDetail((prev) => {
            if (!prev || prev.thread.id !== d.thread.id) return prev;
            return mergeNewest(prev, d);
          });
          markRead(d);
        })
        .catch((e) => {
          // Deleted by a teammate while open here. Any other failure is retried on the next tick.
          if (live && isGone(e)) dropThread(selected, true);
        });
    }, THREAD_POLL_MS);
    return () => {
      live = false;
      window.clearInterval(id);
    };
  }, [selected, patchThread, dropThread]);

  // The list and stats: every LIST_POLL_MS while the tab is visible, and right when it comes back.
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') void pollList();
    };
    const id = window.setInterval(tick, LIST_POLL_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [pollList]);

  // Opening the inbox also asks Instagram for anything a webhook missed.
  const connected = !!dm?.connected;
  useEffect(() => {
    if (connected) void refreshFromInstagram(false);
  }, [connected, refreshFromInstagram]);

  const markUnread = useCallback(() => {
    if (!detail) return;
    const id = detail.thread.id;
    keptUnread.current = true;
    apiClient
      .setInstagramThreadRead(id, false)
      .then(() => {
        patchThread(id, { unread: true });
        setStats((s) => (s ? { ...s, unread: (s.unread ?? 0) + 1 } : s));
      })
      .catch(() => undefined);
  }, [detail, patchThread]);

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
        {connected ? (
          <div className="flex items-center gap-2">
            {syncNote ? <span className="text-[11px] text-gray-500">{syncNote}</span> : null}
            <button
              type="button"
              disabled={syncing}
              onClick={() => void refreshFromInstagram(true)}
              title="New DMs arrive on their own within seconds; this also checks Instagram for anything missed."
              className="rounded-lg border border-gray-300/70 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-500/5 disabled:opacity-60 dark:border-white/15 dark:text-gray-200"
            >
              {syncing ? 'Checking Instagram…' : 'Refresh'}
            </button>
          </div>
        ) : null}
      </div>

      {chatNotice ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-gray-200/60 px-3 py-2 text-xs text-gray-700 dark:border-white/10 dark:text-gray-200"
        >
          {chatNotice.text}
          <button type="button" onClick={() => setChatNotice(null)} className="shrink-0 font-medium text-primary-600 hover:underline dark:text-primary-300">
            Dismiss
          </button>
        </div>
      ) : null}

      {notConnected && threads.length === 0 && !filtered && !loading ? (
        <div className="glass-card rounded-xl p-6 text-sm text-gray-600 dark:text-gray-300">
          Instagram DMs are not connected for this workspace yet. Once Instagram is connected under Integrations,
          new DMs appear here within seconds.
        </div>
      ) : (
        <div
          ref={gridRef}
          className={`glass-card relative grid overflow-hidden rounded-xl md:grid-cols-[minmax(260px,340px)_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)] ${
            wide ? 'transition-[grid-template-columns] duration-300 ease-out motion-reduce:transition-none' : ''
          }`}
          style={{
            ...(gridHeight ? { height: gridHeight } : { minHeight: 480 }),
            // Wide screens: the copilot column slides open and shut (its width animates).
            ...(wide ? { gridTemplateColumns: `minmax(240px,300px) minmax(0,1fr) ${copilotShown ? COPILOT_WIDTH : 0}px` } : {}),
          }}
        >
          <div className="max-h-[60vh] min-h-0 overflow-y-auto border-b has-[[role=dialog]]:min-h-[26rem] md:max-h-none md:has-[[role=dialog]]:min-h-0 md:border-b-0 md:border-r border-gray-200/60 dark:border-white/5">
            <InboxFilterBar
              query={query}
              onQuery={(q) => {
                setSelected(null);
                setQuery(q);
              }}
              filters={filters}
              onChange={changeFilters}
              knownTags={knownTags}
              team={team}
              unread={stats?.unread ?? 0}
            />
            {error ? (
              <div className="p-4 text-sm text-red-600 dark:text-red-400">
                {error}{' '}
                <button type="button" className="underline" onClick={() => void loadThreads(filters, search, 0)}>
                  Retry
                </button>
              </div>
            ) : null}
            {!error && !loading && threads.length === 0 ? (
              <div className="p-4 text-sm text-gray-500">
                {filtered ? 'No conversations match.' : 'No conversations yet.'}
              </div>
            ) : null}
            {threads.map((t) => (
              <ThreadRow
                key={t.id}
                t={t}
                active={t.id === selected}
                onOpen={() => setSelected(t.id)}
                owner={t.assignee_user_id ? team.byId[t.assignee_user_id] : undefined}
                onDelete={team.isAdmin ? () => setDeleting(t) : undefined}
              />
            ))}
            {threads.length < total ? (
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadThreads(filters, search, threads.length)}
                className="w-full px-4 py-3 text-xs font-medium text-primary-600 hover:underline disabled:opacity-50"
              >
                {loading ? 'Loading…' : 'Load more'}
              </button>
            ) : null}
          </div>
          <div className="h-[70vh] min-h-[320px] md:h-auto md:min-h-0">
            <ThreadView
              onNotice={(text) => detail && setChatNotice({ threadId: detail.thread.id, text })}
              detail={detail}
              loading={detailLoading}
              unavailable={detailUnavailable}
              knownTags={knownTags}
              setterLive={setterLive}
              onThreadChange={(patch) => {
                if (!detail) return;
                patchThread(detail.thread.id, patch);
                if ('assignee_user_id' in patch || 'stage' in patch || 'is_lead' in patch || 'client_id' in patch) {
                  refreshAttribution(detail.thread.id);
                }
                // The row may no longer match the filters.
                if ('is_lead' in patch) void pollList();
              }}
              team={team}
              onSent={onSent}
              onMarkUnread={markUnread}
              copilot={copilot}
              copilotOpen={copilotVisible}
              onOpenCopilot={() => toggleCopilot(true)}
              onLoadOlder={loadOlder}
            />
          </div>
          {detail ? (
            // Kept mounted so it can slide; hidden (and out of the tab order) once shut.
            <div
              aria-hidden={!copilotShown}
              className={
                wide
                  ? `min-h-0 overflow-hidden ${copilotShown ? 'border-l border-gray-200/60 dark:border-white/5' : ''}`
                  : `absolute inset-y-0 right-0 z-20 w-[340px] max-w-[92%] border-l border-gray-200/60 bg-white shadow-2xl transition-[transform,visibility] duration-300 ease-out motion-reduce:transition-none dark:border-white/10 dark:bg-gray-900 ${
                      copilotShown ? 'visible translate-x-0' : 'invisible translate-x-full'
                    }`
              }
            >
              <div
                className={
                  wide
                    ? `h-full transition-[transform,opacity,visibility] duration-300 ease-out motion-reduce:transition-none ${
                        copilotShown ? 'visible translate-x-0 opacity-100' : 'invisible translate-x-8 opacity-0'
                      }`
                    : 'h-full'
                }
                style={wide ? { width: COPILOT_WIDTH } : undefined}
              >
                <CopilotPanel state={copilot} onOpenPlaybook={() => setPlaybookOpen(true)} onCollapse={() => toggleCopilot(false)} />
              </div>
            </div>
          ) : null}
        </div>
      )}
      <DeleteThreadDialog target={deleting} onClose={closeDelete} onDeleted={onDeleted} />
      <PlaybookDrawer open={playbookOpen} onClose={() => setPlaybookOpen(false)} onSaved={() => void copilot.refresh(true)} />
    </div>
  );
}
