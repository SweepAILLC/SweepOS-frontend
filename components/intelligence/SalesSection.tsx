'use client';

import type { SectionProps } from './types';

/**
 * Sales talk tracks. The old Sales Framework picker is gone: a value an org already saved stays in
 * `ai_profile.sales_framework` and still feeds call analysis, but is no longer shown or edited.
 * Org-wide objection themes now live on the Sales Dashboard.
 */
export default function SalesSection({ profile, update }: SectionProps) {
  return (
    <>
      <div>
        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Sales</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          How you sell, in your words. The AI uses it to draft conversion-focused emails and to read your sales
          calls. Recurring objections across clients are on the Sales Dashboard.
        </p>
      </div>

      <div>
        <label htmlFor="sales-tactics" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
          Talk tracks and tactics
        </label>
        <textarea
          id="sales-tactics"
          value={profile.sales_tactics || ''}
          onChange={(e) => update('sales_tactics', e.target.value)}
          rows={6}
          placeholder="e.g. I always lead with a free audit call. My close rate is highest when I use a 'pain → vision → bridge' framework on the second call. When price comes up, I go back to the cost of staying stuck."
          className="w-full px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
        />
        <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">
          Include how you open, the questions you ask, how you handle objections, and how you close.
        </p>
      </div>
    </>
  );
}
