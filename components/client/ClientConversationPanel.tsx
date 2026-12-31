'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from '@/lib/api';
import {
  EMPTY_TEAM,
  THREAD_POLL_MS,
  ThreadView,
  ago,
  isGone,
  loadInboxTags,
  loadInboxTeam,
  mergeNewest,
  previewText,
  type InboxTeam,
} from '@/components/sweep-setter/ConversationsInbox';
import type { ThreadCopilotState } from '@/components/sweep-setter/ConversationCopilot';
import { MoveChoice, linkError } from '@/components/sweep-setter/ThreadClientLink';
import type { Client } from '@/types/client';
import type { ClientThreads, InboxThread, InboxThreadDetail } from '@/types/instagramInbox';

/** The copilot stays in the Conversations inbox: reading a chat here runs no AI. */
const NO_COPILOT: ThreadCopilotState = {
  data: null,
  loading: false,
  refreshing: false,
  error: null,
  refresh: async () => undefined,
  setItem: async () => undefined,
};

const SEARCH_DELAY_MS = 300;

function handle(t: InboxThread): string {
  return t.participant_username ? `@${t.participant_username.replace(/^@/, '')}` : 'Instagram user';
}

/** One client's Instagram conversation, read and answered from their drawer. */
export default function ClientConversationPanel({
  client,
  onClose,
  changeClient,
}: {
  client: Client;
  onClose: () => void;
  /** Runs a request that changes the card on the server, with the drawer's own edits saved before it and its form refreshed after. */
  changeClient: (request?: () => Promise<unknown>) => Promise<void>;
}) {
  const clientId = client.id;
  const [threads, setThreads] = useState<ClientThreads | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<InboxThreadDetail | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [team, setTeam] = useState<InboxTeam>(EMPTY_TEAM);
  const [knownTags, setKnownTags] = useState<string[]>([]);
  const [setterLive, setSetterLive] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await apiClient.getInstagramThreadsForClient(clientId);
      setThreads(r);
      setSelected((cur) => (cur && r.linked.some((t) => t.id === cur) ? cur : (r.linked[0]?.id ?? null)));
      setError(null);
    } catch (e) {
      setError(linkError(e, 'Could not load their conversation.'));
    }
  }, [clientId]);

  useEffect(() => {
    void load();
  }, [load]);

  const hasThread = !!selected;
  useEffect(() => {
    if (!hasThread) return;
    void loadInboxTeam().then(setTeam);
    void loadInboxTags().then(setKnownTags);
    apiClient
      .getSweepSetterStatus()
      .then((s) => setSetterLive(s.status === 'live' || s.closeloop_connected))
      .catch(() => undefined);
  }, [hasThread]);

  const patch = useCallback((id: string, p: Partial<InboxThread>) => {
    setDetail((d) => (d && d.thread.id === id ? { ...d, thread: { ...d.thread, ...p } } : d));
  }, []);

  // Set when someone presses Mark unread here, so the poll does not read it again.
  const keptUnread = useRef(false);
  useEffect(() => {
    keptUnread.current = false;
    setDetail(null);
    setUnavailable(false);
    if (!selected) return;
    let live = true;
    const read = async (first: boolean) => {
      try {
        const d = await apiClient.getInstagramInboxThread(selected);
        if (!live) return;
        setDetail((prev) => (prev ? mergeNewest(prev, d) : d));
        setUnavailable(false);
        if (d.thread.unread && !keptUnread.current) {
          await apiClient.setInstagramThreadRead(selected, true);
          if (live) patch(selected, { unread: false });
        }
      } catch (e) {
        if (!live) return;
        if (first) setUnavailable(true);
        else if (isGone(e)) void load(); // deleted from the inbox while open here
      }
    };
    void read(true);
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void read(false);
    }, THREAD_POLL_MS);
    return () => {
      live = false;
      window.clearInterval(id);
    };
  }, [selected, patch, load]);

  const loadOlder = useCallback(async () => {
    const first = detail?.messages[0]?.id;
    if (!detail || !first || !detail.has_more) return;
    const id = detail.thread.id;
    try {
      const page = await apiClient.getInstagramInboxThread(id, { before: first });
      setDetail((prev) => {
        if (!prev || prev.thread.id !== id) return prev;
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

  const [unlinking, setUnlinking] = useState(false);
  const unlink = async () => {
    if (!selected) return;
    setUnlinking(true);
    setError(null);
    try {
      await changeClient(() => apiClient.setInstagramThreadClient(selected, null));
      await load();
    } catch (e) {
      setError(linkError(e, 'Could not unlink this conversation.'));
    } finally {
      setUnlinking(false);
    }
  };

  return (
    <section aria-label="Instagram conversation" className="flex h-full min-h-0 w-full flex-col bg-white dark:bg-gray-900">
      <div className="flex items-center gap-3 border-b border-gray-200 px-4 py-3 dark:border-white/10">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Conversation</h3>
        {threads && threads.linked.length > 1 ? (
          <select
            value={selected ?? ''}
            onChange={(e) => setSelected(e.target.value)}
            aria-label="Which conversation"
            className="min-w-0 flex-1 rounded-md border border-gray-300/70 bg-white px-2 py-1 text-xs text-gray-700 dark:border-white/15 dark:bg-gray-900 dark:text-gray-200"
          >
            {threads.linked.map((t) => (
              <option key={t.id} value={t.id}>
                {handle(t)}
              </option>
            ))}
          </select>
        ) : null}
        <div className="ml-auto flex items-center gap-3">
          {selected ? (
            <button
              type="button"
              disabled={unlinking}
              onClick={() => void unlink()}
              title="Takes this conversation off the card. Nothing is deleted."
              className="text-xs text-gray-500 hover:underline disabled:opacity-60"
            >
              {unlinking ? 'Unlinking…' : 'Unlink'}
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close conversation"
            className="rounded-lg p-1 text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/10"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>
      {error ? (
        <p role="alert" className="px-4 py-2 text-xs text-red-600 dark:text-red-400">
          {error}{' '}
          <button type="button" className="underline" onClick={() => void load()}>
            Reload
          </button>
        </p>
      ) : null}
      {threads?.more_linked ? (
        <p className="px-4 py-2 text-xs text-gray-500">Showing their {threads.linked.length} most recent conversations.</p>
      ) : null}
      <div className="min-h-0 flex-1 overflow-hidden">
        {!threads && !error ? <p className="p-4 text-sm text-gray-500">Loading conversation…</p> : null}
        {selected ? (
          <ThreadView
            detail={detail}
            loading={!detail && !unavailable}
            unavailable={unavailable}
            knownTags={knownTags}
            setterLive={setterLive}
            onThreadChange={(p) => {
              patch(selected, p);
              if ('stage' in p || 'assignee_user_id' in p) void changeClient();
            }}
            onSent={(m) => {
              // The open chat may have changed while the message was sending.
              setDetail((d) => (d && d.thread.id === selected ? { ...d, messages: [...d.messages, m] } : d));
              patch(selected, { last_direction: 'outbound', awaiting_reply: false, unread: false });
            }}
            onMarkUnread={() => {
              keptUnread.current = true;
              apiClient
                .setInstagramThreadRead(selected, false)
                .then(() => patch(selected, { unread: true }))
                .catch(() => undefined);
            }}
            copilot={NO_COPILOT}
            copilotOpen
            onOpenCopilot={() => undefined}
            onLoadOlder={loadOlder}
            team={team}
            inDrawer
          />
        ) : threads ? (
          <FindConversation
            client={client}
            threads={threads}
            changeClient={changeClient}
            reload={load}
          />
        ) : null}
      </div>
    </section>
  );
}

/** No conversation on the card yet: likely ones first, then a search of the inbox. */
function FindConversation({
  client,
  threads,
  changeClient,
  reload,
}: {
  client: Client;
  threads: ClientThreads;
  changeClient: (request?: () => Promise<unknown>) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<InboxThread[] | null>(null);
  const [picked, setPicked] = useState<InboxThread | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const q = query.trim();
  const clientName = [client.first_name, client.last_name].filter(Boolean).join(' ') || client.email || 'this card';

  useEffect(() => {
    setFound(null);
    if (!q) return;
    let live = true;
    const id = window.setTimeout(() => {
      // Chats marked as not leads live in their own list, and linking one makes it a lead again.
      Promise.all([
        apiClient.getInstagramInboxThreads({ q, limit: 10, offset: 0 }),
        apiClient.getInstagramInboxThreads({ q, filter: 'not_leads', limit: 5, offset: 0 }),
      ])
        .then(([leads, others]) => {
          if (!live) return;
          const seen = new Set(leads.items.map((t) => t.id));
          setFound([...leads.items, ...others.items.filter((t) => !seen.has(t.id))]);
          setError(null);
        })
        .catch((e) => {
          if (!live) return;
          setFound([]);
          setError(linkError(e, 'Could not search conversations.'));
        });
    }, SEARCH_DELAY_MS);
    return () => {
      live = false;
      window.clearTimeout(id);
    };
  }, [q]);

  const link = async (t: InboxThread, merge = false) => {
    setBusy(true);
    setError(null);
    try {
      // The drawer reads its own card back; the card the conversation leaves needs a refresh too.
      await changeClient(() =>
        apiClient.setInstagramThreadClient(t.id, client.id, {
          mergeCard: merge ? t.client_id : null,
          refresh: [t.client_id],
        }),
      );
    } catch (e) {
      setError(linkError(e, 'Could not link this conversation.'));
      // It may be on another card by now: drop the choice and read the list again.
      setPicked(null);
      setQuery('');
    }
    await reload();
    setBusy(false);
  };

  if (!threads.has_conversations) {
    return (
      <p className="p-4 text-sm text-gray-600 dark:text-gray-300">
        No Instagram conversations in this workspace yet. Once Instagram is connected under Integrations, new DMs show up here.
      </p>
    );
  }
  const list = q ? found : threads.suggestions;
  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-4">
      <p className="text-sm text-gray-600 dark:text-gray-300">
        No conversation is linked to {clientName}. Pick theirs and it opens here from now on.
      </p>
      {picked ? (
        <div className="rounded-lg border border-gray-200 dark:border-white/10">
          <MoveChoice
            from={picked.client_name || handle(picked)}
            to={clientName}
            busy={busy}
            onMerge={() => void link(picked, true)}
            onMove={() => void link(picked)}
            onCancel={() => setPicked(null)}
          />
        </div>
      ) : (
        <>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search handle or message"
            aria-label="Search conversations"
            maxLength={100}
            className="w-full rounded-lg border border-gray-300/70 bg-white px-3 py-1.5 text-xs text-gray-900 focus:border-primary-500 focus:outline-none dark:border-white/15 dark:bg-white/5 dark:text-gray-100"
          />
          {q && !found ? <p role="status" className="text-xs text-gray-500">Searching…</p> : null}
          {list && !list.length && !error ? (
            <p role="status" className="text-xs text-gray-500">{q ? 'No conversations match.' : 'No likely match. Search for their handle above.'}</p>
          ) : null}
          {list?.length ? (
            <div>
              {!q ? <p className="mb-1 text-xs font-medium text-gray-500">Likely theirs</p> : null}
              <ul className="divide-y divide-gray-200/60 rounded-lg border border-gray-200/60 dark:divide-white/5 dark:border-white/10">
                {list.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => (t.client_id ? setPicked(t) : void link(t))}
                      className="block w-full px-3 py-2 text-left hover:bg-gray-500/5 disabled:opacity-50"
                    >
                      <span className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-semibold text-gray-900 dark:text-gray-100">{handle(t)}</span>
                        <span className="shrink-0 text-gray-500">{ago(t.last_message_at)}</span>
                      </span>
                      <span className="block truncate text-xs text-gray-500">{previewText(t)}</span>
                      {t.client_id ? (
                        <span className="block truncate text-[11px] text-gray-500">On another card: {t.client_name}</span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}
      {error ? <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p> : null}
    </div>
  );
}
