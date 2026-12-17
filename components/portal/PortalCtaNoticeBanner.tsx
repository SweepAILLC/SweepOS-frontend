'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Cookies from 'js-cookie';
import type { PortalNotice } from '@/types/admin';
import { listPortalNotices, markPortalNoticeRead } from '@/lib/consultingNotices';

function noticeHasCta(n: PortalNotice): boolean {
  return Boolean(typeof n.cta_url === 'string' && n.cta_url.trim());
}

/**
 * Global top banner for unread portal notices that carry a CTA URL
 * (fulfillment VSL / automation). Backward-compatible when the API omits
 * `cta_url` / `cta_label` — those notices simply never surface here.
 */
export default function PortalCtaNoticeBanner() {
  const [notices, setNotices] = useState<PortalNotice[]>([]);
  const [dismissingId, setDismissingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!Cookies.get('access_token')) {
      setNotices([]);
      return;
    }
    try {
      const rows = await listPortalNotices();
      setNotices(Array.isArray(rows) ? rows : []);
    } catch {
      setNotices([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const active = useMemo(() => {
    return notices.find((n) => !n.read && noticeHasCta(n)) ?? null;
  }, [notices]);

  const dismiss = async (noticeId: string) => {
    if (dismissingId) return;
    setDismissingId(noticeId);
    try {
      await markPortalNoticeRead(noticeId);
      setNotices((prev) => prev.map((n) => (n.id === noticeId ? { ...n, read: true } : n)));
    } catch {
      // Keep the banner visible if dismiss fails so the user can retry.
    } finally {
      setDismissingId(null);
    }
  };

  if (!active) return null;

  const ctaUrl = String(active.cta_url || '').trim();
  const ctaLabel = active.cta_label?.trim() || 'Watch now';

  return (
    <div
      role="region"
      aria-label="Program notice"
      className="sticky top-[calc(var(--app-mobile-topbar-height,0px)+env(safe-area-inset-top,0px))] z-[50] border-b border-amber-300/50 dark:border-amber-500/30 bg-amber-50/95 dark:bg-amber-950/50 backdrop-blur-sm lg:top-0"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-start gap-3 px-3 py-2.5 sm:px-4 lg:px-5 sm:items-center">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-amber-950 dark:text-amber-50">{active.title}</p>
          {active.body?.trim() ? (
            <p className="mt-0.5 text-sm text-amber-900/80 dark:text-amber-100/80 line-clamp-2 whitespace-pre-wrap">
              {active.body}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {ctaUrl ? (
            <a
              href={ctaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-amber-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              {ctaLabel}
            </a>
          ) : null}
          <button
            type="button"
            disabled={dismissingId === active.id}
            onClick={() => void dismiss(active.id)}
            className="inline-flex items-center rounded-md border border-amber-400/50 bg-white/70 dark:bg-white/10 px-2.5 py-1.5 text-xs font-medium text-amber-900 dark:text-amber-100 hover:bg-amber-100 dark:hover:bg-white/20 disabled:opacity-60"
            aria-label="Dismiss notice"
          >
            {dismissingId === active.id ? '…' : 'Dismiss'}
          </button>
        </div>
      </div>
    </div>
  );
}
