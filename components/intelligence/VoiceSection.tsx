'use client';

import {
  COACHING_STYLE_OPTIONS,
  WRITING_STYLE_OPTIONS,
  WRITING_TONE_OPTIONS,
  type SectionProps,
} from './types';

export default function VoiceSection({ profile, update }: SectionProps) {
  return (
      <>
        <div>
          <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Voice & Coaching</h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            The single source of truth for how the AI sounds when it writes on your behalf — emails,
            follow-ups, nurture sequences, and coaching copy. Your coaching style here also
            shapes how the AI frames advice and how it relates to your clients.
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Writing style</label>
          <div className="flex flex-wrap gap-2">
            {WRITING_STYLE_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => update('writing_style', opt)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                  profile.writing_style === opt
                    ? 'border-primary-500 bg-primary-500/15 text-primary-800 dark:text-primary-200'
                    : 'border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-400 hover:border-primary-400 hover:text-primary-700 dark:hover:text-primary-300'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-gray-400 dark:text-gray-500">Or describe your own:</p>
          <input
            type="text"
            value={profile.writing_style && !WRITING_STYLE_OPTIONS.includes(profile.writing_style) ? profile.writing_style : ''}
            onChange={(e) => update('writing_style', e.target.value)}
            placeholder="e.g. Witty but professional, lots of short paragraphs"
            className="mt-1 w-full max-w-lg px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Preferred tone</label>
          <div className="flex flex-wrap gap-2">
            {WRITING_TONE_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => update('writing_tone', opt)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                  profile.writing_tone === opt
                    ? 'border-primary-500 bg-primary-500/15 text-primary-800 dark:text-primary-200'
                    : 'border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-400 hover:border-primary-400 hover:text-primary-700 dark:hover:text-primary-300'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>

        <div className="border-t border-gray-200 dark:border-white/10 pt-5 mt-2">
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
            Coaching style
          </label>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
            The relational backbone for everything the AI writes — advice framing, what you push on,
            what you stay soft on.
          </p>
          <div className="flex flex-wrap gap-2">
            {COACHING_STYLE_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => update('coaching_style', opt)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                  profile.coaching_style === opt
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                    : 'border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-400 hover:border-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={profile.coaching_style && !COACHING_STYLE_OPTIONS.includes(profile.coaching_style) ? profile.coaching_style : ''}
            onChange={(e) => update('coaching_style', e.target.value)}
            placeholder="Or describe your own approach..."
            className="mt-2 w-full max-w-lg px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
            Client management philosophy
          </label>
          <textarea
            value={profile.client_management_philosophy || ''}
            onChange={(e) => update('client_management_philosophy', e.target.value)}
            rows={3}
            placeholder="e.g. I believe in radical honesty and meeting clients where they are. I never push a sale — I let results and relationships do the talking."
            className="w-full px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">
            Used as voice context for follow-ups and how recommendations get framed.
          </p>
        </div>
      </>
  );
}
