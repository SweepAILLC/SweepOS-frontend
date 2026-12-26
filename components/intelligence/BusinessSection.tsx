'use client';

import type { SectionProps } from './types';

export default function BusinessSection({ profile, update }: SectionProps) {
  return (
      <>
        <div>
          <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Your Business</h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Context about what you do so the AI can write relevant copy and suggest appropriate actions.</p>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">What does your business do?</label>
          <textarea
            value={profile.business_description || ''}
            onChange={(e) => update('business_description', e.target.value)}
            rows={3}
            placeholder="e.g. I run an online fitness coaching business specializing in postpartum recovery. I offer 12-week 1-on-1 programs and a group membership."
            className="w-full px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Who is your ideal client?</label>
          <textarea
            value={profile.target_audience || ''}
            onChange={(e) => update('target_audience', e.target.value)}
            rows={2}
            placeholder="e.g. New mothers 25–40, health-conscious, willing to invest in premium coaching. Usually found via Instagram or referrals."
            className="w-full px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        </div>
      </>
  );
}
