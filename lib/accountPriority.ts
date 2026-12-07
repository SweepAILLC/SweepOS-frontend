import type { Client } from '@/types/client';

/**
 * Priority for paying clients (Active / Offboarding columns), the counterpart of the lead
 * score on lead columns. A client is a priority when it shows an account signal:
 *
 * - re-sign: program end is near (45 days ahead to 21 days past, the same window the
 *   backend uses for renewal/expansion in roi_signal_validation.py), or the card is in
 *   Offboarding;
 * - upsell, testimonial, referral: the call-insight tags already shown on the card.
 *
 * Testimonial only counts next to another signal: on its own it marks a client with
 * documented wins, which is too common to single anyone out. (The backend keeps the
 * testimonial tag itself for repeated sizeable wins tied to the offer's promise.)
 *
 * The star pin (clients.lead_priority_override) wins either way: 'high' forces priority,
 * 'low' dismisses it.
 */

export type AccountSignalKey = 'resign' | 'upsell' | 'testimonial' | 'referral';

export interface AccountSignal {
  key: AccountSignalKey;
  label: string;
  detail: string;
}

export const RESIGN_WINDOW_BEFORE_END_DAYS = 45;
export const RESIGN_WINDOW_AFTER_END_DAYS = 21;

const DAY_MS = 86_400_000;

const TAG_SIGNALS: Record<Exclude<AccountSignalKey, 'resign'>, { label: string; detail: string }> = {
  upsell: { label: 'Upsell', detail: 'Call insights flag an upsell opportunity' },
  testimonial: { label: 'Testimonial', detail: 'Has a documented win worth a testimonial' },
  referral: { label: 'Referral', detail: 'Call insights flag a referral opportunity' },
};

export function isAccountColumn(columnId: string | null | undefined): boolean {
  return columnId === 'active' || columnId === 'offboarding';
}

function resignSignal(client: Pick<Client, 'program_end_date' | 'lifecycle_state'>, now: number): AccountSignal | null {
  const end = client.program_end_date ? new Date(client.program_end_date).getTime() : NaN;
  if (!Number.isNaN(end)) {
    const days = Math.round((end - now) / DAY_MS);
    if (days <= RESIGN_WINDOW_BEFORE_END_DAYS && days >= -RESIGN_WINDOW_AFTER_END_DAYS) {
      const when =
        days > 1
          ? `Program ends in ${days} days`
          : days === 1
          ? 'Program ends tomorrow'
          : days === 0
          ? 'Program ends today'
          : `Program ended ${-days} day${days === -1 ? '' : 's'} ago`;
      return { key: 'resign', label: 'Re-sign', detail: `${when}: time to talk renewal` };
    }
  }
  if (String(client.lifecycle_state || '').toLowerCase() === 'offboarding') {
    return { key: 'resign', label: 'Re-sign', detail: 'In offboarding: last chance to re-sign' };
  }
  return null;
}

/** Account signals for a paying client, in display order. */
export function accountSignals(
  client: Pick<Client, 'program_end_date' | 'lifecycle_state'>,
  insightTags: readonly string[] | undefined,
  now: number = Date.now(),
): AccountSignal[] {
  const out: AccountSignal[] = [];
  const resign = resignSignal(client, now);
  if (resign) out.push(resign);
  const tags = new Set((insightTags || []).map((t) => String(t).toLowerCase().trim()));
  for (const key of ['upsell', 'testimonial', 'referral'] as const) {
    if (tags.has(key)) out.push({ key, ...TAG_SIGNALS[key] });
  }
  return out;
}

/** Whether these signals make a priority: any signal other than testimonial (which then counts too). */
export function signalsMakePriority(signals: readonly AccountSignal[]): boolean {
  return signals.some((s) => s.key !== 'testimonial');
}

/** Pin wins; otherwise signals beyond a lone testimonial make the client a priority. */
export function isAccountPriority(
  client: Pick<Client, 'program_end_date' | 'lifecycle_state' | 'lead_priority_override'>,
  insightTags: readonly string[] | undefined,
  now: number = Date.now(),
): boolean {
  if (client.lead_priority_override === 'high') return true;
  if (client.lead_priority_override === 'low') return false;
  return signalsMakePriority(accountSignals(client, insightTags, now));
}

/**
 * Star click on an account card. Filled star = priority (pinned or from signals).
 * - priority (pinned or from signals) → off: dismissed ('low') when signals would keep it
 *   on, else back to following the signals
 * - not a priority → pin high, or just follow the signals again when they'd make it one
 */
export function nextAccountPin(
  client: Pick<Client, 'program_end_date' | 'lifecycle_state' | 'lead_priority_override'>,
  insightTags: readonly string[] | undefined,
  now: number = Date.now(),
): 'high' | 'low' | null {
  const hasSignals = signalsMakePriority(accountSignals(client, insightTags, now));
  if (client.lead_priority_override === 'high') return hasSignals ? 'low' : null;
  if (client.lead_priority_override === 'low') return hasSignals ? null : 'high';
  return hasSignals ? 'low' : 'high';
}
