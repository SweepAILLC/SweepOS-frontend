/**
 * DM copilot for the Conversations inbox: the summary + awareness checklist panel beside a
 * thread, the reply suggestions above the composer, and the playbook drawer where an owner
 * tunes stage criteria, voice and offer. Nothing here sends a message: a suggestion only
 * fills the reply box.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from '@/lib/api';
import type {
  CopilotIntent,
  CopilotStage,
  CopilotStageKey,
  CopilotSuggestion,
  DmPlaybook,
  DmPlaybookObjection,
  DmPlaybookResponse,
  ThreadCopilot,
} from '@/types/instagramInbox';

/** Wait this long after a new message before re-reading the thread, so a burst costs one call. */
const REFRESH_DEBOUNCE_MS = 1200;

const INTENT_LABEL: Record<CopilotIntent, string> = {
  rapport: 'Rapport',
  goal: 'Goal',
  pain: 'Pain',
  tried: 'Tried',
  position: 'Position offer',
  objection: 'Objection',
  invite: 'Invite to call',
  follow_up: 'Follow up',
};

const STAGE_KEYS: CopilotStageKey[] = ['unaware', 'problem', 'solution', 'product'];
const STAGE_NAME: Record<CopilotStageKey, string> = {
  unaware: 'Unaware',
  problem: 'Problem aware',
  solution: 'Solution aware',
  product: 'Product aware',
};
const STAGE_HINT: Record<CopilotStageKey, string> = {
  unaware: 'Goal and rapport',
  problem: 'Their pains',
  solution: 'What they tried or want',
  product: 'Offer positioned as the fix',
};
const CHIP_COLS: Record<number, string> = { 1: 'sm:grid-cols-1', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3' };

function apiError(e: unknown, fallback: string): string {
  const detail = (e as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  return typeof detail === 'string' ? detail : fallback;
}

function ago(iso: string | null): string {
  if (!iso) return '';
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

// ---------------------------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------------------------

export interface ThreadCopilotState {
  data: ThreadCopilot | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refresh: (force?: boolean) => Promise<void>;
  setItem: (key: string, met: boolean | null) => Promise<void>;
}

/**
 * Shows the stored analysis at once, then refreshes in place when the thread has new
 * messages (on open, and a moment after each new message). Responses for a thread the user
 * has already left are dropped.
 */
export function useThreadCopilot(
  threadId: string | null,
  messageCount: number,
  onPitchReady?: (threadId: string, ready: boolean) => void,
  /** Changes when the lead toggle or Closed stage changes, so the panel re-reads its state. */
  gate = '',
): ThreadCopilotState {
  const [data, setData] = useState<ThreadCopilot | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<string | null>(threadId);
  current.current = threadId;
  const pitchCb = useRef(onPitchReady);
  pitchCb.current = onPitchReady;
  const latest = useRef<ThreadCopilot | null>(null);

  const accept = useCallback((id: string, next: ThreadCopilot) => {
    if (current.current !== id) return false;
    const prev = latest.current;
    latest.current = next;
    setData(next);
    if (!prev || prev.thread_id !== id || prev.pitch_ready !== next.pitch_ready) pitchCb.current?.(id, next.pitch_ready);
    return true;
  }, []);

  const refresh = useCallback(
    async (force = false) => {
      const id = current.current;
      if (!id) return;
      setRefreshing(true);
      try {
        const next = await apiClient.refreshInstagramCopilot(id, force);
        if (accept(id, next)) {
          setError(
            next.error === 'limit'
              ? 'Daily copilot limit reached. Showing the last read.'
              : next.error === 'unavailable'
                ? 'Could not refresh right now. Showing the last read.'
                : null,
          );
        }
      } catch (e) {
        if (current.current === id) setError(apiError(e, 'Could not refresh right now.'));
      } finally {
        if (current.current === id) setRefreshing(false);
      }
    },
    [accept],
  );

  // Open: stored analysis first, then a refresh only when it is behind.
  useEffect(() => {
    latest.current = null;
    setData(null);
    setError(null);
    setRefreshing(false);
    if (!threadId) return;
    setLoading(true);
    const id = threadId;
    apiClient
      .getInstagramCopilot(id)
      .then((d) => {
        if (!accept(id, d)) return;
        if (d.stale) void refresh();
      })
      .catch((e) => {
        if (current.current === id) setError(apiError(e, 'Could not load the copilot.'));
      })
      .finally(() => {
        if (current.current === id) setLoading(false);
      });
  }, [threadId, accept, refresh]);

  // Lead toggled or moved in/out of Closed on the open thread: re-read the stored state
  // (no model call), then refresh only if it is behind and no longer paused.
  const seenGate = useRef<{ id: string | null; gate: string }>({ id: null, gate });
  useEffect(() => {
    const prev = seenGate.current;
    seenGate.current = { id: threadId, gate };
    if (!threadId || prev.id !== threadId || prev.gate === gate) return;
    const id = threadId;
    apiClient
      .getInstagramCopilot(id)
      .then((d) => {
        if (accept(id, d) && d.stale) void refresh();
      })
      .catch(() => undefined);
  }, [threadId, gate, accept, refresh]);

  // A new message (sent or received) in the open thread: re-read after a short pause.
  // Paused threads (not a lead, or closed) spend nothing.
  const seen = useRef<{ id: string | null; count: number }>({ id: null, count: 0 });
  useEffect(() => {
    const prev = seen.current;
    seen.current = { id: threadId, count: messageCount };
    if (!threadId || prev.id !== threadId || messageCount <= prev.count) return;
    if (latest.current?.thread_id === threadId && latest.current.paused) return;
    const t = window.setTimeout(() => void refresh(), REFRESH_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [threadId, messageCount, refresh]);

  const setItem = useCallback(
    async (key: string, met: boolean | null) => {
      const id = current.current;
      const before = latest.current;
      if (!id || !before) return;
      // Optimistic: flip it now, confirm with the server's copy.
      const stages = before.stages.map((s) => {
        const items = s.items.map((it) =>
          it.key === key && met !== null ? { ...it, met, source: 'rep' as const } : it,
        );
        return { ...s, items, met: items.length > 0 && items.every((it) => it.met) };
      });
      accept(id, { ...before, stages, pitch_ready: stages.every((s) => s.met) });
      try {
        accept(id, await apiClient.setInstagramCopilotItem(id, key, met));
      } catch (e) {
        if (current.current === id) {
          accept(id, before);
          setError(apiError(e, 'Could not save that.'));
        }
      }
    },
    [accept],
  );

  return { data, loading, refreshing, error, refresh, setItem };
}

// ---------------------------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------------------------

function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-2" aria-hidden>
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className="h-3 animate-pulse rounded bg-gray-500/10" style={{ width: `${92 - (i % 4) * 14}%` }} />
      ))}
    </div>
  );
}

function PitchMeter({ stages, ready, pitched }: { stages: CopilotStage[]; ready: boolean; pitched: boolean }) {
  const met = stages.filter((s) => s.met).length;
  return (
    <div className={`rounded-lg px-3 py-2 ${ready ? 'bg-emerald-500/10 ring-1 ring-emerald-500/40' : 'bg-gray-500/5'}`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`text-xs font-semibold ${ready ? 'text-emerald-700 dark:text-emerald-300' : 'text-gray-700 dark:text-gray-200'}`}>
          {pitched ? 'Pitched' : ready ? 'Ready to pitch' : 'Not ready to pitch'}
        </span>
        <span className="text-[11px] text-gray-500">{met}/4 stages</span>
      </div>
      <div className="mt-1.5 grid grid-cols-4 gap-1" aria-hidden>
        {STAGE_KEYS.map((k) => {
          const s = stages.find((x) => x.key === k);
          return <span key={k} className={`h-1.5 rounded-full ${s?.met ? 'bg-emerald-500' : 'bg-gray-500/15'}`} />;
        })}
      </div>
    </div>
  );
}

function Checklist({ stages, onSet }: { stages: CopilotStage[]; onSet: (key: string, met: boolean | null) => void }) {
  return (
    <ol className="space-y-3">
      {stages.map((s) => (
        <li key={s.key}>
          <div className="flex items-center gap-1.5">
            <span
              aria-hidden
              className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
                s.met ? 'bg-emerald-500 text-white' : 'bg-gray-500/15 text-gray-500'
              }`}
            >
              {s.met ? '✓' : STAGE_KEYS.indexOf(s.key) + 1}
            </span>
            <span className="text-xs font-semibold text-gray-900 dark:text-gray-100">{s.label}</span>
            <span className="truncate text-[11px] text-gray-500">· {STAGE_HINT[s.key]}</span>
          </div>
          <ul className="mt-1 space-y-1 pl-5">
            {s.items.map((it) => (
              <li key={it.key} className="flex items-start gap-2">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={it.met}
                  aria-label={`${it.met ? 'Untick' : 'Tick'}: ${it.text}`}
                  title={it.met ? 'Mark as not met' : 'Mark as met'}
                  onClick={() => onSet(it.key, !it.met)}
                  className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border text-[9px] ${
                    it.met
                      ? 'border-emerald-500 bg-emerald-500 text-white'
                      : 'border-gray-400 bg-white hover:border-primary-500 dark:border-white/30 dark:bg-transparent'
                  }`}
                >
                  {it.met ? '✓' : ''}
                </button>
                <div className="min-w-0 flex-1">
                  <p className={`text-xs leading-snug ${it.met ? 'text-gray-800 dark:text-gray-100' : 'text-gray-600 dark:text-gray-300'}`}>
                    {it.text}
                    {it.source === 'rep' ? (
                      <button
                        type="button"
                        onClick={() => onSet(it.key, null)}
                        title="Marked by hand. Click to go back to the AI's read."
                        className="ml-1 rounded bg-primary-500/10 px-1 text-[10px] font-medium text-primary-700 hover:bg-primary-500/20 dark:text-primary-300"
                      >
                        you
                      </button>
                    ) : null}
                  </p>
                  {!it.met && it.ask ? <p className="text-[11px] italic text-gray-500">Ask: {it.ask}</p> : null}
                </div>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

export function CopilotPanel({
  state,
  onOpenPlaybook,
  onCollapse,
}: {
  state: ThreadCopilotState;
  onOpenPlaybook: () => void;
  onCollapse?: () => void;
}) {
  const { data, loading, refreshing, error } = state;
  const reading = refreshing && !data?.has_analysis;
  return (
    <aside aria-label="Conversation copilot" className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-gray-200/60 px-4 py-3 dark:border-white/5">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">Copilot</p>
          <p className="text-[11px] text-gray-500" aria-live="polite">
            {refreshing ? 'Reading new messages…' : data?.analyzed_at ? `Updated ${ago(data.analyzed_at)}` : ' '}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void state.refresh(true)}
            disabled={refreshing || !data || !!data.paused}
            title="Read the conversation again"
            aria-label="Refresh copilot"
            className="rounded-md px-2 py-1 text-xs text-gray-500 hover:bg-gray-500/10 disabled:opacity-40"
          >
            <span aria-hidden className={refreshing ? 'inline-block animate-spin' : ''}>↻</span>
          </button>
          <button
            type="button"
            onClick={onOpenPlaybook}
            title="Stage criteria, voice and offer the copilot follows"
            className="rounded-md px-2 py-1 text-xs font-medium text-primary-600 hover:bg-primary-500/10 dark:text-primary-300"
          >
            Playbook
          </button>
          {onCollapse ? (
            <button
              type="button"
              onClick={onCollapse}
              aria-label="Hide copilot"
              title="Hide copilot"
              className="rounded-md px-2 py-1 text-xs text-gray-500 hover:bg-gray-500/10"
            >
              ⟩
            </button>
          ) : null}
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {error ? <p className="rounded-md bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">{error}</p> : null}
        {data?.paused ? (
          <p className="rounded-md bg-gray-500/10 px-2 py-1.5 text-[11px] text-gray-600 dark:text-gray-300">
            {data.paused === 'disconnected'
              ? 'Copilot is off: Instagram is disconnected. An admin can reconnect it under Settings > Integrations.'
              : data.paused === 'closed'
                ? 'Copilot is off: this lead is closed. Move it out of Closed to turn it back on.'
                : 'Copilot is off: not a lead. Turn Lead on to get summaries and replies.'}
          </p>
        ) : null}
        {loading || reading ? (
          <>
            <Skeleton lines={4} />
            <Skeleton lines={6} />
          </>
        ) : data && data.has_analysis ? (
          <>
            <section aria-label="Summary">
              <ul className="space-y-1">
                {data.summary.map((line, i) => (
                  <li key={i} className="flex gap-1.5 text-xs leading-snug text-gray-800 dark:text-gray-100">
                    <span aria-hidden className="text-gray-400">•</span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </section>
            <PitchMeter stages={data.stages} ready={data.pitch_ready} pitched={data.pitched} />
            <section aria-label="Awareness checklist">
              <Checklist stages={data.stages} onSet={(k, m) => void state.setItem(k, m)} />
            </section>
            {data.learning_voice ? (
              <p className="text-[11px] text-gray-500">
                Still learning your voice ({data.voice_samples} sent DMs read). Replies sharpen after 20.
              </p>
            ) : null}
          </>
        ) : data && !data.paused ? (
          <p className="text-xs text-gray-500">Nothing to read yet. The copilot starts once there are messages.</p>
        ) : null}
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------------------------------------
// Suggestions
// ---------------------------------------------------------------------------------------------

export function SuggestionChips({
  threadId,
  suggestions,
  loading,
  onPick,
}: {
  threadId: string;
  suggestions: CopilotSuggestion[];
  loading: boolean;
  onPick: (text: string) => void;
}) {
  const [variants, setVariants] = useState<CopilotSuggestion[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setVariants(null);
    setError(null);
  }, [threadId, suggestions]);

  const more = async (s: CopilotSuggestion) => {
    setBusy(s.id);
    setError(null);
    try {
      const r = await apiClient.getInstagramCopilotVariants(threadId, s.text, s.intent);
      if (r.suggestions.length) setVariants(r.suggestions);
      else setError('No other versions this time.');
    } catch (e) {
      setError(apiError(e, 'Could not get other versions.'));
    } finally {
      setBusy(null);
    }
  };

  const list = variants ?? suggestions;
  if (!list.length && !loading) return null;
  return (
    <div className="space-y-1" aria-label="Suggested replies">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[11px] font-medium text-gray-500">
          {variants ? 'Other versions' : 'Suggested replies'}
          <span className="ml-1 font-normal text-gray-400">· click to edit, nothing sends until you press Send</span>
        </span>
        {variants ? (
          <button type="button" onClick={() => setVariants(null)} className="shrink-0 text-[11px] text-primary-600 hover:underline dark:text-primary-300">
            Back
          </button>
        ) : null}
      </div>
      {loading && !list.length ? (
        <div className="flex gap-2" aria-hidden>
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-12 flex-1 animate-pulse rounded-lg bg-gray-500/10" />
          ))}
        </div>
      ) : (
        <div className={`grid gap-2 ${CHIP_COLS[Math.min(3, list.length)] ?? 'sm:grid-cols-3'}`}>
          {list.map((s, i) => (
            <div
              key={s.id}
              className={`group relative rounded-lg border border-primary-300/50 bg-primary-500/[0.04] transition-colors hover:border-primary-500 hover:bg-primary-500/10 dark:border-primary-400/20 ${
                loading ? 'opacity-60' : ''
              }`}
            >
              <button
                type="button"
                onClick={() => onPick(s.text)}
                title={`${s.text}\n\nAlt+${i + 1}`}
                className="block w-full px-2.5 py-1.5 text-left"
              >
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-primary-600 dark:text-primary-300">
                  {INTENT_LABEL[s.intent] ?? 'Reply'}
                </span>
                <span className="line-clamp-2 text-xs text-gray-800 dark:text-gray-100">{s.text}</span>
              </button>
              {!variants ? (
                <button
                  type="button"
                  onClick={() => void more(s)}
                  disabled={busy !== null}
                  className="absolute right-1.5 top-1 rounded px-1 text-[10px] text-primary-600 opacity-0 hover:bg-primary-500/10 focus:opacity-100 group-hover:opacity-100 disabled:opacity-50 dark:text-primary-300"
                >
                  {busy === s.id ? '…' : 'More like this'}
                </button>
              ) : null}
            </div>
          ))}
        </div>
      )}
      {error ? <p className="text-[11px] text-red-600 dark:text-red-400">{error}</p> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Playbook drawer
// ---------------------------------------------------------------------------------------------

const toLines = (v: unknown): string => (Array.isArray(v) ? v.join('\n') : '');
const fromLines = (s: string, max: number): string[] =>
  s
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, max);

export interface PlaybookForm {
  criteria: Record<CopilotStageKey, string>;
  invite: string;
  description: string;
  doLines: string;
  avoidLines: string;
  offerName: string;
  offerLine: string;
  callName: string;
  objections: DmPlaybookObjection[];
}

export function formFrom(pb: DmPlaybook): PlaybookForm {
  return {
    criteria: {
      unaware: toLines(pb.stage_criteria?.unaware),
      problem: toLines(pb.stage_criteria?.problem),
      solution: toLines(pb.stage_criteria?.solution),
      product: toLines(pb.stage_criteria?.product),
    },
    invite: toLines(pb.process?.call_invite_rules),
    description: pb.voice?.description ?? '',
    doLines: toLines(pb.voice?.do),
    avoidLines: toLines(pb.voice?.avoid),
    offerName: pb.offer?.name ?? '',
    offerLine: pb.offer?.one_liner ?? '',
    callName: pb.offer?.call_name ?? '',
    objections: (pb.objection_plays ?? []).map((o) => ({ ...o })),
  };
}

type Overrides = Record<string, Record<string, unknown> | DmPlaybookObjection[]>;

/** Only fields the coach changed (or had already changed) become overrides, so the rest keep
 * following the playbook as it is rebuilt from new calls and DMs. */
export function overridesFrom(form: PlaybookForm, start: PlaybookForm, prev: Record<string, unknown>): Overrides {
  const out: Overrides = {};
  const had = (section: string, field?: string) => {
    const s = prev[section];
    if (field === undefined) return s !== undefined;
    return !!s && typeof s === 'object' && field in (s as Record<string, unknown>);
  };
  const put = (section: string, field: string, value: unknown, changed: boolean) => {
    if (!changed && !had(section, field)) return;
    const sec = (out[section] as Record<string, unknown>) ?? {};
    sec[field] = value;
    out[section] = sec;
  };
  STAGE_KEYS.forEach((k) => put('stage_criteria', k, fromLines(form.criteria[k], 3), form.criteria[k] !== start.criteria[k]));
  put('process', 'call_invite_rules', fromLines(form.invite, 4), form.invite !== start.invite);
  put('voice', 'description', form.description.trim(), form.description !== start.description);
  put('voice', 'do', fromLines(form.doLines, 6), form.doLines !== start.doLines);
  put('voice', 'avoid', fromLines(form.avoidLines, 5), form.avoidLines !== start.avoidLines);
  put('offer', 'name', form.offerName.trim(), form.offerName !== start.offerName);
  put('offer', 'one_liner', form.offerLine.trim(), form.offerLine !== start.offerLine);
  put('offer', 'call_name', form.callName.trim(), form.callName !== start.callName);
  if (JSON.stringify(form.objections) !== JSON.stringify(start.objections) || had('objection_plays')) {
    out.objection_plays = form.objections
      .filter((o) => o.objection.trim())
      .slice(0, 6)
      .map((o) => ({ objection: o.objection.trim(), response: o.response.trim() }));
  }
  return out;
}

const fieldClass =
  'w-full rounded-md border border-gray-300/70 bg-white px-2 py-1.5 text-xs text-gray-900 focus:border-primary-500 focus:outline-none disabled:bg-gray-50 disabled:text-gray-500 dark:border-white/15 dark:bg-white/5 dark:text-gray-100 dark:disabled:bg-white/[0.02]';

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-[11px] font-semibold text-gray-700 dark:text-gray-200">
        {label}
        {hint ? <span className="ml-1 font-normal text-gray-500">{hint}</span> : null}
      </span>
      {children}
    </label>
  );
}

export function PlaybookDrawer({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved?: () => void }) {
  const [res, setRes] = useState<DmPlaybookResponse | null>(null);
  const [form, setForm] = useState<PlaybookForm | null>(null);
  const [start, setStart] = useState<PlaybookForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setNote(null);
    setError(null);
    apiClient
      .getDmPlaybook()
      .then((r) => {
        setRes(r);
        const f = formFrom(r.playbook);
        setForm(f);
        setStart(f);
      })
      .catch((e) => setError(apiError(e, 'Could not load the playbook.')));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const editable = !!res?.can_edit;
  const set = (patch: Partial<PlaybookForm>) => setForm((f) => (f ? { ...f, ...patch } : f));

  const save = async () => {
    if (!form || !start || !res) return;
    setSaving(true);
    setError(null);
    try {
      const r = await apiClient.updateDmPlaybook(overridesFrom(form, start, res.overrides));
      setRes(r);
      const f = formFrom(r.playbook);
      setForm(f);
      setStart(f);
      setNote('Saved. The next read of a conversation uses it.');
      onSaved?.();
    } catch (e) {
      setError(apiError(e, 'Could not save the playbook.'));
    } finally {
      setSaving(false);
    }
  };

  const rebuild = async () => {
    setError(null);
    try {
      await apiClient.rebuildDmPlaybook();
      setNote('Rebuilding from your latest SOP, calls and sent DMs. Takes about a minute; your edits are kept.');
    } catch (e) {
      setError(apiError(e, 'Could not start a rebuild.'));
    }
  };

  const dirty = !!form && !!start && JSON.stringify(form) !== JSON.stringify(start);
  return (
    <div className="fixed inset-0 z-[70] flex justify-end" role="dialog" aria-modal="true" aria-label="Copilot playbook">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="relative flex h-full w-full max-w-lg flex-col bg-white shadow-xl dark:bg-gray-900">
        <div className="flex items-start justify-between gap-2 border-b border-gray-200/60 px-5 py-4 dark:border-white/5">
          <div>
            <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">Copilot playbook</p>
            <p className="text-[11px] text-gray-500">
              Built from your setting SOP, call recordings, Intelligence and sent DMs
              {res?.built_at ? ` · ${ago(res.built_at)}` : res && !res.built ? ' · builds on first use' : ''}.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close playbook" className="rounded px-2 text-gray-500 hover:bg-gray-500/10">
            ×
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {error ? <p className="text-xs text-red-600 dark:text-red-400">{error}</p> : null}
          {!form ? (
            <Skeleton lines={8} />
          ) : (
            <>
              {!editable ? (
                <p className="rounded-md bg-gray-500/5 px-2 py-1.5 text-[11px] text-gray-600 dark:text-gray-300">
                  Only an owner or admin can edit the playbook.
                </p>
              ) : null}
              <section className="space-y-2">
                <p className="text-xs font-semibold text-gray-900 dark:text-gray-100">Offer</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Field label="Offer name">
                    <input className={fieldClass} disabled={!editable} maxLength={80} value={form.offerName} onChange={(e) => set({ offerName: e.target.value })} />
                  </Field>
                  <Field label="What you call the call">
                    <input
                      className={fieldClass}
                      disabled={!editable}
                      maxLength={60}
                      value={form.callName}
                      onChange={(e) => set({ callName: e.target.value })}
                      placeholder="e.g. game plan call"
                    />
                  </Field>
                </div>
                <Field label="One-line pitch">
                  <input className={fieldClass} disabled={!editable} maxLength={160} value={form.offerLine} onChange={(e) => set({ offerLine: e.target.value })} />
                </Field>
              </section>
              <section className="space-y-2">
                <p className="text-xs font-semibold text-gray-900 dark:text-gray-100">
                  Stage checklist <span className="font-normal text-gray-500">· up to 3 lines each, one per line</span>
                </p>
                {STAGE_KEYS.map((k) => (
                  <Field key={k} label={STAGE_NAME[k]} hint={STAGE_HINT[k]}>
                    <textarea
                      className={fieldClass}
                      rows={3}
                      disabled={!editable}
                      value={form.criteria[k]}
                      onChange={(e) => set({ criteria: { ...form.criteria, [k]: e.target.value } })}
                    />
                  </Field>
                ))}
                <Field label="When to invite to a call" hint="one rule per line">
                  <textarea className={fieldClass} rows={3} disabled={!editable} value={form.invite} onChange={(e) => set({ invite: e.target.value })} />
                </Field>
              </section>
              <section className="space-y-2">
                <p className="text-xs font-semibold text-gray-900 dark:text-gray-100">Voice</p>
                <Field label="How you write DMs">
                  <input className={fieldClass} disabled={!editable} maxLength={160} value={form.description} onChange={(e) => set({ description: e.target.value })} />
                </Field>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Field label="Always" hint="one per line">
                    <textarea className={fieldClass} rows={4} disabled={!editable} value={form.doLines} onChange={(e) => set({ doLines: e.target.value })} />
                  </Field>
                  <Field label="Never" hint="one per line">
                    <textarea className={fieldClass} rows={4} disabled={!editable} value={form.avoidLines} onChange={(e) => set({ avoidLines: e.target.value })} />
                  </Field>
                </div>
                {res?.playbook.voice?.examples?.length ? (
                  <div>
                    <p className="text-[11px] font-semibold text-gray-700 dark:text-gray-200">
                      Learned from your sent DMs <span className="font-normal text-gray-500">({res.voice_samples} read)</span>
                    </p>
                    <ul className="mt-1 space-y-1">
                      {res.playbook.voice.examples.map((ex, i) => (
                        <li key={i} className="rounded bg-primary-500/[0.06] px-2 py-1 text-[11px] text-gray-700 dark:text-gray-200">
                          {ex}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </section>
              <section className="space-y-2">
                <p className="text-xs font-semibold text-gray-900 dark:text-gray-100">Objections</p>
                {form.objections.map((o, i) => (
                  <div key={i} className="grid grid-cols-[1fr_1.4fr_auto] gap-2">
                    <input
                      className={fieldClass}
                      disabled={!editable}
                      maxLength={120}
                      placeholder="Objection"
                      aria-label={`Objection ${i + 1}`}
                      value={o.objection}
                      onChange={(e) => set({ objections: form.objections.map((x, j) => (j === i ? { ...x, objection: e.target.value } : x)) })}
                    />
                    <input
                      className={fieldClass}
                      disabled={!editable}
                      maxLength={160}
                      placeholder="How you answer"
                      aria-label={`Answer to objection ${i + 1}`}
                      value={o.response}
                      onChange={(e) => set({ objections: form.objections.map((x, j) => (j === i ? { ...x, response: e.target.value } : x)) })}
                    />
                    {editable ? (
                      <button
                        type="button"
                        aria-label={`Remove objection ${i + 1}`}
                        onClick={() => set({ objections: form.objections.filter((_, j) => j !== i) })}
                        className="px-1 text-gray-400 hover:text-gray-700 dark:hover:text-white"
                      >
                        ×
                      </button>
                    ) : (
                      <span />
                    )}
                  </div>
                ))}
                {editable && form.objections.length < 6 ? (
                  <button
                    type="button"
                    onClick={() => set({ objections: [...form.objections, { objection: '', response: '' }] })}
                    className="text-[11px] font-medium text-primary-600 hover:underline dark:text-primary-300"
                  >
                    + Add objection
                  </button>
                ) : null}
              </section>
            </>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-gray-200/60 px-5 py-3 dark:border-white/5">
          <div className="min-w-0 text-[11px] text-gray-500" aria-live="polite">
            {note}
          </div>
          {editable ? (
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={() => void rebuild()}
                title="Re-read your SOP, calls, Intelligence and sent DMs"
                className="rounded-md px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-500/10 dark:text-gray-300"
              >
                Rebuild
              </button>
              <button
                type="button"
                onClick={() => void save()}
                disabled={saving || !dirty}
                className="rounded-md bg-primary-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
