'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import { Dialog, Transition } from '@headlessui/react';
import { apiClient } from '@/lib/api';
import BrandSection from './BrandSection';
import BusinessSection from './BusinessSection';
import DocumentDropZone from './DocumentDropZone';
import OffersSection from './OffersSection';
import SalesSection from './SalesSection';
import SaveStatusLine from './SaveStatusLine';
import TemplatesSection from './TemplatesSection';
import VoiceSection from './VoiceSection';
import { DOC_HINTS, SECTIONS, docSectionFor, sectionFill, type SectionId, type SectionProps } from './types';
import { useIntelligenceProfile } from './useIntelligenceProfile';

const SECTION_COMPONENTS: Record<SectionId, (p: SectionProps) => JSX.Element> = {
  voice: VoiceSection,
  business: BusinessSection,
  offers: OffersSection,
  samples: TemplatesSection,
  sales: SalesSection,
  brand: BrandSection,
};

const WHY: Record<SectionId, string> = {
  voice: 'Every email the AI drafts for you copies this voice.',
  business: 'The AI uses this to explain what you do in your words.',
  offers: 'This is how the AI knows what to recommend to each client, and when.',
  samples: 'Your automations send these, and the AI learns your style from them.',
  sales: 'The AI reads your sales calls against how you actually sell.',
  brand: 'Your story and mission keep every draft on-brand.',
};

const SUMMARY_STEP = SECTIONS.length;

/**
 * New-org Intelligence setup, shown once to owners and admins of orgs created after the
 * Intelligence overhaul, right after they book their onboarding call and before the product
 * tour. Every section can be skipped; edits save as they are made. "Finish later" closes it
 * without marking setup done, so it comes back at the same step next session.
 */
export default function IntelligenceSetupModal({
  initialStep,
  onDone,
  onLater,
}: {
  initialStep?: number | null;
  /** Setup finished: recorded on the server, never shown again. */
  onDone: () => void;
  /** Closed for now: progress is saved and it returns next session. */
  onLater: () => void;
}) {
  const { loading, loaded, status, error: loadError, profile, update, save, reload } = useIntelligenceProfile();
  const [step, setStep] = useState(() => Math.min(Math.max(initialStep ?? 0, 0), SECTIONS.length - 1));
  const [finishing, setFinishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Focus the panel itself on open, not the first button, so no control looks pre-selected.
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (step < SUMMARY_STEP) void apiClient.saveIntelligenceSetupStep(step).catch(() => {});
  }, [step]);

  const later = async () => {
    await save();
    onLater();
  };

  const goTo = (next: number) => {
    void save();
    setStep(next);
  };

  const finish = async () => {
    setFinishing(true);
    setError(null);
    const saved = await save();
    if (!saved) {
      setFinishing(false);
      setError('Your last changes did not save. Try again.');
      return;
    }
    try {
      await apiClient.completeOnboardingForm('intelligence_setup');
      onDone();
    } catch {
      setFinishing(false);
      setError('Could not finish setup. Try again.');
    }
  };

  const onSummary = step === SUMMARY_STEP;
  const section = onSummary ? null : SECTIONS[step];
  const fill = section ? sectionFill(profile, section.id) : null;
  const Body = section ? SECTION_COMPONENTS[section.id] : null;
  const filledCount = SECTIONS.filter((s) => sectionFill(profile, s.id).done > 0).length;

  return (
    <Transition appear show as={Fragment}>
      {/* Closing needs a button: a stray backdrop click should not end setup. */}
      <Dialog as="div" className="relative z-[70]" onClose={() => {}} initialFocus={panelRef}>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-200"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-150"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/50" aria-hidden />
        </Transition.Child>

        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-200"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-150"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <Dialog.Panel
                ref={panelRef}
                tabIndex={-1}
                className="w-full max-w-4xl rounded-2xl bg-white dark:bg-gray-900 shadow-xl flex flex-col max-h-[92vh] focus:outline-none"
                data-testid="intelligence-setup-modal"
              >
                {/* Header + progress */}
                <div className="px-6 pt-5 pb-4 border-b border-gray-200 dark:border-white/10">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <Dialog.Title className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                        Teach the AI your business
                      </Dialog.Title>
                      <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
                        Six short sections. Skip any you like; the more you fill in, the more every draft sounds like you.
                      </p>
                    </div>
                    {!onSummary ? (
                      <button
                        type="button"
                        onClick={() => void later()}
                        className="flex-shrink-0 text-xs text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
                      >
                        Finish later
                      </button>
                    ) : null}
                  </div>
                  <ol className="mt-4 grid grid-cols-6 gap-1.5" aria-label="Setup progress">
                    {SECTIONS.map((s, i) => {
                      const f = sectionFill(profile, s.id);
                      const tone =
                        f.done === f.total ? 'bg-emerald-500' : f.done > 0 ? 'bg-primary-500' : 'bg-gray-200 dark:bg-white/10';
                      return (
                        <li key={s.id}>
                          <button
                            type="button"
                            onClick={() => goTo(i)}
                            aria-current={i === step ? 'step' : undefined}
                            className="w-full text-left"
                          >
                            <span className={`block h-1.5 rounded-full ${tone} ${i === step ? 'ring-2 ring-primary-400/60' : ''}`} />
                            <span
                              className={`mt-1 block truncate text-[11px] ${
                                i === step ? 'font-semibold text-gray-900 dark:text-gray-100' : 'text-gray-500 dark:text-gray-400'
                              }`}
                            >
                              {s.title}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
                  {loading ? (
                    <p className="text-sm text-gray-500">Loading…</p>
                  ) : !loaded ? (
                    // Never show editable (empty) sections after a failed load: saving them would
                    // replace the stored profile.
                    <div className="space-y-3" role="alert">
                      <p className="text-sm text-red-700 dark:text-red-300">
                        Could not load your Intelligence profile{loadError ? `: ${loadError}` : ''}.
                      </p>
                      <button
                        type="button"
                        onClick={() => void reload()}
                        className="glass-button px-4 py-2 text-sm font-medium rounded-md"
                      >
                        Try again
                      </button>
                    </div>
                  ) : onSummary ? (
                    <div className="space-y-4">
                      <div>
                        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                          {filledCount === SECTIONS.length ? 'All set' : `${filledCount} of ${SECTIONS.length} sections started`}
                        </h3>
                        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                          {filledCount === SECTIONS.length
                            ? 'The AI now has what it needs to write and recommend like you.'
                            : 'You can finish the rest any time under Intelligence in the sidebar. Empty sections mean more generic drafts.'}
                        </p>
                      </div>
                      <ul className="divide-y divide-gray-100 dark:divide-white/5 rounded-lg border border-gray-200 dark:border-white/10">
                        {SECTIONS.map((s, i) => {
                          const f = sectionFill(profile, s.id);
                          return (
                            <li key={s.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                              <span
                                className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-semibold ${
                                  f.done === f.total
                                    ? 'bg-emerald-500 text-white'
                                    : 'border border-gray-300 dark:border-white/20 text-gray-500'
                                }`}
                                aria-hidden
                              >
                                {f.done === f.total ? '✓' : i + 1}
                              </span>
                              <span className="flex-1 text-gray-800 dark:text-gray-200">{s.title}</span>
                              <span className="text-xs tabular-nums text-gray-400">
                                {f.done}/{f.total}
                              </span>
                              {f.done < f.total ? (
                                <button
                                  type="button"
                                  onClick={() => goTo(i)}
                                  className="text-xs font-medium text-primary-700 dark:text-primary-300 hover:underline"
                                >
                                  {f.done === 0 ? 'Fill in' : 'Add more'}
                                </button>
                              ) : null}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ) : section && Body ? (
                    <>
                      <p className="rounded-lg bg-primary-500/5 border border-primary-500/20 px-3 py-2 text-xs text-primary-900 dark:text-primary-200">
                        {WHY[section.id]}
                      </p>
                      <Body profile={profile} update={update} />
                      <div className="pt-4 border-t border-gray-200 dark:border-white/10">
                        <DocumentDropZone
                          key={section.id}
                          section={docSectionFor(section.id)}
                          hint={DOC_HINTS[section.id]}
                        />
                      </div>
                    </>
                  ) : null}
                </div>

                {/* Footer */}
                <div className="flex items-center gap-3 px-6 py-4 border-t border-gray-200 dark:border-white/10">
                  {error ? (
                    <span className="text-xs text-red-600 dark:text-red-400" role="alert">
                      {error}
                    </span>
                  ) : (
                    <SaveStatusLine status={status} onRetry={() => void save()} />
                  )}
                  <div className={`ml-auto flex items-center gap-2 ${loaded ? '' : 'invisible'}`}>
                    {step > 0 ? (
                      <button
                        type="button"
                        onClick={() => goTo(step - 1)}
                        className="px-3 py-2 text-sm text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-gray-100"
                      >
                        Back
                      </button>
                    ) : null}
                    {onSummary ? (
                      <button
                        type="button"
                        onClick={() => void finish()}
                        disabled={finishing}
                        className="glass-button neon-glow px-5 py-2 text-sm font-medium rounded-md disabled:opacity-50"
                      >
                        {finishing ? 'Finishing…' : 'Finish setup'}
                      </button>
                    ) : (
                      <>
                        {fill && fill.done === 0 ? (
                          <button
                            type="button"
                            onClick={() => goTo(step + 1)}
                            className="px-3 py-2 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200"
                          >
                            Skip for now
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => goTo(step + 1)}
                          className="glass-button neon-glow px-5 py-2 text-sm font-medium rounded-md"
                        >
                          {step === SECTIONS.length - 1 ? 'Review' : 'Next'}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}
