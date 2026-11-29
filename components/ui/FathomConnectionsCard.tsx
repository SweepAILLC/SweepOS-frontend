'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiClient, type FathomConnection } from '@/lib/api';
import { formatApiError } from '@/lib/apiError';

interface Props {
  /** Org admin/owner: sees every closer's connection and can remove any. */
  canManage: boolean;
  onChange?: () => void;
}

const inputClass =
  'w-full rounded-lg border-2 border-zinc-300 bg-white px-3 py-2 text-sm font-mono text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100';
const muted = 'text-[11px] text-zinc-600 dark:text-zinc-400';

/**
 * Closer-owned Fathom accounts. Each closer pastes their own key; only calls that
 * match this org's team sales-call bookings are fed into the Call Library.
 */
export default function FathomConnectionsCard({ canManage, onChange }: Props) {
  const [rows, setRows] = useState<FathomConnection[]>([]);
  const [apiKey, setApiKey] = useState('');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await apiClient.listFathomConnections());
    } catch (e) {
      setError(formatApiError(e, 'Could not load Fathom accounts'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const mine = rows.find((r) => r.is_mine);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKey.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await apiClient.saveMyFathomConnection({ api_key: apiKey.trim(), label: label.trim() || undefined });
      setApiKey('');
      await load();
      onChange?.();
    } catch (err) {
      setError(formatApiError(err, 'Failed to connect Fathom'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      await apiClient.deleteFathomConnection(id);
      await load();
      onChange?.();
    } catch (err) {
      setError(formatApiError(err, 'Failed to remove connection'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 rounded-xl border-2 border-zinc-200 p-4 dark:border-zinc-800">
      <div>
        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          {canManage ? 'Closer Fathom accounts' : 'Your Fathom account'}
        </p>
        <p className={muted}>
          Paste your own Fathom API key (Fathom → Settings → API). Only calls that match this organization&apos;s
          team sales calls are added to the Call Library and counted in your rep performance.
        </p>
      </div>

      {rows.length > 0 && (
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm text-zinc-900 dark:text-zinc-100">
                  {r.label || r.user_email || 'Fathom account'}
                  {r.is_mine && <span className="ml-2 text-[10px] uppercase text-zinc-500">you</span>}
                </p>
                <p className={muted}>
                  {r.webhook_active ? 'Connected' : 'Key saved, webhook not active'} · {r.calls_ingested} call
                  {r.calls_ingested === 1 ? '' : 's'} fed in
                  {r.last_error ? ` · ${r.last_error}` : ''}
                </p>
              </div>
              {(r.is_mine || canManage) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void remove(r.id)}
                  className="shrink-0 text-xs font-semibold text-red-700 hover:underline disabled:opacity-50 dark:text-red-400"
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={save} className="space-y-2">
        <input
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={mine ? 'Paste a new key to replace yours' : 'Your Fathom API key'}
          className={inputClass}
          autoComplete="off"
        />
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Label (optional)"
          maxLength={120}
          className={inputClass.replace('font-mono', '')}
        />
        <button
          type="submit"
          disabled={busy || !apiKey.trim()}
          className="w-full rounded-lg border-2 border-zinc-800 bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:border-zinc-300 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {busy ? 'Saving…' : mine ? 'Replace my Fathom key' : 'Connect my Fathom'}
        </button>
      </form>
      {error && <p className="text-xs font-medium text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}
