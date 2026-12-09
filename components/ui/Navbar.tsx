import { useState, useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/router';
import type { TabId } from '@/lib/tabs';
import { parseSalesDataSub, type SalesDataSub } from '@/components/ui/SalesDataPanel';
import { parsePortalSection, type PortalSection } from '@/components/portal/OrgPortalPanel';
import {
  canAccessBottomNavTab,
  canAccessTab,
  hasConsultingTier,
  shouldShowNavTab as shouldShowNavTabFn,
} from '@/lib/tabAccess';
import { useSidebar } from '@/contexts/SidebarContext';

export type { TabId };

interface NavbarProps {
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
  isOwner?: boolean;
  tabPermissions?: Record<string, boolean>;
  userRole?: string;
  organizationName?: string | null;
  automationsAwaitingApproval?: number;
  consultingTier?: string | null;
  isSystemOwner?: boolean;
}

const navBtnBase =
  'w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition-colors flex items-center gap-2';
const navBtnInactive = 'text-gray-600 dark:text-gray-400 hover:bg-white/10 hover:text-gray-900 dark:hover:text-gray-100';
const navBtnActive =
  'text-gray-900 dark:text-gray-100 bg-white/15 dark:bg-white/10 shadow-sm';

const iconClass = 'w-5 h-5 flex-shrink-0';

// Marketing Intel opens an indented group in the sidebar instead of switching tabs.
// Each item maps to ?tab=content_studio&sub=<id>, which pages/index.tsx already reads.
type MarketingSub = 'organic' | 'ads' | 'content_engine';
const MARKETING_SUBS: { id: MarketingSub; label: string; icon: ReactNode }[] = [
  {
    id: 'ads',
    label: 'Ads',
    icon: (
      <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className="w-4 h-4 flex-shrink-0">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
      </svg>
    ),
  },
  {
    id: 'organic',
    label: 'Organic',
    icon: (
      <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className="w-4 h-4 flex-shrink-0">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
  },
  {
    id: 'content_engine',
    label: 'Content Engine',
    icon: (
      <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className="w-4 h-4 flex-shrink-0">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
      </svg>
    ),
  },
];

function parseMarketingSub(raw: string | string[] | undefined): MarketingSub {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return v === 'ads' || v === 'content_engine' ? v : 'organic';
}

// Sales Data (?tab=call_library) works the same way: ?sub=dashboard | library.
const SALES_SUBS: { id: SalesDataSub; label: string; icon: ReactNode }[] = [
  {
    id: 'dashboard',
    label: 'Sales Dashboard',
    icon: (
      <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className="w-4 h-4 flex-shrink-0">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
      </svg>
    ),
  },
  {
    id: 'library',
    label: 'Call Library',
    icon: (
      <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className="w-4 h-4 flex-shrink-0">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
      </svg>
    ),
  },
];

// Consulting clients' Program (?tab=org_portal&sub=roadmap | learning | book_call).
const PORTAL_SUBS: { id: PortalSection; label: string; icon: ReactNode }[] = [
  {
    id: 'roadmap',
    label: 'Roadmap',
    icon: (
      <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className="w-4 h-4 flex-shrink-0">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
      </svg>
    ),
  },
  {
    id: 'learning',
    label: 'Learning',
    icon: (
      <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className="w-4 h-4 flex-shrink-0">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
      </svg>
    ),
  },
  {
    id: 'book_call',
    label: 'Book a Call',
    icon: (
      <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className="w-4 h-4 flex-shrink-0">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
    ),
  },
];

function NavIcon({ children }: { children: ReactNode }) {
  return (
    <span className={`flex-shrink-0 w-5 h-5 flex items-center justify-center [&>svg]:w-5 [&>svg]:h-5`}>
      {children}
    </span>
  );
}

/** Small pill after a tab's label (expanded sidebar) or a dot on its icon (collapsed). */
const TAB_TAGS: Partial<Record<TabId, string>> = {
  sweep_setter: 'Beta',
};

const TAB_ICONS: Partial<Record<TabId, ReactNode>> = {
  org_portal: (
    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className={iconClass}>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
    </svg>
  ),
  terminal: (
    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className={iconClass}>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
    </svg>
  ),
  pipeline: (
    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className={iconClass}>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2" />
    </svg>
  ),
  funnels: (
    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className={iconClass}>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
    </svg>
  ),
  content_studio: (
    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className={iconClass}>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
    </svg>
  ),
  call_library: (
    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className={iconClass}>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
    </svg>
  ),
  kpi_command_center: (
    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className={iconClass}>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
    </svg>
  ),
  resources: (
    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className={iconClass}>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
    </svg>
  ),
  owner: (
    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className={iconClass}>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
    </svg>
  ),
  sweep_setter: (
    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className={iconClass}>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
    </svg>
  ),
  automations: (
    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className={iconClass}>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
    </svg>
  ),
};

export default function Navbar({
  activeTab,
  onTabChange,
  isOwner = false,
  tabPermissions = {},
  userRole = 'member',
  organizationName = null,
  automationsAwaitingApproval = 0,
  consultingTier = null,
  isSystemOwner = false,
}: NavbarProps) {
  const [mounted, setMounted] = useState(false);
  const router = useRouter();
  const marketingSub = parseMarketingSub(router.query.sub);
  const salesSub = parseSalesDataSub(router.query.sub);
  const [marketingOpen, setMarketingOpen] = useState(activeTab === 'content_studio');
  const [salesOpen, setSalesOpen] = useState(activeTab === 'call_library');
  const portalSub = parsePortalSection(router.query.sub);
  // Program stays open by default — it's the consulting client's home.
  const [portalOpen, setPortalOpen] = useState(true);

  // A group is open while its tab is active; it collapses as soon as another tab is chosen.
  useEffect(() => {
    setMarketingOpen(activeTab === 'content_studio');
    setSalesOpen(activeTab === 'call_library');
    if (activeTab === 'org_portal') setPortalOpen(true);
  }, [activeTab]);
  const {
    collapsed,
    toggleCollapsed,
    mobileNavOpen,
    openMobileNav,
    closeMobileNav,
    isMobileNav,
  } = useSidebar();

  useEffect(() => {
    setMounted(true);
  }, []);

  // Escape closes the mobile drawer.
  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMobileNav();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileNavOpen, closeMobileNav]);

  const accessCtx = {
    isOwner,
    userRole,
    tabPermissions,
    consultingTier,
    isSystemOwner,
  };

  const shouldShowTab = (tab: string): boolean => {
    if (typeof shouldShowNavTabFn === 'function') {
      return shouldShowNavTabFn(tab, accessCtx);
    }
    // Fallback if HMR briefly leaves the named export undefined.
    if (tab === 'owner') return Boolean(isOwner);
    if (tab === 'settings') return true;
    if (tab === 'org_portal') {
      return Boolean(isSystemOwner) || hasConsultingTier(consultingTier);
    }
    if (tab === 'intelligence') {
      const role = String(userRole || 'member').toLowerCase();
      return role === 'admin' || role === 'owner';
    }
    return true;
  };

  const shouldShowBottomNavTab = (tab: TabId): boolean =>
    canAccessBottomNavTab(tab, {
      userRole,
      tabPermissions,
      consultingTier,
      isSystemOwner,
    });

  const isTabUnlocked = (tab: string): boolean => canAccessTab(tab, accessCtx);

  const canOpenOrgPortal = shouldShowTab('org_portal');

  // Overlay drawer always shows labels; desktop rail respects collapsed.
  const iconOnly = !isMobileNav && collapsed;
  const desktopWidth = collapsed ? 'lg:w-[5rem]' : 'lg:w-56';
  const btnLayout = iconOnly ? 'justify-center px-2' : '';

  const handleTabChange = (tab: TabId) => {
    onTabChange(tab);
    closeMobileNav();
  };

  const lockIcon = (
    <svg className="w-3.5 h-3.5 flex-shrink-0 opacity-70" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
      />
    </svg>
  );

  const tabBtn = (tab: TabId, label: string) => {
    const active = activeTab === tab;
    const unlocked = isTabUnlocked(tab);
    const icon = TAB_ICONS[tab];
    const title = unlocked ? label : `${label} (locked — upgrade via consultant)`;
    return (
      <button
        key={tab}
        type="button"
        data-tour={`nav-${tab}`}
        onClick={() => handleTabChange(tab)}
        className={`relative ${navBtnBase} ${btnLayout} ${active ? navBtnActive : navBtnInactive} ${
          unlocked ? '' : 'opacity-80'
        }`}
        title={title}
        aria-label={title}
        aria-current={active ? 'page' : undefined}
        style={
          active
            ? { textShadow: '0 0 8px rgba(139, 92, 246, 0.35), 0 0 10px rgba(59, 130, 246, 0.2)' }
            : undefined
        }
      >
        {icon ? <NavIcon>{icon}</NavIcon> : null}
        <span className={iconOnly ? 'sr-only' : 'truncate flex-1'}>{label}</span>
        {TAB_TAGS[tab] && !iconOnly ? (
          <span className="flex-shrink-0 rounded-full border border-violet-500/40 bg-violet-500/10 px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide text-violet-600 dark:text-violet-300">
            {TAB_TAGS[tab]}
          </span>
        ) : null}
        {!unlocked && !iconOnly ? lockIcon : null}
        {!unlocked && iconOnly ? (
          <span className="absolute right-0.5 top-0.5">{lockIcon}</span>
        ) : null}
      </button>
    );
  };

  const goSub = (tab: TabId, sub: string) => {
    void router.replace({ pathname: '/', query: { tab, sub } }, undefined, { shallow: true });
    closeMobileNav();
  };

  // Sidebar group: the parent toggles an indented list of sub-views; each is ?tab=<tab>&sub=<id>.
  const navGroup = <S extends string>(cfg: {
    tab: TabId;
    label: string;
    groupId: string;
    subs: { id: S; label: string; icon: ReactNode }[];
    currentSub: S;
    open: boolean;
    setOpen: (fn: (o: boolean) => boolean) => void;
    /** Never folds closed: its sub-items are the user's main navigation. */
    alwaysOpen?: boolean;
  }) => {
    const { tab, label, groupId, subs, currentSub, alwaysOpen } = cfg;
    const unlocked = isTabUnlocked(tab);
    const inSection = activeTab === tab;
    const title = unlocked ? label : `${label} (locked — upgrade via consultant)`;
    const open = unlocked && (alwaysOpen || cfg.open);
    return (
      <div key={tab}>
        <button
          type="button"
          data-tour={`nav-${tab}`}
          onClick={() => (unlocked && !alwaysOpen ? cfg.setOpen((o) => !o) : handleTabChange(tab))}
          className={`relative ${navBtnBase} ${btnLayout} ${inSection ? 'text-gray-900 dark:text-gray-100' : navBtnInactive} ${
            unlocked ? '' : 'opacity-80'
          }`}
          title={title}
          aria-label={title}
          aria-expanded={unlocked && !alwaysOpen ? open : undefined}
          aria-controls={groupId}
        >
          <NavIcon>{TAB_ICONS[tab]}</NavIcon>
          <span className={iconOnly ? 'sr-only' : 'truncate flex-1'}>{label}</span>
          {!unlocked && !iconOnly ? lockIcon : null}
          {unlocked && !iconOnly && !alwaysOpen ? (
            <svg
              className={`w-4 h-4 flex-shrink-0 opacity-60 transition-transform duration-200 ${open ? 'rotate-90' : ''}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          ) : null}
        </button>
        <div
          id={groupId}
          className={`grid transition-[grid-template-rows] duration-200 ease-out ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
        >
          <div className="overflow-hidden">
            <div
              className={`mt-1 space-y-0.5 ${
                iconOnly ? '' : 'ml-5 pl-2 border-l border-gray-300/60 dark:border-white/15'
              }`}
            >
              {subs.map((item) => {
                const active = inSection && currentSub === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    tabIndex={open ? 0 : -1}
                    data-tour={`nav-${tab}-${item.id}`}
                    onClick={() => goSub(tab, item.id)}
                    className={`w-full flex items-center gap-2 rounded-lg text-sm transition-colors ${
                      iconOnly ? 'justify-center px-2 py-2' : 'px-2.5 py-1.5'
                    } ${active ? `${navBtnActive} font-semibold` : `${navBtnInactive} font-medium`}`}
                    title={item.label}
                    aria-label={item.label}
                    aria-current={active ? 'page' : undefined}
                  >
                    {item.icon}
                    <span className={iconOnly ? 'sr-only' : 'truncate'}>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const iconBtn = (
    tab: TabId,
    label: string,
    icon: ReactNode,
    opts?: { ariaLabel?: string; title?: string; extraClass?: string; badge?: number }
  ) => {
    const active = activeTab === tab;
    const unlocked = isTabUnlocked(tab);
    const baseTitle = `${opts?.title ?? label}${TAB_TAGS[tab] ? ` (${TAB_TAGS[tab]})` : ''}`;
    const title = unlocked ? baseTitle : `${baseTitle} (locked — upgrade via consultant)`;
    return (
      <button
        key={tab}
        type="button"
        data-tour={`nav-${tab}`}
        onClick={() => handleTabChange(tab)}
        className={`${navBtnBase} ${btnLayout} ${active ? navBtnActive : navBtnInactive} ${opts?.extraClass ?? ''} ${active ? 'ring-2 ring-violet-500/50' : ''} ${
          unlocked ? '' : 'opacity-80'
        }`}
        aria-label={opts?.ariaLabel ?? title}
        title={title}
        aria-current={active ? 'page' : undefined}
      >
        <span className="relative flex-shrink-0 w-5 h-5 flex items-center justify-center [&>svg]:w-5 [&>svg]:h-5">
          {icon}
          {iconOnly && TAB_TAGS[tab] && !((opts?.badge ?? 0) > 0) ? (
            <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-violet-500 ring-2 ring-white dark:ring-gray-900" aria-hidden />
          ) : null}
          {iconOnly && (opts?.badge ?? 0) > 0 ? (
            <span className="absolute -top-1 -right-1 inline-flex items-center justify-center min-w-[0.875rem] h-3.5 rounded-full bg-amber-500 text-white text-[8px] font-bold px-0.5">
              {(opts?.badge ?? 0) > 9 ? '9+' : opts?.badge}
            </span>
          ) : null}
        </span>
        <span className={iconOnly ? 'sr-only' : 'truncate flex-1'}>{label}</span>
        {TAB_TAGS[tab] && !iconOnly ? (
          <span className="flex-shrink-0 rounded-full border border-violet-500/40 bg-violet-500/10 px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide text-violet-600 dark:text-violet-300">
            {TAB_TAGS[tab]}
          </span>
        ) : null}
        {!unlocked && !iconOnly ? lockIcon : null}
        {!iconOnly && unlocked && (opts?.badge ?? 0) > 0 ? (
          <span className="ml-auto inline-flex items-center justify-center min-w-[1.25rem] h-5 rounded-full bg-amber-500 text-white text-[10px] font-bold px-1">
            {(opts?.badge ?? 0) > 99 ? '99+' : opts?.badge}
          </span>
        ) : null}
      </button>
    );
  };

  const brandBlock = (
    <button
      type="button"
      data-tour="nav-org_portal"
      onClick={() => {
        onTabChange(canOpenOrgPortal ? 'org_portal' : 'terminal');
        closeMobileNav();
      }}
      className={`flex-shrink-0 p-3 border-b border-gray-200/50 dark:border-white/10 w-full text-left transition-colors cursor-pointer group ${
        canOpenOrgPortal && activeTab === 'org_portal'
          ? 'bg-white/10 dark:bg-white/10'
          : 'hover:bg-white/5 dark:hover:bg-white/5'
      }`}
      title={canOpenOrgPortal ? 'Open org portal' : 'Go to Terminal'}
      aria-label={canOpenOrgPortal ? 'Open organization portal' : 'Go to Terminal'}
      aria-current={canOpenOrgPortal && activeTab === 'org_portal' ? 'page' : undefined}
    >
      <div className={`flex items-center gap-2 min-w-0 ${iconOnly ? 'justify-center' : ''}`}>
        {mounted && (
          <div className="relative w-8 h-8 flex-shrink-0">
            <img
              src="/SWEEP_favicon.png"
              alt=""
              width={32}
              height={32}
              className="object-contain w-full h-full"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = 'none';
              }}
            />
          </div>
        )}
        {!iconOnly ? (
          <h1
            className={`text-base font-bold truncate leading-tight min-w-0 transition-colors ${
              canOpenOrgPortal && activeTab === 'org_portal'
                ? 'text-violet-700 dark:text-violet-300'
                : 'text-gray-900 dark:text-gray-100 group-hover:text-violet-700 dark:group-hover:text-violet-300'
            }`}
          >
            Sweep OS
          </h1>
        ) : null}
      </div>
      {!iconOnly && organizationName ? (
        <p
          className={`text-xs font-medium truncate mt-1.5 leading-snug ${mounted ? 'pl-10' : ''} ${
            canOpenOrgPortal && activeTab === 'org_portal'
              ? 'text-violet-600/80 dark:text-violet-300/80'
              : 'text-gray-500 dark:text-gray-400'
          }`}
          title={organizationName}
        >
          {organizationName}
        </p>
      ) : null}
    </button>
  );

  const navLinks = (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain py-2 px-2 space-y-1">
        {/* System owners use org_portal as the Owner Panel, so the client Program group is consulting-only. */}
        {canOpenOrgPortal &&
          !isSystemOwner &&
          navGroup({
            tab: 'org_portal',
            label: 'Program',
            groupId: 'nav-program-group',
            subs: PORTAL_SUBS,
            currentSub: portalSub,
            open: portalOpen,
            setOpen: setPortalOpen,
            // Roadmap, Learning and Book a Call are always one click away.
            alwaysOpen: true,
          })}
        {shouldShowTab('terminal') && tabBtn('terminal', 'Terminal')}
        {shouldShowTab('pipeline') && tabBtn('pipeline', 'Pipeline')}
        {shouldShowTab('sweep_setter') &&
          iconBtn('sweep_setter', 'SWEEP Setter', TAB_ICONS.sweep_setter!, {
            title: 'AI DM setter: leads, bookings and pipeline',
          })}
        {shouldShowTab('funnels') && tabBtn('funnels', 'Funnels')}
        {shouldShowTab('content_studio') &&
          navGroup({
            tab: 'content_studio',
            label: 'Marketing Intel',
            groupId: 'nav-marketing-intel-group',
            subs: MARKETING_SUBS,
            currentSub: marketingSub,
            open: marketingOpen,
            setOpen: setMarketingOpen,
          })}
        {shouldShowTab('call_library') &&
          navGroup({
            tab: 'call_library',
            label: 'Sales Data',
            groupId: 'nav-sales-data-group',
            subs: SALES_SUBS,
            currentSub: salesSub,
            open: salesOpen,
            setOpen: setSalesOpen,
          })}
        {shouldShowTab('automations') &&
          iconBtn('automations', 'Automations', TAB_ICONS.automations!, {
            title: 'Automated email playbooks & worker health',
            badge: automationsAwaitingApproval,
          })}
        {shouldShowTab('resources') && tabBtn('resources', 'Resources')}
        {shouldShowTab('owner') && tabBtn('owner', 'Owner')}
      </div>

      <div className="flex-shrink-0 p-2 border-t border-gray-200/50 dark:border-white/10 space-y-1">
        {shouldShowBottomNavTab('intelligence') &&
          iconBtn(
            'intelligence',
            'Intelligence',
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
              />
            </svg>,
            {
              ariaLabel: 'AI Intelligence',
              title: 'AI Intelligence profile',
            }
          )}
        {shouldShowBottomNavTab('settings') &&
          iconBtn(
            'settings',
            'Settings',
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
              />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>,
            { ariaLabel: 'Open settings' }
          )}

        {/* Collapse only applies to the desktop rail. */}
        <button
          type="button"
          onClick={toggleCollapsed}
          className={`${navBtnBase} ${btnLayout} ${navBtnInactive} mt-1 border-t border-gray-200/40 dark:border-white/10 pt-2 hidden lg:flex`}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <NavIcon>
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className={iconClass}>
              {collapsed ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
              )}
            </svg>
          </NavIcon>
          <span className={iconOnly ? 'sr-only' : 'truncate'}>{collapsed ? 'Expand' : 'Collapse'}</span>
        </button>

        <button
          type="button"
          onClick={closeMobileNav}
          className={`${navBtnBase} ${navBtnInactive} mt-1 border-t border-gray-200/40 dark:border-white/10 pt-2 lg:hidden`}
          aria-label="Close menu"
        >
          <NavIcon>
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className={iconClass}>
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </NavIcon>
          <span className="truncate">Close</span>
        </button>
      </div>
    </>
  );

  return (
    <>
      {/* Compact top chrome — frees the full width for main content on phones (portrait & landscape). */}
      <header
        className="lg:hidden fixed top-0 left-0 right-0 z-[55] h-[var(--app-mobile-topbar-height,3.5rem)] flex items-center gap-3 px-3 glass-panel border-b border-gray-200/60 dark:border-white/10 shadow-sm pt-[env(safe-area-inset-top,0px)]"
        style={{
          height: 'calc(var(--app-mobile-topbar-height, 3.5rem) + env(safe-area-inset-top, 0px))',
        }}
      >
        <button
          type="button"
          onClick={openMobileNav}
          className="inline-flex items-center justify-center w-10 h-10 rounded-lg text-gray-700 dark:text-gray-200 hover:bg-white/15 transition-colors"
          aria-label="Open navigation menu"
          aria-expanded={mobileNavOpen}
          aria-controls="app-sidebar-nav"
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {mounted && (
            <img
              src="/SWEEP_favicon.png"
              alt=""
              width={28}
              height={28}
              className="object-contain w-7 h-7 flex-shrink-0"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = 'none';
              }}
            />
          )}
          <div className="min-w-0">
            <p className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate leading-tight">
              Sweep OS
            </p>
            {organizationName ? (
              <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate leading-tight">
                {organizationName}
              </p>
            ) : null}
          </div>
        </div>
      </header>

      {/* Scrim — keeps drawer from competing with main UI while open. */}
      <button
        type="button"
        aria-label="Close navigation menu"
        className={`lg:hidden fixed inset-0 z-[58] bg-black/50 backdrop-blur-[1px] transition-opacity duration-300 ${
          mobileNavOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={closeMobileNav}
        tabIndex={mobileNavOpen ? 0 : -1}
      />

      <nav
        id="app-sidebar-nav"
        className={`glass-panel fixed left-0 top-0 bottom-0 z-[60] flex flex-col border-r border-gray-200/60 dark:border-white/10 shadow-lg transition-transform duration-300 ease-out lg:transition-[width,transform] w-[min(18rem,85vw)] ${desktopWidth} ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        } lg:translate-x-0`}
        aria-label="Main navigation"
        aria-hidden={isMobileNav && !mobileNavOpen ? true : undefined}
      >
        {brandBlock}
        {navLinks}
      </nav>
    </>
  );
}
