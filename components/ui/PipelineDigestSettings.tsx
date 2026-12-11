'use client';

import { useEffect, useState } from 'react';
import { apiClient, type PipelineDigestSettings as Settings } from '@/lib/api';
import ToggleSwitch from '@/components/ui/ToggleSwitch';

const HOURS = Array.from({ length: 24 }, (_, h) => ({
  value: h,
  label: new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' }),
}));

/**
 * Daily email of pipeline follow-ups (leads gone cold, no-shows to rebook,
 * clients entering offboarding). Sent to the same recipients as funnel-lead
 * digests. Each change saves on its own.
 */
export default function PipelineDigestSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    apiClient
      .getPipelineDigestSettings()
      .then(setSettings)
      .catch(() => setMessage({ ok: false, text: 'Could not load pipeline digest settings' }));
  }, []);

  const save = async (patch: Partial<Settings>) => {
    if (!settings) return;
    const previous = settings;
    setSettings({ ...settings, ...patch });
    setMessage(null);
    try {
      setSettings(await apiClient.updatePipelineDigestSettings(patch));
    } catch (err: any) {
      setSettings(previous);
      setMessage({ ok: false, text: err?.response?.data?.detail || 'Only admins can change this' });
    }
  };

  const sendTest = async () => {
    setTesting(true);
    setMessage(null);
    try {
      const r = await apiClient.sendPipelineDigestTest();
      setMessage({ ok: r.success, text: r.message });
    } catch (err: any) {
      setMessage({ ok: false, text: err?.response?.data?.detail || 'Failed to send test digest' });
    } finally {
      setTesting(false);
    }
  };

  if (!settings) {
    return message ? <p className="text-sm text-red-600 dark:text-red-400">{message.text}</p> : null;
  }

  return (
    <div className="space-y-4 border-t border-gray-200 pt-6 dark:border-gray-700">
      <div>
        <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">Pipeline follow-ups</h3>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          One email a day listing leads that went cold, no-shows to rebook and clients entering offboarding, with
          their contact details. Skipped on the weekly report&apos;s day, since that report lists them. The same
          items appear under the bell in the app. Sent to the recipients above.
        </p>
      </div>

      {message && (
        <p className={`text-sm ${message.ok ? 'text-green-700 dark:text-green-300' : 'text-red-700 dark:text-red-300'}`}>
          {message.text}
        </p>
      )}

      <div className="flex items-center justify-between py-2">
        <div>
          <p className="text-sm font-medium text-gray-900 dark:text-gray-100">Daily follow-up digest</p>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">Email the day&apos;s follow-ups once a day</p>
        </div>
        <ToggleSwitch
          checked={settings.enabled}
          onChange={(checked) => save({ enabled: checked })}
          label="Daily follow-up digest"
          tone="emerald"
        />
      </div>

      <div className="flex items-center justify-between py-2">
        <div>
          <p className="text-sm font-medium text-gray-900 dark:text-gray-100">High-priority leads only</p>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
            Leave out leads scored under 70 that aren&apos;t pinned. Offboarding clients are always included.
          </p>
        </div>
        <ToggleSwitch
          checked={settings.high_priority_only}
          onChange={(checked) => save({ high_priority_only: checked })}
          label="High-priority leads only"
          disabled={!settings.enabled}
          tone="emerald"
        />
      </div>

      <div className="flex items-center justify-between gap-4 py-2">
        <label htmlFor="pipeline-digest-hour" className="text-sm font-medium text-gray-900 dark:text-gray-100">
          Send at (org timezone)
        </label>
        <select
          id="pipeline-digest-hour"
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

      <button
        type="button"
        onClick={sendTest}
        disabled={testing || !settings.enabled}
        className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700/50"
      >
        {testing ? 'Sending…' : 'Send test follow-up digest'}
      </button>
    </div>
  );
}
