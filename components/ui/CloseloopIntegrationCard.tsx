'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { apiClient } from '@/lib/api';
import type { CloseloopStatus } from '@/types/integration';

interface CloseloopIntegrationCardProps {
  canManage: boolean;
  /** When true, omit outer glass card (e.g. inside Integrations square modal). */
  embedded?: boolean;
  onConnectionChange?: () => void;
}

/**
 * Closeloop (AI DM setter) connection: paste the client's Closeloop dashboard URL.
 * While connected, Closeloop's daily numbers replace setter EOD logs for DM activity
 * and feed the KPI snapshot and the Funnels organic view.
 */
export default function CloseloopIntegrationCard({
  canManage,
  embedded = false,
  onConnectionChange,
}: CloseloopIntegrationCardProps) {
  const [status, setStatus] = useState<CloseloopStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [dashboardUrl, setDashboardUrl] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const onConnectionChangeRef = useRef(onConnectionChange);
  onConnectionChangeRef.current = onConnectionChange;

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      setStatus(await apiClient.getCloseloopStatus());
    } catch {
      setStatus(null);
    } finally {
      setLoading(false);
      onConnectionChangeRef.current?.();
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleConnect = async () => {
    if (!dashboardUrl.trim()) return;
    setConnecting(true);
    setConnectError(null);
    setNotice(null);
    try {
      const connected = await apiClient.connectCloseloop(dashboardUrl.trim());
      setDashboardUrl('');
      const leads =
        typeof connected.lifetime_leads === 'number'
          ? ` Found ${connected.lifetime_leads.toLocaleString()} leads on the dashboard.`
          : '';
      setNotice((connected.message || 'Connected.') + leads);
      await loadStatus();
    } catch (error: unknown) {
      const err = error as { response?: { data?: { detail?: string } }; message?: string };
      setConnectError(err?.response?.data?.detail || err?.message || 'Failed to connect Closeloop.');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    if (
      !confirm(
        'Disconnect Closeloop? Days already imported keep their Closeloop numbers; from now on setters log inbound DM activity in their EODs again.'
      )
    )
      return;
    setDisconnecting(true);
    try {
      await apiClient.disconnectCloseloop();
      setNotice(null);
      await loadStatus();
    } catch {
      alert('Failed to disconnect Closeloop.');
    } finally {
      setDisconnecting(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const result = await apiClient.syncCloseloop();
      setNotice(result.message || (result.started ? 'Sync started.' : 'Sync not started.'));
    } catch (error: unknown) {
      const err = error as { response?: { data?: { detail?: string } } };
      setNotice(err?.response?.data?.detail || 'Failed to start sync.');
    } finally {
      setSyncing(false);
    }
  };

  const shell = embedded ? 'flex flex-col min-h-0 h-full space-y-4 text-left' : 'glass-card p-6 space-y-4';

  if (loading) {
    return (
      <div className={embedded ? 'py-2' : 'glass-card p-6'}>
        <p className="text-sm text-gray-600 dark:text-gray-400">Loading Closeloop status…</p>
      </div>
    );
  }

  return (
    <div className={shell}>
      <div>
        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Closeloop</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          Pull your Closeloop AI setter&apos;s numbers into Sweep every 6 hours. While connected, Closeloop replaces
          setter EOD logs for inbound DM activity: leads, conversations, invites and DM bookings fill your KPIs and
          the organic funnel automatically. Outbound outreach, follow-ups and outbound bookings stay manual.
        </p>
      </div>

      {status?.connected ? (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <span
              className={`h-2.5 w-2.5 rounded-full flex-shrink-0 ${status.stale ? 'bg-amber-400' : 'bg-green-400'}`}
              aria-hidden
            />
            <div>
              <p className="text-sm font-medium text-gray-900 dark:text-gray-100">Connected</p>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {status.host}
                {status.last_sync_at
                  ? ` · last synced ${new Date(status.last_sync_at).toLocaleString()}`
                  : ' · importing history…'}
              </p>
            </div>
          </div>

          {status.stale ? (
            <p
              className="rounded-md bg-amber-50 dark:bg-amber-900/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-200"
              role="alert"
            >
              Closeloop hasn&apos;t synced in over 12 hours. Check that the dashboard is still online, then sync now.
            </p>
          ) : null}

          <div className="rounded-md border border-white/10 p-3 text-xs text-gray-600 dark:text-gray-300 space-y-1">
            <p className="font-medium text-gray-800 dark:text-gray-200">What Closeloop fills in</p>
            <p>Leads → Respondents (Total Leads, Convo→Book, organic opt-ins)</p>
            <p>Conversations → Conversations nurtured · Invited → Calls pitched · Booked → Inbound bookings</p>
            <p className="text-gray-500 dark:text-gray-400">
              Outbound outreach, follow-ups and outbound bookings are still logged by setters. Calendar calls, closes
              and cash still come from your calendar and payment integrations.
            </p>
          </div>

          {notice ? <p className="text-xs text-gray-500 dark:text-gray-400">{notice}</p> : null}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleSyncNow()}
              disabled={syncing}
              className="inline-flex items-center px-4 py-2 text-sm font-medium rounded-md glass-button-secondary hover:bg-white/20 disabled:opacity-50"
            >
              {syncing ? 'Starting sync…' : 'Sync now'}
            </button>
            {canManage ? (
              <button
                type="button"
                onClick={() => void handleDisconnect()}
                disabled={disconnecting}
                className="inline-flex items-center px-4 py-2 text-sm font-medium rounded-md text-red-600 dark:text-red-400 hover:bg-red-500/10 disabled:opacity-50"
              >
                {disconnecting ? 'Disconnecting…' : 'Disconnect'}
              </button>
            ) : null}
          </div>
        </div>
      ) : canManage ? (
        <div className="space-y-3">
          <label className="block text-sm">
            <span className="text-gray-700 dark:text-gray-300">Closeloop dashboard URL</span>
            <input
              type="url"
              value={dashboardUrl}
              onChange={(e) => setDashboardUrl(e.target.value)}
              placeholder="https://yourname.closeloopdm.com"
              className="glass-input mt-1 w-full rounded-md px-3 py-2 text-sm"
              autoComplete="off"
            />
          </label>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Connecting imports up to a year of Closeloop history and overwrites the inbound DM fields on days
            Closeloop has data. Setters keep logging outbound work in their EODs.
          </p>
          {connectError ? <p className="text-sm text-red-600 dark:text-red-400">{connectError}</p> : null}
          {notice ? <p className="text-xs text-gray-500 dark:text-gray-400">{notice}</p> : null}
          <button
            type="button"
            onClick={() => void handleConnect()}
            disabled={connecting || !dashboardUrl.trim()}
            className="glass-button neon-glow px-4 py-2 text-sm font-medium rounded-md disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {connecting ? 'Connecting…' : 'Connect Closeloop'}
          </button>
        </div>
      ) : (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Ask an organization admin or owner to connect Closeloop.
        </p>
      )}
    </div>
  );
}
