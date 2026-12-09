'use client';

import { useEffect, useState } from 'react';
import { apiClient, type OrgSalesContentTheme } from '@/lib/api';
import { SALES_FRAMEWORK_OPTIONS, type SectionProps } from './types';

export default function SalesSection({ profile, update }: SectionProps) {
  const [orgThemes, setOrgThemes] = useState<OrgSalesContentTheme[]>([]);
  const [orgThemesLoading, setOrgThemesLoading] = useState(false);
  const [orgThemesError, setOrgThemesError] = useState<string | null>(null);

  // Load org themes when the section mounts, and again after a Marketing Intel re-analyze.
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      setOrgThemesLoading(true);
      setOrgThemesError(null);
      apiClient
        .getOrgSalesContentThemes()
        .then((res) => {
          if (!cancelled) setOrgThemes(Array.isArray(res?.themes) ? res.themes : []);
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setOrgThemesError(
              (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
                (err as Error)?.message ||
                'Could not load themes'
            );
            setOrgThemes([]);
          }
        })
        .finally(() => {
          if (!cancelled) setOrgThemesLoading(false);
        });
    };
    load();
    window.addEventListener('sweep:content-studio-reanalyzed', load);
    return () => {
      cancelled = true;
      window.removeEventListener('sweep:content-studio-reanalyzed', load);
    };
  }, []);

  return (
      <>
        <div>
          <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Sales</h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">The AI uses this to draft conversion-focused emails and suggest closing tactics that match your approach.</p>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Sales framework</label>
          <div className="flex flex-wrap gap-2">
            {SALES_FRAMEWORK_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => update('sales_framework', opt)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                  profile.sales_framework === opt
                    ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                    : 'border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-400 hover:border-amber-400 hover:text-amber-700 dark:hover:text-amber-300'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Specific tactics or talk tracks</label>
          <textarea
            value={profile.sales_tactics || ''}
            onChange={(e) => update('sales_tactics', e.target.value)}
            rows={3}
            placeholder="e.g. I always lead with a free audit call. My close rate is highest when I use a 'pain → vision → bridge' framework on the second call."
            className="w-full px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>

        <div className="border-t border-gray-200 dark:border-white/10 pt-5 mt-2">
          <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100 mb-1">
            Org-validated objection themes
          </h4>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
            Recurring patterns across multiple clients. Email drafts use only these for org-wide objection framing;
            single-call transcript tone still comes from each client.
          </p>
          {orgThemesLoading ? (
            <p className="text-xs text-gray-500">Loading…</p>
          ) : orgThemesError ? (
            <p className="text-xs text-red-600 dark:text-red-300">{orgThemesError}</p>
          ) : orgThemes.length === 0 ? (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              None yet. Themes appear after enough distinct clients share similar objections within the lookback window.
            </p>
          ) : (
            <ul className="space-y-2">
              {orgThemes.map((t) => (
                <li
                  key={t.theme_key}
                  className="rounded-lg border border-gray-200 dark:border-gray-600 bg-white/40 dark:bg-gray-900/20 px-3 py-2 text-xs"
                >
                  <div className="font-medium text-gray-800 dark:text-gray-200">
                    {t.label || t.theme_key}
                  </div>
                  <div className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">
                    {t.distinct_client_count} clients · {t.occurrence_count} insights
                  </div>
                  {(t.sample_quotes || []).length > 0 ? (
                    <p className="text-[10px] text-gray-600 dark:text-gray-300 mt-1 italic line-clamp-2">
                      &ldquo;{(t.sample_quotes || [])[0]}&rdquo;
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </>
  );
}
