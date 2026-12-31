'use client';

import { useState, useEffect, useCallback, useId, useRef, type ReactNode } from 'react';
import {
  apiClient,
  type FathomStatusResponse,
  type InstagramStatus,
  type MetaAdsStatus,
  type MetaAdsFunnelMapping,
  type MetaAdsCampaignOption,
  type StripeConnectionStatus,
} from '@/lib/api';
import BrevoIntegrationCard from '@/components/ui/BrevoIntegrationCard';
import DiscordIntegrationCard from '@/components/ui/DiscordIntegrationCard';
import GhlIntegrationCard from '@/components/ui/GhlIntegrationCard';
import CloseloopIntegrationCard from '@/components/ui/CloseloopIntegrationCard';
import InstagramDmIntegrationCard from '@/components/ui/InstagramDmIntegrationCard';
import { INSTAGRAM_DM_CONNECT_ERRORS, type InstagramDmStatus } from '@/types/instagramInbox';
import FathomConnectionsCard from '@/components/ui/FathomConnectionsCard';
import FunnelWebhookIntegrationCard from '@/components/ui/FunnelWebhookIntegrationCard';
import ToggleSwitch from '@/components/ui/ToggleSwitch';
import { useLoading } from '@/contexts/LoadingContext';
import { canManageOrgIntegrations } from '@/lib/tabAccess';
import { formatApiError } from '@/lib/apiError';
import type {
  BrevoStatus,
  CalComStatus,
  CalendlyStatus,
  CloseloopStatus,
  DiscordStatus,
  GhlStatus,
} from '@/types/integration';

type IntegrationModal =
  | 'brevo'
  | 'fathom'
  | 'stripe'
  | 'calcom'
  | 'calendly'
  | 'whop'
  | 'claude'
  | 'chatgpt'
  | 'instagram'
  | 'meta_ads'
  | 'discord'
  | 'ghl'
  | 'closeloop'
  | 'funnel_webhook'
  | null;

const MCP_RESOURCE_URL = `${(process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000').replace(/\/$/, '')}/mcp`;

/** High-contrast fields inside integration modals (solid surfaces). */
const fieldInputClass =
  'w-full rounded-lg border-2 border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 shadow-sm placeholder:text-zinc-500 focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-500/35 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-50 dark:placeholder:text-zinc-400';

const mutedClass = 'text-xs text-zinc-700 dark:text-zinc-300';
const linkClass = 'font-medium text-primary-700 underline decoration-primary-700/40 underline-offset-2 hover:text-primary-900 dark:text-primary-400 dark:decoration-primary-400/40 dark:hover:text-primary-300';

/** Plain-language steps for people who have never handled API keys or developer settings. */
function BeginnerSetupGuide({ intro, steps }: { intro: string; steps: ReactNode[] }) {
  return (
    <div className="rounded-xl border-2 border-primary-200 bg-primary-50/95 p-4 text-zinc-900 shadow-sm dark:border-primary-800/80 dark:bg-primary-950/40 dark:text-zinc-50 sm:p-5">
      <p className="text-xs font-bold uppercase tracking-[0.08em] text-primary-900 dark:text-primary-200">Where to find this</p>
      <p className="mt-2 text-sm leading-relaxed text-zinc-800 dark:text-zinc-100">{intro}</p>
      <ol className="mt-3 list-decimal space-y-2.5 pl-[1.35rem] text-sm leading-relaxed text-zinc-800 marker:font-semibold dark:text-zinc-100">
        {steps.map((step, i) => (
          <li key={i} className="pl-1">
            {step}
          </li>
        ))}
      </ol>
    </div>
  );
}

function BrandTileImage({ src, alt }: { src: string; alt: string }) {
  return (
    <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white p-2 shadow-inner ring-1 ring-zinc-200/80 dark:bg-zinc-900 dark:ring-zinc-600/80">
      {/* Static logos from /public */}
      <img src={src} alt={alt} className="h-full w-full object-contain" />
    </div>
  );
}

function ChatGptTileMark() {
  return (
    <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white p-2 shadow-inner ring-1 ring-zinc-200/80 dark:ring-zinc-600/80">
      <img src="/chatgpt.png" alt="" className="h-full w-full object-contain" />
    </div>
  );
}

function WebhookTileMark() {
  return (
    <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-primary-600 p-3 text-white shadow-inner ring-1 ring-zinc-200/80 dark:ring-zinc-600/80">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-full w-full" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
      </svg>
    </div>
  );
}

function InstagramTileMark() {
  return (
    <div
      className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl shadow-inner ring-1 ring-zinc-200/80 dark:ring-zinc-600/80"
      style={{
        background:
          'radial-gradient(circle at 30% 107%, #fdf497 0%, #fdf497 5%, #fd5949 45%, #d6249f 60%, #285AEB 90%)',
      }}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" className="h-8 w-8 text-white" fill="currentColor">
        <path d="M12 7.2A4.8 4.8 0 1 0 12 16.8 4.8 4.8 0 0 0 12 7.2Zm0 7.9a3.1 3.1 0 1 1 0-6.2 3.1 3.1 0 0 1 0 6.2Zm5.3-8.1a1.12 1.12 0 1 1-2.24 0 1.12 1.12 0 0 1 2.24 0ZM21.5 7.5c-.05-1.14-.25-1.92-.53-2.6a5.24 5.24 0 0 0-1.2-1.9 5.24 5.24 0 0 0-1.9-1.2c-.68-.28-1.46-.48-2.6-.53C14.13 1.2 13.77 1.2 12 1.2s-2.13 0-2.87.07c-1.14.05-1.92.25-2.6.53a5.24 5.24 0 0 0-1.9 1.2 5.24 5.24 0 0 0-1.2 1.9c-.28.68-.48 1.46-.53 2.6C2.83 8.24 2.83 8.6 2.83 10.37v3.26c0 1.77 0 2.13.07 2.87.05 1.14.25 1.92.53 2.6a5.24 5.24 0 0 0 1.2 1.9 5.24 5.24 0 0 0 1.9 1.2c.68.28 1.46.48 2.6.53.74.07 1.1.07 2.87.07s2.13 0 2.87-.07c1.14-.05 1.92-.25 2.6-.53a5.24 5.24 0 0 0 1.9-1.2 5.24 5.24 0 0 0 1.2-1.9c.28-.68.48-1.46.53-2.6.07-.74.07-1.1.07-2.87V10.37c0-1.77 0-2.13-.07-2.87Zm-1.7 6.3c0 1.73-.01 1.94-.07 2.63-.06 1.04-.22 1.6-.37 1.98-.19.5-.42.85-.8 1.23-.38.38-.73.61-1.23.8-.38.15-.94.31-1.98.37-.69.06-.9.07-2.63.07s-1.94-.01-2.63-.07c-1.04-.06-1.6-.22-1.98-.37a3.32 3.32 0 0 1-1.23-.8 3.32 3.32 0 0 1-.8-1.23c-.15-.38-.31-.94-.37-1.98-.06-.69-.07-.9-.07-2.63V10.2c0-1.73.01-1.94.07-2.63.06-1.04.22-1.6.37-1.98.19-.5.42-.85.8-1.23.38-.38.73-.61 1.23-.8.38-.15.94-.31 1.98-.37.69-.06.9-.07 2.63-.07s1.94.01 2.63.07c1.04.06 1.6.22 1.98.37.5.19.85.42 1.23.8.38.38.61.73.8 1.23.15.38.31.94.37 1.98.06.69.07.9.07 2.63v3.6Z" />
      </svg>
    </div>
  );
}

function MetaAdsTileMark() {
  return (
    <div
      className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl shadow-inner ring-1 ring-zinc-200/80 dark:ring-zinc-600/80"
      style={{ background: '#0866FF' }}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" className="h-8 w-8 text-white" fill="none" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 17l5-5 4 4 8-8" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M14 8h6v6" />
      </svg>
    </div>
  );
}

function DiscordTileMark() {
  return (
    <div
      className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl shadow-inner ring-1 ring-zinc-200/80 dark:ring-zinc-600/80"
      style={{ background: '#5865F2' }}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" className="h-8 w-8 text-white" fill="currentColor">
        <path d="M20.317 4.37a19.79 19.79 0 00-4.885-1.515.074.074 0 00-.079.037c-.21.375-.444.865-.608 1.25a18.27 18.27 0 00-5.487 0 12.64 12.64 0 00-.617-1.25.077.077 0 00-.079-.037A19.736 19.736 0 002.163 4.37a.07.07 0 00-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 00.031.057 19.9 19.9 0 005.993 3.03.078.078 0 00.084-.028 14.09 14.09 0 001.226-1.994.076.076 0 00-.041-.106 13.107 13.107 0 01-1.872-.892.077.077 0 01-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 01.077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 01.078.009c.12.099.246.198.373.292a.077.077 0 01-.006.128 12.3 12.3 0 01-1.873.892.077.077 0 00-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 00.084.028 19.84 19.84 0 006.002-3.03.077.077 0 00.032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 00-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.095 2.157 2.419 0 1.334-.956 2.419-2.157 2.419zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.095 2.157 2.419 0 1.334-.946 2.419-2.157 2.419z" />
      </svg>
    </div>
  );
}

function SquareModalShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-sm"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex max-h-[min(92dvh,56rem)] w-full max-w-[min(96vw,44rem)] min-h-0 flex-col overflow-hidden rounded-2xl border-2 border-zinc-300 bg-white text-zinc-900 shadow-2xl dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-50"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b-2 border-zinc-200 bg-zinc-100 px-4 py-3.5 dark:border-zinc-700 dark:bg-zinc-900 sm:px-5">
          <h3 id={titleId} className="truncate pr-2 text-base font-semibold text-zinc-900 dark:text-zinc-50">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg border border-zinc-300 bg-white p-2 text-zinc-800 shadow-sm hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
            aria-label="Close"
          >
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-white px-4 py-5 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-50 sm:px-6 sm:py-6">
          {children}
        </div>
      </div>
    </div>
  );
}

function FathomWebhookStatusRow({
  status,
  registering,
}: {
  status: FathomStatusResponse | null;
  registering: boolean;
}) {
  if (!status?.configured && !registering) return null;

  let dotClass = 'bg-zinc-400';
  let label = 'Not configured';
  if (registering) {
    dotClass = 'bg-primary-500 animate-pulse';
    label = 'Registering webhook…';
  } else if (status?.webhook_active || status?.webhook_status === 'active') {
    dotClass = 'bg-emerald-500';
    label = 'Auto-sync active — new calls sync automatically';
  } else if (status?.configured) {
    dotClass = 'bg-amber-500';
    label = 'Webhook not registered — click Save to register auto-sync';
  }

  return (
    <div className="rounded-lg border border-gray-200 dark:border-white/10 bg-gray-50/80 dark:bg-white/5 px-3 py-2.5 space-y-1">
      <div className="flex items-center gap-2">
        <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${dotClass}`} aria-hidden />
        <span className="text-xs font-medium text-gray-800 dark:text-gray-200">{label}</span>
      </div>
      {(status?.total_calls ?? 0) > 0 && !registering && (
        <p className="text-[11px] text-gray-500 dark:text-gray-400 pl-[1.125rem]">
          {status?.total_calls} call{status?.total_calls === 1 ? '' : 's'} synced
          {status?.latest_call_at
            ? ` · latest ${new Date(status.latest_call_at).toLocaleDateString()}`
            : ''}
        </p>
      )}
    </div>
  );
}

function StripeWebhookStatusRow({
  status,
  repairing,
}: {
  status: StripeConnectionStatus | null;
  repairing: boolean;
}) {
  if (!status?.connected && !repairing) return null;

  let dotClass = 'bg-zinc-400';
  let label = 'Webhook not configured';
  if (repairing) {
    dotClass = 'bg-primary-500 animate-pulse';
    label = 'Repairing webhook…';
  } else if (status?.webhook_active || status?.webhook_status === 'active') {
    dotClass = 'bg-emerald-500';
    label = 'Instant webhooks active — new payments sync automatically';
  } else if (status?.connected) {
    dotClass = 'bg-amber-500';
    label = 'Keys saved. Instant webhook skipped in local unless public HTTPS + ALLOW_STRIPE_WEBHOOK_REGISTER. Use Sync.';
  }

  return (
    <div className="rounded-lg border border-gray-200 dark:border-white/10 bg-gray-50/80 dark:bg-white/5 px-3 py-2.5 space-y-1">
      <div className="flex items-center gap-2">
        <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${dotClass}`} aria-hidden />
        <span className="text-xs font-medium text-gray-800 dark:text-gray-200">{label}</span>
      </div>
      {status?.last_webhook_processed_at && !repairing ? (
        <p className="text-[11px] text-gray-500 dark:text-gray-400 pl-[1.125rem]">
          Last update {new Date(status.last_webhook_processed_at).toLocaleString()}
        </p>
      ) : null}
    </div>
  );
}

export default function IntegrationsPanel() {
  const { setLoading: setGlobalLoading } = useLoading();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fathomApiKey, setFathomApiKey] = useState('');
  const [initialFathomKey, setInitialFathomKey] = useState('');
  const [canManageIntegrations, setCanManageIntegrations] = useState(false);
  const [modal, setModal] = useState<IntegrationModal>(null);
  const [brevoSummary, setBrevoSummary] = useState<BrevoStatus | null>(null);
  const [discordSummary, setDiscordSummary] = useState<DiscordStatus | null>(null);
  const [ghlSummary, setGhlSummary] = useState<GhlStatus | null>(null);
  const [closeloopSummary, setCloseloopSummary] = useState<CloseloopStatus | null>(null);
  const [instagramDmSummary, setInstagramDmSummary] = useState<InstagramDmStatus | null>(null);
  const [instagramDmReturnError, setInstagramDmReturnError] = useState<string | null>(null);
  const refreshInstagramDmSummary = useCallback(async () => {
    setInstagramDmSummary(await apiClient.getInstagramDmStatus().catch(() => null));
  }, []);
  useEffect(() => {
    void refreshInstagramDmSummary();
  }, [refreshInstagramDmSummary]);
  const [stripeConnected, setStripeConnected] = useState(false);
  const [stripeAccountId, setStripeAccountId] = useState<string | null>(null);
  const [stripeStatus, setStripeStatus] = useState<StripeConnectionStatus | null>(null);
  const [stripeWebhookRepairing, setStripeWebhookRepairing] = useState(false);
  const [calcomSummary, setCalcomSummary] = useState<CalComStatus | null>(null);
  const [calendlySummary, setCalendlySummary] = useState<CalendlyStatus | null>(null);
  const [whopSummary, setWhopSummary] = useState<{
    connected: boolean;
    company_id?: string | null;
    webhook_active?: boolean;
  } | null>(null);
  const [fathomStatus, setFathomStatus] = useState<FathomStatusResponse | null>(null);
  const [fathomWebhookRegistering, setFathomWebhookRegistering] = useState(false);

  const [stripeApiKey, setStripeApiKey] = useState('');
  const [stripeBusy, setStripeBusy] = useState(false);
  const [stripeErr, setStripeErr] = useState<string | null>(null);

  const [calcomKey, setCalcomKey] = useState('');
  const [calcomBusy, setCalcomBusy] = useState(false);
  const [calcomErr, setCalcomErr] = useState<string | null>(null);

  const [calendlyKey, setCalendlyKey] = useState('');
  const [calendlyBusy, setCalendlyBusy] = useState(false);
  const [calendlyErr, setCalendlyErr] = useState<string | null>(null);

  const [whopKey, setWhopKey] = useState('');
  const [whopCompanyId, setWhopCompanyId] = useState('');
  const [whopBusy, setWhopBusy] = useState(false);
  const [whopErr, setWhopErr] = useState<string | null>(null);
  const [mcpUrlCopied, setMcpUrlCopied] = useState(false);
  const [funnelBuildEnabled, setFunnelBuildEnabled] = useState(false);
  // Off only means off once loaded: the switches stay disabled until their setting is known.
  const [funnelBuildLoaded, setFunnelBuildLoaded] = useState(false);
  const [funnelBuildBusy, setFunnelBuildBusy] = useState(false);
  const [funnelBuildError, setFunnelBuildError] = useState<string | null>(null);
  const [scorecardWriteEnabled, setScorecardWriteEnabled] = useState(false);
  const [scorecardWriteLoaded, setScorecardWriteLoaded] = useState(false);
  const [scorecardWriteLoading, setScorecardWriteLoading] = useState(false);
  const [scorecardWriteSaving, setScorecardWriteSaving] = useState(false);
  const [scorecardWriteError, setScorecardWriteError] = useState<string | null>(null);
  const [instagramStatus, setInstagramStatus] = useState<InstagramStatus | null>(null);
  const [instagramBusy, setInstagramBusy] = useState(false);
  const [metaAdsStatus, setMetaAdsStatus] = useState<MetaAdsStatus | null>(null);
  const [metaAdsBusy, setMetaAdsBusy] = useState(false);
  const [metaAdsAdAccounts, setMetaAdsAdAccounts] = useState<{ id: string; name: string | null; current: boolean }[]>(
    []
  );
  const [metaAdsAdAccountBusy, setMetaAdsAdAccountBusy] = useState(false);
  const [metaAdsFunnelMappings, setMetaAdsFunnelMappings] = useState<MetaAdsFunnelMapping[]>([]);
  const [metaAdsCampaignOptions, setMetaAdsCampaignOptions] = useState<MetaAdsCampaignOption[]>([]);
  const [metaAdsMappingsLoading, setMetaAdsMappingsLoading] = useState(false);
  const [metaAdsMappingBusyId, setMetaAdsMappingBusyId] = useState<string | null>(null);
  const [metaAdsCampaignName, setMetaAdsCampaignName] = useState('');
  const [metaAdsCampaignObjective, setMetaAdsCampaignObjective] = useState('OUTCOME_TRAFFIC');
  const [metaAdsManageCampaignId, setMetaAdsManageCampaignId] = useState('');
  const [metaAdsManageBusy, setMetaAdsManageBusy] = useState(false);
  const [metaAdsPages, setMetaAdsPages] = useState<Array<{ id: string; name: string }>>([]);
  const [metaAdsPagesBusy, setMetaAdsPagesBusy] = useState(false);
  const [metaAdsSelectedPageId, setMetaAdsSelectedPageId] = useState('');
  const [metaAdsPageEngagement, setMetaAdsPageEngagement] = useState<{
    name: string;
    engagement?: { count: number; social_sentence?: string };
    fan_count?: number;
  } | null>(null);

  useEffect(() => {
    if (modal !== 'meta_ads' || metaAdsStatus?.connected !== true) return;
    let cancelled = false;
    setMetaAdsMappingsLoading(true);
    apiClient
      .getMetaAdsFunnelMappings()
      .then((data) => {
        if (cancelled) return;
        setMetaAdsFunnelMappings(data.funnels);
        setMetaAdsCampaignOptions(data.campaigns);
      })
      .catch(() => {
        if (!cancelled) {
          setMetaAdsFunnelMappings([]);
          setMetaAdsCampaignOptions([]);
        }
      })
      .finally(() => {
        if (!cancelled) setMetaAdsMappingsLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modal, metaAdsStatus?.connected]);

  useEffect(() => {
    if (modal !== 'meta_ads' || metaAdsStatus?.connected !== true) {
      setMetaAdsAdAccounts([]);
      return;
    }
    let cancelled = false;
    apiClient
      .getMetaAdsAdAccounts()
      .then((data) => {
        if (!cancelled) setMetaAdsAdAccounts(data.accounts);
      })
      .catch(() => {
        if (!cancelled) setMetaAdsAdAccounts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [modal, metaAdsStatus?.connected]);
  const [composioApiKey, setComposioApiKey] = useState('');
  const [composioAuthConfigId, setComposioAuthConfigId] = useState('');

  const refreshBrevoSummary = useCallback(async () => {
    try {
      const data = await apiClient.getBrevoStatus();
      setBrevoSummary(data);
    } catch {
      setBrevoSummary(null);
    }
  }, []);

  const refreshDiscordSummary = useCallback(async () => {
    try {
      const data = await apiClient.getDiscordStatus();
      setDiscordSummary(data);
    } catch {
      setDiscordSummary(null);
    }
  }, []);

  const [funnelWebhooksActive, setFunnelWebhooksActive] = useState<number | null>(null);
  const refreshFunnelWebhookSummary = useCallback(async () => {
    try {
      const data = (await apiClient.getFunnels()) as { webhook_enabled?: boolean }[];
      setFunnelWebhooksActive((data || []).filter((f) => f.webhook_enabled).length);
    } catch {
      setFunnelWebhooksActive(null);
    }
  }, []);

  useEffect(() => {
    void refreshFunnelWebhookSummary();
  }, [refreshFunnelWebhookSummary]);

  useEffect(() => {
    if (modal !== 'claude') return;
    let cancelled = false;
    (async () => {
      setScorecardWriteLoaded(false);
      setScorecardWriteLoading(true);
      setScorecardWriteError(null);
      try {
        const data = await apiClient.getMcpScorecardWriteEnabled();
        if (!cancelled) {
          setScorecardWriteEnabled(data.enabled);
          setScorecardWriteLoaded(true);
        }
      } catch (err) {
        if (!cancelled) setScorecardWriteError(formatApiError(err, 'Failed to load setting'));
      } finally {
        if (!cancelled) setScorecardWriteLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [modal]);

  useEffect(() => {
    if (modal !== 'claude') return;
    let cancelled = false;
    setFunnelBuildLoaded(false);
    setFunnelBuildBusy(true);
    setFunnelBuildError(null);
    apiClient
      .getMcpFunnelBuildEnabled()
      .then((data) => {
        if (cancelled) return;
        setFunnelBuildEnabled(data.enabled);
        setFunnelBuildLoaded(true);
      })
      .catch((err) => {
        if (!cancelled) setFunnelBuildError(formatApiError(err, 'Failed to load setting'));
      })
      .finally(() => {
        if (!cancelled) setFunnelBuildBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [modal]);

  const handleFunnelBuildToggle = async (next: boolean) => {
    const previous = funnelBuildEnabled;
    setFunnelBuildEnabled(next);
    setFunnelBuildBusy(true);
    setFunnelBuildError(null);
    try {
      const data = await apiClient.setMcpFunnelBuildEnabled(next);
      setFunnelBuildEnabled(data.enabled);
    } catch (err) {
      setFunnelBuildEnabled(previous);
      setFunnelBuildError(formatApiError(err, 'Failed to save setting'));
    } finally {
      setFunnelBuildBusy(false);
    }
  };

  const handleScorecardWriteToggle = async (next: boolean) => {
    const previous = scorecardWriteEnabled;
    setScorecardWriteEnabled(next);
    setScorecardWriteSaving(true);
    setScorecardWriteError(null);
    try {
      const data = await apiClient.setMcpScorecardWriteEnabled(next);
      setScorecardWriteEnabled(data.enabled);
    } catch (err) {
      setScorecardWriteEnabled(previous);
      setScorecardWriteError(formatApiError(err, 'Failed to save setting'));
    } finally {
      setScorecardWriteSaving(false);
    }
  };

  const refreshCloseloopSummary = useCallback(async () => {
    try {
      setCloseloopSummary(await apiClient.getCloseloopStatus());
    } catch {
      setCloseloopSummary(null);
    }
  }, []);

  const refreshGhlSummary = useCallback(async () => {
    try {
      const data = await apiClient.getGhlStatus();
      setGhlSummary(data);
    } catch {
      setGhlSummary(null);
    }
  }, []);

  const refreshIntegrationSummaries = useCallback(async () => {
    try {
      const [stripeSt, calcom, calendly, whop, ig, metaAds] = await Promise.all([
        apiClient.getStripeStatus(true).catch(() => null),
        apiClient.getCalComStatus().catch(() => null),
        apiClient.getCalendlyStatus().catch(() => null),
        apiClient.getWhopStatus(true).catch(() => null),
        apiClient.getInstagramStatus().catch(() => null),
        apiClient.getMetaAdsStatus().catch(() => null),
      ]);
      const s = stripeSt as StripeConnectionStatus | null;
      if (s) {
        setStripeStatus(s);
        setStripeConnected(s.connected === true);
        setStripeAccountId(typeof s.account_id === 'string' ? s.account_id : null);
      }
      setCalcomSummary(calcom);
      setCalendlySummary(calendly);
      const w = whop as { connected?: boolean; company_id?: string | null; webhook_active?: boolean } | null;
      if (w) {
        setWhopSummary({
          connected: !!w.connected,
          company_id: w.company_id,
          webhook_active: !!w.webhook_active,
        });
      }
      setInstagramStatus(ig);
      setMetaAdsStatus(metaAds);
    } catch {
      setStripeConnected(false);
      setStripeStatus(null);
      setCalcomSummary(null);
      setCalendlySummary(null);
      setWhopSummary({ connected: false });
      setInstagramStatus(null);
      setMetaAdsStatus(null);
    }
  }, []);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [settings, user, brevo, fStatus, discord, ghl, closeloop] = await Promise.all([
        apiClient.getUserSettings(),
        apiClient.getCurrentUser(),
        apiClient.getBrevoStatus().catch(() => null),
        apiClient.getFathomStatus().catch(() => null),
        apiClient.getDiscordStatus().catch(() => null),
        apiClient.getGhlStatus().catch(() => null),
        apiClient.getCloseloopStatus().catch(() => null),
      ]);
      {
        const loadedKey = typeof settings?.fathom_api_key === 'string' ? settings.fathom_api_key : '';
        setFathomApiKey(loadedKey);
        setInitialFathomKey(loadedKey);
      }
      setCanManageIntegrations(
        canManageOrgIntegrations(user?.role, {
          isAdmin: user?.is_admin === true,
          isSystemOwner: user?.is_system_owner === true,
        }),
      );
      setBrevoSummary(brevo);
      setDiscordSummary(discord);
      setGhlSummary(ghl);
      setCloseloopSummary(closeloop);
      setFathomStatus(fStatus);
      await refreshIntegrationSummaries();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        (err as Error)?.message ||
        'Failed to load integrations';
      setError(String(msg));
    } finally {
      setLoading(false);
      setGlobalLoading(false);
    }
  }, [setGlobalLoading, refreshIntegrationSummaries]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!modal) return;
    if (modal === 'stripe') setStripeErr(null);
    if (modal === 'calcom') setCalcomErr(null);
    if (modal === 'calendly') setCalendlyErr(null);
    if (modal === 'whop') setWhopErr(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModal(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal]);

  const finishConnect = useCallback(
    (message: string, apply: () => void, refresh?: () => void | Promise<void>) => {
      apply();
      setModal(null);
      setError(null);
      setSuccess(message);
      if (refresh) void refresh();
    },
    []
  );

  const consumedOauthReturnRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || consumedOauthReturnRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('brevo_connected') === 'true') {
      consumedOauthReturnRef.current = true;
      finishConnect('Brevo connected.', () => {
        setBrevoSummary((s) => ({ ...(s || { connected: true }), connected: true }));
      }, refreshBrevoSummary);
    }
    if (params.get('discord_connected') === 'true') {
      consumedOauthReturnRef.current = true;
      finishConnect('Discord connected.', () => {
        setDiscordSummary((s) => ({
          ...(s || {
            connected: true,
            bot_configured: true,
            oauth_configured: true,
          }),
          connected: true,
        }));
      }, refreshDiscordSummary);
    }
    if (params.get('instagram') === 'connected') {
      consumedOauthReturnRef.current = true;
      finishConnect('Instagram connected.', () => {
        setInstagramStatus((s) =>
          s ? { ...s, connected: true } : ({ connected: true } as InstagramStatus)
        );
      }, refreshIntegrationSummaries);
    } else if (params.get('instagram') === 'error') {
      consumedOauthReturnRef.current = true;
      const reason = params.get('reason');
      setError(reason ? `Instagram connect failed: ${reason.replace(/_/g, ' ')}` : 'Instagram connect failed.');
    }
    if (params.get('instagram_dm') === 'connected') {
      consumedOauthReturnRef.current = true;
      setSuccess('Instagram connected. DMs show in Sales → Conversations; content performance syncs in Marketing → Organic.');
      void refreshInstagramDmSummary();
      void apiClient.getInstagramStatus().then(setInstagramStatus).catch(() => undefined);
    } else if (params.get('instagram_dm') === 'error') {
      consumedOauthReturnRef.current = true;
      const reason = params.get('reason') || '';
      // Shown inside the card: the panel's own load() clears the page-level error.
      setInstagramDmReturnError(INSTAGRAM_DM_CONNECT_ERRORS[reason] || 'Instagram connect failed. Try again.');
      setModal('instagram');
    }
    if (params.get('meta_ads') === 'connected') {
      consumedOauthReturnRef.current = true;
      finishConnect('Meta Ads connected.', () => {
        setMetaAdsStatus((s) =>
          s ? { ...s, connected: true } : ({ connected: true, app_configured: true } as MetaAdsStatus)
        );
      }, refreshIntegrationSummaries);
    } else if (params.get('meta_ads') === 'error') {
      consumedOauthReturnRef.current = true;
      setError(`Meta Ads connect failed${params.get('reason') ? `: ${params.get('reason')}` : '.'}`);
    }
  }, [finishConnect, refreshBrevoSummary, refreshDiscordSummary, refreshIntegrationSummaries, refreshInstagramDmSummary]);

  const refreshFathomStatus = useCallback(async () => {
    try {
      const status = await apiClient.getFathomStatus();
      setFathomStatus(status);
      return status;
    } catch {
      return null;
    }
  }, []);

  const handleFathomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const keyInForm = fathomApiKey.trim();
    const configured = fathomStatus?.configured === true;
    if (!keyInForm && !configured) {
      setError('Enter your Fathom API key.');
      return;
    }

    const keyChanged = keyInForm !== initialFathomKey.trim();
    const webhookActive =
      fathomStatus?.webhook_active === true || fathomStatus?.webhook_status === 'active';

    // Nothing to do: key unchanged and webhook already registered.
    if (!keyChanged && webhookActive) {
      finishConnect('Fathom is already connected.', () => {});
      return;
    }

    try {
      setSaving(true);
      setFathomWebhookRegistering(true);
      if (keyInForm && keyChanged) {
        await apiClient.updateUserSettings({
          fathom_api_key: keyInForm,
        });
        setInitialFathomKey(keyInForm);
      }
      // Force a fresh webhook only when the key changed; otherwise reconcile idempotently.
      const setup = await apiClient.setupFathomWebhook({ force: keyChanged });
      const status = await refreshFathomStatus();
      if (status?.webhook_active) {
        finishConnect(
          (status.total_calls ?? 0) > 0
            ? 'Fathom webhook registered. New calls will sync automatically.'
            : 'Fathom webhook registered. Use Sync Fathom now to import past meetings.',
          () => setFathomStatus(status)
        );
      } else if (setup?.registration_skipped && setup?.reason === 'non_public_destination') {
        finishConnect(
          setup.message ||
            'Fathom API key saved. Webhook registration is skipped in local dev unless BACKEND_PUBLIC_URL is a public HTTPS URL.',
          () => {
            if (status) setFathomStatus({ ...status, configured: true });
          }
        );
      } else {
        setError('Webhook registration did not complete. Verify your API key and try Save again.');
      }
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        (err as Error)?.message ||
        'Failed to save Fathom settings';
      setError(String(msg));
      void refreshFathomStatus();
    } finally {
      setSaving(false);
      setFathomWebhookRegistering(false);
    }
  };

  const handleStripeConnect = async () => {
    const k = stripeApiKey.trim();
    if (!k) {
      setStripeErr('Enter your Stripe secret or restricted key.');
      return;
    }
    if (!k.match(/^(sk_test_|sk_live_|rk_test_|rk_live_)/)) {
      setStripeErr('Key must start with sk_test_, sk_live_, rk_test_, or rk_live_.');
      return;
    }
    setStripeErr(null);
    setStripeBusy(true);
    try {
      const result = (await apiClient.connectStripeDirect(k)) as {
        success?: boolean;
        account_id?: string;
        webhook_active?: boolean;
      };
      setStripeApiKey('');
      if (result?.success) {
        const base = `Stripe connected${result.account_id ? ` (${result.account_id})` : ''}.`;
        finishConnect(
          result.webhook_active
            ? `${base} Instant webhooks are active.`
            : `${base} Webhooks need repair for instant updates.`,
          () => {
            setStripeConnected(true);
            if (result.account_id) setStripeAccountId(result.account_id);
          },
          refreshIntegrationSummaries
        );
      } else {
        await refreshIntegrationSummaries();
      }
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { detail?: string } }; message?: string };
      setStripeErr(ax?.response?.data?.detail || ax?.message || 'Stripe connect failed.');
    } finally {
      setStripeBusy(false);
    }
  };

  const handleStripeWebhookRepair = async () => {
    if (!canManageIntegrations) return;
    setStripeErr(null);
    setStripeWebhookRepairing(true);
    setStripeBusy(true);
    try {
      const result = await apiClient.setupStripeWebhook({ force: true });
      await refreshIntegrationSummaries();
      if (result.webhook_active) {
        setSuccess(result.message || 'Stripe webhook repaired. New payments will sync automatically.');
      } else {
        setStripeErr(result.message || 'Webhook repair did not activate. Check BACKEND_PUBLIC_URL.');
      }
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { detail?: string } }; message?: string };
      setStripeErr(ax?.response?.data?.detail || ax?.message || 'Webhook repair failed.');
    } finally {
      setStripeWebhookRepairing(false);
      setStripeBusy(false);
    }
  };

  const handleStripeDisconnect = async () => {
    if (!confirm('Disconnect Stripe for this organization?')) return;
    setStripeBusy(true);
    setStripeErr(null);
    try {
      await apiClient.disconnectStripe();
      setSuccess('Stripe disconnected.');
      await refreshIntegrationSummaries();
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { detail?: string } } };
      setStripeErr(ax?.response?.data?.detail || 'Disconnect failed.');
    } finally {
      setStripeBusy(false);
    }
  };

  const handleStripeSync = async () => {
    setStripeBusy(true);
    setStripeErr(null);
    try {
      await apiClient.syncStripeData(false, true);
      setSuccess('Stripe sync started.');
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { detail?: string } } };
      setStripeErr(ax?.response?.data?.detail || 'Sync failed.');
    } finally {
      setStripeBusy(false);
    }
  };

  const handleCalComConnect = async () => {
    if (!calcomKey.trim()) {
      setCalcomErr('Enter your Cal.com API key.');
      return;
    }
    if (calendlySummary?.connected) {
      setCalcomErr('Calendly is connected. Disconnect Calendly first, then connect Cal.com.');
      return;
    }
    setCalcomBusy(true);
    setCalcomErr(null);
    try {
      await apiClient.connectCalComWithApiKey(calcomKey.trim());
      setCalcomKey('');
      finishConnect(
        'Cal.com connected. Pulling bookings…',
        () => setCalcomSummary((s) => ({ ...(s || { connected: true }), connected: true })),
        async () => {
          await refreshIntegrationSummaries();
          try {
            await apiClient.syncCheckIns({ applyPipelineRules: false });
            setSuccess('Cal.com connected. Bookings will stay in sync automatically.');
          } catch {
            setSuccess('Cal.com connected. Open Terminal to finish the first booking sync.');
          }
        }
      );
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { detail?: string } } };
      setCalcomErr(ax?.response?.data?.detail || 'Cal.com connect failed.');
    } finally {
      setCalcomBusy(false);
    }
  };

  const handleCalComDisconnect = async () => {
    if (!confirm('Disconnect Cal.com?')) return;
    setCalcomBusy(true);
    setCalcomErr(null);
    try {
      await apiClient.disconnectCalCom();
      setSuccess('Cal.com disconnected.');
      await refreshIntegrationSummaries();
    } catch {
      setCalcomErr('Disconnect failed.');
    } finally {
      setCalcomBusy(false);
    }
  };

  const handleCalendlyConnect = async () => {
    if (!calendlyKey.trim()) {
      setCalendlyErr('Enter your Calendly personal access token.');
      return;
    }
    if (calcomSummary?.connected) {
      setCalendlyErr('Cal.com is connected. Disconnect Cal.com first, then connect Calendly.');
      return;
    }
    setCalendlyBusy(true);
    setCalendlyErr(null);
    try {
      await apiClient.connectCalendlyWithApiKey(calendlyKey.trim());
      setCalendlyKey('');
      finishConnect(
        'Calendly connected. Pulling bookings…',
        () => setCalendlySummary((s) => ({ ...(s || { connected: true }), connected: true })),
        async () => {
          await refreshIntegrationSummaries();
          try {
            await apiClient.syncCheckIns({ applyPipelineRules: false });
            setSuccess('Calendly connected. Bookings will stay in sync automatically.');
          } catch {
            setSuccess('Calendly connected. Open Terminal to finish the first booking sync.');
          }
        }
      );
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { detail?: string } } };
      setCalendlyErr(ax?.response?.data?.detail || 'Calendly connect failed.');
    } finally {
      setCalendlyBusy(false);
    }
  };

  const handleCalendlyDisconnect = async () => {
    if (!confirm('Disconnect Calendly?')) return;
    setCalendlyBusy(true);
    setCalendlyErr(null);
    try {
      await apiClient.disconnectCalendly();
      setSuccess('Calendly disconnected.');
      await refreshIntegrationSummaries();
    } catch {
      setCalendlyErr('Disconnect failed.');
    } finally {
      setCalendlyBusy(false);
    }
  };

  const handleWhopConnect = async () => {
    if (!whopKey.trim() || !whopCompanyId.trim()) {
      setWhopErr('API key and company ID are required.');
      return;
    }
    setWhopBusy(true);
    setWhopErr(null);
    try {
      const out = await apiClient.postWhopConnect({ api_key: whopKey.trim(), company_id: whopCompanyId.trim() });
      const companyId = whopCompanyId.trim();
      setWhopKey('');
      setWhopCompanyId('');
      finishConnect(
        out?.message || 'Whop connected.',
        () =>
          setWhopSummary({
            connected: true,
            company_id: companyId,
            webhook_active: !!out?.webhook_active,
          }),
        refreshIntegrationSummaries
      );
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { detail?: unknown } } };
      const d = ax?.response?.data?.detail;
      const msg =
        typeof d === 'string'
          ? d
          : Array.isArray(d)
            ? d.map((x: unknown) => (typeof x === 'object' && x && 'msg' in x ? String((x as { msg: string }).msg) : String(x))).join(' ')
            : 'Whop connect failed';
      setWhopErr(msg);
    } finally {
      setWhopBusy(false);
    }
  };

  const handleWhopDisconnect = async () => {
    if (!confirm('Disconnect Whop for this organization?')) return;
    setWhopBusy(true);
    setWhopErr(null);
    try {
      await apiClient.postWhopDisconnect();
      setSuccess('Whop disconnected.');
      await refreshIntegrationSummaries();
    } catch {
      setWhopErr('Disconnect failed.');
    } finally {
      setWhopBusy(false);
    }
  };

  const handleWhopSync = async () => {
    setWhopBusy(true);
    setWhopErr(null);
    try {
      await apiClient.postWhopSync(false);
      setSuccess('Whop sync completed.');
      await refreshIntegrationSummaries();
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { detail?: string } } };
      setWhopErr(ax?.response?.data?.detail || 'Sync failed.');
    } finally {
      setWhopBusy(false);
    }
  };

  const handleWhopRepairWebhook = async () => {
    setWhopBusy(true);
    setWhopErr(null);
    try {
      const out = await apiClient.postWhopRepairWebhook();
      setSuccess(out?.message || 'Whop webhook repaired.');
      await refreshIntegrationSummaries();
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { detail?: string } } };
      setWhopErr(ax?.response?.data?.detail || 'Webhook repair failed.');
    } finally {
      setWhopBusy(false);
    }
  };

  const brevoConnected = brevoSummary?.connected === true;
  const discordConnected = discordSummary?.connected === true;
  const ghlConnected = ghlSummary?.connected === true;
  const closeloopConnected = closeloopSummary?.connected === true;
  const instagramDmConnected = instagramDmSummary?.connected === true;
  const instagramDmDeliveryOff = instagramDmConnected && instagramDmSummary?.webhook_subscribed === false;
  const fathomConfigured = fathomApiKey.trim().length > 0 || fathomStatus?.configured === true;
  const fathomWebhookActive =
    !fathomWebhookRegistering &&
    (fathomStatus?.webhook_active === true || fathomStatus?.webhook_status === 'active');
  const calcomConnected = calcomSummary?.connected === true;
  const calendlyConnected = calendlySummary?.connected === true;
  const whopConnected = whopSummary?.connected === true;
  const instagramConnected = instagramStatus?.connected === true;
  // One Instagram card: Instagram Login (DMs + content) is the connection; Composio only
  // keeps content syncing for orgs that have not reconnected yet.
  const instagramOnComposio = instagramConnected && instagramStatus?.source !== 'instagram_login';
  const showComposioFallback = instagramOnComposio || instagramStatus?.composio_configured === true;
  const instagramAnyConnected = instagramDmConnected || instagramConnected;
  const instagramNeedsAttention =
    instagramDmDeliveryOff || (instagramOnComposio && instagramStatus?.needs_reconnect === true);
  const metaAdsConnected = metaAdsStatus?.connected === true;

  const tileBtn =
    'group aspect-square w-full rounded-2xl border-2 border-zinc-200 bg-white p-3 text-left shadow-sm transition hover:border-zinc-400 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:border-zinc-700 dark:bg-zinc-900/80 dark:hover:border-zinc-500';

  return (
    <div className="w-full min-w-0 pb-12 space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Integrations</h2>
        <p className="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-2xl">
          Connect services for the <strong>current organization</strong> (switch org under Settings → Accounts). Open a
          tile to configure credentials, sync, and connection status.
        </p>
      </div>

      {loading && (
        <p className="text-xs text-gray-500 dark:text-gray-400">Loading connection status…</p>
      )}

      {error && (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-100">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-xl border-2 border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100">
          {success}
        </div>
      )}

      <div className="grid w-full grid-cols-2 gap-3 sm:gap-3 md:grid-cols-4 md:gap-4" data-tour="integration-grid">
        {canManageIntegrations && (
        <>
        <button type="button" onClick={() => setModal('brevo')} className={tileBtn} data-tour="integration-brevo">
          <div className="flex h-full min-h-0 flex-col">
            <BrandTileImage src="/brevo.png" alt="Brevo" />
            <div className="mt-2 min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight text-gray-900 dark:text-gray-100">Brevo</p>
              <p className="text-[10px] leading-snug text-gray-600 dark:text-gray-400 mt-0.5 line-clamp-2">Email &amp; campaigns</p>
            </div>
            <p
              className={`mt-auto text-[10px] font-semibold uppercase tracking-wide ${
                brevoConnected ? 'text-emerald-700 dark:text-emerald-400' : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              {brevoConnected ? 'Connected' : 'Not connected'}
            </p>
          </div>
        </button>
        </>
        )}

        <button type="button" onClick={() => setModal('fathom')} className={tileBtn} data-tour="integration-fathom">
          <div className="flex h-full min-h-0 flex-col">
            <BrandTileImage src="/fathom.png" alt="Fathom" />
            <div className="mt-2 min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight text-gray-900 dark:text-gray-100">Fathom</p>
              <p className="text-[10px] leading-snug text-gray-600 dark:text-gray-400 mt-0.5 line-clamp-2">Calls &amp; Call Library</p>
            </div>
            <p
              className={`mt-auto text-[10px] font-semibold uppercase tracking-wide ${
                fathomWebhookRegistering
                  ? 'text-primary-700 dark:text-primary-400'
                  : fathomWebhookActive
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : fathomConfigured
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              {fathomWebhookRegistering
                ? 'Registering…'
                : fathomWebhookActive
                  ? 'Connected'
                  : fathomConfigured
                    ? 'Key saved'
                    : 'Not configured'}
            </p>
          </div>
        </button>

        {canManageIntegrations && (
        <>
        <button type="button" onClick={() => setModal('stripe')} className={tileBtn} data-tour="integration-stripe">
          <div className="flex h-full min-h-0 flex-col">
            <BrandTileImage src="/stripe.png" alt="Stripe" />
            <div className="mt-2 min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight text-gray-900 dark:text-gray-100">Stripe</p>
              <p className="text-[10px] leading-snug text-gray-600 dark:text-gray-400 mt-0.5 line-clamp-2">Payments &amp; Terminal</p>
            </div>
            <p
              className={`mt-auto text-[10px] font-semibold uppercase tracking-wide ${
                stripeConnected
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              {stripeConnected ? 'Connected' : 'Not connected'}
            </p>
          </div>
        </button>

        <button type="button" onClick={() => setModal('calcom')} className={tileBtn} data-tour="integration-calcom">
          <div className="flex h-full min-h-0 flex-col">
            <BrandTileImage src="/calcom.jpg" alt="Cal.com" />
            <div className="mt-2 min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight text-gray-900 dark:text-gray-100">Cal.com</p>
              <p className="text-[10px] leading-snug text-gray-600 dark:text-gray-400 mt-0.5 line-clamp-2">Scheduling</p>
            </div>
            <p
              className={`mt-auto text-[10px] font-semibold uppercase tracking-wide ${
                calcomConnected ? 'text-emerald-700 dark:text-emerald-400' : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              {calcomConnected ? 'Connected' : 'Not connected'}
            </p>
          </div>
        </button>

        <button type="button" onClick={() => setModal('calendly')} className={tileBtn}>
          <div className="flex h-full min-h-0 flex-col">
            <BrandTileImage src="/Calendly-New-Logo.png" alt="Calendly" />
            <div className="mt-2 min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight text-gray-900 dark:text-gray-100">Calendly</p>
              <p className="text-[10px] leading-snug text-gray-600 dark:text-gray-400 mt-0.5 line-clamp-2">Scheduling</p>
            </div>
            <p
              className={`mt-auto text-[10px] font-semibold uppercase tracking-wide ${
                calendlyConnected ? 'text-emerald-700 dark:text-emerald-400' : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              {calendlyConnected ? 'Connected' : 'Not connected'}
            </p>
          </div>
        </button>

        <button type="button" onClick={() => setModal('whop')} className={tileBtn}>
          <div className="flex h-full min-h-0 flex-col">
            <BrandTileImage src="/whop.png" alt="Whop" />
            <div className="mt-2 min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight text-gray-900 dark:text-gray-100">Whop</p>
              <p className="text-[10px] leading-snug text-gray-600 dark:text-gray-400 mt-0.5 line-clamp-2">Finances &amp; revenue</p>
            </div>
            <p
              className={`mt-auto text-[10px] font-semibold uppercase tracking-wide ${
                whopConnected ? 'text-emerald-700 dark:text-emerald-400' : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              {whopConnected ? 'Connected' : 'Not connected'}
            </p>
          </div>
        </button>

        <button type="button" onClick={() => setModal('claude')} className={tileBtn}>
          <div className="flex h-full min-h-0 flex-col">
            <BrandTileImage src="/claude.png" alt="Claude" />
            <div className="mt-2 min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight text-gray-900 dark:text-gray-100">Claude</p>
              <p className="text-[10px] leading-snug text-gray-600 dark:text-gray-400 mt-0.5 line-clamp-2">
                Custom connector (MCP)
              </p>
            </div>
            <p className="mt-auto text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              Setup guide
            </p>
          </div>
        </button>

        <button type="button" onClick={() => setModal('chatgpt')} className={tileBtn}>
          <div className="flex h-full min-h-0 flex-col">
            <ChatGptTileMark />
            <div className="mt-2 min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight text-gray-900 dark:text-gray-100">ChatGPT</p>
              <p className="text-[10px] leading-snug text-gray-600 dark:text-gray-400 mt-0.5 line-clamp-2">
                Custom connector (MCP)
              </p>
            </div>
            <p className="mt-auto text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              Setup guide
            </p>
          </div>
        </button>

        <button type="button" onClick={() => setModal('instagram')} className={tileBtn}>
          <div className="flex h-full min-h-0 flex-col">
            <InstagramTileMark />
            <div className="mt-2 min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight text-gray-900 dark:text-gray-100">Instagram</p>
              <p className="text-[10px] leading-snug text-gray-600 dark:text-gray-400 mt-0.5 line-clamp-2">
                DMs &amp; content performance
              </p>
            </div>
            <p
              className={`mt-auto text-[10px] font-semibold uppercase tracking-wide ${
                instagramNeedsAttention
                  ? 'text-amber-700 dark:text-amber-400'
                  : instagramAnyConnected
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              {instagramNeedsAttention ? 'Needs attention' : instagramAnyConnected ? 'Connected' : 'Not connected'}
            </p>
          </div>
        </button>

        <button type="button" onClick={() => setModal('meta_ads')} className={tileBtn}>
          <div className="flex h-full min-h-0 flex-col">
            <MetaAdsTileMark />
            <div className="mt-2 min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight text-gray-900 dark:text-gray-100">Meta Ads</p>
              <p className="text-[10px] leading-snug text-gray-600 dark:text-gray-400 mt-0.5 line-clamp-2">
                Ad performance &amp; campaigns (Sweep app)
              </p>
            </div>
            <p
              className={`mt-auto text-[10px] font-semibold uppercase tracking-wide ${
                metaAdsConnected ? 'text-emerald-700 dark:text-emerald-400' : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              {metaAdsConnected ? 'Connected' : 'Not connected'}
            </p>
          </div>
        </button>

        <button type="button" onClick={() => setModal('discord')} className={tileBtn} data-tour="integration-discord">
          <div className="flex h-full min-h-0 flex-col">
            <DiscordTileMark />
            <div className="mt-2 min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight text-gray-900 dark:text-gray-100">Discord</p>
              <p className="text-[10px] leading-snug text-gray-600 dark:text-gray-400 mt-0.5 line-clamp-2">
                Notifications &amp; forms
              </p>
            </div>
            <p
              className={`mt-auto text-[10px] font-semibold uppercase tracking-wide ${
                discordConnected ? 'text-emerald-700 dark:text-emerald-400' : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              {discordConnected ? 'Connected' : 'Not connected'}
            </p>
          </div>
        </button>
        </>
        )}

        <button type="button" onClick={() => setModal('ghl')} className={tileBtn} data-tour="integration-ghl">
          <div className="flex h-full min-h-0 flex-col">
            <BrandTileImage src="/ghl.svg" alt="GHL" />
            <div className="mt-2 min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight text-gray-900 dark:text-gray-100">GHL</p>
              <p className="text-[10px] leading-snug text-gray-600 dark:text-gray-400 mt-0.5 line-clamp-2">
                Contacts &amp; calendar sync
              </p>
            </div>
            <p
              className={`mt-auto text-[10px] font-semibold uppercase tracking-wide ${
                ghlConnected ? 'text-emerald-700 dark:text-emerald-400' : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              {ghlConnected ? 'Connected' : 'Not connected'}
            </p>
          </div>
        </button>

        <button type="button" onClick={() => setModal('closeloop')} className={tileBtn} data-tour="integration-closeloop">
          <div className="flex h-full min-h-0 flex-col">
            <BrandTileImage src="/closeloop.png" alt="Closeloop" />
            <div className="mt-2 min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight text-gray-900 dark:text-gray-100">Closeloop</p>
              <p className="text-[10px] leading-snug text-gray-600 dark:text-gray-400 mt-0.5 line-clamp-2">
                AI DM setter stats → KPIs
              </p>
            </div>
            <p
              className={`mt-auto text-[10px] font-semibold uppercase tracking-wide ${
                closeloopConnected ? 'text-emerald-700 dark:text-emerald-400' : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              {closeloopConnected ? 'Connected' : 'Not connected'}
            </p>
          </div>
        </button>

        {canManageIntegrations && (
        <>
        <button type="button" onClick={() => setModal('funnel_webhook')} className={tileBtn}>
          <div className="flex h-full min-h-0 flex-col">
            <WebhookTileMark />
            <div className="mt-2 min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight text-gray-900 dark:text-gray-100">Funnel webhooks</p>
              <p className="text-[10px] leading-snug text-gray-600 dark:text-gray-400 mt-0.5 line-clamp-2">
                Opt-ins from any form tool
              </p>
            </div>
            <p
              className={`mt-auto text-[10px] font-semibold uppercase tracking-wide ${
                funnelWebhooksActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              {funnelWebhooksActive ? `${funnelWebhooksActive} active` : 'Not set up'}
            </p>
          </div>
        </button>
        </>
        )}
      </div>

      {modal === 'discord' && (
        <SquareModalShell title="Discord" onClose={() => setModal(null)}>
          <div className="flex min-h-0 flex-col space-y-5">
            <DiscordIntegrationCard
              canManage={canManageIntegrations}
              embedded
              onConnectionChange={refreshDiscordSummary}
              onConnected={() =>
                finishConnect(
                  'Discord connected.',
                  () =>
                    setDiscordSummary((s) => ({
                      ...(s || { connected: true, bot_configured: true, oauth_configured: true }),
                      connected: true,
                    })),
                  refreshDiscordSummary
                )
              }
            />
          </div>
        </SquareModalShell>
      )}

      {modal === 'ghl' && (
        <SquareModalShell title="GHL" onClose={() => setModal(null)}>
          <div className="flex min-h-0 flex-col space-y-5">
            <GhlIntegrationCard canManage={canManageIntegrations} embedded onConnectionChange={refreshGhlSummary} />
          </div>
        </SquareModalShell>
      )}

      {modal === 'closeloop' && (
        <SquareModalShell title="Closeloop" onClose={() => setModal(null)}>
          <div className="flex min-h-0 flex-col space-y-5">
            <CloseloopIntegrationCard
              canManage={canManageIntegrations}
              embedded
              onConnectionChange={refreshCloseloopSummary}
            />
          </div>
        </SquareModalShell>
      )}

      {modal === 'funnel_webhook' && (
        <SquareModalShell title="Funnel webhooks" onClose={() => setModal(null)}>
          <FunnelWebhookIntegrationCard canManage={canManageIntegrations} onChange={refreshFunnelWebhookSummary} />
        </SquareModalShell>
      )}

      {modal === 'brevo' && (
        <SquareModalShell title="Brevo" onClose={() => setModal(null)}>
          <div className="flex min-h-0 flex-col space-y-5">
            <BeginnerSetupGuide
              intro="Sweep uses a Brevo API key so it can send email for your organization. This key is a long secret string from Brevo—it is not the same as your Brevo login password."
              steps={[
                <>
                  Go to{' '}
                  <a href="https://app.brevo.com" target="_blank" rel="noopener noreferrer" className={linkClass}>
                    app.brevo.com
                  </a>{' '}
                  and sign in (create a free account if you need one).
                </>,
                <>
                  Open <strong>Settings</strong> using the menu with your name or company (usually the top-right corner).
                </>,
                <>
                  In the left sidebar, open <strong>SMTP &amp; API</strong>, then <strong>API keys</strong>. You can also use the &quot;Get your API key&quot; link under the password field below—it opens the same area.
                </>,
                <>
                  Click <strong>Create a new API key</strong>, give it a simple name (for example &quot;Sweep&quot;), create it, then <strong>copy the entire key right away</strong>. Many tools only show the full key once.
                </>,
                <>Come back to this window, paste the key into the box below, and click Connect.</>,
              ]}
            />
            <BrevoIntegrationCard
              canManage={canManageIntegrations}
              embedded
              onConnectionChange={refreshBrevoSummary}
              onConnected={() =>
                finishConnect(
                  'Brevo connected.',
                  () => setBrevoSummary((s) => ({ ...(s || { connected: true }), connected: true })),
                  refreshBrevoSummary
                )
              }
            />
          </div>
        </SquareModalShell>
      )}

      {modal === 'fathom' && (
        <SquareModalShell title="Fathom" onClose={() => setModal(null)}>
          <div className="space-y-5">
            <BeginnerSetupGuide
              intro="Fathom connects your call recordings and summaries to Sweep. You only need one API key from your Fathom account."
              steps={[
                <>
                  Open{' '}
                  <a href="https://fathom.video" target="_blank" rel="noopener noreferrer" className={linkClass}>
                    fathom.video
                  </a>{' '}
                  and sign in with the same account you use for Fathom meetings.
                </>,
                <>
                  Open <strong>Settings</strong> (gear or profile icon, depending on your layout).
                </>,
                <>
                  Find the <strong>API</strong> section. If you do not have a key yet, create one; if you already have one, use <strong>Copy</strong> so you do not mistype it.
                </>,
                <>
                  Paste that key into the field below and press <strong>Save</strong>. You can press Save again anytime to re-register the auto-sync webhook (green status light).
                </>,
              ]}
            />
            <p className={mutedClass}>
              Call recordings, transcripts, and Call Library. Only admins and owners can change the API key.
            </p>
            <FathomConnectionsCard canManage={canManageIntegrations} onChange={refreshFathomStatus} />
            {canManageIntegrations && (
            <form onSubmit={handleFathomSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-800 dark:text-zinc-200">Fathom API key</label>
                <input
                  type="password"
                  value={fathomApiKey}
                  onChange={(e) => setFathomApiKey(e.target.value)}
                  placeholder={canManageIntegrations ? 'Enter your Fathom API key' : '—'}
                  disabled={!canManageIntegrations}
                  className={fieldInputClass + ' font-mono'}
                  autoComplete="off"
                />
                <p className={`mt-1.5 ${mutedClass}`}>
                  <a href="https://fathom.video/settings/api" target="_blank" rel="noopener noreferrer" className={linkClass}>
                    Get your API key
                  </a>{' '}
                  (Fathom → Settings → API).
                </p>
                {!canManageIntegrations && (
                  <p className="mt-2 text-[11px] font-medium text-amber-800 dark:text-amber-200">
                    Ask an admin or owner to configure Fathom.
                  </p>
                )}
              </div>
              {(fathomStatus?.configured || fathomWebhookRegistering) && (
                <FathomWebhookStatusRow status={fathomStatus} registering={fathomWebhookRegistering} />
              )}
              {canManageIntegrations && (
                <button
                  type="submit"
                  disabled={saving || fathomWebhookRegistering}
                  className="w-full rounded-lg border-2 border-zinc-800 bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white shadow hover:bg-zinc-800 disabled:opacity-50 dark:border-zinc-300 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
                >
                  {saving || fathomWebhookRegistering ? 'Saving…' : 'Save Fathom settings'}
                </button>
              )}
            </form>
            )}
          </div>
        </SquareModalShell>
      )}

      {modal === 'stripe' && (
        <SquareModalShell title="Stripe" onClose={() => setModal(null)}>
          <div className="space-y-5">
            <BeginnerSetupGuide
              intro="Stripe uses special &quot;API keys&quot; so Sweep can read your payments and power Terminal and Finances. Log into the Stripe account where you actually charge customers."
              steps={[
                <>
                  Go to{' '}
                  <a href="https://dashboard.stripe.com" target="_blank" rel="noopener noreferrer" className={linkClass}>
                    dashboard.stripe.com
                  </a>{' '}
                  and sign in.
                </>,
                <>
                  In the <strong>left sidebar</strong>, scroll to <strong>Developers</strong>, then click <strong>API keys</strong>.
                </>,
                <>
                  Under <strong>Standard keys</strong>, find <strong>Secret key</strong>. Click <strong>Reveal test key</strong> or <strong>Reveal live key</strong> depending on whether you use test or live charges. The value always starts with{' '}
                  <code className="rounded bg-zinc-200 px-1 text-xs text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100">sk_test_</code> or{' '}
                  <code className="rounded bg-zinc-200 px-1 text-xs text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100">sk_live_</code>.
                </>,
                <>
                  Click the copy icon next to the secret key, then paste it here. Treat it like a bank password—do not email it, screenshot it in shared chats, or use a key from the wrong Stripe account.
                </>,
                <>Click Connect Stripe below when you are ready.</>,
              ]}
            />
            <p className={mutedClass}>Connect with a secret or restricted key. Used for Terminal, Finances, and webhooks.</p>
            {stripeErr ? <p className="text-xs font-medium text-red-700 dark:text-red-300">{stripeErr}</p> : null}
            {stripeConnected ? (
              <div className="space-y-3 rounded-lg border-2 border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-600 dark:bg-zinc-900">
                <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">Connected</p>
                {stripeAccountId ? (
                  <p className={`${mutedClass} font-mono`}>Account: {stripeAccountId}</p>
                ) : null}
                <StripeWebhookStatusRow status={stripeStatus} repairing={stripeWebhookRepairing} />
                {canManageIntegrations ? (
                  <div className="flex flex-col gap-2">
                    {!(stripeStatus?.webhook_active || stripeStatus?.webhook_status === 'active') ? (
                      <button
                        type="button"
                        disabled={stripeBusy}
                        onClick={() => void handleStripeWebhookRepair()}
                        className="rounded-lg border-2 border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-950 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-900/40"
                      >
                        {stripeWebhookRepairing ? 'Repairing…' : 'Repair webhook'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={stripeBusy}
                        onClick={() => void handleStripeWebhookRepair()}
                        className="rounded-lg border-2 border-zinc-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-50 dark:hover:bg-zinc-700"
                      >
                        {stripeWebhookRepairing ? 'Repairing…' : 'Re-register webhook'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={stripeBusy}
                      onClick={() => void handleStripeSync()}
                      className="rounded-lg border-2 border-zinc-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-50 dark:hover:bg-zinc-700"
                    >
                      {stripeBusy && !stripeWebhookRepairing ? 'Working…' : 'Sync Stripe data'}
                    </button>
                    <button
                      type="button"
                      disabled={stripeBusy}
                      onClick={() => void handleStripeDisconnect()}
                      className="rounded-lg border-2 border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-900 hover:bg-red-100 disabled:opacity-50 dark:border-red-800 dark:bg-red-950/50 dark:text-red-100 dark:hover:bg-red-900/40"
                    >
                      Disconnect Stripe
                    </button>
                  </div>
                ) : (
                  <p className="text-[11px] font-medium text-amber-800 dark:text-amber-200">Only admins and owners can disconnect.</p>
                )}
              </div>
            ) : (
              canManageIntegrations && (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-800 dark:text-zinc-200">Stripe API key</label>
                    <input
                      type="password"
                      value={stripeApiKey}
                      onChange={(e) => setStripeApiKey(e.target.value)}
                      placeholder="sk_live_… or sk_test_…"
                      className={fieldInputClass + ' font-mono'}
                      autoComplete="off"
                    />
                  </div>
                  {stripeErr ? <p className="text-xs font-medium text-red-700 dark:text-red-300">{stripeErr}</p> : null}
                  <button
                    type="button"
                    disabled={stripeBusy || !stripeApiKey.trim()}
                    onClick={() => void handleStripeConnect()}
                    className="w-full rounded-lg border-2 border-primary-700 bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white shadow hover:bg-primary-700 disabled:opacity-50"
                  >
                    {stripeBusy ? 'Connecting…' : 'Connect Stripe'}
                  </button>
                </div>
              )
            )}
            {!canManageIntegrations && !stripeConnected && (
              <p className="text-[11px] font-medium text-amber-800 dark:text-amber-200">Only admins and owners can connect Stripe.</p>
            )}
          </div>
        </SquareModalShell>
      )}

      {modal === 'calcom' && (
        <SquareModalShell title="Cal.com" onClose={() => setModal(null)}>
          <div className="space-y-5">
            <BeginnerSetupGuide
              intro="Cal.com connects your booking calendar to Sweep. You need an API key from inside your Cal.com account."
              steps={[
                <>
                  Open{' '}
                  <a href="https://app.cal.com" target="_blank" rel="noopener noreferrer" className={linkClass}>
                    app.cal.com
                  </a>{' '}
                  and sign in.
                </>,
                <>
                  Click your profile picture (top right), then <strong>Settings</strong>.
                </>,
                <>
                  In the settings sidebar, open <strong>Developer</strong>, then <strong>API keys</strong>.
                </>,
                <>
                  Create a new key if you need one, then copy the key (it usually starts with <code className="rounded bg-zinc-200 px-1 text-xs dark:bg-zinc-800">cal_</code>). Paste it in the field below.
                </>,
                <>
                  <strong>Important:</strong> Sweep can only use one scheduling provider at a time. If Calendly is connected, disconnect it first before connecting Cal.com.
                </>,
              ]}
            />
            <p className={mutedClass}>One calendar provider at a time. Disconnect Calendly before connecting Cal.com.</p>
            {calcomConnected ? (
              <div className="space-y-2 rounded-lg border-2 border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-600 dark:bg-zinc-900">
                <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">Connected</p>
                {calcomSummary?.account_email ? (
                  <p className={`${mutedClass}`}>{calcomSummary.account_email}</p>
                ) : null}
                {canManageIntegrations ? (
                  <button
                    type="button"
                    disabled={calcomBusy}
                    onClick={() => void handleCalComDisconnect()}
                    className="mt-2 w-full rounded-lg border-2 border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-100"
                  >
                    Disconnect
                  </button>
                ) : null}
              </div>
            ) : (
              canManageIntegrations && (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-800 dark:text-zinc-200">API key</label>
                    <input
                      type="password"
                      value={calcomKey}
                      onChange={(e) => setCalcomKey(e.target.value)}
                      placeholder="cal_…"
                      className={fieldInputClass + ' font-mono'}
                      autoComplete="off"
                    />
                    <p className={`mt-1 ${mutedClass}`}>
                      <a
                        href="https://app.cal.com/settings/developer/api-keys"
                        target="_blank"
                        rel="noopener noreferrer"
                        className={linkClass}
                      >
                        Cal.com → Developer → API keys
                      </a>
                    </p>
                  </div>
                  {calendlyConnected ? (
                    <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">Disconnect Calendly first.</p>
                  ) : null}
                  {calcomErr ? <p className="text-xs font-medium text-red-700 dark:text-red-300">{calcomErr}</p> : null}
                  <button
                    type="button"
                    disabled={calcomBusy || !calcomKey.trim() || calendlyConnected}
                    onClick={() => void handleCalComConnect()}
                    className="w-full rounded-lg border-2 border-zinc-800 bg-zinc-900 py-2.5 text-sm font-semibold text-white dark:border-zinc-300 dark:bg-zinc-100 dark:text-zinc-900"
                  >
                    {calcomBusy ? 'Connecting…' : 'Connect Cal.com'}
                  </button>
                </div>
              )
            )}
            {!canManageIntegrations && !calcomConnected && (
              <p className="text-[11px] font-medium text-amber-800 dark:text-amber-200">Only admins and owners can connect.</p>
            )}
          </div>
        </SquareModalShell>
      )}

      {modal === 'calendly' && (
        <SquareModalShell title="Calendly" onClose={() => setModal(null)}>
          <div className="space-y-5">
            <BeginnerSetupGuide
              intro="Calendly uses a personal access token—a long password-like string—to let Sweep read your scheduling data. You create it from your Calendly account."
              steps={[
                <>
                  Open{' '}
                  <a href="https://calendly.com" target="_blank" rel="noopener noreferrer" className={linkClass}>
                    calendly.com
                  </a>{' '}
                  and sign in.
                </>,
                <>
                  Click <strong>Integrations</strong> (or your account menu → <strong>Integrations</strong>, depending on your Calendly layout).
                </>,
                <>
                  Open the <strong>API and webhooks</strong> section (sometimes labeled <strong>API</strong>).
                </>,
                <>
                  Generate a <strong>personal access token</strong>, copy the full token Calendly shows you, and paste it below. If you lose it, generate a new one—old tokens can be revoked from the same page.
                </>,
                <>
                  <strong>Important:</strong> Disconnect Cal.com in Sweep first; only one calendar connection can be active at a time.
                </>,
              ]}
            />
            <p className={mutedClass}>Personal access token. Disconnect Cal.com before connecting Calendly.</p>
            {calendlyConnected ? (
              <div className="space-y-2 rounded-lg border-2 border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-600 dark:bg-zinc-900">
                <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">Connected</p>
                {calendlySummary?.account_email ? (
                  <p className={mutedClass}>{calendlySummary.account_email}</p>
                ) : null}
                {canManageIntegrations ? (
                  <button
                    type="button"
                    disabled={calendlyBusy}
                    onClick={() => void handleCalendlyDisconnect()}
                    className="mt-2 w-full rounded-lg border-2 border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-100"
                  >
                    Disconnect
                  </button>
                ) : null}
              </div>
            ) : (
              canManageIntegrations && (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-800 dark:text-zinc-200">Personal access token</label>
                    <input
                      type="password"
                      value={calendlyKey}
                      onChange={(e) => setCalendlyKey(e.target.value)}
                      placeholder="Calendly PAT"
                      className={fieldInputClass + ' font-mono'}
                      autoComplete="off"
                    />
                    <p className={`mt-1 ${mutedClass}`}>
                      <a
                        href="https://calendly.com/integrations/api_webhooks"
                        target="_blank"
                        rel="noopener noreferrer"
                        className={linkClass}
                      >
                        Calendly → Integrations → API
                      </a>
                    </p>
                  </div>
                  {calcomConnected ? (
                    <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">Disconnect Cal.com first.</p>
                  ) : null}
                  {calendlyErr ? <p className="text-xs font-medium text-red-700 dark:text-red-300">{calendlyErr}</p> : null}
                  <button
                    type="button"
                    disabled={calendlyBusy || !calendlyKey.trim() || calcomConnected}
                    onClick={() => void handleCalendlyConnect()}
                    className="w-full rounded-lg border-2 border-primary-800 bg-primary-600 py-2.5 text-sm font-semibold text-white hover:bg-primary-700"
                  >
                    {calendlyBusy ? 'Connecting…' : 'Connect Calendly'}
                  </button>
                </div>
              )
            )}
            {!canManageIntegrations && !calendlyConnected && (
              <p className="text-[11px] font-medium text-amber-800 dark:text-amber-200">Only admins and owners can connect.</p>
            )}
          </div>
        </SquareModalShell>
      )}

      {modal === 'whop' && (
        <SquareModalShell title="Whop" onClose={() => setModal(null)}>
          <div className="space-y-5">
            <BeginnerSetupGuide
              intro="Whop needs two pieces of information: a Company API key (secret) and your Company ID (a short public code starting with biz_). Both come from Whop’s developer area."
              steps={[
                <>
                  Open{' '}
                  <a href="https://whop.com/dashboard/developer" target="_blank" rel="noopener noreferrer" className={linkClass}>
                    whop.com/dashboard/developer
                  </a>{' '}
                  while logged into the Whop account that owns your products.
                </>,
                <>
                  Create or copy a <strong>Company API key</strong> with permission to read payments and <strong>developer:manage_webhook</strong> so Sweep can register a payment webhook. Paste that key into the first field below.
                </>,
                <>
                  Find your <strong>Company ID</strong> in the same dashboard—it looks like <code className="rounded bg-zinc-200 px-1 text-xs text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100">biz_xxxxxxxx</code>. Copy it exactly into the second field.
                </>,
                <>If a value does not work, double-check you are in the correct Whop company and that the key is still active.</>,
              ]}
            />
            <p className={mutedClass}>
              Company API key and company ID (<code className="rounded bg-zinc-200 px-1 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100">biz_…</code>) for Finances, Terminal, and automatic payment webhooks.
            </p>
            {whopConnected ? (
              <div className="space-y-2 rounded-lg border-2 border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-600 dark:bg-zinc-900">
                <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">Connected</p>
                {whopSummary?.company_id ? (
                  <p className={`${mutedClass} font-mono`}>{whopSummary.company_id}</p>
                ) : null}
                <p className={mutedClass}>
                  {whopSummary?.webhook_active
                    ? 'Payment webhook active — new charges appear in Terminal without Sync.'
                    : 'Keys saved. Instant webhook skipped in local unless public HTTPS + ALLOW_WHOP_WEBHOOK_REGISTER. Use Sync as fallback.'}
                </p>
                {canManageIntegrations ? (
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={whopBusy}
                      onClick={() => void handleWhopRepairWebhook()}
                      className="rounded-lg border-2 border-zinc-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-900 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
                    >
                      {whopBusy ? 'Working…' : 'Repair webhook'}
                    </button>
                    <button
                      type="button"
                      disabled={whopBusy}
                      onClick={() => void handleWhopSync()}
                      className="rounded-lg border-2 border-primary-300 bg-primary-50 px-3 py-2 text-sm font-semibold text-primary-950 dark:border-primary-700 dark:bg-primary-950/50 dark:text-primary-100"
                    >
                      {whopBusy ? 'Working…' : 'Sync Whop'}
                    </button>
                    <button
                      type="button"
                      disabled={whopBusy}
                      onClick={() => void handleWhopDisconnect()}
                      className="rounded-lg border-2 border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-100"
                    >
                      Disconnect Whop
                    </button>
                  </div>
                ) : null}
              </div>
            ) : (
              canManageIntegrations && (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-800 dark:text-zinc-200">Whop Company API key</label>
                    <input
                      type="password"
                      autoComplete="off"
                      placeholder="Paste your secret API key from Whop Developer"
                      value={whopKey}
                      onChange={(e) => setWhopKey(e.target.value)}
                      className={fieldInputClass + ' font-mono'}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-800 dark:text-zinc-200">Company ID</label>
                    <input
                      placeholder="biz_… (from Whop dashboard)"
                      value={whopCompanyId}
                      onChange={(e) => setWhopCompanyId(e.target.value)}
                      className={fieldInputClass + ' font-mono'}
                    />
                  </div>
                  {whopErr ? <p className="text-xs font-medium text-red-700 dark:text-red-300">{whopErr}</p> : null}
                  <button
                    type="button"
                    disabled={whopBusy || !whopKey.trim() || !whopCompanyId.trim()}
                    onClick={() => void handleWhopConnect()}
                    className="w-full rounded-lg border-2 border-primary-800 bg-primary-600 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
                  >
                    {whopBusy ? 'Connecting…' : 'Connect Whop'}
                  </button>
                </div>
              )
            )}
            {!canManageIntegrations && !whopConnected && (
              <p className="text-[11px] font-medium text-amber-800 dark:text-amber-200">Only admins and owners can connect Whop.</p>
            )}
          </div>
        </SquareModalShell>
      )}

      {modal === 'claude' && (
        <SquareModalShell title="Claude custom connector" onClose={() => setModal(null)}>
          <div className="flex min-h-0 flex-col space-y-5">
            <div className="overflow-hidden rounded-xl border-2 border-zinc-200 bg-black dark:border-zinc-700">
              <video
                className="aspect-video w-full"
                controls
                preload="metadata"
                playsInline
                src="/ClaudeMCPSetUp.mp4"
              >
                Your browser does not support the video tag.
              </video>
            </div>

            <BeginnerSetupGuide
              intro="Connect Claude to SweepOS with the Remote MCP URL below (no API key). Claude signs in with Google and binds to your Sweep org."
              steps={[
                <>
                  In Sweep, connect Google under <strong>Settings → Profile</strong> (or sign in with Google).
                </>,
                <>
                  In Claude: <strong>Settings → Connectors → Add custom connector</strong>. Paste the URL below; leave Client ID/Secret empty.
                </>,
                <>
                  Click <strong>Add</strong>, then <strong>Connect</strong>, finish Google sign-in, and enable SweepOS in a chat via <strong>+ → Connectors</strong>.
                </>,
              ]}
            />

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-300">
                Remote MCP URL
              </p>
              {/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\b/i.test(MCP_RESOURCE_URL) && (
                <p className="rounded-lg border-2 border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
                  Localhost only works with Claude Desktop / Claude Code on this machine. Use a public{' '}
                  <strong>https://</strong> API URL for Claude.ai.
                </p>
              )}
              {!MCP_RESOURCE_URL.startsWith('https://') &&
                !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\b/i.test(MCP_RESOURCE_URL) && (
                  <p className="rounded-lg border-2 border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
                    Claude.ai requires an <strong>https://</strong> MCP URL in production.
                  </p>
                )}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
                <code className="block min-w-0 flex-1 break-all rounded-lg border-2 border-zinc-300 bg-zinc-50 px-3 py-2.5 text-sm text-zinc-900 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-50">
                  {MCP_RESOURCE_URL}
                </code>
                <button
                  type="button"
                  className="shrink-0 rounded-lg border-2 border-zinc-300 bg-white px-4 py-2 text-sm font-semibold text-zinc-900 shadow-sm hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-50 dark:hover:bg-zinc-700"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(MCP_RESOURCE_URL);
                      setMcpUrlCopied(true);
                      window.setTimeout(() => setMcpUrlCopied(false), 2000);
                    } catch {
                      setError('Could not copy MCP URL. Select and copy it manually.');
                    }
                  }}
                >
                  {mcpUrlCopied ? 'Copied' : 'Copy URL'}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-300">
                Claude Code
              </p>
              <pre className="overflow-x-auto rounded-lg border-2 border-zinc-300 bg-zinc-50 p-3 text-xs leading-relaxed text-zinc-900 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-50">
                {`claude mcp add --transport http sweepos ${MCP_RESOURCE_URL}`}
              </pre>
              <p className={mutedClass}>Then run <code className="text-[11px]">/mcp</code> to authenticate.</p>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 px-4 py-3 dark:border-zinc-700 dark:bg-zinc-900/50">
              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">What Claude can access</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-700 dark:text-zinc-300">
                <li>Clients, call insights, Marketing, Intelligence profile, Home dashboard, KPIs</li>
                <li>Instagram performance (when connected)</li>
                <li>Brevo email send (when connected; confirm before send)</li>
                <li>Funnel scorecard writes and funnel building (each off by default; turn on below, then reconnect if Claude reports a missing funnels:write scope)</li>
              </ul>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 px-4 py-3 dark:border-zinc-700 dark:bg-zinc-900/50">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                    Allow automated scorecard writes
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                    Lets an MCP agent (e.g. a scheduled Claude agent with ad-account access) write
                    weekly ad spend and scorecard numbers for you. Off by default; a human edit in
                    the grid always works regardless of this setting.
                  </p>
                </div>
                <ToggleSwitch
                  checked={scorecardWriteEnabled}
                  onChange={(next) => void handleScorecardWriteToggle(next)}
                  disabled={!scorecardWriteLoaded || scorecardWriteLoading || scorecardWriteSaving || !canManageIntegrations}
                  tone="blue"
                />
              </div>
              {scorecardWriteError && (
                <p className="mt-2 text-xs text-red-600 dark:text-red-400">{scorecardWriteError}</p>
              )}
              {!canManageIntegrations && (
                <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                  Only org admins and owners can change this setting.
                </p>
              )}
            </div>

            <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 px-4 py-3 dark:border-zinc-700 dark:bg-zinc-900/50">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Allow funnel building</p>
                  <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                    Lets an MCP agent create funnels, change their stage, replace question steps and hide
                    test events. Changing steps restarts step counts from that moment. Off by default.
                  </p>
                </div>
                <ToggleSwitch
                  checked={funnelBuildEnabled}
                  onChange={(next) => void handleFunnelBuildToggle(next)}
                  disabled={!funnelBuildLoaded || funnelBuildBusy || !canManageIntegrations}
                  tone="blue"
                />
              </div>
              {funnelBuildError && (
                <p className="mt-2 text-xs text-red-600 dark:text-red-400">{funnelBuildError}</p>
              )}
              {!canManageIntegrations && (
                <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                  Only org admins and owners can change this setting.
                </p>
              )}
            </div>
          </div>
        </SquareModalShell>
      )}

      {modal === 'chatgpt' && (
        <SquareModalShell title="ChatGPT custom connector" onClose={() => setModal(null)}>
          <div className="flex min-h-0 flex-col space-y-5">
            <BeginnerSetupGuide
              intro="Connect ChatGPT to SweepOS with the same Remote MCP URL Claude uses (no API key). ChatGPT signs in with Google and binds to your Sweep org."
              steps={[
                <>
                  In Sweep, connect Google under <strong>Settings → Profile</strong> (or sign in with Google).
                </>,
                <>
                  In ChatGPT (Plus, Pro, Business, Enterprise or Edu): <strong>Settings → Apps &amp; Connectors → Advanced settings</strong> and
                  turn on <strong>Developer mode</strong>. On Business/Enterprise a workspace admin may need to allow it first.
                </>,
                <>
                  Back in <strong>Apps &amp; Connectors</strong>, click <strong>Create</strong>. Name it <strong>SweepOS</strong>, paste the URL
                  below as the <strong>MCP Server URL</strong>, set <strong>Authentication</strong> to <strong>OAuth</strong>, tick the trust
                  checkbox, and click <strong>Create</strong>.
                </>,
                <>
                  Finish Google sign-in (pick your org if asked). In a chat, click <strong>+ → Developer mode</strong> and enable{' '}
                  <strong>SweepOS</strong>. It also works in <strong>Deep research</strong> via the search/fetch tools.
                </>,
              ]}
            />

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-300">
                MCP Server URL
              </p>
              {!MCP_RESOURCE_URL.startsWith('https://') && (
                <p className="rounded-lg border-2 border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
                  ChatGPT connects from OpenAI&apos;s servers, so it needs a public <strong>https://</strong> API URL — localhost
                  and plain http will not work.
                </p>
              )}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
                <code className="block min-w-0 flex-1 break-all rounded-lg border-2 border-zinc-300 bg-zinc-50 px-3 py-2.5 text-sm text-zinc-900 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-50">
                  {MCP_RESOURCE_URL}
                </code>
                <button
                  type="button"
                  className="shrink-0 rounded-lg border-2 border-zinc-300 bg-white px-4 py-2 text-sm font-semibold text-zinc-900 shadow-sm hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-50 dark:hover:bg-zinc-700"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(MCP_RESOURCE_URL);
                      setMcpUrlCopied(true);
                      window.setTimeout(() => setMcpUrlCopied(false), 2000);
                    } catch {
                      setError('Could not copy MCP URL. Select and copy it manually.');
                    }
                  }}
                >
                  {mcpUrlCopied ? 'Copied' : 'Copy URL'}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 px-4 py-3 dark:border-zinc-700 dark:bg-zinc-900/50">
              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">What ChatGPT can access</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-700 dark:text-zinc-300">
                <li>Clients and pipeline (channel, UTM, funnel answers, bookings), call insights, Marketing</li>
                <li>Funnels, KPIs, team EOD tracking, Terminal</li>
                <li>Instagram performance (when connected)</li>
                <li>Brevo email send (when connected; ChatGPT asks you to confirm)</li>
              </ul>
            </div>
          </div>
        </SquareModalShell>
      )}

      {modal === 'instagram' && (
        <SquareModalShell
          title="Instagram"
          onClose={() => {
            setModal(null);
            setInstagramDmReturnError(null);
          }}
        >
          <div className="flex min-h-0 flex-col space-y-5">
            <InstagramDmIntegrationCard
              canManage={canManageIntegrations}
              onConnectionChange={() => {
                void refreshInstagramDmSummary();
                void apiClient.getInstagramStatus().then(setInstagramStatus).catch(() => undefined);
              }}
              initialError={instagramDmReturnError}
              contentSource={instagramStatus?.connected ? (instagramStatus.source ?? 'composio') : null}
            />
            {showComposioFallback ? (
            <details
              open={instagramOnComposio && !instagramDmConnected}
              className="rounded-xl border-2 border-zinc-200 px-4 py-3 dark:border-zinc-700"
            >
              <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-zinc-700 dark:text-zinc-300">
                Older connection: Composio
              </summary>
              <div className="mt-3 flex min-h-0 flex-col space-y-5">
              <p className="text-xs text-zinc-700 dark:text-zinc-300">
                {instagramOnComposio
                  ? 'Content performance still syncs through Composio. Connect with Instagram above to move it to your Instagram connection; you can then disconnect Composio.'
                  : 'Content performance now syncs through your Instagram connection. This Composio setup is no longer used and can be disconnected.'}
              </p>
            <BeginnerSetupGuide
              intro="Each organization connects its own Instagram through Composio. You save your Composio API key here (not a Sweep server env var), then link Instagram so Marketing can show content performance."
              steps={[
                <>
                  Sign up / log in at{' '}
                  <a href="https://platform.composio.dev" target="_blank" rel="noopener noreferrer" className={linkClass}>
                    platform.composio.dev
                  </a>
                  . Open <strong>Settings → API Keys</strong> and create a key with{' '}
                  <strong>connected_accounts write</strong> (full/project key — not a read-only key). Copy it.
                </>,
                <>
                  Open{' '}
                  <a
                    href="https://platform.composio.dev/auth-configs"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={linkClass}
                  >
                    Auth Configs
                  </a>{' '}
                  in the left sidebar (same as{' '}
                  <a
                    href="https://dashboard.composio.dev/~/project/auth-configs"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={linkClass}
                  >
                    dashboard → Auth Configs
                  </a>
                  ). Click <strong>Create Auth Config</strong> → search and select <strong>Instagram</strong>.
                </>,
                <>
                  Choose <strong>Composio managed</strong> / default OAuth (do <em>not</em> enter your own Meta Client ID —
                  that would require a Meta developer app). Click <strong>Create</strong>. Enable{' '}
                  <strong>instagram_business_manage_messages</strong> on the config (Instagram Login messaging —
                  not <strong>instagram_manage_messages</strong>, which is Facebook Login and will not appear). Copy
                  the <strong>Auth Config ID</strong> — it looks like <strong>ac_xxxxxxxx</strong>. That is what Sweep
                  needs below — not a connection id (<strong>ca_</strong>) and not your Instagram username.
                </>,
                <>
                  Paste the API key and <strong>ac_…</strong> id below → <strong>Save credentials</strong> →{' '}
                  <strong>Connect Instagram</strong>, then approve Meta for your Business/Creator account.
                </>,
              ]}
            />

            <div className="space-y-3 rounded-xl border-2 border-zinc-200 bg-zinc-50/80 px-4 py-3 dark:border-zinc-700 dark:bg-zinc-900/40">
              <p className="text-xs font-semibold uppercase tracking-wide text-zinc-700 dark:text-zinc-300">
                Step 1 · Composio credentials
              </p>
              {(instagramStatus?.composio_configured ?? instagramStatus?.configured) ? (
                <p className="text-sm text-emerald-800 dark:text-emerald-200">
                  Credentials saved
                  {instagramStatus?.auth_config_id ? (
                    <span className="text-zinc-600 dark:text-zinc-400">
                      {' '}
                      · auth config {instagramStatus.auth_config_id}
                    </span>
                  ) : null}
                </p>
              ) : (
                <p className={mutedClass}>Save your Composio API key before connecting Instagram.</p>
              )}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  Composio API key
                </label>
                <input
                  type="password"
                  autoComplete="off"
                  disabled={!canManageIntegrations || instagramBusy}
                  value={composioApiKey}
                  onChange={(e) => setComposioApiKey(e.target.value)}
                  placeholder={
                    (instagramStatus?.composio_configured ?? instagramStatus?.configured)
                      ? '•••••••• (enter to replace)'
                      : 'Paste Composio API key'
                  }
                  className="w-full rounded-lg border-2 border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  Instagram auth config ID
                </label>
                <input
                  type="text"
                  autoComplete="off"
                  disabled={!canManageIntegrations || instagramBusy}
                  value={composioAuthConfigId}
                  onChange={(e) => setComposioAuthConfigId(e.target.value)}
                  placeholder={instagramStatus?.auth_config_id || 'ac_…'}
                  className="w-full rounded-lg border-2 border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800"
                />
                <p className="mt-1.5 text-[11px] leading-snug text-zinc-600 dark:text-zinc-400">
                  From Composio →{' '}
                  <a
                    href="https://platform.composio.dev/auth-configs"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={linkClass}
                  >
                    Auth Configs
                  </a>
                  → open your Instagram config → copy <strong>Auth Config ID</strong> (<strong>ac_…</strong>). Not the
                  Connected Account id (<strong>ca_…</strong>).
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!canManageIntegrations || instagramBusy}
                  className="glass-button rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                  onClick={async () => {
                    const key = composioApiKey.trim();
                    const cfg = composioAuthConfigId.trim() || (instagramStatus?.auth_config_id || '').trim();
                    if (!key) {
                      setError('Enter your Composio API key.');
                      return;
                    }
                    if (!cfg) {
                      setError('Enter your Instagram auth config ID (ac_…).');
                      return;
                    }
                    setInstagramBusy(true);
                    setError(null);
                    try {
                      await apiClient.putInstagramComposioCredentials({
                        api_key: key,
                        auth_config_id: cfg,
                      });
                      setComposioApiKey('');
                      setComposioAuthConfigId(cfg);
                      await refreshIntegrationSummaries();
                      setSuccess('Composio credentials saved');
                    } catch (e) {
                      setError(formatApiError(e, 'Failed to save credentials'));
                    } finally {
                      setInstagramBusy(false);
                    }
                  }}
                >
                  {instagramBusy ? 'Saving…' : 'Save credentials'}
                </button>
                {(instagramStatus?.composio_configured ?? instagramStatus?.configured) ? (
                  <button
                    type="button"
                    disabled={!canManageIntegrations || instagramBusy}
                    className="rounded-lg border-2 border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold dark:border-zinc-600 dark:bg-zinc-800 disabled:opacity-50"
                    onClick={async () => {
                      if (!window.confirm('Remove stored Composio credentials for this organization?')) return;
                      setInstagramBusy(true);
                      try {
                        await apiClient.deleteInstagramComposioCredentials();
                        setComposioApiKey('');
                        setComposioAuthConfigId('');
                        await refreshIntegrationSummaries();
                        setSuccess('Composio credentials cleared');
                      } catch (e) {
                        setError(formatApiError(e, 'Failed to clear credentials'));
                      } finally {
                        setInstagramBusy(false);
                      }
                    }}
                  >
                    Clear credentials
                  </button>
                ) : null}
              </div>
            </div>

            {instagramConnected ? (
              <div className={`rounded-xl border-2 px-4 py-3 space-y-2 ${
                instagramStatus?.needs_reconnect
                  ? 'border-amber-300 bg-amber-50/80 dark:border-amber-800 dark:bg-amber-950/40'
                  : 'border-emerald-300 bg-emerald-50/80 dark:border-emerald-800 dark:bg-emerald-950/40'
              }`}>
                <p className={`text-sm font-semibold ${
                  instagramStatus?.needs_reconnect
                    ? 'text-amber-900 dark:text-amber-100'
                    : 'text-emerald-900 dark:text-emerald-100'
                }`}>
                  {instagramStatus?.needs_reconnect
                    ? `Instagram session expired${instagramStatus?.username ? ` · @${instagramStatus.username}` : ''}`
                    : `Instagram connected${instagramStatus?.username ? ` · @${instagramStatus.username}` : ''}`}
                </p>
                {instagramStatus?.needs_reconnect ? (
                  <p className="text-xs text-amber-800 dark:text-amber-200">
                    Meta invalidated this login (password change or session rotation). Reconnect to
                    resume API and MCP sync. Cached posts stay until then.
                  </p>
                ) : null}
                {instagramStatus?.followers_count != null ? (
                  <p className={mutedClass}>{instagramStatus.followers_count.toLocaleString()} followers</p>
                ) : null}
                {instagramStatus?.last_sync_at ? (
                  <p className={mutedClass}>
                    Last sync: {new Date(instagramStatus.last_sync_at).toLocaleString()} · auto-checks daily
                  </p>
                ) : (
                  <p className={mutedClass}>
                    Sync pending — use Sync now or wait for the daily background check.
                  </p>
                )}
                {instagramStatus?.capabilities?.reason ? (
                  <p className="text-xs text-amber-800 dark:text-amber-200">{instagramStatus.capabilities.reason}</p>
                ) : null}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={!canManageIntegrations || instagramBusy}
                    className="rounded-lg border-2 border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold dark:border-zinc-600 dark:bg-zinc-800 disabled:opacity-50"
                    onClick={async () => {
                      setInstagramBusy(true);
                      try {
                        const res = await apiClient.postInstagramSync(false);
                        await refreshIntegrationSummaries();
                        setSuccess(res.message || 'Instagram sync queued');
                      } catch (e) {
                        setError(formatApiError(e, 'Sync failed'));
                      } finally {
                        setInstagramBusy(false);
                      }
                    }}
                  >
                    {instagramBusy ? 'Working…' : 'Sync now'}
                  </button>
                  <button
                    type="button"
                    disabled={!canManageIntegrations || instagramBusy}
                    className="glass-button rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                    onClick={async () => {
                      setInstagramBusy(true);
                      setError(null);
                      try {
                        const { redirect_url } = await apiClient.postInstagramConnect();
                        window.location.href = redirect_url;
                      } catch (e) {
                        setError(formatApiError(e, 'Reconnect failed'));
                        setInstagramBusy(false);
                      }
                    }}
                  >
                    {instagramBusy ? 'Redirecting…' : 'Reconnect Instagram'}
                  </button>
                  <button
                    type="button"
                    disabled={!canManageIntegrations || instagramBusy}
                    className="rounded-lg border-2 border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100 disabled:opacity-50"
                    onClick={async () => {
                      if (!window.confirm('Disconnect Instagram and clear cached media?')) return;
                      setInstagramBusy(true);
                      try {
                        await apiClient.deleteInstagramDisconnect(true, false);
                        await refreshIntegrationSummaries();
                        setSuccess('Instagram disconnected');
                      } catch (e) {
                        setError(formatApiError(e, 'Disconnect failed'));
                      } finally {
                        setInstagramBusy(false);
                      }
                    }}
                  >
                    Disconnect Instagram
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-zinc-700 dark:text-zinc-300">
                  Step 2 · Connect Instagram
                </p>
                {!(instagramStatus?.composio_configured ?? instagramStatus?.configured) ? (
                  <p className="rounded-lg border-2 border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
                    Save your Composio credentials above first, then connect Instagram.
                  </p>
                ) : null}
                <button
                  type="button"
                  disabled={
                    !canManageIntegrations ||
                    instagramBusy ||
                    !(instagramStatus?.composio_configured ?? instagramStatus?.configured)
                  }
                  className="glass-button rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50"
                  onClick={async () => {
                    setInstagramBusy(true);
                    setError(null);
                    try {
                      const { redirect_url } = await apiClient.postInstagramConnect();
                      window.location.href = redirect_url;
                    } catch (e) {
                      setError(formatApiError(e, 'Connect failed'));
                      setInstagramBusy(false);
                    }
                  }}
                >
                  {instagramBusy ? 'Redirecting…' : 'Connect Instagram'}
                </button>
                {!canManageIntegrations ? (
                  <p className="text-[11px] font-medium text-amber-800 dark:text-amber-200">
                    Only admins and owners can connect Instagram.
                  </p>
                ) : null}
              </div>
            )}
              </div>
            </details>
            ) : null}
          </div>
        </SquareModalShell>
      )}

      {modal === 'meta_ads' && (
        <SquareModalShell title="Meta Ads" onClose={() => setModal(null)}>
          <div className="flex min-h-0 flex-col space-y-5">
            <p className={mutedClass}>
              Connects your Meta (Facebook) Ads account directly through Meta&apos;s Marketing API — no Composio.
              Pulls campaign/ad set/ad structure and daily spend &amp; performance insights, and can auto-populate a
              funnel&apos;s weekly ad spend below.
            </p>

            <div className="space-y-3 rounded-xl border-2 border-zinc-200 bg-zinc-50/80 px-4 py-3 dark:border-zinc-700 dark:bg-zinc-900/40">
              <p className="text-xs font-semibold uppercase tracking-wide text-zinc-700 dark:text-zinc-300">Status</p>
              {metaAdsConnected ? (
                <div className="space-y-1">
                  <p className="text-sm text-emerald-800 dark:text-emerald-200">
                    Connected{metaAdsStatus?.meta_ad_account_id ? ` · ${metaAdsStatus.meta_ad_account_id}` : ''}
                  </p>
                  <p className={mutedClass}>
                    {metaAdsStatus?.token_expires_at
                      ? `Token expires: ${new Date(metaAdsStatus.token_expires_at).toLocaleString()}`
                      : 'Non-expiring token (Business Manager System User)'}
                  </p>
                  {metaAdsStatus?.last_sync_at ? (
                    <p className={mutedClass}>Last sync: {new Date(metaAdsStatus.last_sync_at).toLocaleString()}</p>
                  ) : null}
                </div>
              ) : (
                <p className={mutedClass}>
                  {metaAdsStatus?.app_configured
                    ? 'Not connected yet.'
                    : 'META_ADS_APP_ID/SECRET are not configured on the server — contact an admin.'}
                </p>
              )}
            </div>

            {metaAdsConnected && metaAdsAdAccounts.length > 1 ? (
              <div className="space-y-2 rounded-xl border-2 border-zinc-200 bg-zinc-50/80 px-4 py-3 dark:border-zinc-700 dark:bg-zinc-900/40">
                <p className="text-xs font-semibold uppercase tracking-wide text-zinc-700 dark:text-zinc-300">
                  Ad account
                </p>
                <p className={mutedClass}>
                  Connect picked one automatically — switch here if it&apos;s the wrong business/portfolio.
                  Campaigns from the account you leave stay synced but stop showing until you switch back.
                </p>
                <select
                  className={`${fieldInputClass} w-full`}
                  value={metaAdsAdAccounts.find((a) => a.current)?.id || ''}
                  disabled={!canManageIntegrations || metaAdsAdAccountBusy}
                  onChange={async (e) => {
                    const adAccountId = e.target.value;
                    setMetaAdsAdAccountBusy(true);
                    setError(null);
                    try {
                      await apiClient.setMetaAdsAdAccount(adAccountId);
                      setMetaAdsAdAccounts((rows) => rows.map((a) => ({ ...a, current: a.id === adAccountId })));
                      setSuccess('Ad account switched — syncing now, numbers will update shortly.');
                      await refreshIntegrationSummaries();
                    } catch (e2) {
                      setError(formatApiError(e2, 'Switch ad account failed'));
                    } finally {
                      setMetaAdsAdAccountBusy(false);
                    }
                  }}
                >
                  {metaAdsAdAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name || a.id}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {metaAdsConnected ? (
              <>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!canManageIntegrations || metaAdsBusy}
                    className="glass-button rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50"
                    onClick={async () => {
                      setMetaAdsBusy(true);
                      setError(null);
                      try {
                        const res = await apiClient.syncMetaAds(false);
                        setSuccess(res.message || 'Meta Ads sync queued');
                        await refreshIntegrationSummaries();
                      } catch (e) {
                        setError(formatApiError(e, 'Sync failed'));
                      } finally {
                        setMetaAdsBusy(false);
                      }
                    }}
                  >
                    {metaAdsBusy ? 'Working…' : 'Sync now'}
                  </button>
                  <button
                    type="button"
                    disabled={!canManageIntegrations || metaAdsBusy}
                    className="rounded-lg border-2 border-red-300 px-4 py-2 text-sm font-semibold text-red-700 disabled:opacity-50 dark:border-red-700 dark:text-red-300"
                    onClick={async () => {
                      if (!window.confirm('Disconnect Meta Ads?')) return;
                      setMetaAdsBusy(true);
                      setError(null);
                      try {
                        await apiClient.disconnectMetaAds();
                        await refreshIntegrationSummaries();
                        setSuccess('Meta Ads disconnected.');
                      } catch (e) {
                        setError(formatApiError(e, 'Disconnect failed'));
                      } finally {
                        setMetaAdsBusy(false);
                      }
                    }}
                  >
                    Disconnect
                  </button>
                </div>

                <div className="space-y-2 rounded-xl border-2 border-zinc-200 bg-zinc-50/80 px-4 py-3 dark:border-zinc-700 dark:bg-zinc-900/40">
                  <p className="text-xs font-semibold uppercase tracking-wide text-zinc-700 dark:text-zinc-300">
                    Auto-populate funnel spend
                  </p>
                  <p className={mutedClass}>
                    Map a funnel to its Meta campaign and its weekly ad spend fills in on its scorecard
                    automatically from synced insights — no more typing it in by hand. A week you edit directly
                    on the scorecard always wins over the auto-synced number.
                  </p>
                  {metaAdsMappingsLoading ? (
                    <p className={mutedClass}>Loading funnels…</p>
                  ) : metaAdsFunnelMappings.length === 0 ? (
                    <p className={mutedClass}>No funnels in this org yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {metaAdsFunnelMappings.map((fm) => {
                        const linkedIds = new Set(fm.linked_campaigns.map((c) => c.meta_campaign_id));
                        const busy = metaAdsMappingBusyId === fm.funnel_id;
                        return (
                          <div
                            key={fm.funnel_id}
                            className="rounded-lg border-2 border-zinc-200 bg-white px-3 py-3 dark:border-zinc-700 dark:bg-zinc-950"
                          >
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                              Funnel
                            </p>
                            <p className="mt-0.5 truncate text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                              {fm.funnel_name}
                            </p>

                            <p className="mt-3 text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                              Campaigns feeding this funnel (pick any number)
                            </p>
                            <div className="mt-1 max-h-36 space-y-1 overflow-y-auto">
                              {metaAdsCampaignOptions.length === 0 ? (
                                <p className={mutedClass}>No synced campaigns yet.</p>
                              ) : (
                                metaAdsCampaignOptions.map((c) => {
                                  const checked = linkedIds.has(c.id);
                                  const linkedElsewhere = !checked && c.funnel_id != null && c.funnel_id !== fm.funnel_id;
                                  return (
                                    <label
                                      key={c.id}
                                      className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        disabled={!canManageIntegrations || busy}
                                        onChange={async (e) => {
                                          const nowChecked = e.target.checked;
                                          setMetaAdsMappingBusyId(fm.funnel_id);
                                          setError(null);
                                          try {
                                            const res = await apiClient.setCampaignFunnelLink(c.id, {
                                              funnel_id: nowChecked ? fm.funnel_id : null,
                                            });
                                            setMetaAdsCampaignOptions((rows) =>
                                              rows.map((r) => (r.id === c.id ? { ...r, funnel_id: res.funnel_id } : r))
                                            );
                                            setMetaAdsFunnelMappings((rows) =>
                                              rows.map((r) => {
                                                if (nowChecked && r.funnel_id === fm.funnel_id) {
                                                  return {
                                                    ...r,
                                                    // id isn't available from this list (MetaAdsCampaignOption
                                                    // only carries the Meta string id); never read for rendering
                                                    // in this checkbox UI, only by the Funnels-tab campaign
                                                    // toggle, which always refetches fresh from the server.
                                                    linked_campaigns: [
                                                      ...r.linked_campaigns,
                                                      { id: c.id, meta_campaign_id: c.id, name: c.name },
                                                    ],
                                                  };
                                                }
                                                return {
                                                  ...r,
                                                  linked_campaigns: r.linked_campaigns.filter(
                                                    (lc) => lc.meta_campaign_id !== c.id
                                                  ),
                                                };
                                              })
                                            );
                                            setSuccess(
                                              nowChecked
                                                ? `${c.name || c.id} linked to ${fm.funnel_name} — ${res.weeks_synced} week(s) of spend synced.`
                                                : `${c.name || c.id} unlinked from ${fm.funnel_name}.`
                                            );
                                          } catch (e2) {
                                            setError(formatApiError(e2, 'Link failed'));
                                          } finally {
                                            setMetaAdsMappingBusyId(null);
                                          }
                                        }}
                                      />
                                      <span className="truncate">
                                        {c.name || c.id}
                                        {linkedElsewhere ? (
                                          <span className="text-zinc-400"> (linked to another funnel)</span>
                                        ) : null}
                                      </span>
                                    </label>
                                  );
                                })
                              )}
                            </div>

                            <p
                              className={`mt-2 text-xs font-medium ${
                                linkedIds.size
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-zinc-500 dark:text-zinc-400'
                              }`}
                            >
                              {busy
                                ? 'Saving…'
                                : linkedIds.size
                                  ? `✓ Spend auto-syncs from ${linkedIds.size} campaign${linkedIds.size === 1 ? '' : 's'}`
                                  : 'Spend is entered manually on this funnel’s scorecard'}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-3 rounded-xl border-2 border-zinc-200 bg-zinc-50/80 px-4 py-3 dark:border-zinc-700 dark:bg-zinc-900/40">
                  <p className="text-xs font-semibold uppercase tracking-wide text-zinc-700 dark:text-zinc-300">
                    Create &amp; manage ads (admin)
                  </p>
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={metaAdsCampaignName}
                      onChange={(e) => setMetaAdsCampaignName(e.target.value)}
                      placeholder="Campaign name"
                      disabled={!canManageIntegrations || metaAdsManageBusy}
                      className={`${fieldInputClass} w-full`}
                    />
                    <select
                      value={metaAdsCampaignObjective}
                      onChange={(e) => setMetaAdsCampaignObjective(e.target.value)}
                      disabled={!canManageIntegrations || metaAdsManageBusy}
                      className={`${fieldInputClass} w-full`}
                    >
                      <option value="OUTCOME_TRAFFIC">Traffic</option>
                      <option value="OUTCOME_LEADS">Leads</option>
                      <option value="OUTCOME_ENGAGEMENT">Engagement</option>
                      <option value="OUTCOME_AWARENESS">Awareness</option>
                      <option value="OUTCOME_SALES">Sales</option>
                    </select>
                    <button
                      type="button"
                      disabled={!canManageIntegrations || metaAdsManageBusy || !metaAdsCampaignName.trim()}
                      className="glass-button rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50"
                      onClick={async () => {
                        setMetaAdsManageBusy(true);
                        setError(null);
                        try {
                          const res = await apiClient.createMetaAdsCampaign({
                            name: metaAdsCampaignName.trim(),
                            objective: metaAdsCampaignObjective,
                          });
                          setSuccess(`Campaign created (PAUSED)${res.id ? ` — ${res.id}` : ''}.`);
                          setMetaAdsCampaignName('');
                          const mappings = await apiClient.getMetaAdsFunnelMappings();
                          setMetaAdsCampaignOptions(mappings.campaigns);
                        } catch (e) {
                          setError(formatApiError(e, 'Create campaign failed'));
                        } finally {
                          setMetaAdsManageBusy(false);
                        }
                      }}
                    >
                      {metaAdsManageBusy ? 'Working…' : 'Create campaign (PAUSED)'}
                    </button>
                  </div>

                  <div className="space-y-2 border-t-2 border-zinc-200 pt-3 dark:border-zinc-700">
                    <select
                      value={metaAdsManageCampaignId}
                      onChange={(e) => setMetaAdsManageCampaignId(e.target.value)}
                      disabled={!canManageIntegrations || metaAdsManageBusy}
                      className={`${fieldInputClass} w-full`}
                    >
                      <option value="">— Select a campaign to manage —</option>
                      {metaAdsCampaignOptions.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <div className="flex flex-wrap gap-2">
                      {(['ACTIVE', 'PAUSED'] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          disabled={!canManageIntegrations || metaAdsManageBusy || !metaAdsManageCampaignId}
                          className="rounded-lg border-2 border-zinc-300 px-3 py-1.5 text-xs font-semibold disabled:opacity-50 dark:border-zinc-600"
                          onClick={async () => {
                            setMetaAdsManageBusy(true);
                            setError(null);
                            try {
                              await apiClient.setMetaAdsEntityStatus(metaAdsManageCampaignId, s);
                              setSuccess(`Campaign set to ${s}.`);
                            } catch (e) {
                              setError(formatApiError(e, 'Status update failed'));
                            } finally {
                              setMetaAdsManageBusy(false);
                            }
                          }}
                        >
                          {s === 'ACTIVE' ? 'Activate' : 'Pause'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2 border-t-2 border-zinc-200 pt-3 dark:border-zinc-700">
                    <p className="text-xs font-semibold uppercase tracking-wide text-zinc-700 dark:text-zinc-300">
                      Facebook Page engagement
                    </p>
                    <div className="flex gap-2">
                      <select
                        value={metaAdsSelectedPageId}
                        onChange={async (e) => {
                          const pageId = e.target.value;
                          setMetaAdsSelectedPageId(pageId);
                          setMetaAdsPageEngagement(null);
                          if (!pageId) return;
                          setMetaAdsPagesBusy(true);
                          setError(null);
                          try {
                            const data = await apiClient.getMetaAdsPageEngagement(pageId);
                            setMetaAdsPageEngagement(data);
                          } catch (err) {
                            setError(formatApiError(err, 'Failed to load Page engagement'));
                          } finally {
                            setMetaAdsPagesBusy(false);
                          }
                        }}
                        disabled={!canManageIntegrations || metaAdsPagesBusy}
                        className={`${fieldInputClass} w-full`}
                      >
                        <option value="">— Select a Page —</option>
                        {metaAdsPages.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!canManageIntegrations || metaAdsPagesBusy}
                        className="rounded-lg border-2 border-zinc-300 px-3 py-1.5 text-xs font-semibold disabled:opacity-50 dark:border-zinc-600"
                        onClick={async () => {
                          setMetaAdsPagesBusy(true);
                          setError(null);
                          try {
                            const res = await apiClient.getMetaAdsPages();
                            setMetaAdsPages(res.pages);
                          } catch (err) {
                            setError(formatApiError(err, 'Failed to load Pages'));
                          } finally {
                            setMetaAdsPagesBusy(false);
                          }
                        }}
                      >
                        {metaAdsPagesBusy ? 'Loading…' : 'Load Pages'}
                      </button>
                    </div>
                    {metaAdsPageEngagement && (
                      <p className="text-xs text-zinc-600 dark:text-zinc-400">
                        <strong>{metaAdsPageEngagement.name}</strong>
                        {': '}
                        {metaAdsPageEngagement.engagement?.social_sentence ||
                          `${metaAdsPageEngagement.engagement?.count ?? 0} engagements`}
                        {typeof metaAdsPageEngagement.fan_count === 'number'
                          ? ` · ${metaAdsPageEngagement.fan_count} followers`
                          : ''}
                      </p>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={!canManageIntegrations || metaAdsBusy || !metaAdsStatus?.app_configured}
                  className="glass-button rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50"
                  onClick={async () => {
                    setMetaAdsBusy(true);
                    setError(null);
                    try {
                      const { redirect_url } = await apiClient.connectMetaAds();
                      window.location.href = redirect_url;
                    } catch (e) {
                      setError(formatApiError(e, 'Connect failed'));
                      setMetaAdsBusy(false);
                    }
                  }}
                >
                  {metaAdsBusy ? 'Redirecting…' : 'Connect Meta Ads'}
                </button>
                {!canManageIntegrations ? (
                  <p className="text-[11px] font-medium text-amber-800 dark:text-amber-200">
                    Only admins and owners can connect Meta Ads.
                  </p>
                ) : null}
              </div>
            )}
          </div>
        </SquareModalShell>
      )}
    </div>
  );
}
