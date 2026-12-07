import type { Client } from '@/types/client';
import { isLeadPipelineColumn } from '@/lib/leadFollowUp';
import { normalizeLifecycleColumn } from '@/lib/pipelineColumns';
import { isHighPriority, leadScoreChipClass } from '@/lib/leadScore';

/** Lead score + the factors behind it, at the top of the profile rail for lead-stage cards. */
export default function LeadScoreBreakdown({ client }: { client: Client }) {
  const column = normalizeLifecycleColumn(client.lifecycle_state);
  if (!column || !isLeadPipelineColumn(column) || client.lead_score == null) return null;
  const high = isHighPriority(client);
  const factors = client.lead_score_factors || [];
  return (
    <section className="border-b border-gray-200 px-4 py-4 dark:border-white/10" aria-label="Lead score">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Lead score</h3>
        <span
          className={`rounded border px-2 py-0.5 text-xs font-semibold ${leadScoreChipClass(
            high ? 'high' : client.lead_score_band,
          )}`}
        >
          {client.lead_score} · {high ? 'High priority' : client.lead_score_band === 'medium' ? 'Medium' : 'Low'}
        </span>
      </div>
      {client.lead_priority_override ? (
        <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
          Pinned {client.lead_priority_override === 'high' ? 'high' : 'low'} priority by your team
        </p>
      ) : null}
      {factors.length > 0 ? (
        <ul className="mt-3 space-y-1.5">
          {factors.map((f) => (
            <li key={f.key} className="flex items-start justify-between gap-3 text-sm" title={f.detail || undefined}>
              <span className="text-gray-700 dark:text-gray-300">{f.label}</span>
              <span
                className={`shrink-0 tabular-nums font-medium ${
                  f.points < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {f.points > 0 ? '+' : ''}
                {f.points}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">No signals yet.</p>
      )}
    </section>
  );
}
