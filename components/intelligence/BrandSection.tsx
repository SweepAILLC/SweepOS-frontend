'use client';

import type { SectionProps } from './types';

export default function BrandSection({ profile, update }: SectionProps) {
  return (
      <>
        <div>
          <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Your Brand</h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Anchors copy, content, and outreach in what makes you distinct — your edge, your story, and your mission.
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">USP</label>
          <textarea
            value={profile.unique_selling_proposition || ''}
            onChange={(e) => update('unique_selling_proposition', e.target.value)}
            rows={3}
            placeholder="e.g. Medically-informed programming, direct access to me via Voxer, and a money-back guarantee if you don't see results in 8 weeks."
            className="w-full px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Personal story</label>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">
            Your journey — background, what led you here, and what makes your approach different. Seeds the Content Angle Map personal-brand angles.
          </p>
          <textarea
            value={profile.personal_story || ''}
            onChange={(e) => update('personal_story', e.target.value)}
            rows={5}
            placeholder="Tell us about your journey — your background, what led you here, and what makes your approach different."
            className="w-full px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Mission statement</label>
          <textarea
            value={profile.mission_statement || ''}
            onChange={(e) => update('mission_statement', e.target.value)}
            rows={3}
            placeholder="e.g. Help busy parents reclaim strength and confidence with coaching that fits real life — not another unsustainable grind."
            className="w-full px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        </div>
      </>
  );
}
