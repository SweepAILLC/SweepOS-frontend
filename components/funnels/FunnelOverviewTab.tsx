import { useState } from 'react';
import { FunnelWithSteps } from '@/types/funnel';
import GhlFunnelSettings from '@/components/funnels/GhlFunnelSettings';
import FunnelVideoTrackingCard from '@/components/funnels/FunnelVideoTrackingCard';
import { apiClient } from '@/lib/api';

interface FunnelOverviewTabProps {
  funnel: FunnelWithSteps;
  onReload: () => void;
  /** Called with the new name after a successful rename, so lists outside this tab can update. */
  onRenamed?: (name: string) => void;
}

/** FastAPI error detail as one readable line (422s carry a list of {msg}). */
function errorDetail(err: any, fallback: string): string {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg).replace(/^Value error, /, '');
  return fallback;
}

const ENV_OPTIONS = ['production', 'staging', 'development'];

export default function FunnelOverviewTab({ funnel, onReload, onRenamed }: FunnelOverviewTabProps) {
  const [copied, setCopied] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(funnel.name);
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  const startEditingName = () => {
    setNameInput(funnel.name);
    setNameError(null);
    setEditingName(true);
  };

  const saveName = async () => {
    const name = nameInput.trim();
    if (!name) {
      setNameError("Name can't be empty");
      return;
    }
    if (name === funnel.name) {
      setEditingName(false);
      return;
    }
    setSavingName(true);
    setNameError(null);
    try {
      await apiClient.updateFunnel(funnel.id, { name });
      setEditingName(false);
      onRenamed?.(name);
      onReload();
    } catch (err: any) {
      setNameError(errorDetail(err, 'Failed to rename funnel'));
    } finally {
      setSavingName(false);
    }
  };
  const [editingSettings, setEditingSettings] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [domainInput, setDomainInput] = useState(funnel.domain || '');
  const [envInput, setEnvInput] = useState((funnel.env || '').trim().toLowerCase());
  const [hostsInput, setHostsInput] = useState((funnel.test_hosts ?? []).join('\n'));

  const copyFunnelId = () => {
    navigator.clipboard.writeText(funnel.id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const startEditingSettings = () => {
    setDomainInput(funnel.domain || '');
    setEnvInput((funnel.env || '').trim().toLowerCase());
    setHostsInput((funnel.test_hosts ?? []).join('\n'));
    setSettingsError(null);
    setEditingSettings(true);
  };

  const cancelEditingSettings = () => {
    setEditingSettings(false);
    setSettingsError(null);
  };

  const saveSettings = async () => {
    setSavingSettings(true);
    setSettingsError(null);
    try {
      await apiClient.updateFunnel(funnel.id, {
        domain: domainInput.trim() || null,
        env: envInput || null,
        test_hosts: hostsInput.split(/[\s,]+/).filter(Boolean),
      });
      setEditingSettings(false);
      onReload();
    } catch (err: any) {
      setSettingsError(errorDetail(err, 'Failed to update funnel settings'));
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-6">
      <GhlFunnelSettings funnel={funnel} onReload={onReload} />

      {/* Name — renaming is safe any time: events, leads and snapshots key on the funnel id. */}
      <div className="glass-card p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Name</h3>
          {!editingName && (
            <button onClick={startEditingName} className="glass-button px-3 py-1.5 rounded text-sm">
              Rename
            </button>
          )}
        </div>
        {editingName ? (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void saveName();
            }}
          >
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setEditingName(false);
                }
              }}
              maxLength={200}
              autoFocus
              aria-label="Funnel name"
              className="w-full px-3 py-2 border border-gray-300 dark:border-white/15 bg-white dark:bg-white/5 rounded-md text-gray-900 dark:text-gray-100"
            />
            {nameError && <p className="text-sm text-red-600 dark:text-red-400">{nameError}</p>}
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={savingName || !nameInput.trim()}
                className="glass-button neon-glow px-4 py-2 rounded text-sm disabled:opacity-50"
              >
                {savingName ? 'Saving…' : 'Save'}
              </button>
              <button
                type="button"
                onClick={() => setEditingName(false)}
                disabled={savingName}
                className="glass-button px-4 py-2 rounded text-sm"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <p className="text-sm text-gray-900 dark:text-gray-100">{funnel.name}</p>
        )}
      </div>

      {/* Funnel ID Copy Widget */}
      <div className="glass-card p-6">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">Funnel ID</h3>
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">
          Copy this ID to use in your funnel tracking code:
        </p>
        <div className="flex items-center space-x-2">
          <code className="flex-1 bg-white/10 px-4 py-2 rounded text-sm font-mono">
            {funnel.id}
          </code>
          <button
            onClick={copyFunnelId}
            className="glass-button neon-glow px-4 py-2 rounded"
          >
            {copied ? 'Copied!' : 'Copy'}
          </button>
        </div>
      </div>

      {/* Domain + Stage settings — editable any time, including after the funnel is live.
          Stage and test hosts decide whether NEW events count; events already recorded keep their marker. */}
      <div className="glass-card p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Domain, Stage & Test Traffic</h3>
          {!editingSettings && (
            <button
              onClick={startEditingSettings}
              className="glass-button px-3 py-1.5 rounded text-sm"
            >
              Edit
            </button>
          )}
        </div>

        {editingSettings ? (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Domain
              </label>
              <input
                type="text"
                value={domainInput}
                onChange={(e) => setDomainInput(e.target.value)}
                placeholder="e.g., example.com"
                className="w-full px-3 py-2 border border-gray-300 dark:border-white/15 bg-white dark:bg-white/5 rounded-md text-gray-900 dark:text-gray-100"
              />
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                Used to auto-match new incoming events to this funnel. Switching domains (e.g. to run tests
                on a staging URL) won&apos;t affect leads or events already recorded.
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Stage
              </label>
              <select
                value={envInput}
                onChange={(e) => setEnvInput(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 dark:border-white/15 bg-white dark:bg-white/5 rounded-md text-gray-900 dark:text-gray-100"
              >
                <option value="">Not set</option>
                {ENV_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt.charAt(0).toUpperCase() + opt.slice(1)}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                In Staging or Development, page views, step events and form submissions are saved as tests
                and don&apos;t count. A submission still creates a client, tagged Test in the pipeline grid. Switching to Production
                starts counting new ones; earlier tests stay hidden.
              </p>
            </div>
            <div>
              <label htmlFor={`test-hosts-${funnel.id}`} className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Test hosts (optional)
              </label>
              <textarea
                id={`test-hosts-${funnel.id}`}
                value={hostsInput}
                onChange={(e) => setHostsInput(e.target.value)}
                rows={2}
                placeholder={'preview.example.com\n*.vercel.app'}
                className="w-full px-3 py-2 border border-gray-300 dark:border-white/15 bg-white dark:bg-white/5 rounded-md text-gray-900 dark:text-gray-100"
              />
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                One per line. New events from these pages never count. localhost is always test traffic.
              </p>
            </div>
            {settingsError && (
              <p className="text-sm text-red-500">{settingsError}</p>
            )}
            <div className="flex space-x-2">
              <button
                onClick={saveSettings}
                disabled={savingSettings}
                className="glass-button neon-glow px-4 py-2 rounded disabled:opacity-50"
              >
                {savingSettings ? 'Saving...' : 'Save'}
              </button>
              <button
                onClick={cancelEditingSettings}
                disabled={savingSettings}
                className="px-4 py-2 rounded border border-gray-300 dark:border-white/15 text-gray-700 dark:text-gray-200 disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="glass-panel rounded-lg p-4">
              <p className="text-sm text-gray-600 dark:text-gray-400 digitized-text">Domain</p>
              <p className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                {funnel.domain || 'Not set'}
              </p>
            </div>
            <div className="glass-panel rounded-lg p-4">
              <p className="text-sm text-gray-600 dark:text-gray-400 digitized-text">Stage</p>
              <p className="text-lg font-semibold text-gray-900 dark:text-gray-100 capitalize">
                {funnel.env || 'Not set'}
              </p>
            </div>
            <div className="glass-panel rounded-lg p-4 min-w-0">
              <p className="text-sm text-gray-600 dark:text-gray-400 digitized-text">Test hosts</p>
              <p className="text-lg font-semibold text-gray-900 dark:text-gray-100 break-words">
                {funnel.test_hosts?.length ? funnel.test_hosts.join(', ') : 'localhost only'}
              </p>
            </div>
          </div>
        )}
      </div>

      <FunnelVideoTrackingCard funnel={funnel} />

      {/* Quick Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="glass-panel rounded-lg p-4">
          <p className="text-sm text-gray-600 dark:text-gray-400 digitized-text">Steps</p>
          <p className="text-2xl font-bold text-gray-900 dark:text-gray-100">
            {funnel.steps?.length || 0}
          </p>
        </div>
        <div className="glass-panel rounded-lg p-4">
          <p className="text-sm text-gray-600 dark:text-gray-400 digitized-text">Created</p>
          <p className="text-lg font-semibold text-gray-900 dark:text-gray-100">
            {new Date(funnel.created_at).toLocaleDateString()}
          </p>
        </div>
      </div>

    </div>
  );
}

