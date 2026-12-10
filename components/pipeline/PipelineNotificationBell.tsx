import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { apiClient, type NotificationCategory, type PipelineNotification } from '@/lib/api';
import { getPipelineStageTitle } from '@/lib/pipelineColumns';
import { setPipelineGridIntent } from '@/lib/pipelineStore';

const POLL_MS = 60_000;

const KIND_LABEL: Record<string, string> = {
  went_cold: 'Went cold',
  no_show_reengaged: 'No-show · rebook',
  entered_offboarding: 'Offboarding',
};

const CATEGORY_LABEL: Record<NotificationCategory, string> = {
  pipeline: 'Pipeline',
  ads: 'Ads',
  funnel: 'Funnel lead',
  payment: 'Payment',
  onboarding: 'Onboarding',
  security: 'Security',
};

const FILTERS: { id: NotificationCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'pipeline', label: 'Pipeline' },
  { id: 'ads', label: 'Ads' },
  { id: 'funnel', label: 'Funnels' },
  { id: 'payment', label: 'Payments' },
  { id: 'onboarding', label: 'Onboarding' },
];

function rowLabel(n: PipelineNotification): string {
  const cat = n.category ?? 'pipeline';
  if (cat === 'pipeline') return KIND_LABEL[n.kind] ?? n.kind;
  return CATEGORY_LABEL[cat] ?? cat;
}

function timeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(ms)) return '';
  const h = Math.floor(ms / 3_600_000);
  if (h < 1) return 'just now';
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

interface Props {
  /** Switch the dashboard to the Pipeline tab (the drawer opens from the stored intent). */
  onOpenPipeline: () => void;
}

/**
 * The internal notification inbox: pipeline follow-ups (went cold, no-show back
 * to engaged, entering offboarding) plus ads alerts, funnel leads, payments and
 * onboarding surveys. Shared org-wide: clearing an item clears it for the whole
 * team. Polls the unread count every 60 s while the tab is visible.
 */
export default function PipelineNotificationBell({ onOpenPipeline }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<NotificationCategory | 'all'>('all');
  const [count, setCount] = useState({ unread: 0, high_priority: 0 });
  const [items, setItems] = useState<PipelineNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const refreshCount = useCallback(async () => {
    try {
      setCount(await apiClient.getPipelineNotificationUnreadCount());
    } catch {
      /* keep last count; the bell is non-critical */
    }
  }, []);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await apiClient.getPipelineNotifications(false, filter === 'all' ? undefined : filter));
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void refreshCount();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshCount();
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [refreshCount]);

  useEffect(() => {
    if (!open) return;
    void loadItems();
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, loadItems]);

  const drop = (id: string) => {
    setItems((prev) => {
      const gone = prev.find((n) => n.id === id);
      if (gone) {
        setCount((c) => ({
          unread: Math.max(0, c.unread - 1),
          high_priority: Math.max(0, c.high_priority - (gone.priority === 'high' ? 1 : 0)),
        }));
      }
      return prev.filter((n) => n.id !== id);
    });
  };

  const markDone = async (n: PipelineNotification) => {
    drop(n.id);
    try {
      await apiClient.markPipelineNotificationRead(n.id);
    } catch {
      void refreshCount();
      void loadItems();
    }
  };

  const snooze = async (n: PipelineNotification) => {
    drop(n.id);
    try {
      await apiClient.snoozePipelineNotification(n.id, 24);
    } catch {
      void refreshCount();
      void loadItems();
    }
  };

  const openItem = (n: PipelineNotification) => {
    setOpen(false);
    if (n.client_id) {
      setPipelineGridIntent({ openClientId: n.client_id });
      onOpenPipeline();
    } else if (n.link_url) {
      void router.push(n.link_url);
    }
  };

  const clearAll = async () => {
    setItems([]);
    setCount({ unread: 0, high_priority: 0 });
    try {
      await apiClient.markAllPipelineNotificationsRead();
    } catch {
      void refreshCount();
    }
  };

  const badge = count.unread > 99 ? '99+' : String(count.unread);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative flex h-11 w-11 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600 shadow-lg hover:text-primary-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:text-primary-400"
        aria-label={`Notifications, ${count.unread} unread`}
        aria-expanded={open}
        title="Notifications"
      >
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2a2 2 0 01-.6 1.4L4 17h5m6 0a3 3 0 11-6 0"
          />
        </svg>
        {count.unread > 0 && (
          <span
            className={`absolute -right-1 -top-1 min-w-[1.15rem] rounded-full px-1 text-center text-[10px] font-semibold leading-[1.15rem] text-white ${
              count.high_priority > 0 ? 'bg-red-500' : 'bg-primary-500'
            }`}
          >
            {badge}
          </span>
        )}
      </button>

      {open && (
        <div
          className="absolute bottom-full right-0 z-[70] mb-2 w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl dark:border-gray-700 dark:bg-gray-900"
          role="dialog"
          aria-label="Notifications"
        >
          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3 dark:border-gray-800">
            <div>
              <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">Notifications</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {count.unread === 0
                  ? 'Nothing waiting'
                  : `${count.unread} waiting${count.high_priority ? ` · ${count.high_priority} high priority` : ''}`}
              </p>
            </div>
            {items.length > 0 && (
              <button
                type="button"
                onClick={clearAll}
                className="text-xs font-medium text-gray-500 hover:text-primary-600 dark:text-gray-400 dark:hover:text-primary-400"
              >
                Mark all done
              </button>
            )}
          </div>

          <div className="flex gap-1 overflow-x-auto border-b border-gray-100 px-3 py-2 dark:border-gray-800" role="tablist">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-medium ${
                  filter === f.id
                    ? 'bg-primary-500/15 text-primary-700 dark:text-primary-300'
                    : 'text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <ul className="max-h-[60vh] divide-y divide-gray-100 overflow-y-auto dark:divide-gray-800">
            {loading && items.length === 0 ? (
              <li className="px-4 py-6 text-center text-sm text-gray-500">Loading…</li>
            ) : items.length === 0 ? (
              <li className="px-4 py-8 text-center text-sm text-gray-500 dark:text-gray-400">
                {filter === 'all'
                  ? "You're caught up. Pipeline follow-ups, ads alerts, funnel leads, payments and onboarding surveys show up here."
                  : `Nothing in ${FILTERS.find((f) => f.id === filter)?.label ?? filter}.`}
              </li>
            ) : (
              items.map((n) => (
                <li key={n.id} className="px-4 py-3">
                  <button type="button" onClick={() => openItem(n)} className="block w-full text-left">
                    <div className="flex items-center gap-2">
                      {n.priority === 'high' && (
                        <span className="rounded border border-red-500/40 bg-red-500/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-red-700 dark:text-red-300">
                          High
                        </span>
                      )}
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                        {rowLabel(n)}
                      </span>
                      <span className="ml-auto text-[11px] text-gray-400">{timeAgo(n.created_at)}</span>
                    </div>
                    <p className="mt-1 text-sm font-medium text-gray-900 hover:text-primary-600 dark:text-gray-100 dark:hover:text-primary-400">
                      {n.title}
                    </p>
                    {n.body && <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{n.body}</p>}
                    {(n.category ?? 'pipeline') === 'pipeline' && n.client_stage ? (
                      <p className="mt-1 text-[11px] text-gray-400">
                        Now in {getPipelineStageTitle(n.client_stage)}
                        {n.lead_score != null ? ` · score ${n.lead_score}` : ''}
                      </p>
                    ) : null}
                  </button>
                  <div className="mt-2 flex gap-3">
                    <button
                      type="button"
                      onClick={() => markDone(n)}
                      className="text-xs font-medium text-primary-600 hover:underline dark:text-primary-400"
                    >
                      Mark done
                    </button>
                    <button
                      type="button"
                      onClick={() => snooze(n)}
                      className="text-xs text-gray-500 hover:underline dark:text-gray-400"
                    >
                      Snooze 1 day
                    </button>
                  </div>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
