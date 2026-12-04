'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { ConsultingTier } from '@/types/admin';
import OrgPortalPanel from '@/components/portal/OrgPortalPanel';
import PortalSopDrawer, { SOP_DRAWER_WIDTH_COLLAPSED, SOP_DRAWER_WIDTH_OPEN } from '@/components/portal/PortalSopDrawer';
import { useBodyScrollLock } from '@/hooks/useBodyScrollLock';

/**
 * Owner org view: a system owner sees an org's portal the way that org sees it —
 * its shared pads, SOP library with its locks, tools, notices. Full-screen over the owner dashboard; Escape or "Exit" returns.
 * Shared-pad edits are live (same as editing from the owner dashboard).
 */
export default function OrgPortalPreview({
  orgId,
  organizationName,
  consultingTier,
  bookingUrl,
  onClose,
}: {
  orgId: string;
  organizationName: string | null;
  consultingTier: ConsultingTier | null;
  bookingUrl: string | null;
  onClose: () => void;
}) {
  const bannerRef = useRef<HTMLDivElement>(null);
  const [bannerHeight, setBannerHeight] = useState(0);
  // SOP library stays in its right-hand rail, same as the org's own portal.
  const [sopOpen, setSopOpen] = useState(false);
  const [sopTargetId, setSopTargetId] = useState<string | null>(null);

  // The SOP drawer is position:fixed; push it below the banner so it can't cover Exit.
  useEffect(() => {
    const el = bannerRef.current;
    if (!el) return;
    const measure = () => setBannerHeight(el.getBoundingClientRect().height);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  useBodyScrollLock();

  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col bg-gray-50 dark:bg-gray-950"
      role="dialog"
      aria-modal="true"
      aria-label={`${organizationName || 'Organization'} portal preview`}
      style={{ '--portal-overlay-top': `${bannerHeight}px` } as CSSProperties}
    >
      <div ref={bannerRef} className="relative z-[50] flex flex-wrap items-center gap-3 border-b border-amber-300/50 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/40 px-4 py-2">
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-900 dark:text-amber-100">
          <span aria-hidden>👁</span> Viewing as {organizationName || 'this org'}
        </span>
        <span className="text-xs text-amber-800/80 dark:text-amber-200/80">
          What this org sees in its portal. Shared-space edits are live.
        </span>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-amber-400/50 bg-white dark:bg-white/10 px-3 py-1 text-xs font-semibold text-amber-900 dark:text-amber-100 hover:bg-amber-100 dark:hover:bg-white/20"
          >
            Exit view
          </button>
        </div>
      </div>
      <div
        className="flex-1 overflow-y-auto pl-3 sm:pl-6 py-4 transition-[padding] duration-300 ease-out"
        style={{ paddingRight: sopOpen ? SOP_DRAWER_WIDTH_OPEN : SOP_DRAWER_WIDTH_COLLAPSED }}
      >
        <OrgPortalPanel
          organizationName={organizationName}
          consultingTier={consultingTier}
          bookingUrl={bookingUrl}
          isActive
          previewOrgId={orgId}
          onOpenSop={(resourceId) => {
            setSopTargetId(resourceId);
            setSopOpen(true);
          }}
        />
      </div>
      <PortalSopDrawer
        isActive
        asOrgId={orgId}
        open={sopOpen}
        onOpenChange={(next) => {
          setSopOpen(next);
          if (!next) setSopTargetId(null);
        }}
        openResourceId={sopTargetId}
      />
    </div>
  );
}
