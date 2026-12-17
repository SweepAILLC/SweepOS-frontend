'use client';

import { useEffect, useState } from 'react';
import type { ConsultingTier, PortalNotice } from '@/types/admin';
import { listOwnerNotices, listPortalNotices, markPortalNoticeRead } from '@/lib/consultingNotices';
import { consultingTierBadgeClass, consultingTierDisplayLabel } from '@/lib/tabAccess';
import SharedTypingPad from '@/components/portal/SharedTypingPad';
import PortalBookingEmbed from '@/components/portal/PortalBookingEmbed';
import PortalSopDrawer from '@/components/portal/PortalSopDrawer';
import { peekPendingSopLink } from '@/lib/sopLink';
import PortalToolsSection from '@/components/portal/PortalToolsSection';
import ClientRoadmapView from '@/components/portal/roadmap/ClientRoadmapView';

export type PortalSection = 'roadmap' | 'learning' | 'book_call';
export type LearningTab = 'shared' | 'sops' | 'resources';

const SECTIONS: Array<{ id: PortalSection; label: string }> = [
  { id: 'roadmap', label: 'Client Roadmap' },
  { id: 'learning', label: 'Learning' },
  { id: 'book_call', label: 'Book a Call' },
];

const LEARNING_TABS: Array<{ id: LearningTab; label: string }> = [
  { id: 'shared', label: 'Shared Docs' },
  { id: 'sops', label: 'SOP Library' },
  { id: 'resources', label: 'Resources' },
];

/** Parse the `?sub=` query value; anything unknown falls back to the roadmap. */
export function parsePortalSection(raw: unknown): PortalSection {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return v === 'learning' || v === 'book_call' || v === 'roadmap' ? v : 'roadmap';
}

export interface OrgPortalPanelProps {
  organizationName: string | null;
  consultingTier: ConsultingTier | null;
  bookingUrl: string | null;
  isActive?: boolean;
  /**
   * System owner previewing this org's portal (owner org view). Data loads for that
   * org — its roadmap, shared pads, SOP locks — and notices are read-only.
   */
  previewOrgId?: string;
  /** Controlled section (driven by the sidebar `?sub=`). When omitted the panel shows its own switcher. */
  section?: PortalSection;
  onSectionChange?: (section: PortalSection) => void;
  /**
   * The page hosts the SOP library as a right-hand rail (client dashboard). When set,
   * roadmap SOP links open that rail and Learning drops its own SOP Library tab.
   */
  onOpenSop?: (resourceId: string) => void;
}

function tierLabel(tier: ConsultingTier | null): string | null {
  return consultingTierDisplayLabel(tier);
}

function Segmented<T extends string>({
  items,
  value,
  onChange,
}: {
  items: Array<{ id: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-lg border border-gray-200 dark:border-white/10 bg-white/40 dark:bg-white/5 p-1">
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          onClick={() => onChange(it.id)}
          className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
            value === it.id
              ? 'bg-violet-600 text-white shadow-sm'
              : 'text-gray-600 dark:text-gray-300 hover:bg-white/60 dark:hover:bg-white/10'
          }`}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

export default function OrgPortalPanel({
  organizationName,
  consultingTier,
  bookingUrl,
  isActive = true,
  previewOrgId,
  section,
  onSectionChange,
  onOpenSop,
}: OrgPortalPanelProps) {
  const label = tierLabel(consultingTier);
  const badgeClass = consultingTierBadgeClass(consultingTier);
  const canBook = Boolean(bookingUrl?.trim());
  const [ownSection, setOwnSection] = useState<PortalSection>('roadmap');
  const [learningTab, setLearningTab] = useState<LearningTab>('shared');
  const [openSop, setOpenSop] = useState<string | null>(null);
  const [notices, setNotices] = useState<PortalNotice[]>([]);

  const controlled = section !== undefined;
  const active: PortalSection = controlled ? section : ownSection;

  const go = (next: PortalSection) => {
    if (!controlled) setOwnSection(next);
    onSectionChange?.(next);
  };

  const learningTabs = onOpenSop ? LEARNING_TABS.filter((t) => t.id !== 'sops') : LEARNING_TABS;

  // A shared SOP link (/?sop=…) opens the SOP Library tab; its drawer opens the doc.
  useEffect(() => {
    if (!isActive || onOpenSop || !peekPendingSopLink()) return;
    setLearningTab('sops');
    go('learning');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive]);

  const openResource = (resourceId: string) => {
    if (onOpenSop) {
      onOpenSop(resourceId);
      return;
    }
    setOpenSop(resourceId);
    setLearningTab('sops');
    go('learning');
  };

  useEffect(() => {
    if (!isActive) return;
    let cancelled = false;
    const load = previewOrgId
      ? listOwnerNotices().then((rows) =>
          rows.filter((n) => n.org_id === previewOrgId).slice(0, 3).map((n) => ({ ...n, read: false }))
        )
      : listPortalNotices();
    load
      .then((rows) => {
        if (!cancelled) setNotices(rows);
      })
      .catch(() => {
        if (!cancelled) setNotices([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isActive, previewOrgId]);

  const unread = notices.filter((n) => !n.read);
  const heading = SECTIONS.find((s) => s.id === active)?.label ?? 'Client Roadmap';

  return (
    <div className="w-full min-h-[calc(100vh-1.5rem)] space-y-6 px-1 sm:px-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100 truncate">{heading}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {organizationName ? (
              <span className="text-sm text-gray-500 dark:text-gray-400">{organizationName}</span>
            ) : null}
            {label && badgeClass ? (
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${badgeClass}`}
              >
                {label}
              </span>
            ) : null}
          </div>
        </div>
        {/* The sidebar's Program group switches sections on wide screens; below lg the
            sidebar hides behind the menu button, so the switcher shows here instead. */}
        <div className={controlled ? 'lg:hidden' : undefined}>
          <Segmented items={SECTIONS} value={active} onChange={go} />
        </div>
      </div>

      {active === 'roadmap' ? (
        <ClientRoadmapView
          isActive={isActive}
          orgId={previewOrgId}
          onOpenResource={openResource}
          onBookCall={() => go('book_call')}
        />
      ) : null}

      {active === 'learning' ? (
        <div className="space-y-4">
          <Segmented items={learningTabs} value={learningTab} onChange={setLearningTab} />
          {learningTab === 'shared' ? (
            <SharedTypingPad
              isActive={isActive}
              orgId={previewOrgId}
              title="Shared Docs"
              subtitle="Live shared notes with your consultant — updates appear within about a second."
            />
          ) : null}
          {learningTab === 'sops' && !onOpenSop ? (
            <PortalSopDrawer
              variant="page"
              isActive={isActive}
              open
              onOpenChange={() => undefined}
              asOrgId={previewOrgId}
              openResourceId={openSop}
            />
          ) : null}
          {learningTab === 'resources' ? (
            <PortalToolsSection isActive={isActive} organizationName={organizationName} asOrgId={previewOrgId} />
          ) : null}
        </div>
      ) : null}

      {active === 'book_call' ? (
        <div className="space-y-4">
          {unread.length > 0 ? (
            <div className="space-y-2">
              {unread.map((n) => (
                <div
                  key={n.id}
                  className="rounded-lg border border-amber-300/50 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-950/20 px-4 py-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-amber-950 dark:text-amber-100">{n.title}</p>
                      <p className="text-sm text-amber-900/80 dark:text-amber-100/80 mt-1 whitespace-pre-wrap">{n.body}</p>
                      {n.cta_url ? (
                        <a
                          href={n.cta_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex mt-2 text-xs font-semibold text-amber-900 dark:text-amber-100 underline underline-offset-2 hover:opacity-80"
                        >
                          {n.cta_label?.trim() || 'Open'}
                        </a>
                      ) : null}
                    </div>
                    {previewOrgId ? null : (
                      <button
                        type="button"
                        className="text-xs text-amber-800 dark:text-amber-200 shrink-0"
                        onClick={async () => {
                          await markPortalNoticeRead(n.id);
                          setNotices((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
                        }}
                      >
                        Dismiss
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          <section className="glass-card p-5 rounded-lg border border-gray-200 dark:border-white/10">
            <div className="mb-3">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 digitized-text">
                Book a Call
              </h3>
              <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">
                {canBook
                  ? `Pick a time with your consultant${label ? ` (${label})` : ''} — booking happens here.`
                  : `Contact your consultant to schedule a call${
                      !consultingTier ? ', or ask to be enrolled in a consulting program.' : '.'
                    }`}
              </p>
            </div>
            {canBook && bookingUrl ? <PortalBookingEmbed bookingUrl={bookingUrl} /> : null}
          </section>
        </div>
      ) : null}
    </div>
  );
}
