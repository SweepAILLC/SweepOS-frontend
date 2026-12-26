'use client';

import { useCallback, useState } from 'react';
import { useLoading } from '@/contexts/LoadingContext';
import BrandSection from '@/components/intelligence/BrandSection';
import BusinessSection from '@/components/intelligence/BusinessSection';
import OffersSection from '@/components/intelligence/OffersSection';
import SalesSection from '@/components/intelligence/SalesSection';
import TemplatesSection from '@/components/intelligence/TemplatesSection';
import VoiceSection from '@/components/intelligence/VoiceSection';
import SaveStatusLine from '@/components/intelligence/SaveStatusLine';
import DocumentDropZone from '@/components/intelligence/DocumentDropZone';
import { DOC_HINTS, SECTIONS, docSectionFor, sectionFill, type SectionId } from '@/components/intelligence/types';
import { useIntelligenceProfile } from '@/components/intelligence/useIntelligenceProfile';

export default function IntelligencePanel({
  onOpenAutomations,
}: {
  onOpenAutomations?: () => void;
} = {}) {
  const { setLoading: setGlobalLoading } = useLoading();
  const onLoaded = useCallback(() => setGlobalLoading(false), [setGlobalLoading]);
  const { loading, loaded, status, error, profile, update, save, reload } = useIntelligenceProfile({ onLoaded });
  const [activeSection, setActiveSection] = useState<SectionId>('voice');
  const goTo = (id: SectionId) => {
    void save(); // flush the section being left
    setActiveSection(id);
  };
  const nextSection = SECTIONS[SECTIONS.findIndex((x) => x.id === activeSection) + 1];

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-10 w-10 border-b-2 border-gray-900 dark:border-gray-100" />
          <p className="mt-3 text-gray-600 dark:text-gray-400">Loading your AI profile...</p>
        </div>
      </div>
    );
  }

  if (!loaded) {
    // Never render editable (empty) sections after a failed load: a save would replace the
    // stored profile with them.
    return (
      <div className="flex items-center justify-center min-h-[400px]" role="alert">
        <div className="text-center space-y-3">
          <p className="text-sm text-red-700 dark:text-red-300">
            Could not load your Intelligence profile{error ? `: ${error}` : ''}.
          </p>
          <button type="button" onClick={() => void reload()} className="glass-button px-4 py-2 text-sm font-medium rounded-md">
            Try again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Intelligence</h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Personalize how the AI writes, recommends, and advises. Everything here shapes email drafts, next-step suggestions, and coaching insights.
        </p>
      </div>

      {error && (
        <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
          <p className="text-sm text-red-800 dark:text-red-200">{error}</p>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-6 min-h-0 min-w-0">
        {/* Section sidebar */}
        <aside className="flex-shrink-0 w-full sm:w-56 lg:w-64">
          <nav className="glass-card p-2 space-y-0.5">
            {SECTIONS.map((s, i) => {
              const fill = sectionFill(profile, s.id);
              const complete = fill.done === fill.total;
              const active = activeSection === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => goTo(s.id)}
                  aria-current={active ? 'step' : undefined}
                  className={`w-full text-left px-3 py-2.5 rounded-lg text-sm transition-colors ${
                    active
                      ? 'bg-white/20 dark:bg-white/10 text-gray-900 dark:text-gray-100'
                      : 'text-gray-600 dark:text-gray-400 hover:bg-white/10 hover:text-gray-900 dark:hover:text-gray-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <span
                      className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${
                        complete
                          ? 'bg-emerald-500 text-white'
                          : 'border border-gray-300 dark:border-white/20 text-gray-500 dark:text-gray-400'
                      }`}
                      aria-hidden
                    >
                      {complete ? '✓' : i + 1}
                    </span>
                    <span className="flex-1 min-w-0 font-medium truncate">{s.title}</span>
                    <span className="text-[11px] tabular-nums text-gray-400 dark:text-gray-500">
                      {fill.done}/{fill.total}
                    </span>
                  </span>
                  <span
                    className="mt-1.5 ml-[1.875rem] block h-1 rounded-full bg-gray-200 dark:bg-white/10 overflow-hidden"
                    role="meter"
                    aria-label={`${s.title} filled in`}
                    aria-valuemin={0}
                    aria-valuemax={fill.total}
                    aria-valuenow={fill.done}
                  >
                    <span
                      className={`block h-full rounded-full ${complete ? 'bg-emerald-500' : 'bg-primary-500'}`}
                      style={{ width: `${(fill.done / fill.total) * 100}%` }}
                    />
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Email Playbooks deep-link — Intelligence configures voice/templates/offers; Automations is where they actually fire. */}
          <div className="mt-3 glass-card p-4">
            <div className="flex items-start gap-2">
              <span
                className="flex-shrink-0 w-8 h-8 rounded-md bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-300 flex items-center justify-center"
                aria-hidden
              >
                <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" className="w-4 h-4">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M13 10V3L4 14h7v7l9-11h-7z"
                  />
                </svg>
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">Email Playbooks</p>
                <p className="mt-0.5 text-[11px] leading-snug text-gray-500 dark:text-gray-400">
                  Voice, samples, and offers here power your automated emails. Configure the
                  triggers and timing in Automations.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenAutomations) {
                      onOpenAutomations();
                    } else if (typeof window !== 'undefined') {
                      window.location.href = '/?tab=automations';
                    }
                  }}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary-700 dark:text-primary-300 hover:text-primary-900 dark:hover:text-primary-100"
                >
                  Open Automations
                  <span aria-hidden>→</span>
                </button>
              </div>
            </div>
          </div>
        </aside>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="glass-card p-6 space-y-6">

            {activeSection === 'voice' && <VoiceSection profile={profile} update={update} />}
            {activeSection === 'samples' && <TemplatesSection profile={profile} update={update} />}
            {activeSection === 'business' && <BusinessSection profile={profile} update={update} />}
            {activeSection === 'offers' && <OffersSection profile={profile} update={update} />}
            {activeSection === 'sales' && <SalesSection profile={profile} update={update} />}
            {activeSection === 'brand' && <BrandSection profile={profile} update={update} />}

            <div className="pt-4 border-t border-gray-200 dark:border-white/10">
              <DocumentDropZone key={activeSection} section={docSectionFor(activeSection)} hint={DOC_HINTS[activeSection]} />
            </div>

            <div className="flex items-center justify-between gap-3 pt-4 border-t border-gray-200 dark:border-white/10">
              <SaveStatusLine status={status} onRetry={() => void save()} />
              {nextSection ? (
                <button
                  type="button"
                  onClick={() => goTo(nextSection.id)}
                  className="text-sm font-medium text-primary-700 dark:text-primary-300 hover:underline"
                >
                  Next: {nextSection.title} →
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
