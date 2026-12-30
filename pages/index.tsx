import { useState, useEffect, useRef, type ComponentProps } from 'react';
import { flushSync } from 'react-dom';
import { useRouter } from 'next/router';
import dynamic, { type DynamicOptionsLoadingProps } from 'next/dynamic';
import type IntelligenceSetupModalComponent from '@/components/intelligence/IntelligenceSetupModal';
import { apiClient } from '@/lib/api';
import { useVisiblePoll } from '@/lib/useVisiblePoll';
import Navbar, { type TabId } from '@/components/ui/Navbar';
import { useSidebar } from '@/contexts/SidebarContext';
import PipelineNotificationBell from '@/components/pipeline/PipelineNotificationBell';
import { DateRangeProvider } from '@/contexts/DateRangeContext';
import RestrictedTabView from '@/components/ui/RestrictedTabView';
import { parsePortalSection, parseSalesDataSub } from '@/lib/navSubs';
import { peekPendingSopLink } from '@/lib/sopLink';
import type { ConsultingTier } from '@/types/admin';
import {
  resolveLegacyTab,
  legacyTabOpensTerminal,
  legacyTabOpensPipeline,
  VALID_TAB_IDS,
} from '@/lib/tabs';
import { setPipelineGridIntent } from '@/lib/pipelineStore';
import {
  canAccessTab,
  canAccessTerminalPriorities,
  defaultTabPermissions,
  normalizeConsultingTier,
} from '@/lib/tabAccess';
import { useLoading } from '@/contexts/LoadingContext';
import { clearSessionCaches } from '@/lib/cache';
import { startOnboardingTour } from '@/lib/onboardingTour';

function TabLoading({ error, retry }: DynamicOptionsLoadingProps) {
  // next/dynamic renders this same component when the chunk import fails (network drop,
  // or old chunk hashes gone after a deploy). Show that instead of "Loading…" forever.
  if (error) {
    return (
      <div className="py-16 text-center text-sm text-gray-600 dark:text-gray-300" role="alert">
        <p>Couldn&apos;t load this tab.</p>
        <div className="mt-3 flex justify-center gap-2">
          {retry ? (
            <button
              type="button"
              onClick={retry}
              className="rounded-md border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50 dark:border-white/15 dark:hover:bg-white/5"
            >
              Retry
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50 dark:border-white/15 dark:hover:bg-white/5"
          >
            Reload page
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="py-16 text-center text-sm text-gray-500 dark:text-gray-400" role="status">
      Loading…
    </div>
  );
}

type SetupModalProps = ComponentProps<typeof IntelligenceSetupModalComponent>;

/** Stands in when the setup modal's chunk fails: defer setup for this visit so the tour can run. */
function SetupModalUnavailable({ onLater }: SetupModalProps) {
  useEffect(() => {
    onLater();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- defer once on mount
  }, []);
  return null;
}

// Each tab is its own chunk, fetched the first time it opens, so the first page load
// carries only the shell and the tab the user lands on.
const TerminalDashboard = dynamic(() => import('@/components/terminal/TerminalDashboard'), { loading: TabLoading });
const PipelineDashboard = dynamic(() => import('@/components/pipeline/PipelineDashboard'), { loading: TabLoading });
const FunnelListPanel = dynamic(() => import('@/components/FunnelListPanel'), { loading: TabLoading });
const FunnelDashboard = dynamic(() => import('@/components/funnels/FunnelDashboard'), { loading: TabLoading });
const AdminPanel = dynamic(() => import('@/components/AdminPanel'), { loading: TabLoading });
const SettingsPanel = dynamic(() => import('@/components/ui/SettingsPanel'), { loading: TabLoading });
const IntelligencePanel = dynamic(() => import('@/components/ui/IntelligencePanel'), { loading: TabLoading });
const ContentStudioPanel = dynamic(() => import('@/components/ui/ContentStudioPanel'), { loading: TabLoading });
const SalesDataPanel = dynamic(() => import('@/components/ui/SalesDataPanel'), { loading: TabLoading });
const ResourcesPanel = dynamic(() => import('@/components/ui/ResourcesPanel'), { loading: TabLoading });
const AutomationsTab = dynamic(() => import('@/components/automations/AutomationsTab'), { loading: TabLoading });
const CalendarTab = dynamic(() => import('@/components/calendar/CalendarTab'), { loading: TabLoading });
const SweepSetterTab = dynamic(() => import('@/components/sweep-setter/SweepSetterTab'), { loading: TabLoading });
const OrgPortalPanel = dynamic(() => import('@/components/portal/OrgPortalPanel'), { loading: TabLoading });
const IntelligenceSetupModal = dynamic<SetupModalProps>(() =>
  import('@/components/intelligence/IntelligenceSetupModal').catch(() => ({ default: SetupModalUnavailable }))
);

/**
 * Start fetching the landing tab's chunk while /auth/me is still in flight, so the
 * split costs no extra wait on the first load. Same paths as above: one chunk each.
 */
function preloadTab(tab: TabId): void {
  const loaders: Partial<Record<TabId, () => Promise<unknown>>> = {
    terminal: () => import('@/components/terminal/TerminalDashboard'),
    pipeline: () => import('@/components/pipeline/PipelineDashboard'),
    funnels: () => import('@/components/FunnelListPanel'),
    content_studio: () => import('@/components/ui/ContentStudioPanel'),
    call_library: () => import('@/components/ui/SalesDataPanel'),
    automations: () => import('@/components/automations/AutomationsTab'),
    calendar: () => import('@/components/calendar/CalendarTab'),
    sweep_setter: () => import('@/components/sweep-setter/SweepSetterTab'),
    resources: () => import('@/components/ui/ResourcesPanel'),
    settings: () => import('@/components/ui/SettingsPanel'),
    intelligence: () => import('@/components/ui/IntelligencePanel'),
    org_portal: () => import('@/components/portal/OrgPortalPanel'),
    owner: () => import('@/components/AdminPanel'),
  };
  void loaders[tab]?.().catch(() => {
    /* the tab's own dynamic() load shows its error state (TabLoading) with Retry */
  });
}

export default function Dashboard() {
  const router = useRouter();
  const { setLoading: setGlobalLoading } = useLoading();
  const { mainPaddingClass, callLibraryPaddingClass, mobileTopPaddingClass } = useSidebar();
  const salesDataSub = parseSalesDataSub(router.query.sub);
  
  // Tab ids are centralized in lib/tabs.ts (Navbar imports the same type).
  type DashboardTabId = TabId;

  const getInitialTab = (): DashboardTabId => {
    if (typeof window === 'undefined') return 'terminal';
    if (sessionStorage.getItem('newSession') === '1') {
      sessionStorage.removeItem('newSession');
      sessionStorage.setItem('terminalSyncOnLoad', '1');
      return 'terminal';
    }
    let savedTab = localStorage.getItem('activeTab');
    if (savedTab === 'calcom') {
      localStorage.setItem('activeTab', 'calendar');
      return 'calendar';
    }
    if (savedTab === 'stripe' || savedTab === 'finances') {
      localStorage.setItem('activeTab', 'terminal');
      return 'terminal';
    }
    if (savedTab && legacyTabOpensTerminal(savedTab)) {
      return 'terminal';
    }
    if (savedTab && legacyTabOpensPipeline(savedTab)) {
      return 'pipeline';
    }
    if (savedTab === 'brevo' || savedTab === 'integrations') {
      localStorage.setItem('activeTab', 'settings');
      sessionStorage.setItem('openSettingsIntegrations', '1');
      return 'settings';
    }
    const resolved = resolveLegacyTab(savedTab);
    if (resolved) return resolved;
    return 'terminal';
  };

  const [activeTab, setActiveTab] = useState<DashboardTabId>('terminal');
  /** Pipeline board mounts on first visit and stays mounted for instant return. */
  const [pipelineMounted, setPipelineMounted] = useState(false);
  /** KPI Command Center stays mounted after first visit to avoid cold-load flicker. */
  const [loading, setLoadingState] = useState(true);
  const [isOwner, setIsOwner] = useState(false);
  /** Platform operators (sudo / Sweep Internal admin|owner) — see AdminPanel on org portal. */
  const [isSystemOwner, setIsSystemOwner] = useState(false);
  const [isMainOrg, setIsMainOrg] = useState(false);
  const [userRole, setUserRole] = useState<string>('member'); // Track user role for permission checks
  const [tabPermissions, setTabPermissions] = useState<Record<string, boolean>>(() =>
    defaultTabPermissions()
  );
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [organizationName, setOrganizationName] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [automationsAwaitingApproval, setAutomationsAwaitingApproval] = useState(0);
  const [consultingTier, setConsultingTier] = useState<ConsultingTier | null>(null);
  // Client SOP library: a right-hand rail available on every dashboard tab.
  const [bookingUrl, setBookingUrl] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [onboardingCallBooked, setOnboardingCallBooked] = useState(true);
  const [onboardingTourComplete, setOnboardingTourComplete] = useState(true);
  // New-org Intelligence setup modal (server decides: flagged org, owner/admin, not finished).
  const [intelSetupPending, setIntelSetupPending] = useState(false);
  const [intelSetupStep, setIntelSetupStep] = useState<number | null>(null);
  // "Finish later" hides it for this session; the server still has it pending for next time.
  const [intelSetupDeferred, setIntelSetupDeferred] = useState(false);

  // Read tab from localStorage only after mount. Loading shell is shown until auth
  // finishes, so useEffect is enough and avoids SSR useLayoutEffect hydration warnings.
  useEffect(() => {
    // A URL tab (funnel create lands on /?tab=funnels&funnelId=) beats the last
    // saved tab. Reading localStorage first sent the new funnel back to Terminal.
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlFunnel = params.get('funnelId');
      const urlTab = params.get('tab');
      if (urlFunnel || urlTab === 'funnels') {
        // A funnel or channel link opens a dashboard, not the funnel list.
        const channel = params.get('channel');
        void (urlFunnel || channel === 'organic' || channel === 'paid'
          ? import('@/components/funnels/FunnelDashboard')
          : import('@/components/FunnelListPanel')
        ).catch(() => {});
        setActiveTab('funnels');
        return;
      }
      if (urlTab && VALID_TAB_IDS.includes(urlTab as TabId)) {
        const resolved = (urlTab === 'kpi_command_center' ? 'funnels' : urlTab) as DashboardTabId;
        // Team KPIs links land on Funnels → Organic, which is the funnel dashboard.
        if (urlTab === 'kpi_command_center') void import('@/components/funnels/FunnelDashboard').catch(() => {});
        else preloadTab(resolved);
        setActiveTab(resolved);
        setPipelineMounted(resolved === 'pipeline');
        return;
      }
    }
    const tab = getInitialTab();
    preloadTab(tab);
    setActiveTab(tab);
    setPipelineMounted(tab === 'pipeline');
  }, []);

  // Persist tab so refresh keeps the same tab (new session after login still starts on terminal via newSession flag)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('activeTab', activeTab);
    }
  }, [activeTab]);

  // Navbar clears global loading on tab change; no blocking overlay on switch.
  useEffect(() => {
    setGlobalLoading(false);
  }, [activeTab, setGlobalLoading]);

  useEffect(() => {
    if (activeTab === 'pipeline') setPipelineMounted(true);
  }, [activeTab]);

  // Lightweight poll for awaiting-approval automation jobs so the navbar badge stays fresh.
  // Every open tab of every user runs it, so it pauses while the tab is hidden and catches up
  // when the tab is shown again.
  const automationsBadgeMountedRef = useRef(true);
  useEffect(() => {
    automationsBadgeMountedRef.current = true;
    return () => {
      automationsBadgeMountedRef.current = false;
    };
  }, []);
  useVisiblePoll(async () => {
    try {
      const health = await apiClient.getAutomationDispatcherHealth();
      if (automationsBadgeMountedRef.current) {
        setAutomationsAwaitingApproval(health?.awaiting_approval || 0);
      }
    } catch {
      if (automationsBadgeMountedRef.current) setAutomationsAwaitingApproval(0);
    }
  }, 30000);

  useEffect(() => {
    let isMounted = true;
    
    // Check authentication, admin status, and tab permissions
    const checkAuth = async () => {
      try {
        const user = await apiClient.getCurrentUser();
        if (!isMounted) return;

        if (user.id) setCurrentUserId(String(user.id));
        setUserEmail(typeof user.email === 'string' && user.email ? user.email : null);
        const uOnboard = user as {
          onboarding_call_booked?: boolean;
          onboarding_tour_completed?: boolean;
          intelligence_setup_pending?: boolean;
          onboarding_intelligence_step?: number | null;
        };
        setOnboardingCallBooked(uOnboard.onboarding_call_booked !== false);
        setOnboardingTourComplete(uOnboard.onboarding_tour_completed !== false);
        setIntelSetupPending(uOnboard.intelligence_setup_pending === true);
        setIntelSetupStep(uOnboard.onboarding_intelligence_step ?? null);
        const userIsOwner = String(user.role || '').toLowerCase().trim() === 'owner';
        setIsOwner(userIsOwner);
        const systemOwner = Boolean((user as { is_system_owner?: boolean }).is_system_owner);
        setIsSystemOwner(systemOwner);
        // System owners' org_portal (and saved owner tab) is the Admin panel.
        if (systemOwner) void import('@/components/AdminPanel').catch(() => {});
        const normalizedRole = String(user.role || 'member').toLowerCase().trim();
        setUserRole(normalizedRole);

        const MAIN_ORG_ID = '00000000-0000-0000-0000-000000000001';
        setIsMainOrg(user.org_id === MAIN_ORG_ID);

        // Show the shell immediately; permissions and org name can hydrate after.
        setLoadingState(false);

        const u = user as {
          org_id?: string;
          org_name?: string | null;
          email?: string;
          consulting_tier?: string | null;
          booking_url?: string | null;
        };
        const tier = u.consulting_tier;
        setConsultingTier(normalizeConsultingTier(tier));
        setBookingUrl(u.booking_url ?? null);
        if (u.org_name) {
          setOrganizationName(u.org_name);
        } else if (u.email && u.org_id) {
          apiClient
            .getUserOrganizations(u.email)
            .then((orgs) => {
              if (!isMounted) return;
              const match = Array.isArray(orgs)
                ? orgs.find((o: { id: string }) => String(o.id) === String(u.org_id))
                : null;
              setOrganizationName(match?.name ?? null);
            })
            .catch(() => {
              if (isMounted) setOrganizationName(null);
            });
        }

        apiClient.getMyTabPermissions().then(
          (permissions) => {
            if (isMounted) setTabPermissions(permissions as Record<string, boolean>);
          },
          (permError) => {
            console.warn('Failed to load tab permissions, using defaults:', permError);
            if (isMounted) setTabPermissions(defaultTabPermissions());
          }
        );

        apiClient.getTerminalSummary().catch(() => {});
      } catch (error: any) {
        // Suppress console errors for auth failures - they're handled gracefully
        const isAuthError = error.response?.status === 401 || error.code === 'ERR_NETWORK' || error.response?.status === 403;
        
        if (!isAuthError) {
          console.error('Auth check failed:', error);
        }
        
        if (isMounted) {
          // Handle auth errors gracefully - redirect without showing errors
          if (isAuthError) {
            clearSessionCaches();
            const Cookies = require('js-cookie');
            Cookies.remove('access_token');
            // Redirect to login immediately
            if (typeof window !== 'undefined') {
              window.location.href = '/login';
            }
            return; // Don't update state, just redirect
          } else {
            // For other errors, still show the UI but with defaults
            const defaultPermissions = defaultTabPermissions();
            setTabPermissions(defaultPermissions);
            setLoadingState(false);
          }
        }
      }
    };

    // Run auth check immediately
    checkAuth();
    const loadingSafety = window.setTimeout(() => {
      if (isMounted) setLoadingState(false);
    }, 8000);

    return () => {
      isMounted = false;
      window.clearTimeout(loadingSafety);
    };
  }, []); // Only run once on mount

  // Prevent sticky deep-links (esp. KPI ?tab=&view=) from re-forcing activeTab on every
  // router.query identity change while the URL is unchanged.
  const lastConsumedDeepLinkRef = useRef<string | null>(null);

  useEffect(() => {
    // Handle query parameters after router is ready
    if (!router.isReady) return;

    const { tab, stripe_connected, stripe_error, error_description, brevo_connected, brevo_error, google, google_error } = router.query;

    // Google account connect return → Settings > Profile (keep query for SettingsPanel toast)
    if (google === 'connected' || (typeof google_error === 'string' && google_error)) {
      setActiveTab('settings');
      if (google === 'connected') {
        setNotification({ type: 'success', message: 'Google account connected successfully.' });
        setTimeout(() => setNotification(null), 5000);
      } else if (typeof google_error === 'string') {
        const msg =
          (typeof router.query.message === 'string' && router.query.message) ||
          google_error.replace(/_/g, ' ');
        setNotification({ type: 'error', message: msg });
        setTimeout(() => setNotification(null), 7000);
      }
      // Do not strip query here — SettingsPanel reads section/google and cleans up
      return;
    }
    
    // Handle OAuth callback parameters first (they may also set the tab)
    if (stripe_connected === 'true') {
      setNotification({ type: 'success', message: 'Stripe connected successfully! Syncing customers...' });
      setActiveTab('terminal');
      // Clear query params
      router.replace('/', undefined, { shallow: true });
      // Dispatch event to refresh clients list
      window.dispatchEvent(new Event('stripe-connected'));
      // Wait for sync to complete, then reload
      setTimeout(() => {
        // Force reload to refresh both Stripe dashboard and clients
        window.location.reload();
      }, 6000); // Increased to 6 seconds to allow sync to complete
      return;
    } else if (stripe_error) {
      const errorMsg = error_description || 'Failed to connect Stripe';
      setNotification({ type: 'error', message: `Stripe connection error: ${errorMsg}` });
      setActiveTab('terminal');
      router.replace('/', undefined, { shallow: true });
      setTimeout(() => setNotification(null), 5000);
      return;
    } else if (brevo_connected === 'true') {
      setNotification({ type: 'success', message: 'Brevo connected successfully!' });
      setActiveTab('settings');
      router.replace(
        { pathname: '/', query: { tab: 'settings', section: 'integrations' } },
        undefined,
        { shallow: true }
      );
      setTimeout(() => setNotification(null), 5000);
      return;
    } else if (brevo_error) {
      const errorMsg = error_description || 'Failed to connect Brevo';
      setNotification({ type: 'error', message: `Brevo connection error: ${errorMsg}` });
      setActiveTab('settings');
      router.replace(
        { pathname: '/', query: { tab: 'settings', section: 'integrations' } },
        undefined,
        { shallow: true }
      );
      setTimeout(() => setNotification(null), 5000);
      return;
    }
    
    // Deep-link: /?funnelId=… without tab → open Funnels tab + normalize URL
    const rawFunnelId = router.query.funnelId;
    if (!tab && rawFunnelId && typeof rawFunnelId === 'string') {
      setActiveTab('funnels');
      router.replace({ pathname: '/', query: { tab: 'funnels', funnelId: rawFunnelId } }, undefined, { shallow: true });
      return;
    }

    // Handle standalone tab navigation (only if no OAuth params)
    if (tab && typeof tab === 'string') {
      if (tab === 'performance') {
        setActiveTab('terminal');
        router.replace('/', undefined, { shallow: true });
        return;
      }
      if (tab === 'clients') {
        setActiveTab('pipeline');
        router.replace('/', undefined, { shallow: true });
        return;
      }
      if (tab === 'calcom' || (tab === 'terminal' && router.query.sub === 'bookings')) {
        // Home's Bookings section moved to the Calendar tab's List view.
        if (tab === 'terminal') localStorage.setItem('calendar_view', 'list');
        setActiveTab('calendar');
        router.replace({ pathname: '/', query: { tab: 'calendar' } }, undefined, { shallow: true });
        return;
      }
      if (tab === 'stripe' || tab === 'finances') {
        setActiveTab('terminal');
        router.replace('/', undefined, { shallow: true });
        return;
      }
      if (tab === 'brevo' || tab === 'integrations') {
        setActiveTab('settings');
        const nextQuery: Record<string, string> = { tab: 'settings', section: 'integrations' };
        // Keep each OAuth return result (and its reason) so the Integrations panel can show it.
        let returnedWithError = false;
        for (const key of ['instagram', 'instagram_dm', 'meta_ads']) {
          const value = router.query[key];
          if (value === 'connected' || value === 'error') {
            nextQuery[key] = value;
            if (value === 'error') returnedWithError = true;
          }
        }
        if (returnedWithError && typeof router.query.reason === 'string' && router.query.reason) {
          nextQuery.reason = router.query.reason;
        }
        router.replace({ pathname: '/', query: nextQuery }, undefined, { shallow: true });
        return;
      }
      if (VALID_TAB_IDS.includes(tab as TabId)) {
        const tabValue = tab as TabId;
        const rawFid = router.query.funnelId;
        const viewParam = typeof router.query.view === 'string' ? router.query.view : '';
        const fidParam = typeof rawFid === 'string' ? rawFid : '';
        const subParam = typeof router.query.sub === 'string' ? router.query.sub : '';
        const clientKey = typeof router.query.client === 'string' ? router.query.client : '';
        const consumeKey = `${tabValue}|${viewParam}|${fidParam}|${subParam}|${clientKey}`;
        // Same deep-link already applied — do not re-setActiveTab (would fight navbar clicks
        // while sticky ?tab=kpi_command_center&view=… remains in the URL).
        if (lastConsumedDeepLinkRef.current === consumeKey) {
          return;
        }
        lastConsumedDeepLinkRef.current = consumeKey;
        // Email links (weekly report, daily follow-ups): ?tab=pipeline&client=<id> opens that
        // client's drawer, as the bell does. The client is fetched org-scoped by the board.
        const clientParam = typeof router.query.client === 'string' ? router.query.client : '';
        if (tabValue === 'pipeline' && /^[0-9a-f-]{36}$/i.test(clientParam)) {
          setPipelineGridIntent({ openClientId: clientParam });
        }
        if (tabValue === 'kpi_command_center') {
          // Team KPIs was folded into Funnels → Organic (team cards under the calendar).
          setActiveTab('funnels');
          router.replace({ pathname: '/', query: { tab: 'funnels', channel: 'organic' } }, undefined, { shallow: true });
          return;
        }
        setActiveTab(tabValue);
        if (tabValue === 'funnels' && fidParam) {
          const funnelView = typeof router.query.funnelView === 'string' ? router.query.funnelView : undefined;
          router.replace(
            { pathname: '/', query: { tab: 'funnels', funnelId: fidParam, ...(funnelView ? { funnelView } : {}) } },
            undefined,
            { shallow: true }
          );
        } else if (tabValue === 'settings' && (router.query.section || router.query.google || router.query.google_error)) {
          // Keep settings deep-link query for SettingsPanel
        } else if (tabValue === 'funnels' && (router.query.channel || router.query.funnelView)) {
          // Keep ?tab=funnels&channel=… / &funnelView=snapshots for FunnelDashboard's preselect.
        } else if (tabValue === 'content_studio') {
          // Keep ?tab=content_studio&sub=… for Marketing Intel (Organic | Ads).
          // Stripping the query here snapped every sub-tab click back to Overview.
        } else if (tabValue === 'call_library') {
          // Keep ?sub=… for Sales Data (Sales Dashboard | Call Library) and the &call=… preselect.
        } else if (tabValue === 'sweep_setter' && typeof router.query.thread === 'string') {
          // Keep ?thread=<id> for the inbox (evidence chips link to a DM thread); the inbox clears it.
        } else if (tabValue === 'terminal' && subParam === 'money') {
          // Keep ?sub=money for Home's Money section.
        } else if (tabValue === 'org_portal' && subParam) {
          // Keep ?sub=roadmap|learning|book_call for the consulting Program.
        } else {
          lastConsumedDeepLinkRef.current = null;
          router.replace('/', undefined, { shallow: true });
        }
      }
    } else {
      lastConsumedDeepLinkRef.current = null;
    }
  }, [router.isReady, router.query]);

  useEffect(() => {
    if (!router.isReady) return;
    // URL is the source of truth until the deep-link effect applies tab=funnels.
    // activeTab is still the saved tab on that first pass and used to strip funnelId.
    if (router.query.tab === 'funnels') return;
    if (activeTab === 'funnels') return;
    if (router.query.funnelId) {
      router.replace({ pathname: '/', query: { tab: activeTab } }, undefined, { shallow: true });
    }
  }, [activeTab, router.isReady, router.query.tab, router.query.funnelId, router.replace]);

  // Clear sticky KPI deep-link when leaving the KPI tab so it cannot override later navigation.
  useEffect(() => {
    if (!router.isReady) return;
    if (activeTab === 'kpi_command_center') return;
    if (router.query.tab === 'kpi_command_center' || router.query.view != null) {
      lastConsumedDeepLinkRef.current = null;
      void router.replace('/', undefined, { shallow: true });
    }
  }, [activeTab, router.isReady, router.query.tab, router.query.view, router.replace]);

  // System owners open Owner Panel via logo/org_portal — redirect legacy owner tab.
  useEffect(() => {
    if (loading || !isSystemOwner) return;
    if (activeTab === 'owner') {
      setActiveTab('org_portal');
      setGlobalLoading(false);
    }
  }, [loading, activeTab, isSystemOwner, setGlobalLoading]);

  // Shared SOP link (/?sop=…): system owners' SOP library lives in the Owner Panel, and
  // everyone else's rail is hidden on the owner tab, so move to where the drawer is.
  useEffect(() => {
    if (loading || !router.isReady || !peekPendingSopLink()) return;
    // The SOP library lives in Program -> Learning (system owners: the Owner Panel).
    if (isSystemOwner) {
      if (activeTab !== 'org_portal') setActiveTab('org_portal');
    } else if (hasTabAccess('org_portal')) {
      void router.replace({ pathname: '/', query: { tab: 'org_portal', sub: 'learning' } }, undefined, { shallow: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, router.isReady, isSystemOwner]);

  // Shared by the Navbar's own clicks and the onboarding tour, so the tour opens
  // the real tab content behind each step instead of just pointing at the button.
  // Never early-return on `activeTab` — the tour captures this callback once, so a
  // stale `activeTab === 'settings'` would skip re-opening Settings after other tabs.
  const handleTabChange = (tab: TabId) => {
    if (tab === 'settings') {
      flushSync(() => setActiveTab('settings'));
    } else {
      setActiveTab(tab);
      if (router.query.tab || router.query.view || router.query.funnelId || router.query.sub) {
        lastConsumedDeepLinkRef.current = null;
        void router.replace('/', undefined, { shallow: true });
      }
    }
  };
  const handleTabChangeRef = useRef(handleTabChange);
  handleTabChangeRef.current = handleTabChange;

  // First-run product tour — once per org-user (DB flag), after gated forms + call booking.
  const tourStartedRef = useRef(false);
  useEffect(() => {
    // The Intelligence setup modal (new orgs only) comes first; the tour waits until it closes.
    // Same condition that renders the modal, so a user who can never see it still gets the tour.
    const intelSetupShowing = intelSetupPending && !intelSetupDeferred && !isSystemOwner;
    if (loading || !currentUserId || !onboardingCallBooked || onboardingTourComplete || intelSetupShowing) return;
    if (tourStartedRef.current) return;
    tourStartedRef.current = true;
    const timer = setTimeout(() => {
      startOnboardingTour(
        { isOwner: isOwner && isMainOrg && !isSystemOwner, userRole, consultingTier, isSystemOwner },
        {
          onDone: () => {
            void apiClient.completeOnboardingForm('product_tour').catch(() => {});
          },
          onNavigateToTab: (tab) => handleTabChangeRef.current(tab),
        }
      );
    }, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, currentUserId, onboardingCallBooked, onboardingTourComplete, intelSetupPending, intelSetupDeferred, isOwner, isMainOrg, userRole, consultingTier, isSystemOwner]);

  // Integrations live under Settings → Integrations.
  useEffect(() => {
    if (loading) return;
    const openIntegrations = sessionStorage.getItem('openSettingsIntegrations') === '1';
    if (openIntegrations) sessionStorage.removeItem('openSettingsIntegrations');
    if (activeTab === 'integrations' || openIntegrations) {
      setActiveTab('settings');
      void router.replace(
        { pathname: '/', query: { tab: 'settings', section: 'integrations' } },
        undefined,
        { shallow: true }
      );
      setGlobalLoading(false);
    }
  }, [loading, activeTab, router, setGlobalLoading]);

  // Refresh consulting portal fields when opening the portal (booking URL can change after admin save).
  useEffect(() => {
    if (loading || activeTab !== 'org_portal' || isSystemOwner) return;
    let cancelled = false;
    void apiClient
      .getCurrentUser()
      .then((user) => {
        if (cancelled) return;
        const u = user as {
          org_name?: string | null;
          consulting_tier?: string | null;
          booking_url?: string | null;
        };
        const tier = u.consulting_tier;
        setConsultingTier(normalizeConsultingTier(tier));
        setBookingUrl(typeof u.booking_url === 'string' && u.booking_url.trim() ? u.booking_url.trim() : null);
        if (u.org_name) setOrganizationName(u.org_name);
      })
      .catch(() => {
        /* keep existing portal props */
      });
    return () => {
      cancelled = true;
    };
  }, [loading, activeTab, isSystemOwner]);

  // A saved/linked ?tab=owner for someone who can't see the Owner tab (see
  // showOwnerPanel below) would otherwise render an empty page.
  useEffect(() => {
    // Wait for the user itself (not just the loading flag, which a safety timer can
    // clear early) so a slow /auth/me does not bounce a main-org owner off the tab.
    // System owners are sent to their Owner Panel (org_portal) by the effect above.
    if (!currentUserId || activeTab !== 'owner' || isSystemOwner) return;
    if (!(isOwner && isMainOrg)) setActiveTab('terminal');
  }, [currentUserId, activeTab, isOwner, isMainOrg, isSystemOwner]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
        <div className="text-gray-500 dark:text-gray-400">Loading...</div>
      </div>
    );
  }

  // The Owner tab renders the platform admin panel, whose API (require_admin) only
  // answers for the main org. Owners of any other org would get an error card, so the
  // tab exists only for main-org owners. System owners use the Owner Panel instead.
  const showOwnerPanel = isOwner && isMainOrg && !isSystemOwner;

  // Check if current tab is accessible
  const hasTabAccess = (tab: string): boolean =>
    canAccessTab(tab, {
      isOwner,
      userRole,
      tabPermissions,
      consultingTier,
      isSystemOwner,
    });

  const showTerminalPriorities = canAccessTerminalPriorities(tabPermissions);

  // AdminPanel (owner tab) mounts its own SOP rail; system owners use theirs in the Owner Panel.

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <Navbar 
        activeTab={activeTab} 
        onTabChange={handleTabChange}
        isOwner={showOwnerPanel}
        tabPermissions={tabPermissions}
        userRole={userRole || 'member'}
        organizationName={organizationName}
        userEmail={userEmail}
        automationsAwaitingApproval={automationsAwaitingApproval}
        consultingTier={consultingTier}
        isSystemOwner={isSystemOwner}
        renderNotifications={
          hasTabAccess('pipeline')
            ? (placement) => (
                <PipelineNotificationBell
                  placement={placement}
                  onOpenPipeline={() => handleTabChange('pipeline')}
                />
              )
            : undefined
        }
      />

      {notification && (
        <div className={`fixed top-[calc(var(--app-mobile-topbar-height,0px)+env(safe-area-inset-top,0px)+0.75rem)] right-3 z-[65] p-3 sm:p-4 rounded-lg shadow-lg max-w-[min(24rem,calc(100vw-1.5rem))] lg:top-4 ${
          notification.type === 'success' 
            ? 'bg-green-500 dark:bg-green-600 text-white' 
            : 'bg-red-500 dark:bg-red-600 text-white'
        }`}>
          <div className="flex items-center justify-between">
            <span>{notification.message}</span>
            <button
              onClick={() => setNotification(null)}
              className="ml-4 text-white hover:text-gray-200"
              aria-label="Close notification"
            >
              ×
            </button>
          </div>
        </div>
      )}

      <div
        className={`min-w-0 w-full min-h-[100dvh] transition-[padding] duration-300 ease-out ${mobileTopPaddingClass} ${
          activeTab === 'call_library' && salesDataSub === 'library' ? callLibraryPaddingClass : mainPaddingClass
        }`}
      >
        {/* One page container for every tab: same padding and left edge. Only the Pipeline
            board, which scrolls sideways, uses the full width on very wide screens. */}
        <main
          className={`min-w-0 w-full mx-auto px-3 sm:px-4 lg:px-6 py-3 sm:py-6 overflow-x-hidden ${
            activeTab === 'pipeline' ? 'max-w-none' : 'max-w-[1600px]'
          }`}
        >
        {activeTab === 'terminal' && (
          hasTabAccess('terminal') ? (
            <TerminalDashboard showPriorities={showTerminalPriorities} canOpenSales={hasTabAccess('call_library')} />
          ) : (
            <RestrictedTabView tabName="terminal" />
          )
        )}

        {hasTabAccess('pipeline') && pipelineMounted ? (
          <div className={activeTab === 'pipeline' ? undefined : 'hidden'} aria-hidden={activeTab !== 'pipeline'}>
            <PipelineDashboard isActive={activeTab === 'pipeline'} />
          </div>
        ) : activeTab === 'pipeline' ? (
          <RestrictedTabView tabName="pipeline" />
        ) : null}

        {activeTab === 'funnels' && (
          hasTabAccess('funnels') ? (
            // Pick a card (Organic or a funnel) to open its dashboard; no pick = the cards.
            router.isReady &&
            ((typeof router.query.funnelId === 'string' && router.query.funnelId) ||
              router.query.channel === 'organic' ||
              router.query.channel === 'paid') ? (
              // One date range for the Funnels tab (every funnel dashboard + Organic).
              <DateRangeProvider storageKey="funnels" defaultPreset="this_month">
                <FunnelDashboard
                  initialFunnelId={typeof router.query.funnelId === 'string' && router.query.funnelId ? router.query.funnelId : null}
                  initialChannel={router.query.channel === 'organic' || router.query.channel === 'paid' ? router.query.channel : null}
                  onBack={() => {
                    router.replace({ pathname: '/', query: { tab: 'funnels' } }, undefined, { shallow: true });
                  }}
                />
              </DateRangeProvider>
            ) : (
              <FunnelListPanel />
            )
          ) : (
            <RestrictedTabView tabName="funnels" />
          )
        )}

        {activeTab === 'content_studio' && (
          hasTabAccess('content_studio') ? (
            <ContentStudioPanel />
          ) : (
            <RestrictedTabView tabName="content_studio" />
          )
        )}

        {activeTab === 'call_library' && (
          hasTabAccess('call_library') ? (
            <SalesDataPanel sub={salesDataSub} />
          ) : (
            <RestrictedTabView tabName="call_library" />
          )
        )}


        {activeTab === 'resources' && (
          hasTabAccess('resources') ? (
            <ResourcesPanel />
          ) : (
            <RestrictedTabView tabName="resources" />
          )
        )}

        {activeTab === 'org_portal' && (
          isSystemOwner ? (
            <AdminPanel />
          ) : hasTabAccess('org_portal') ? (
            <OrgPortalPanel
              organizationName={organizationName}
              consultingTier={consultingTier}
              bookingUrl={bookingUrl}
              isActive={activeTab === 'org_portal'}
              section={parsePortalSection(router.query.tab === 'org_portal' ? router.query.sub : undefined)}
              onSectionChange={(sub) => {
                void router.replace({ pathname: '/', query: { tab: 'org_portal', sub } }, undefined, { shallow: true });
              }}
            />
          ) : (
            <RestrictedTabView tabName="org_portal" />
          )
        )}

        {activeTab === 'owner' && showOwnerPanel && (
          <AdminPanel />
        )}

        {activeTab === 'intelligence' && (
          hasTabAccess('intelligence') ? (
            <div className="w-full">
              <IntelligencePanel onOpenAutomations={() => setActiveTab('automations')} />
            </div>
          ) : (
            <RestrictedTabView tabName="intelligence" />
          )
        )}

        {activeTab === 'sweep_setter' && (
          <div className="w-full">
            <SweepSetterTab />
          </div>
        )}

        {activeTab === 'calendar' && (
          <div className="w-full">
            <CalendarTab />
          </div>
        )}

        {activeTab === 'automations' && (
          hasTabAccess('automations') ? (
            <div className="w-full">
              <AutomationsTab />
            </div>
          ) : (
            <RestrictedTabView tabName="automations" />
          )
        )}

        {activeTab === 'settings' && (
          hasTabAccess('settings') ? (
            <div className="w-full">
              <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-6">Settings</h2>
              <SettingsPanel
                isOwner={isOwner}
                showOwnerTab={showOwnerPanel}
                userRole={userRole}
                consultingTier={consultingTier}
                isSystemOwner={isSystemOwner}
                onNavigateToTab={handleTabChange}
              />
            </div>
          ) : (
            <RestrictedTabView tabName="settings" />
          )
        )}
        </main>
      </div>

      {!loading && onboardingCallBooked && intelSetupPending && !intelSetupDeferred && !isSystemOwner ? (
        <IntelligenceSetupModal
          initialStep={intelSetupStep}
          onDone={() => setIntelSetupPending(false)}
          onLater={() => setIntelSetupDeferred(true)}
        />
      ) : null}
    </div>
  );
}

export async function getServerSideProps() {
  return { props: {} };
}

