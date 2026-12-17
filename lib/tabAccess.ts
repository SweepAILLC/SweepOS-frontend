import type { ConsultingTier } from '@/types/admin';
import type { TabId } from '@/lib/tabs';
export type { TabId } from '@/lib/tabs';
export {
  VALID_TAB_IDS,
  TAB_DISPLAY_NAMES,
  resolveLegacyTab,
  legacyTabOpensTerminal,
  legacyTabOpensPipeline,
} from '@/lib/tabs';

/** Sidebar footer tabs (settings section) — settings for everyone; others admin/owner only. */
export const MEMBER_RESTRICTED_BOTTOM_NAV_TAB_IDS: TabId[] = ['intelligence'];

export const BOTTOM_NAV_TAB_IDS: TabId[] = [
  ...MEMBER_RESTRICTED_BOTTOM_NAV_TAB_IDS,
  'settings',
];

/** Product tabs shown in the main nav (always visible; access may be locked). */
export const MAIN_NAV_TAB_IDS: TabId[] = [
  'terminal',
  'pipeline',
  'funnels',
  'content_studio',
  'call_library',
  'kpi_command_center',
  'sweep_setter',
  'automations',
  'resources',
];

/** Tabs the owner can lock per org (aligned with AVAILABLE_TABS on the backend). */
export const ORG_TOGGLEABLE_TAB_IDS: TabId[] = [
  'content_studio',
  'kpi_command_center',
  'automations',
  'resources',
];

/** Base product tabs every org always has; permission rows for these are ignored. */
export const ALWAYS_ON_TAB_IDS: TabId[] = [
  'terminal',
  'pipeline',
  'funnels',
  'call_library',
  'intelligence',
  'sweep_setter',
];

/** Permission key for locking one SOP category for an org (matches SOP_LOCK_PREFIX on the backend). */
export function sopLockKey(slug: string): string {
  return `sop:${slug}`;
}

/**
 * Canonical offer-ladder values plus legacy aliases.
 * Pro/core are pre-migration-125 values; they map to Business Accelerator.
 */
export const CONSULTING_TIERS = ['consulting', 'dfy', 'retainer', 'pro_consulting', 'core_consulting'] as const;

/** Selectable tiers in Owner UI (excludes legacy aliases). */
export const CONSULTING_TIER_OPTIONS: Array<{
  value: '' | ConsultingTier;
  label: string;
}> = [
  { value: '', label: 'None' },
  { value: 'consulting', label: 'Consulting (Business Accelerator)' },
  { value: 'dfy', label: 'Done-For-You (Full Stack OS)' },
  { value: 'retainer', label: 'Continuation Retainer (Systems Accelerator)' },
];

export function hasConsultingTier(tier: string | null | undefined): boolean {
  return (CONSULTING_TIERS as readonly string[]).includes(String(tier ?? '').trim().toLowerCase());
}

/**
 * Normalize API/storage values to a canonical ConsultingTier or null.
 * Legacy `pro_consulting` / `core_consulting` → `consulting`.
 */
export function normalizeConsultingTier(tier: string | null | undefined): ConsultingTier | null {
  const raw = String(tier ?? '').trim().toLowerCase();
  if (!raw) return null;
  if (raw === 'dfy') return 'dfy';
  if (raw === 'retainer') return 'retainer';
  if (raw === 'consulting' || raw === 'pro_consulting' || raw === 'core_consulting') return 'consulting';
  return null;
}

/** Short badge / filter label for a tier. */
export function consultingTierShortLabel(tier: string | null | undefined): string | null {
  const normalized = normalizeConsultingTier(tier);
  if (normalized === 'consulting') return 'Consulting';
  if (normalized === 'dfy') return 'DFY';
  if (normalized === 'retainer') return 'Retainer';
  return null;
}

/** Longer display name used in portal headings. */
export function consultingTierDisplayLabel(tier: string | null | undefined): string | null {
  const normalized = normalizeConsultingTier(tier);
  if (normalized === 'consulting') return 'Business Accelerator';
  if (normalized === 'dfy') return 'Full Stack OS';
  if (normalized === 'retainer') return 'Systems Accelerator';
  return null;
}

/** Badge color classes for leaderboard / portal chips. */
export function consultingTierBadgeClass(tier: string | null | undefined): string | null {
  const normalized = normalizeConsultingTier(tier);
  if (normalized === 'consulting') {
    return 'bg-violet-500/20 text-violet-900 dark:text-violet-100 border-violet-400/40';
  }
  if (normalized === 'dfy') {
    return 'bg-sky-500/20 text-sky-900 dark:text-sky-100 border-sky-400/40';
  }
  if (normalized === 'retainer') {
    return 'bg-emerald-500/20 text-emerald-900 dark:text-emerald-100 border-emerald-400/40';
  }
  return null;
}

export function isOrgAdminRole(userRole: string): boolean {
  const roleLower = String(userRole || 'member').toLowerCase().trim();
  return roleLower === 'admin' || roleLower === 'owner';
}

/** Connect/edit org integrations: org admin/owner, or system owner on an org they belong to. */
export function canManageOrgIntegrations(
  userRole: string,
  opts?: { isAdmin?: boolean; isSystemOwner?: boolean },
): boolean {
  if (opts?.isSystemOwner) return true;
  if (opts?.isAdmin) return true;
  return isOrgAdminRole(userRole);
}

/**
 * Whether a tab should appear in the nav.
 * Org tab-permission toggles do NOT hide tabs — they only lock content.
 */
export function shouldShowNavTab(
  tab: string,
  ctx: {
    isOwner: boolean;
    userRole: string;
    consultingTier?: string | null;
    isSystemOwner?: boolean;
  }
): boolean {
  if (tab === 'owner') return ctx.isOwner;
  if (tab === 'settings') return true;
  if (tab === 'org_portal') {
    return Boolean(ctx.isSystemOwner) || hasConsultingTier(ctx.consultingTier);
  }
  // Intelligence stays in the footer for admin/owner only (role), not members.
  if (tab === 'intelligence') return isOrgAdminRole(ctx.userRole);
  if ((MAIN_NAV_TAB_IDS as string[]).includes(tab)) return true;
  return false;
}

/** Footer nav: settings for everyone; other footer tabs require admin/owner role to appear. */
export function canAccessBottomNavTab(
  tab: TabId,
  ctx: {
    userRole: string;
    tabPermissions: Record<string, boolean>;
    consultingTier?: string | null;
    isSystemOwner?: boolean;
  }
): boolean {
  return shouldShowNavTab(tab, {
    isOwner: false,
    userRole: ctx.userRole,
    consultingTier: ctx.consultingTier,
    isSystemOwner: ctx.isSystemOwner,
  });
}

/** Default tab permission map when the backend endpoint is unavailable. */
export function defaultTabPermissions(): Record<string, boolean> {
  return {
    terminal: true,
    pipeline: true,
    funnels: true,
    content_studio: true,
    call_library: true,
    kpi_command_center: true,
    sweep_setter: true,
    automations: true,
    resources: true,
    intelligence: true,
    settings: true,
    org_portal: false,
  };
}

function permissionFlag(
  tabPermissions: Record<string, boolean>,
  ...keys: string[]
): boolean {
  for (const key of keys) {
    if (tabPermissions[key] !== undefined) return tabPermissions[key] !== false;
  }
  return true;
}

/** Resolve whether the user can open a product tab (unlocked content). */
export function canAccessTab(
  tab: string,
  ctx: {
    isOwner: boolean;
    userRole: string;
    tabPermissions: Record<string, boolean>;
    /** Org consulting program tier — required for client portal (org_portal). */
    consultingTier?: string | null;
    /** System owners use org_portal for Owner Panel regardless of consulting tier. */
    isSystemOwner?: boolean;
  }
): boolean {
  const roleLower = String(ctx.userRole || 'member').toLowerCase().trim();
  if (tab === 'owner') return ctx.isOwner;
  if (tab === 'settings') return true;
  if (tab === 'org_portal') {
    return Boolean(ctx.isSystemOwner) || hasConsultingTier(ctx.consultingTier);
  }
  // Members cannot use admin-only footer tabs even when the org toggle is on.
  if (roleLower === 'member' && tab === 'intelligence') {
    return false;
  }
  if ((ALWAYS_ON_TAB_IDS as string[]).includes(tab)) return true;
  if (tab === 'finances') {
    return permissionFlag(ctx.tabPermissions, 'finances', 'stripe');
  }
  return permissionFlag(ctx.tabPermissions, tab);
}

/** @deprecated Priorities panel removed. Kept for API compatibility. */
export function canAccessTerminalPriorities(_tabPermissions: Record<string, boolean>): boolean {
  return false;
}
