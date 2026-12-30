import { useState, useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/router';
import type { TabId } from '@/lib/tabs';
import { parseMarketingSub, parsePortalSection, parseSalesDataSub } from '@/lib/navSubs';
import { canAccessBottomNavTab, canAccessTab, shouldShowNavTab } from '@/lib/tabAccess';
import { useSidebar } from '@/contexts/SidebarContext';
import AccountMenu from '@/components/ui/AccountMenu';
import { cx } from '@/components/ui/primitives/cx';

export type { TabId };

export type NotificationsPlacement = 'sidebar' | 'topbar';

interface NavbarProps {
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
  isOwner?: boolean;
  tabPermissions?: Record<string, boolean>;
  userRole?: string;
  organizationName?: string | null;
  userEmail?: string | null;
  automationsAwaitingApproval?: number;
  consultingTier?: string | null;
  isSystemOwner?: boolean;
  /**
   * The notification bell. Rendered once: in the sidebar header on desktop, in the
   * top bar on phones, so it never floats over page content.
   */
  renderNotifications?: (placement: NotificationsPlacement) => ReactNode;
}

const navBtnBase =
  'relative w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2.5';
const navBtnInactive =
  'text-gray-600 dark:text-gray-400 hover:bg-gray-900/5 dark:hover:bg-white/5 hover:text-gray-900 dark:hover:text-gray-100';
const navBtnActive = 'bg-primary-50 text-primary-700 dark:bg-primary-500/15 dark:text-primary-300';

function Icon({ d, small = false }: { d: string; small?: boolean }) {
  return (
    <svg
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden
      className={small ? 'w-4 h-4 flex-shrink-0' : 'w-5 h-5 flex-shrink-0'}
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={d} />
    </svg>
  );
}

const ICON_PATHS = {
  home: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6',
  pipeline:
    'M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2',
  sales:
    'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z',
  marketing:
    'M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z',
  program: 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6',
  automations: 'M13 10V3L4 14h7v7l9-11h-7z',
  resources:
    'M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253',
  owner:
    'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z',
  admin:
    'M5 12h14M5 12a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v4a2 2 0 01-2 2M5 12a2 2 0 00-2 2v4a2 2 0 002 2h14a2 2 0 002-2v-4a2 2 0 00-2-2m-2-4h.01M17 16h.01',
  overview:
    'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z',
  reps:
    'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z',
  library:
    'M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z',
  conversations:
    'M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z',
  funnels:
    'M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z',
  organic:
    'M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9zM15 13a3 3 0 11-6 0 3 3 0 016 0z',
  ads: 'M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z',
  contentEngine:
    'M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z',
  roadmap:
    'M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7',
  bookCall: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z',
  lock: 'M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z',
  chevron: 'M9 5l7 7-7 7',
};

/** One row inside a sidebar group. `sub` is the `?sub=` value; rows without one open the whole tab. */
interface NavSub {
  key: string;
  tab: TabId;
  sub?: string;
  label: string;
  icon: string;
  tag?: string;
  title?: string;
}

interface NavGroupDef {
  id: 'program' | 'sales' | 'marketing';
  label: string;
  icon: string;
  /** `data-tour` of the group header (the onboarding tour points at it). */
  tour: string;
  subs: NavSub[];
  /** Never folds closed: its rows are the user's main navigation. */
  alwaysOpen?: boolean;
}

// Consulting clients' Program (?tab=org_portal&sub=roadmap | learning | book_call).
const PROGRAM_GROUP: NavGroupDef = {
  id: 'program',
  label: 'Program',
  icon: ICON_PATHS.program,
  tour: 'nav-org_portal',
  alwaysOpen: true,
  subs: [
    { key: 'roadmap', tab: 'org_portal', sub: 'roadmap', label: 'Roadmap', icon: ICON_PATHS.roadmap },
    { key: 'learning', tab: 'org_portal', sub: 'learning', label: 'Learning', icon: ICON_PATHS.resources },
    { key: 'book_call', tab: 'org_portal', sub: 'book_call', label: 'Book a Call', icon: ICON_PATHS.bookCall },
  ],
};

// Sales: the Sales Data views (?tab=call_library&sub=dashboard | reps | library) and the DM inbox.
const SALES_GROUP: NavGroupDef = {
  id: 'sales',
  label: 'Sales',
  icon: ICON_PATHS.sales,
  tour: 'nav-group-sales',
  subs: [
    { key: 'dashboard', tab: 'call_library', sub: 'dashboard', label: 'Overview', icon: ICON_PATHS.overview },
    { key: 'reps', tab: 'call_library', sub: 'reps', label: 'Reps', icon: ICON_PATHS.reps },
    { key: 'library', tab: 'call_library', sub: 'library', label: 'Call Library', icon: ICON_PATHS.library },
    {
      key: 'conversations',
      tab: 'sweep_setter',
      label: 'Conversations',
      icon: ICON_PATHS.conversations,
      tag: 'Beta',
      title: 'DM inbox: leads, bookings and pipeline',
    },
  ],
};

// Marketing: Funnels plus the Marketing Intel views (?tab=content_studio&sub=organic | ads | content_engine).
const MARKETING_GROUP: NavGroupDef = {
  id: 'marketing',
  label: 'Marketing',
  icon: ICON_PATHS.marketing,
  tour: 'nav-group-marketing',
  subs: [
    { key: 'funnels', tab: 'funnels', label: 'Funnels', icon: ICON_PATHS.funnels },
    { key: 'organic', tab: 'content_studio', sub: 'organic', label: 'Organic', icon: ICON_PATHS.organic },
    { key: 'ads', tab: 'content_studio', sub: 'ads', label: 'Ads', icon: ICON_PATHS.ads },
    {
      key: 'content_engine',
      tab: 'content_studio',
      sub: 'content_engine',
      label: 'Content Engine',
      icon: ICON_PATHS.contentEngine,
    },
  ],
};

const COLLAPSIBLE_GROUPS = [SALES_GROUP, MARKETING_GROUP];

function groupOfTab(tab: TabId): NavGroupDef['id'] | null {
  return COLLAPSIBLE_GROUPS.find((g) => g.subs.some((s) => s.tab === tab))?.id ?? null;
}

function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="flex-shrink-0 rounded-full border border-primary-500/30 bg-primary-500/10 px-1.5 py-px text-[10px] font-medium text-primary-700 dark:text-primary-300">
      {children}
    </span>
  );
}

function CountBadge({ count, iconOnly }: { count: number; iconOnly: boolean }) {
  if (iconOnly) {
    return (
      <span className="absolute -top-1 -right-1 inline-flex items-center justify-center min-w-[0.875rem] h-3.5 rounded-full bg-amber-500 text-white text-[8px] font-bold px-0.5">
        {count > 9 ? '9+' : count}
      </span>
    );
  }
  return (
    <span className="ml-auto inline-flex items-center justify-center min-w-[1.25rem] h-5 rounded-full bg-amber-500 text-white text-[11px] font-semibold px-1">
      {count > 99 ? '99+' : count}
    </span>
  );
}

export default function Navbar({
  activeTab,
  onTabChange,
  isOwner = false,
  tabPermissions = {},
  userRole = 'member',
  organizationName = null,
  userEmail = null,
  automationsAwaitingApproval = 0,
  consultingTier = null,
  isSystemOwner = false,
  renderNotifications,
}: NavbarProps) {
  const [mounted, setMounted] = useState(false);
  const router = useRouter();
  const { collapsed, toggleCollapsed, mobileNavOpen, openMobileNav, closeMobileNav, isMobileNav } = useSidebar();

  // A group is open while one of its tabs is active; it folds as soon as another tab is chosen.
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const g = groupOfTab(activeTab);
    return g ? { [g]: true } : {};
  });
  useEffect(() => {
    const g = groupOfTab(activeTab);
    setOpenGroups(g ? { [g]: true } : {});
  }, [activeTab]);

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

  const accessCtx = { isOwner, userRole, tabPermissions, consultingTier, isSystemOwner };
  const shouldShowTab = (tab: TabId): boolean => shouldShowNavTab(tab, accessCtx);
  const isTabUnlocked = (tab: TabId): boolean => canAccessTab(tab, accessCtx);
  const canOpenIntelligence = canAccessBottomNavTab('intelligence', {
    userRole,
    tabPermissions,
    consultingTier,
    isSystemOwner,
  });
  const canOpenOrgPortal = shouldShowTab('org_portal');
  /** Consulting clients land on their Program; system owners use org_portal as the Admin panel. */
  const showProgram = canOpenOrgPortal && !isSystemOwner;

  // Overlay drawer always shows labels; desktop rail respects collapsed.
  const iconOnly = !isMobileNav && collapsed;
  const desktopWidth = collapsed ? 'lg:w-[5rem]' : 'lg:w-56';
  const btnLayout = iconOnly ? 'justify-center px-2' : '';

  const currentSub = (tab: TabId): string | null => {
    if (tab === 'call_library') return parseSalesDataSub(router.query.sub);
    if (tab === 'content_studio') return parseMarketingSub(router.query.sub);
    if (tab === 'org_portal') return parsePortalSection(router.query.sub);
    return null;
  };

  const handleTabChange = (tab: TabId) => {
    onTabChange(tab);
    closeMobileNav();
  };

  const openSub = (item: NavSub) => {
    if (item.sub) {
      void router.replace({ pathname: '/', query: { tab: item.tab, sub: item.sub } }, undefined, { shallow: true });
      closeMobileNav();
    } else {
      handleTabChange(item.tab);
    }
  };

  const openSettingsSection = (section: 'appearance' | 'accounts') => {
    void router.replace({ pathname: '/', query: { tab: 'settings', section } }, undefined, { shallow: true });
    closeMobileNav();
  };

  const lockIcon = (
    <span className="opacity-70">
      <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={ICON_PATHS.lock} />
      </svg>
    </span>
  );

  const lockedTitle = (label: string, unlocked: boolean) =>
    unlocked ? label : `${label} (locked — upgrade via consultant)`;

  /** A top-level row that opens one tab. */
  const navItem = (
    tab: TabId,
    label: string,
    icon: string,
    opts?: { title?: string; badge?: number; tour?: string }
  ) => {
    const active = activeTab === tab;
    const unlocked = isTabUnlocked(tab);
    const title = lockedTitle(opts?.title ?? label, unlocked);
    const badge = unlocked ? opts?.badge ?? 0 : 0;
    return (
      <button
        key={`${tab}-${label}`}
        type="button"
        data-tour={opts?.tour ?? `nav-${tab}`}
        onClick={() => handleTabChange(tab)}
        className={cx(navBtnBase, btnLayout, active ? navBtnActive : navBtnInactive, !unlocked && 'opacity-80')}
        title={title}
        aria-label={title}
        aria-current={active ? 'page' : undefined}
      >
        <span className="relative flex-shrink-0 w-5 h-5 flex items-center justify-center">
          <Icon d={icon} />
          {iconOnly && badge > 0 ? <CountBadge count={badge} iconOnly /> : null}
        </span>
        <span className={iconOnly ? 'sr-only' : 'truncate flex-1'}>{label}</span>
        {!unlocked && !iconOnly ? lockIcon : null}
        {!unlocked && iconOnly ? <span className="absolute right-0.5 top-0.5">{lockIcon}</span> : null}
        {!iconOnly && badge > 0 ? <CountBadge count={badge} iconOnly={false} /> : null}
      </button>
    );
  };

  /** A sidebar group: the header folds an indented list of rows, each opening a tab or a `?sub=` view. */
  const navGroup = (group: NavGroupDef) => {
    const subs = group.subs.filter((s) => shouldShowTab(s.tab));
    if (subs.length === 0) return null;
    const groupId = `nav-${group.id}-group`;
    const inSection = subs.some((s) => s.tab === activeTab);
    const open = group.alwaysOpen || Boolean(openGroups[group.id]);
    const toggle = () => setOpenGroups((prev) => ({ ...prev, [group.id]: !prev[group.id] }));
    return (
      <div key={group.id}>
        <button
          type="button"
          data-tour={group.tour}
          onClick={() => (group.alwaysOpen ? openSub(subs[0]) : toggle())}
          className={cx(
            navBtnBase,
            btnLayout,
            // A folded group that holds the open page reads as active, so you can still see where you are.
            inSection && !group.alwaysOpen && !open
              ? navBtnActive
              : inSection
                ? 'text-gray-900 dark:text-gray-100'
                : navBtnInactive
          )}
          title={group.label}
          aria-label={group.label}
          aria-expanded={group.alwaysOpen ? undefined : open}
          aria-controls={groupId}
        >
          <Icon d={group.icon} />
          <span className={iconOnly ? 'sr-only' : 'truncate flex-1'}>{group.label}</span>
          {!iconOnly && !group.alwaysOpen ? (
            <svg
              className={cx('w-4 h-4 flex-shrink-0 opacity-60 transition-transform duration-200', open && 'rotate-90')}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={ICON_PATHS.chevron} />
            </svg>
          ) : null}
        </button>
        <div
          id={groupId}
          className={cx(
            'grid transition-[grid-template-rows] duration-200 ease-out',
            open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
          )}
        >
          <div className="overflow-hidden">
            <div
              className={cx(
                'mt-0.5 space-y-0.5',
                !iconOnly && 'ml-4 pl-1.5 border-l border-gray-200 dark:border-white/10'
              )}
            >
              {subs.map((item) => {
                const active = activeTab === item.tab && (!item.sub || currentSub(item.tab) === item.sub);
                const unlocked = isTabUnlocked(item.tab);
                const title = lockedTitle(item.title ?? item.label, unlocked);
                return (
                  <button
                    key={item.key}
                    type="button"
                    tabIndex={open ? 0 : -1}
                    data-tour={item.sub ? `nav-${item.tab}-${item.sub}` : `nav-${item.tab}`}
                    onClick={() => openSub(item)}
                    className={cx(
                      'relative w-full text-left flex items-center gap-2 rounded-lg text-sm font-medium transition-colors',
                      iconOnly ? 'justify-center px-2 py-2' : 'px-2 py-1.5',
                      active ? navBtnActive : navBtnInactive,
                      !unlocked && 'opacity-80'
                    )}
                    title={title}
                    aria-label={title}
                    aria-current={active ? 'page' : undefined}
                  >
                    <span className="relative">
                      <Icon d={item.icon} small />
                      {iconOnly && item.tag ? (
                        <span
                          className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-primary-500 ring-2 ring-white dark:ring-gray-900"
                          aria-hidden
                        />
                      ) : null}
                    </span>
                    <span className={iconOnly ? 'sr-only' : 'truncate flex-1'}>{item.label}</span>
                    {item.tag && !iconOnly ? <Tag>{item.tag}</Tag> : null}
                    {!unlocked && !iconOnly ? lockIcon : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const goHome = () => handleTabChange(showProgram ? 'org_portal' : 'terminal');
  const homeLabel = showProgram ? 'Go to your Program' : 'Go to Home';

  const logo = (size: number) =>
    mounted ? (
      <img
        src="/SWEEP_favicon.png"
        alt=""
        width={size}
        height={size}
        className="object-contain flex-shrink-0"
        style={{ width: size, height: size }}
        onError={(e) => {
          (e.target as HTMLImageElement).style.display = 'none';
        }}
      />
    ) : (
      <span className="flex-shrink-0" style={{ width: size, height: size }} />
    );

  // isMobileNav is only known after SidebarContext's first effect; waiting for `mounted`
  // (set in the same pass) mounts the bell once, in the right place, instead of twice on phones.
  const sidebarBell = mounted && !isMobileNav && renderNotifications ? renderNotifications('sidebar') : null;

  const brandBlock = (
    <div
      className={cx(
        'flex-shrink-0 border-b border-gray-200/60 dark:border-white/10 p-2',
        iconOnly ? 'flex flex-col items-center gap-1' : 'flex items-center gap-1'
      )}
    >
      <button
        type="button"
        onClick={goHome}
        className={cx(
          'flex min-w-0 items-center gap-2 rounded-lg p-1.5 transition-colors hover:bg-gray-900/5 dark:hover:bg-white/5',
          iconOnly ? 'justify-center' : 'flex-1'
        )}
        title={homeLabel}
        aria-label={homeLabel}
      >
        {logo(28)}
        {!iconOnly ? (
          <span className="truncate text-base font-semibold text-gray-900 dark:text-gray-100">Sweep OS</span>
        ) : null}
      </button>
      {sidebarBell}
    </div>
  );

  const navLinks = (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain py-2 px-2 space-y-0.5">
        {showProgram && navGroup(PROGRAM_GROUP)}
        {shouldShowTab('terminal') && navItem('terminal', 'Home', ICON_PATHS.home)}
        {shouldShowTab('calendar') && navItem('calendar', 'Calendar', ICON_PATHS.bookCall)}
        {shouldShowTab('pipeline') && navItem('pipeline', 'Pipeline', ICON_PATHS.pipeline)}
        {navGroup(SALES_GROUP)}
        {navGroup(MARKETING_GROUP)}
        {shouldShowTab('automations') &&
          navItem('automations', 'Automations', ICON_PATHS.automations, {
            title: 'Automated email playbooks and approvals',
            badge: automationsAwaitingApproval,
          })}
        {shouldShowTab('resources') && navItem('resources', 'Resources', ICON_PATHS.resources)}
        {shouldShowTab('owner') && navItem('owner', 'Owner', ICON_PATHS.owner)}
        {isSystemOwner &&
          navItem('org_portal', 'Admin', ICON_PATHS.admin, {
            title: 'Admin: organizations, users and SOPs',
          })}
      </div>

      <div className="flex-shrink-0 p-2 border-t border-gray-200/60 dark:border-white/10 space-y-1">
        <AccountMenu
          organizationName={organizationName}
          userEmail={userEmail}
          iconOnly={iconOnly}
          active={activeTab === 'settings' || activeTab === 'intelligence'}
          canOpenIntelligence={canOpenIntelligence}
          // Settings opens on its first section by URL, so it also resets after "Switch
          // organization" left the page on Accounts.
          onOpenSettings={() => openSettingsSection('appearance')}
          onOpenIntelligence={() => handleTabChange('intelligence')}
          onSwitchOrganization={() => openSettingsSection('accounts')}
        />

        {/* Collapse only applies to the desktop rail. */}
        <button
          type="button"
          onClick={toggleCollapsed}
          className={cx(navBtnBase, btnLayout, navBtnInactive, 'hidden lg:flex')}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className="w-5 h-5 flex-shrink-0">
            {collapsed ? (
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
            ) : (
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
            )}
          </svg>
          <span className={iconOnly ? 'sr-only' : 'truncate'}>{collapsed ? 'Expand' : 'Collapse'}</span>
        </button>

        <button
          type="button"
          onClick={closeMobileNav}
          className={cx(navBtnBase, navBtnInactive, 'lg:hidden')}
          aria-label="Close menu"
        >
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden className="w-5 h-5 flex-shrink-0">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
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
          className="inline-flex items-center justify-center w-10 h-10 rounded-lg text-gray-700 dark:text-gray-200 hover:bg-gray-900/5 dark:hover:bg-white/5 transition-colors"
          aria-label="Open navigation menu"
          aria-expanded={mobileNavOpen}
          aria-controls="app-sidebar-nav"
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {logo(28)}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate leading-tight">Sweep OS</p>
            {organizationName ? (
              <p className="text-xs text-gray-500 dark:text-gray-400 truncate leading-tight">{organizationName}</p>
            ) : null}
          </div>
        </div>
        {mounted && isMobileNav && renderNotifications ? renderNotifications('topbar') : null}
      </header>

      {/* Scrim — keeps drawer from competing with main UI while open. */}
      <button
        type="button"
        aria-label="Close navigation menu"
        className={`lg:hidden fixed inset-0 z-[58] bg-black/50 backdrop-blur-[1px] transition-opacity duration-200 ${
          mobileNavOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={closeMobileNav}
        tabIndex={mobileNavOpen ? 0 : -1}
      />

      <nav
        id="app-sidebar-nav"
        className={`glass-panel fixed left-0 top-0 bottom-0 z-[60] flex flex-col border-r border-gray-200/60 dark:border-white/10 shadow-lg transition-transform duration-200 ease-out lg:transition-[width,transform] w-[min(18rem,85vw)] ${desktopWidth} ${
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
