'use client';

import { useState } from 'react';
import TrackingSnippet from '@/components/funnels/TrackingSnippet';
import type { Funnel } from '@/types/funnel';

/**
 * Video play/watch-time snippet for a VSL or other `<video>` on the funnel page.
 * Shown for every funnel — GHL-paired or fully custom-built — since the snippet only
 * needs `funnel_id` and posts to the same public `/funnels/events` endpoint either way.
 */
export default function FunnelVideoTrackingCard({ funnel }: { funnel: Funnel }) {
  const [prefix, setPrefix] = useState<'video' | 'vsl'>('video');

  return (
    <div className="glass-card p-6 space-y-3">
      <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Track video (optional)</h3>
      <p className="text-sm text-gray-600 dark:text-gray-400">
        Paste this on whichever funnel page has the VSL/video — GHL Settings → Head tracking code for a
        GHL-paired funnel, or inline in your page&apos;s HTML for a custom-built one. It tracks every{' '}
        <code>&lt;video&gt;</code> element&apos;s play, pause, 25/50/75/90/100% milestones, watch-time, and
        completion. Reload-safe: a refresh mid-video does not double-count milestones or reset watch time.
      </p>
      <div className="space-y-1">
        <label htmlFor={`video-event-prefix-${funnel.id}`} className="block text-xs text-gray-500 dark:text-gray-400">
          Event name prefix (e.g. <code>{prefix}_play</code>, <code>{prefix}_50</code>,{' '}
          <code>{prefix}_complete</code>) — do not add these as Steps
        </label>
        <select
          id={`video-event-prefix-${funnel.id}`}
          value={prefix}
          onChange={(e) => setPrefix(e.target.value as 'video' | 'vsl')}
          className="w-full px-3 py-2 border border-gray-300 dark:border-white/15 bg-white dark:bg-white/5 rounded-md text-sm text-gray-900 dark:text-gray-100"
        >
          <option value="video">video</option>
          <option value="vsl">vsl</option>
        </select>
      </div>
      <TrackingSnippet funnelId={funnel.id} kind="video" eventPrefix={prefix} />
      <p className="text-xs text-gray-500 dark:text-gray-400">
        Events ingest without Steps rows. Dashboard shows avg watch time and play rate as KPIs.
        Leave <code>{prefix}_*</code> off the Steps tab so they do not pollute drop-off.
      </p>
    </div>
  );
}
