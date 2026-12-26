'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  apiClient,
  ContentStudioBootstrap,
  ContentStudioBundle,
} from '@/lib/api';
import { DateRangeProvider } from '@/contexts/DateRangeContext';
import { useLoading } from '@/contexts/LoadingContext';
import { formatApiError } from '@/lib/apiError';
import { parseMarketingSub, type MarketingSub } from '@/lib/navSubs';
import AdsTab from '@/components/marketing/AdsTab';
import ContentEngineTab from '@/components/marketing/ContentEngineTab';
import PerformanceTab from '@/components/marketing/PerformanceTab';
import StoriesTab from '@/components/marketing/StoriesTab';

type SubTab = MarketingSub;

/** Longest Content Engine waits for an ideas bundle it did not ask to regenerate. */
const BUNDLE_WAIT_MAX_MS = 2 * 60 * 1000;

// Sub-views are chosen from the sidebar (Navbar's Marketing group); these labels title the page.
const SUB_TABS: { id: SubTab; label: string }[] = [
  { id: 'organic', label: 'Organic' },
  { id: 'ads', label: 'Ads' },
  { id: 'content_engine', label: 'Content Engine' },
];

type OrganicView = 'posts' | 'stories';

const ORGANIC_VIEWS: { id: OrganicView; label: string }[] = [
  { id: 'posts', label: 'Posts' },
  { id: 'stories', label: 'Stories' },
];

function parseOrganicView(raw: string | string[] | undefined): OrganicView {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === 'stories' ? 'stories' : 'posts';
}

/**
 * Last bootstrap this session. The panel remounts when moving between Marketing Intel tabs
 * and other tabs; showing the last result right away (and refreshing quietly) avoids a
 * full-screen loader and a 1-2s wait on every visit.
 */
let lastBootstrap: ContentStudioBootstrap | null = null;

export default function ContentStudioPanel() {
  const router = useRouter();
  const sub = parseMarketingSub(router.query.sub);
  const organicView = parseOrganicView(router.query.show);
  const setOrganicView = (view: OrganicView) => {
    const query = { ...router.query, show: view };
    if (view === 'posts') delete (query as Record<string, unknown>).show;
    void router.replace({ pathname: router.pathname, query }, undefined, { shallow: true });
  };
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { setLoading: setGlobalLoading } = useLoading();

  const [salesPlaybookSource, setSalesPlaybookSource] = useState<'fathom' | 'default'>('default');
  const [contentBundle, setContentBundle] = useState<ContentStudioBundle | null>(null);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [completed, setCompleted] = useState<Set<string>>(new Set());
  const [reanalyzeBusy, setReanalyzeBusy] = useState(false);
  const [conceptRegenPending, setConceptRegenPending] = useState(false);
  const [reanalyzeMessage, setReanalyzeMessage] = useState<string | null>(null);
  const bundlePollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  /** When the current waiting-for-a-bundle poll began (null = not polling). */
  const bundlePollStartRef = useRef<number | null>(null);
  /** The 2-minute wait ran out; no more polling until the user leaves or regenerates. */
  const bundleWaitExpiredRef = useRef(false);

  const applyBootstrap = useCallback((data: ContentStudioBootstrap) => {
    setSalesPlaybookSource(data.sales_playbook?.source === 'fathom' ? 'fathom' : 'default');
    setContentBundle(data.content_bundle);
    setBatchId(data.batch_id);
    setCompleted(new Set(data.completed_idea_ids || []));
  }, []);

  const loadBootstrap = useCallback(async () => {
    setError(null);
    try {
      const data: ContentStudioBootstrap = await apiClient.getContentStudioBootstrap();
      lastBootstrap = data;
      setSalesPlaybookSource(data.sales_playbook?.source === 'fathom' ? 'fathom' : 'default');
      setContentBundle(data.content_bundle);
      setBatchId(data.batch_id);
      setCompleted(new Set(data.completed_idea_ids || []));
      if (data.content_bundle && data.content_bundle.version >= 7) {
        setConceptRegenPending(false);
      }
      return data;
    } catch (e) {
      setError(formatApiError(e));
      return null;
    } finally {
      setLoading(false);
      setGlobalLoading(false);
    }
  }, [setGlobalLoading]);

  // Only Content Engine shows the bootstrap (ideas bundle + sales playbook). Ads and
  // Organic used to load it too, and keep polling it, for nothing — it is the heaviest
  // read in this panel.
  const showsBootstrap = sub === 'content_engine';

  useEffect(() => {
    if (!showsBootstrap) return;
    if (lastBootstrap) {
      // Render the last result now; refresh in the background without the global loader.
      applyBootstrap(lastBootstrap);
      setLoading(false);
    } else {
      setGlobalLoading(true);
    }
    void loadBootstrap();
  }, [showsBootstrap, applyBootstrap, loadBootstrap, setGlobalLoading]);

  // Poll while bundle regenerating or stale version — only on Content Engine, and only
  // while the browser tab is visible. Depends on the bundle's version, not the object:
  // every fetch parses a new object, which would otherwise restart the poll each time.
  const bundleVersion = contentBundle ? contentBundle.version : null;
  useEffect(() => {
    // Leaving Content Engine or starting a regenerate opens a fresh 2-minute wait.
    if (!showsBootstrap || conceptRegenPending) {
      bundleWaitExpiredRef.current = false;
      bundlePollStartRef.current = null;
    }
    const needsPoll =
      showsBootstrap &&
      !bundleWaitExpiredRef.current &&
      (conceptRegenPending || bundleVersion == null || bundleVersion < 7);
    if (!needsPoll) {
      if (bundlePollRef.current) {
        clearInterval(bundlePollRef.current);
        bundlePollRef.current = null;
      }
      bundlePollStartRef.current = null;
      return;
    }
    if (bundlePollRef.current) return;
    if (bundlePollStartRef.current == null) bundlePollStartRef.current = Date.now();
    bundlePollRef.current = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      // An org with no calls may never get a bundle. Without a regenerate the user
      // started, stop waiting after 2 minutes; reopening Content Engine checks again.
      if (
        !conceptRegenPending &&
        bundlePollStartRef.current != null &&
        Date.now() - bundlePollStartRef.current > BUNDLE_WAIT_MAX_MS
      ) {
        bundleWaitExpiredRef.current = true;
        if (bundlePollRef.current) clearInterval(bundlePollRef.current);
        bundlePollRef.current = null;
        // One last look, so a bundle that finished while the tab was hidden still shows.
        void loadBootstrap();
        return;
      }
      void loadBootstrap();
    }, conceptRegenPending ? 5000 : 6000);
    return () => {
      if (bundlePollRef.current) {
        clearInterval(bundlePollRef.current);
        bundlePollRef.current = null;
      }
    };
  }, [showsBootstrap, conceptRegenPending, bundleVersion, loadBootstrap]);

  const handleReanalyze = useCallback(async () => {
    setReanalyzeBusy(true);
    setReanalyzeMessage(null);
    setError(null);
    try {
      const res = await apiClient.postContentStudioReanalyze();
      setConceptRegenPending(Boolean(res.bundle_regenerating));
      setReanalyzeMessage(
        res.bundle_regenerating
          ? 'Regenerating TOF/MOF/BOF concepts from call evidence and Instagram top posts.'
          : 'Re-analyze complete.'
      );
      await loadBootstrap();
    } catch (e) {
      setError(formatApiError(e));
    } finally {
      setReanalyzeBusy(false);
    }
  }, [loadBootstrap]);

  const flushCompleted = useCallback(async (ids: string[]) => {
    try {
      await apiClient.patchContentStudioCompletions(ids);
    } catch {
      /* ignore autosave blips */
    }
  }, []);

  const toggleCompleted = (id: string) => {
    setCompleted((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      void flushCompleted(Array.from(next));
      return next;
    });
  };

  const headerBlurb = useMemo(() => {
    if (sub === 'ads') {
      return 'Fatigue, messaging ceiling, and scale signals from synced Meta Ads. Alerts recommend. Pause is the only write.';
    }
    if (sub === 'content_engine') {
      return (
        <>
          Your top-converting content and video concepts grounded in
          that performance and your{' '}
          <Link href="/?tab=intelligence" className="text-primary-600 dark:text-primary-400 underline">
            Intelligence
          </Link>{' '}
          ICP — nothing here is sent automatically.
        </>
      );
    }
    if (organicView === 'stories') {
      return 'Story sequences: how many viewers tap through each frame (CTR) and how many reply (opt-ins).';
    }
    return 'Instagram period metrics, top posts, and underperformers.';
  }, [sub, organicView]);

  return (
    <div className="max-w-6xl mx-auto w-full px-1 pb-12 space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Marketing</p>
        <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
          {SUB_TABS.find((t) => t.id === sub)?.label}
        </h2>
        <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">{headerBlurb}</p>
        {sub === 'organic' && (
          <div
            role="tablist"
            aria-label="Organic view"
            className="mt-3 inline-flex rounded-lg border border-gray-300/60 dark:border-white/10 p-0.5 bg-white/40 dark:bg-white/5"
          >
            {ORGANIC_VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={organicView === v.id}
                onClick={() => setOrganicView(v.id)}
                className={`px-3 py-1 text-sm font-semibold rounded-md transition-colors ${
                  organicView === v.id
                    ? 'bg-white dark:bg-white/15 text-gray-900 dark:text-gray-100 shadow-sm'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {sub === 'ads' ? (
        <DateRangeProvider storageKey="marketing-intel-ads" defaultPreset="last_28" defaultCompare="previous_period">
          <AdsTab />
        </DateRangeProvider>
      ) : sub === 'content_engine' ? (
        <ContentEngineTab
          ideasError={error}
          contentBundle={contentBundle}
          batchId={batchId}
          completed={completed}
          salesPlaybookSource={salesPlaybookSource}
          reanalyzeBusy={reanalyzeBusy}
          conceptRegenPending={conceptRegenPending}
          reanalyzeMessage={reanalyzeMessage}
          loading={loading}
          onReanalyze={() => void handleReanalyze()}
          onToggleCompleted={toggleCompleted}
        />
      ) : organicView === 'stories' ? (
        // Its own range: rolling "Last N days" end yesterday, and stories are mostly about today.
        <DateRangeProvider key="stories" storageKey="marketing-intel-stories" defaultPreset="this_month" defaultCompare="previous_period">
          <StoriesTab />
        </DateRangeProvider>
      ) : (
        <DateRangeProvider key="posts" storageKey="marketing-intel-organic" defaultPreset="last_90" defaultCompare="previous_period">
          <PerformanceTab />
        </DateRangeProvider>
      )}
    </div>
  );
}
