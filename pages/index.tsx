import { useState, useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { useRouter } from 'next/router';
import { apiClient } from '@/lib/api';
import Navbar, { type TabId } from '@/components/ui/Navbar';
import { useSidebar } from '@/contexts/SidebarContext';
import TerminalDashboard from '@/components/terminal/TerminalDashboard';
import PipelineDashboard from '@/components/pipeline/PipelineDashboard';
import PipelineNotificationBell from '@/components/pipeline/PipelineNotificationBell';
import FunnelListPanel from '@/components/FunnelListPanel';
import FunnelDashboard from '@/components/funnels/FunnelDashboard';
import { DateRangeProvider } from '@/contexts/DateRangeContext';
import AdminPanel from '@/components/AdminPanel';
import RestrictedTabView from '@/components/ui/RestrictedTabView';
import SettingsPanel from '@/components/ui/SettingsPanel';
import IntelligencePanel from '@/components/ui/IntelligencePanel';
import ContentStudioPanel from '@/components/ui/ContentStudioPanel';
import SalesDataPanel, { parseSalesDataSub } from '@/components/ui/SalesDataPanel';
import ResourcesPanel from '@/components/ui/ResourcesPanel';
import AutomationsTab from '@/components/automations/AutomationsTab';
import SweepSetterTab from '@/components/sweep-setter/SweepSetterTab';
import OrgPortalPanel, { parsePortalSection } from '@/components/portal/OrgPortalPanel';
import PortalSopDrawer, {
  SOP_DRAWER_WIDTH_COLLAPSED,
  SOP_DRAWER_WIDTH_OPEN,
} from '@/components/portal/PortalSopDrawer';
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
import IntelligenceSetupModal from '@/components/intelligence/IntelligenceSetupModal';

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
    if (savedTab === 'stripe' || savedTab === 'finances' || savedTab === 'calcom') {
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
  const [automationsAwaitingApproval, setAutomationsAwaitingApproval] = useState(0);
  const [consultingTier, setConsultingTier] = useState<ConsultingTier | null>(null);
  // Client SOP library: a right-hand rail available on every dashboard tab.
  const [sopDrawerOpen, setSopDrawerOpen] = useState(false);
  const [sopTargetId, setSopTargetId] = useState<string | null>(null);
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
        setActiveTab('funnels');
        return;
      }
      if (urlTab && VALID_TAB_IDS.includes(urlTab as TabId)) {
        const resolved = (urlTab === 'kpi_command_center' ? 'funnels' : urlTab) as DashboardTabId;
        setActiveTab(resolved);
        setPipelineMounted(resolved === 'pipeline');
        return;
      }
    }
    const tab = getInitialTab();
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

  // Lightweight poll for awaiting-approval automation jobs so the navbar badge stays fresh
  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try {
        const health = await apiClient.getAutomationDispatcherHealth();
        if (!cancelled) {
          setAutomationsAwaitingApproval(health?.awaiting_approval || 0);
        }
      } catch {
        if (!cancelled) setAutomationsAwaitingApproval(0);
      }
    };
    refresh();
    const id = setInterval(refresh, 30000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    
    // Check authentication, admin status, and tab permissions
    const checkAuth = async () => {
      try {
        const user = await apiClient.getCurrentUser();
        if (!isMounted) return;

        if (user.id) setCurrentUserId(String(user.id));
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
        setIsSystemOwner(Boolean((user as { is_system_owner?: boolean }).is_system_owner));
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
      if (tab === 'stripe' || tab === 'finances' || tab === 'calcom') {
        setActiveTab('terminal');
        router.replace('/', undefined, { shallow: true });
        return;
      }
      if (tab === 'brevo' || tab === 'integrations') {
        setActiveTab('settings');
        const nextQuery: Record<string, string> = { tab: 'settings', section: 'integrations' };
        if (router.query.instagram === 'connected') nextQuery.instagram = 'connected';
        if (router.query.instagram === 'error') {
          nextQuery.instagram = 'error';
          if (typeof router.query.reason === 'string' && router.query.reason) {
            nextQuery.reason = router.query.reason;
          }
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
    if (isSystemOwner && activeTab !== 'org_portal') setActiveTab('org_portal');
    else if (!isSystemOwner && activeTab === 'owner') setActiveTab('terminal');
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
        { isOwner, userRole, consultingTier, isSystemOwner },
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
  }, [loading, currentUserId, onboardingCallBooked, onboardingTourComplete, intelSetupPending, intelSetupDeferred, isOwner, userRole, consultingTier, isSystemOwner]);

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

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
        <div className="text-gray-500 dark:text-gray-400">Loading...</div>
      </div>
    );
  }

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
  const showSopRail = !isSystemOwner && hasTabAccess('org_portal') && activeTab !== 'owner';

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <Navbar 
        activeTab={activeTab} 
        onTabChange={handleTabChange}
        isOwner={isOwner && !isSystemOwner}
        tabPermissions={tabPermissions}
        userRole={userRole || 'member'}
        organizationName={organizationName}
        automationsAwaitingApproval={automationsAwaitingApproval}
        consultingTier={consultingTier}
        isSystemOwner={isSystemOwner}
      />

      {hasTabAccess('pipeline') && (
        // Bottom-right so it never sits on a page header's controls; clears the SOP rail when shown.
        <div
          className="fixed bottom-4 z-[60] sm:bottom-6"
          style={{
            right: `calc(${showSopRail ? (sopDrawerOpen ? SOP_DRAWER_WIDTH_OPEN : SOP_DRAWER_WIDTH_COLLAPSED) : '0px'} + 1rem)`,
          }}
        >
          <PipelineNotificationBell onOpenPipeline={() => handleTabChange('pipeline')} />
        </div>
      )}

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
        style={
          showSopRail
            ? { paddingRight: sopDrawerOpen ? SOP_DRAWER_WIDTH_OPEN : SOP_DRAWER_WIDTH_COLLAPSED }
            : undefined
        }
      >
        <main
          className={`min-w-0 mx-auto px-3 sm:px-4 lg:px-5 py-3 sm:py-6 overflow-x-hidden ${
            activeTab === 'pipeline' || activeTab === 'terminal' || activeTab === 'org_portal' || activeTab === 'kpi_command_center'
              ? 'max-w-none w-full'
              : 'max-w-7xl'
          }`}
        >
        {activeTab === 'terminal' && (
          hasTabAccess('terminal') ? (
            <TerminalDashboard showPriorities={showTerminalPriorities} />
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
              onOpenSop={(resourceId) => {
                setSopTargetId(resourceId);
                setSopDrawerOpen(true);
              }}
            />
          ) : (
            <RestrictedTabView tabName="org_portal" />
          )
        )}

        {activeTab === 'owner' && isOwner && !isSystemOwner && (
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
      {showSopRail ? (
        <PortalSopDrawer
          isActive
          open={sopDrawerOpen}
          onOpenChange={(next) => {
            setSopDrawerOpen(next);
            if (!next) setSopTargetId(null);
          }}
          openResourceId={sopTargetId}
        />
      ) : null}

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

