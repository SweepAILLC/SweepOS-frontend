import type { Client } from '@/types/client';

/** Pin wins; otherwise the stored band decides (mirrors backend is_high_priority). */
export function isHighPriority(client: Pick<Client, 'lead_priority_override' | 'lead_score_band'>): boolean {
  if (client.lead_priority_override === 'high') return true;
  if (client.lead_priority_override === 'low') return false;
  return client.lead_score_band === 'high';
}

/** Star toggle: pinned high ↔ follow the score. */
export function nextPriorityPin(client: Pick<Client, 'lead_priority_override'>): 'high' | null {
  return client.lead_priority_override === 'high' ? null : 'high';
}

export function leadScoreChipClass(band: Client['lead_score_band']): string {
  switch (band) {
    case 'high':
      return 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
    case 'medium':
      return 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300';
    default:
      return 'border-gray-400/40 bg-gray-500/10 text-gray-600 dark:text-gray-400';
  }
}
