'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { apiClient } from '@/lib/api';
import { getPipelineStageTitle, normalizeLifecycleColumn } from '@/lib/pipelineColumns';
import type { InboxThread, LinkCandidate } from '@/types/instagramInbox';

const SEARCH_DELAY_MS = 300;

const MATCH_LABEL: Record<NonNullable<LinkCandidate['match']>, string> = {
  instagram: 'Same Instagram handle',
  email: 'Email matches handle',
  name: 'Name matches handle',
};

export function linkError(e: unknown, fallback: string): string {
  const detail = (e as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  return typeof detail === 'string' ? detail : fallback;
}

/** The two ways to move a conversation that already sits on another card. */
export function MoveChoice({
  from,
  to,
  busy,
  onMerge,
  onMove,
  onCancel,
}: {
  from: string;
  to: string;
  busy: boolean;
  onMerge: () => void;
  onMove: () => void;
  onCancel: () => void;
}) {
  // The button that led here is gone, so move focus to the question and have it read out.
  const promptRef = useRef<HTMLParagraphElement | null>(null);
  useEffect(() => promptRef.current?.focus(), []);
  return (
    <div role="group" aria-label="Combine or move" className="space-y-2 p-2 text-xs text-gray-700 dark:text-gray-200">
      <p ref={promptRef} tabIndex={-1} className="focus:outline-none">
        This conversation is on another Pipeline card, <strong>{from}</strong>. Is that the same person as <strong>{to}</strong>?
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={onMerge}
        className="block w-full rounded-md bg-primary-600 px-2 py-1.5 text-left font-semibold text-white hover:bg-primary-700 disabled:opacity-60"
      >
        Same person: combine the cards
        <span className="block font-normal text-primary-100">
          Notes, payments and calls move to {to}, which takes the further pipeline stage of the two. The {from} card is deleted. This cannot
          be undone.
        </span>
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={onMove}
        className="block w-full rounded-md border border-gray-300/70 px-2 py-1.5 text-left font-semibold hover:bg-gray-500/10 disabled:opacity-60 dark:border-white/15"
      >
        Only move this conversation
        <span className="block font-normal text-gray-500 dark:text-gray-400">Both cards stay on the Pipeline.</span>
      </button>
      <button type="button" disabled={busy} onClick={onCancel} className="px-1 text-gray-500 hover:underline">
        Cancel
      </button>
    </div>
  );
}

/** Which pipeline card this conversation is on, with a picker to link, change or unlink it. */
export default function ThreadClientLink({
  thread,
  onChange,
}: {
  thread: InboxThread;
  onChange: (patch: Partial<InboxThread>) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<LinkCandidate[] | null>(null);
  const [picked, setPicked] = useState<LinkCandidate | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const chipRef = useRef<HTMLButtonElement | null>(null);
  const { id: threadId, client_id: clientId } = thread;
  const linkedName = thread.client_name || 'Pipeline card';

  useEffect(() => {
    setOpen(false);
  }, [threadId]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setPicked(null);
    setError(null);
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      chipRef.current?.focus();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Suggestions on open, then a search as the user types.
  useEffect(() => {
    if (!open) return;
    let live = true;
    const q = query.trim();
    setResults(null);
    const id = window.setTimeout(
      () => {
        apiClient
          .getInstagramLinkCandidates(threadId, q)
          .then((rows) => {
            if (!live) return;
            setResults(rows);
            setError(null);
          })
          .catch((e) => {
            if (!live) return;
            setResults([]);
            setError(linkError(e, 'Could not search the Pipeline.'));
          });
      },
      q ? SEARCH_DELAY_MS : 0,
    );
    return () => {
      live = false;
      window.clearTimeout(id);
    };
  }, [open, query, threadId, clientId]);

  const apply = async (target: LinkCandidate | null, merge = false) => {
    setBusy(true);
    setError(null);
    try {
      const r = await apiClient.setInstagramThreadClient(threadId, target?.id ?? null, {
        mergeCard: merge ? clientId : null,
        refresh: [target?.id, clientId],
      });
      onChange({
        client_id: r.thread.client_id,
        client_name: r.thread.client_name,
        stage: r.thread.stage,
        is_lead: r.thread.is_lead,
      });
      setOpen(false);
      chipRef.current?.focus();
    } catch (e) {
      // The conversation may have moved: do not leave an outdated choice on screen.
      setPicked(null);
      setError(linkError(e, target ? 'Could not link this conversation.' : 'Could not unlink this conversation.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={boxRef} className="relative">
      <button
        ref={chipRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={clientId ? `On the Pipeline as ${linkedName}` : 'Link this conversation to a lead or client on the Pipeline'}
        className={`inline-flex max-w-[14rem] items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium transition-colors ${
          clientId
            ? 'bg-gray-500/5 text-gray-700 hover:bg-gray-500/10 dark:text-gray-200'
            : 'border border-dashed border-gray-300 text-gray-500 hover:border-primary-400 hover:text-primary-700 dark:border-white/20 dark:text-gray-400'
        }`}
      >
        <span className="truncate">{clientId ? linkedName : 'Link to lead or client'}</span>
        <span aria-hidden className="text-[9px] text-gray-400">▾</span>
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label="Link to a lead or client"
          className="absolute left-0 top-full z-30 mt-1 w-72 max-w-[80vw] rounded-lg border border-gray-200 bg-white p-1 shadow-xl dark:border-white/10 dark:bg-gray-900"
        >
          {picked ? (
            <MoveChoice
              from={linkedName}
              to={picked.name}
              busy={busy}
              onMerge={() => void apply(picked, true)}
              onMove={() => void apply(picked)}
              onCancel={() => setPicked(null)}
            />
          ) : (
            <>
              {clientId ? (
                <div className="mb-1 flex items-center gap-3 border-b border-gray-200/60 px-2 py-1.5 text-xs dark:border-white/10">
                  <button
                    type="button"
                    className="font-semibold text-primary-700 hover:underline dark:text-primary-300"
                    onClick={() => void router.push(`/?tab=pipeline&client=${encodeURIComponent(clientId)}`)}
                  >
                    Open card
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className="text-gray-500 hover:underline disabled:opacity-60"
                    title="Takes this conversation off the card. The card stays on the Pipeline."
                    onClick={() => void apply(null)}
                  >
                    Unlink
                  </button>
                </div>
              ) : null}
              <input
                type="search"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={clientId ? 'Move to someone else: name, email, handle' : 'Search name, email or handle'}
                aria-label="Search leads and clients"
                maxLength={100}
                className="w-full rounded-md border border-gray-300/70 bg-white px-2 py-1.5 text-xs text-gray-900 focus:border-primary-500 focus:outline-none dark:border-white/15 dark:bg-white/5 dark:text-gray-100"
              />
              <div className="mt-1 max-h-64 overflow-y-auto">
                {results === null ? <p role="status" className="px-2 py-1.5 text-xs text-gray-500">Searching…</p> : null}
                {results?.length === 0 && !error ? (
                  <p role="status" className="px-2 py-1.5 text-xs text-gray-500">
                    {query.trim() ? 'Nobody on the Pipeline matches.' : 'No likely match. Search for them above.'}
                  </p>
                ) : null}
                {results?.map((c) => {
                  const stage = normalizeLifecycleColumn(c.lifecycle_state);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={busy}
                      onClick={() => (clientId ? setPicked(c) : void apply(c))}
                      className="block w-full rounded-md px-2 py-1.5 text-left text-xs hover:bg-gray-500/10 disabled:opacity-50"
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-gray-900 dark:text-gray-100">{c.name}</span>
                        <span className="shrink-0 text-[10px] text-gray-500">{stage ? getPipelineStageTitle(stage) : ''}</span>
                      </span>
                      <span className="block truncate text-[11px] text-gray-500">
                        {[c.match ? MATCH_LABEL[c.match] : null, c.email !== c.name ? c.email : null].filter(Boolean).join(' · ')}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {error ? <p role="alert" className="px-2 py-1 text-[11px] text-red-600 dark:text-red-400">{error}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
