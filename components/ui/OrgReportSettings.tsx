'use client';

import { useEffect, useState } from 'react';
import { apiClient, type OrgReportLatest, type OrgReportSettings as Settings } from '@/lib/api';
import ToggleSwitch from '@/components/ui/ToggleSwitch';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const HOURS = Array.from({ length: 24 }, (_, h) => ({
  value: h,
  label: new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' }),
}));

const STATUS_TEXT: Record<string, string> = {
  sent: 'Sent',
  generated: 'Waiting to send',
  skipped: 'Not sent',
  failed: 'Could not be sent',
};

function fmtDay(iso?: string | null): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/**
 * Weekly AI report: action items, core KPIs, leads to follow up with contact details,
 * a content plan, ads actions and (consulting orgs) roadmap focus. Sent to the same
 * recipients as lead emails. Each change saves on its own.
 */
export default function OrgReportSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [latest, setLatest] = useState<OrgReportLatest | null | undefined>(undefined);
  const [showLatest, setShowLatest] = useState(false);

  useEffect(() => {
    apiClient
      .getOrgReportSettings()
      .then(setSettings)
      .catch(() => setMessage({ ok: false, text: 'Could not load weekly report settings' }));
  }, []);

  const save = async (patch: Partial<Pick<Settings, 'enabled' | 'weekday' | 'send_hour'>>) => {
    if (!settings) return;
    const previous = settings;
    setSettings({ ...settings, ...patch });
    setMessage(null);
    try {
      setSettings(await apiClient.updateOrgReportSettings(patch));
    } catch (err: any) {
      setSettings(previous);
      setMessage({ ok: false, text: err?.response?.data?.detail || 'Only admins can change this' });
    }
  };

  const sendTest = async () => {
    setTesting(true);
    setMessage(null);
    try {
      const r = await apiClient.sendOrgReportTest();
      setMessage({ ok: r.success, text: r.message });
    } catch (err: any) {
      const status = err?.response?.status;
      const text =
        status === 429
          ? 'Too many test reports. Try again in 15 minutes.'
          : status === 403
            ? 'Only admins can send a test report'
            : err?.response?.data?.detail || 'Failed to send test report';
      setMessage({ ok: false, text });
    } finally {
      setTesting(false);
    }
  };

  const toggleLatest = async () => {
    if (showLatest) {
      setShowLatest(false);
      return;
    }
    setShowLatest(true);
    if (latest !== undefined) return;
    try {
      setLatest(await apiClient.getLatestOrgReport());
    } catch (err: any) {
      setLatest(null);
      setMessage({
        ok: false,
        text: err?.response?.status === 403 ? 'Only admins can view reports' : 'Could not load the latest report',
      });
    }
  };

  if (!settings) {
    return message ? <p className="text-sm text-red-600 dark:text-red-400">{message.text}</p> : null;
  }

  const lastLine = settings.last_status
    ? `Last report (${fmtDay(settings.last_period_start)} to ${fmtDay(settings.last_period_end)}): ${
        STATUS_TEXT[settings.last_status] || settings.last_status
      }.`
    : 'No report sent yet.';

  return (
    <div className="space-y-4 border-t border-gray-200 pt-6 dark:border-gray-700">
      <div>
        <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">Weekly report</h3>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          One email a week with this week&apos;s action items, your core KPIs, leads to follow up with their contact
          details, a content plan and ads actions. Consulting clients also get their roadmap focus with the SOPs to
          use. Each section says what data it is based on. Sent to the recipients above.
        </p>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{lastLine}</p>
      </div>

      {message && (
        <p
          role="status"
          className={`text-sm ${message.ok ? 'text-green-700 dark:text-green-300' : 'text-red-700 dark:text-red-300'}`}
        >
          {message.text}
        </p>
      )}

      <div className="flex items-center justify-between py-2">
        <div>
          <p className="text-sm font-medium text-gray-900 dark:text-gray-100">Weekly report email</p>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">Covers the 7 days before the send day</p>
        </div>
        <ToggleSwitch
          checked={settings.enabled}
          onChange={(checked) => save({ enabled: checked })}
          label="Weekly report email"
          tone="emerald"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 py-2">
        <span className="text-sm font-medium text-gray-900 dark:text-gray-100">Send on ({settings.timezone})</span>
        <div className="flex gap-2">
          <select
            aria-label="Weekly report day"
            value={settings.weekday}
            disabled={!settings.enabled}
            onChange={(e) => save({ weekday: Number(e.target.value) })}
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
          >
            {WEEKDAYS.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </select>
          <select
            aria-label="Weekly report time"
            value={settings.send_hour}
            disabled={!settings.enabled}
            onChange={(e) => save({ send_hour: Number(e.target.value) })}
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
          >
            {HOURS.map((h) => (
              <option key={h.value} value={h.value}>
                {h.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={sendTest}
          disabled={testing}
          className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700/50"
        >
          {testing ? 'Building report…' : 'Send test report'}
        </button>
        <button
          type="button"
          onClick={toggleLatest}
          aria-expanded={showLatest}
          className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700/50"
        >
          {showLatest ? 'Hide latest report' : 'View latest report'}
        </button>
      </div>
      {testing && <p className="text-xs text-gray-500 dark:text-gray-400">This can take up to a minute.</p>}

      {showLatest && latest === undefined && <p className="text-sm text-gray-500 dark:text-gray-400">Loading…</p>}
      {showLatest && latest === null && (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          No weekly report yet. The first one goes out on the next {WEEKDAYS[settings.weekday]}.
        </p>
      )}
      {showLatest && latest && (
        <div className="space-y-2">
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {fmtDay(latest.period_start)} to {fmtDay(latest.period_end)} · {STATUS_TEXT[latest.status] || latest.status}
            {latest.ai_used ? '' : ' · data only, no AI recommendations'}
          </p>
          {latest.html ? (
            <iframe
              title="Latest weekly report"
              sandbox="allow-popups allow-popups-to-escape-sandbox"
              srcDoc={`<base target="_blank">${latest.html}`}
              className="h-[640px] w-full rounded-md border border-gray-200 bg-white dark:border-gray-700"
            />
          ) : (
            <p className="text-sm text-gray-500 dark:text-gray-400">This report had no data to show.</p>
          )}
        </div>
      )}
    </div>
  );
}
