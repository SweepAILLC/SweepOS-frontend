'use client';

import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api';
import { formatApiError } from '@/lib/apiError';

type Kind = 'visitor' | 'video' | 'steps';

/**
 * A copy-ready tracking snippet, fetched from the backend so the web app and an MCP agent
 * hand out exactly the same code. `revision` refetches it when the funnel's steps change.
 */
export default function TrackingSnippet({
  funnelId,
  kind,
  eventPrefix,
  revision = '',
}: {
  funnelId: string;
  kind: Kind;
  eventPrefix?: 'video' | 'vsl';
  revision?: string;
}) {
  const [snippet, setSnippet] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ message: string; retry: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setSnippet(null);
    setFailed(null);
    setCopied(false);
    apiClient
      .getFunnelTrackingSnippet(funnelId, kind, eventPrefix)
      .then((res) => {
        if (!cancelled) setSnippet(res.snippet);
      })
      .catch((err) => {
        // A 400 explains why there is no snippet; asking again gives the same answer.
        const refused = (err as { response?: { status?: number } })?.response?.status === 400;
        if (!cancelled) setFailed({ message: formatApiError(err, "Couldn't load the snippet."), retry: !refused });
      });
    return () => {
      cancelled = true;
    };
  }, [funnelId, kind, eventPrefix, revision, attempt]);

  const copy = async () => {
    if (!snippet) return;
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  if (failed) {
    return (
      <p className="text-sm text-red-600 dark:text-red-400">
        {failed.message}{' '}
        {failed.retry ? (
          <button type="button" className="underline" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        ) : null}
      </p>
    );
  }
  return (
    <div className="relative">
      <pre className="max-h-48 min-h-[6rem] overflow-auto rounded-md bg-gray-900 text-gray-100 p-3 pr-28 text-xs leading-relaxed">
        <code>{snippet ?? 'Loading…'}</code>
      </pre>
      <button
        type="button"
        onClick={() => void copy()}
        disabled={!snippet}
        className="absolute right-2 top-2 shrink-0 px-2.5 py-1 text-xs rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-50"
      >
        {copied ? 'Copied' : 'Copy snippet'}
      </button>
    </div>
  );
}
