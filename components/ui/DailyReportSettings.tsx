'use client';

import { useEffect, useState } from 'react';
import { apiClient, type AdsReportLatest, type AdsReportSettings as Settings } from '@/lib/api';
import type { DiscordChannel } from '@/types/integration';
import { ORG_TIMEZONE_SAVED } from '@/components/ui/OrgTimezoneCard';
import ToggleSwitch from '@/components/ui/ToggleSwitch';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const EVENT_TYPE = 'ads_daily_report';
const HOURS = Array.from({ length: 24 }, (_, h) => ({
  value: h,
  label: new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' }),
}));

const FIELD =
  'rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100';
const BUTTON =
  'rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700/50';

type Patch = Parameters<typeof apiClient.updateAdsReportSettings>[0];
/** What the Discord row can offer: a channel picker, or why there is none. */
type Discord =
  | 'loading'
  | 'not_connected'
  | 'error'
  | { channels: DiscordChannel[]; current: string; name?: string | null; listFailed: boolean };

function errorText(err: any, forbidden: string, fallback: string): string {
  const detail = err?.response?.data?.detail;
  if (err?.response?.status === 403) return forbidden;
  return typeof detail === 'string' ? detail : fallback;
}

function fmtDay(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function lastLine(s: Settings): string {
  if (!s.last_report_date || !s.last_status) return 'No report sent yet.';
  const day = fmtDay(s.last_report_date);
  const reason = s.last_error?.replace(/\.$/, '');
  if (s.last_status === 'skipped') return `${day}: not sent${reason ? `, ${reason}` : ''}.`;
  // Once the report itself has failed, nothing is retried: a channel still pending never went out.
  const gaveUp = s.last_status === 'failed';
  const where = [
    ['Email', s.last_email_status],
    ['Discord', s.last_discord_status],
  ]
    .filter(([, status]) => status && status !== 'skipped')
    .map(([name, status]) => `${name} ${status === 'sent' ? 'sent' : status === 'failed' || gaveUp ? 'failed' : 'waiting to retry'}`);
  // A sent report can still carry a reason: some recipients missed, or one channel refused.
  const line = `Last report, ${day}: ${where.join(', ') || 'not sent'}${reason ? ` (${reason})` : ''}.`;
  if (!gaveUp) return line;
  return `${line} It will not be retried${s.enabled ? '; the next one goes out at the usual time' : ''}.`;
}

/**
 * The one daily report, by email and to a Discord channel. On until the org turns it off.
 * Each change saves on its own; the Discord channel is the same mapping that Channel
 * routing on the Discord integration card edits.
 */
export default function DailyReportSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [discord, setDiscord] = useState<Discord>('loading');
  const [saving, setSaving] = useState(false);
  const [savingChannel, setSavingChannel] = useState(false);
  const [newRecipient, setNewRecipient] = useState('');
  const [testing, setTesting] = useState(false);
  const [latest, setLatest] = useState<AdsReportLatest | null | undefined>(undefined);
  const [showLatest, setShowLatest] = useState(false);

  useEffect(() => {
    apiClient
      .getAdsReportSettings()
      .then(setSettings)
      .catch(() => setMessage({ ok: false, text: 'Could not load daily report settings' }));
  }, []);

  // The timezone is edited in its own card on the same page.
  useEffect(() => {
    const onTimezone = (e: Event) => {
      const timezone = (e as CustomEvent<string>).detail;
      setSettings((s) => (s ? { ...s, timezone } : s));
    };
    window.addEventListener(ORG_TIMEZONE_SAVED, onTimezone);
    return () => window.removeEventListener(ORG_TIMEZONE_SAVED, onTimezone);
  }, []);

  // The channel list comes from Discord itself, so it is only fetched once the report is on.
  const enabled = !!settings?.enabled;
  useEffect(() => {
    if (!enabled) return;
    let stale = false;
    (async () => {
      try {
        const status = await apiClient.getDiscordStatus();
        if (!status.connected) {
          if (!stale) setDiscord('not_connected');
          return;
        }
        // Without the list (Discord down, bot removed) the current channel can still be seen and removed.
        const [list, map] = await Promise.all([
          apiClient.listDiscordChannels().catch(() => null),
          apiClient.getDiscordChannelMappings(),
        ]);
        const mine = map.mappings.find((m) => m.event_type === EVENT_TYPE);
        if (!stale) {
          setDiscord({
            channels: list?.channels ?? [],
            current: mine?.channel_id ?? '',
            name: mine?.channel_name,
            listFailed: !list,
          });
        }
      } catch {
        if (!stale) setDiscord('error');
      }
    })();
    return () => {
      stale = true;
    };
  }, [enabled]);

  const save = async (patch: Patch): Promise<boolean> => {
    if (!settings || saving) return false;
    const previous = settings;
    setSettings({ ...settings, ...patch });
    setSaving(true);
    setMessage(null);
    try {
      setSettings(await apiClient.updateAdsReportSettings(patch));
      return true;
    } catch (err: any) {
      setSettings(previous);
      setMessage({ ok: false, text: errorText(err, 'Only admins can change this', 'Could not save. Try again.') });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const addRecipient = async () => {
    const email = newRecipient.trim().toLowerCase();
    if (!settings || !email) return;
    if (settings.recipients.includes(email) || (await save({ recipients: [...settings.recipients, email] }))) {
      setNewRecipient('');
    }
  };

  const pickChannel = async (channelId: string) => {
    if (typeof discord === 'string') return;
    const previous = discord;
    const name = discord.channels.find((c) => c.id === channelId)?.name;
    setDiscord({ ...discord, current: channelId, name });
    setSavingChannel(true);
    setMessage(null);
    try {
      if (channelId) await apiClient.setDiscordChannelMapping(EVENT_TYPE, channelId, name);
      else await apiClient.deleteDiscordChannelMapping(EVENT_TYPE);
    } catch (err: any) {
      setDiscord(previous);
      setMessage({ ok: false, text: errorText(err, 'Only admins can change this', 'Could not save the channel') });
    } finally {
      setSavingChannel(false);
    }
  };

  const sendTest = async () => {
    setTesting(true);
    setMessage(null);
    try {
      const r = await apiClient.sendAdsReportTest();
      setMessage({ ok: r.success, text: r.message });
    } catch (err: any) {
      const text =
        err?.response?.status === 429
          ? 'Too many test reports. Try again in 15 minutes.'
          : errorText(err, 'Only admins can send a test report', 'Failed to send test report');
      setMessage({ ok: false, text });
    } finally {
      setTesting(false);
    }
  };

  const toggleLatest = async () => {
    setShowLatest(!showLatest);
    if (showLatest) return;
    // Keep what was loaded, unless a newer report has gone out since.
    if (latest !== undefined && (latest?.report_date ?? null) === (settings?.last_report_date ?? null)) return;
    setLatest(undefined);
    try {
      setLatest(await apiClient.getLatestAdsReport());
    } catch (err: any) {
      setShowLatest(false);
      setMessage({ ok: false, text: errorText(err, 'Only admins can view reports', 'Could not load the latest report') });
    }
  };

  if (!settings) {
    return message ? <p className="text-sm text-red-600 dark:text-red-400">{message.text}</p> : null;
  }

  return (
    <div className="space-y-4 border-t border-gray-200 pt-6 dark:border-gray-700">
      <div>
        <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">Daily report</h3>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Every day: calls, who to follow up with and month to date KPIs. With ads running it adds ROAS and spend, costs
          compared across campaigns, ad sets and ads, what to scale or turn off, and lead quality. It only suggests; it
          never changes your ads.
        </p>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          {lastLine(settings)}
          {!settings.ads_connected && ' Connect a Meta ad account in Integrations to add the ad sections.'}
        </p>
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
          <p className="text-sm font-medium text-gray-900 dark:text-gray-100">Send the daily report</p>
          {settings.account_name && (
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">Ad account: {settings.account_name}</p>
          )}
        </div>
        <ToggleSwitch
          checked={settings.enabled}
          onChange={(checked) => save({ enabled: checked })}
          disabled={saving}
          label="Send the daily report"
          hideLabel
          tone="emerald"
        />
      </div>

      {settings.enabled && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4 py-2">
            <span className="text-sm font-medium text-gray-900 dark:text-gray-100">Send at ({settings.timezone})</span>
            <select
              aria-label="Daily report time"
              value={settings.send_hour}
              disabled={saving}
              onChange={(e) => save({ send_hour: Number(e.target.value) })}
              className={FIELD}
            >
              {HOURS.map((h) => (
                <option key={h.value} value={h.value}>
                  {h.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-4 py-2">
            <div>
              <p className="text-sm font-medium text-gray-900 dark:text-gray-100">Add the weekly summary on</p>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                Action items, KPIs against the prior 4 weeks, content plan and roadmap focus, in that day&apos;s report.
              </p>
            </div>
            <select
              aria-label="Weekly summary day"
              value={settings.weekday}
              disabled={saving}
              onChange={(e) => save({ weekday: Number(e.target.value) })}
              className={FIELD}
            >
              {WEEKDAYS.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-4 py-2">
            <div>
              <p className="text-sm font-medium text-gray-900 dark:text-gray-100">High-priority follow-ups only</p>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                Only list pipeline leads scored 70 or more, or pinned high. New ad leads with no call are listed too,
                unless pinned low.
              </p>
            </div>
            <ToggleSwitch
              checked={settings.high_priority_only}
              disabled={saving}
              onChange={(checked) => save({ high_priority_only: checked })}
              label="High-priority follow-ups only"
              hideLabel
              tone="emerald"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 py-2">
            <div>
              <p className="text-sm font-medium text-gray-900 dark:text-gray-100">Discord channel</p>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                Lead names and reasons only. Contact details stay in the email.
              </p>
              {typeof discord !== 'string' && discord.listFailed && (
                <p className="mt-0.5 text-xs text-red-600 dark:text-red-400">
                  Could not load the channel list from Discord. Reload to try again.
                </p>
              )}
            </div>
            {typeof discord === 'string' ? (
              <span className="text-sm text-gray-500 dark:text-gray-400">
                {discord === 'loading'
                  ? 'Loading channels…'
                  : discord === 'error'
                    ? 'Could not load channels. Reload to try again.'
                    : 'Connect Discord in Integrations first.'}
              </span>
            ) : (
              <select
                aria-label="Daily report Discord channel"
                value={discord.current}
                disabled={savingChannel}
                onChange={(e) => pickChannel(e.target.value)}
                className={`${FIELD} max-w-[16rem]`}
              >
                <option value="">Do not post to Discord</option>
                {discord.current && !discord.channels.some((c) => c.id === discord.current) && (
                  <option value={discord.current}>#{discord.name || 'unknown channel'}</option>
                )}
                {discord.channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center justify-between py-2">
            <p className="text-sm font-medium text-gray-900 dark:text-gray-100">Email</p>
            <ToggleSwitch
              checked={settings.email_enabled}
              disabled={saving}
              onChange={(checked) => save({ email_enabled: checked })}
              label="Email the daily report"
              hideLabel
              tone="emerald"
            />
          </div>

          {settings.email_enabled && (
            <div className="space-y-2">
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {settings.recipients.length
                  ? 'Goes only to these addresses:'
                  : 'Goes to the recipients above. Add an address to send this report to its own list instead.'}
              </p>
              {settings.recipients.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {settings.recipients.map((email) => (
                    <li
                      key={email}
                      className="flex max-w-full items-center gap-2 rounded-md bg-gray-100 px-2.5 py-1 text-sm text-gray-800 dark:bg-gray-700 dark:text-gray-100"
                    >
                      <span className="truncate">{email}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${email}`}
                        disabled={saving}
                        onClick={() => save({ recipients: settings.recipients.filter((r) => r !== email) })}
                        className="text-gray-500 hover:text-gray-900 disabled:opacity-50 dark:text-gray-400 dark:hover:text-gray-100"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <form
                className="flex max-w-md gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  addRecipient();
                }}
              >
                <input
                  type="email"
                  aria-label="Add a daily report recipient"
                  placeholder="name@company.com"
                  value={newRecipient}
                  readOnly={saving}
                  onChange={(e) => setNewRecipient(e.target.value)}
                  className={`${FIELD} min-w-0 flex-1`}
                />
                <button type="submit" disabled={saving || !newRecipient.trim()} className={BUTTON}>
                  Add
                </button>
              </form>
            </div>
          )}
        </>
      )}

      {(settings.enabled || settings.last_report_date) && (
        <div className="flex flex-wrap gap-3">
          {settings.enabled && (
            <button type="button" onClick={sendTest} disabled={testing || saving || savingChannel} className={BUTTON}>
              {testing ? 'Sending…' : 'Send test report'}
            </button>
          )}
          <button type="button" onClick={toggleLatest} aria-expanded={showLatest} className={BUTTON}>
            {showLatest ? 'Hide latest report' : 'View latest report'}
          </button>
        </div>
      )}

      {showLatest && latest === undefined && <p className="text-sm text-gray-500 dark:text-gray-400">Loading…</p>}
      {showLatest && latest === null && (
        <p className="text-sm text-gray-500 dark:text-gray-400">No daily report yet.</p>
      )}
      {showLatest && latest && !latest.html && (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {latest.status === 'failed' ? 'The latest report could not be built.' : 'The latest report had nothing to show.'}
        </p>
      )}
      {showLatest && latest?.html && (
        <iframe
          title="Latest daily report"
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          srcDoc={`<base target="_blank">${latest.html}`}
          className="h-[640px] w-full rounded-md border border-gray-200 bg-white dark:border-gray-700"
        />
      )}
    </div>
  );
}
