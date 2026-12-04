'use client';

import { PhoneDemo } from './SweepSetterOffer';

// Shown instead of the sales page while SWEEP Setter is in beta. Everyone knows what an
// AI setter is, so this doesn't explain one: it teases what's different and keeps the
// specifics behind a blur.

type Teaser = { lead: string; hidden: string; tail?: string };

const TEASERS: Teaser[] = [
  { lead: 'Every booked call lands in your', hidden: 'pipeline, already qualified' },
  { lead: 'Your KPIs fill in', hidden: 'without anyone typing a number' },
  { lead: 'It already knows', hidden: 'your offer, your funnels, your best closes', tail: 'before the first DM' },
  { lead: 'And one more thing we', hidden: "aren't ready to show yet" },
];

const BUILD: { label: string; state: 'done' | 'active' | 'locked' }[] = [
  { label: 'Replies in your voice', state: 'done' },
  { label: 'Books straight to your calendar', state: 'done' },
  { label: 'Wired into Sweep', state: 'active' },
  { label: '████████', state: 'locked' },
];

function Redacted({ children }: { children: string }) {
  return (
    <span
      className="relative inline-block select-none align-baseline mx-0.5 px-1 rounded bg-violet-500/10"
      aria-label="hidden until launch"
    >
      <span className="blur-[5px] text-violet-700 dark:text-violet-200" aria-hidden>
        {children}
      </span>
    </span>
  );
}

function BuildStep({ label, state }: { label: string; state: 'done' | 'active' | 'locked' }) {
  return (
    <li className="flex items-center gap-3 text-sm">
      {state === 'done' ? (
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
          <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
          </svg>
        </span>
      ) : state === 'active' ? (
        <span className="relative flex h-5 w-5 items-center justify-center">
          <span className="absolute h-5 w-5 rounded-full bg-violet-500/30 animate-ping" aria-hidden />
          <span className="h-2.5 w-2.5 rounded-full bg-violet-500" aria-hidden />
        </span>
      ) : (
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-gray-500/10 text-gray-400">
          <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2.5}
              d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
            />
          </svg>
        </span>
      )}
      <span
        className={
          state === 'locked'
            ? 'text-gray-400 dark:text-gray-500 tracking-widest'
            : state === 'active'
              ? 'font-medium text-gray-900 dark:text-gray-100'
              : 'text-gray-600 dark:text-gray-400'
        }
      >
        {label}
      </span>
      {state === 'active' ? (
        <span className="ml-auto text-[10px] font-semibold uppercase tracking-wide text-violet-600 dark:text-violet-300">
          Building now
        </span>
      ) : null}
    </li>
  );
}

export default function SweepSetterComingSoon({ onViewSales }: { onViewSales?: () => void }) {
  return (
    <div className="min-h-[calc(100vh-1.5rem)] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl w-full space-y-10">
        {onViewSales ? (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onViewSales}
              className="text-xs text-violet-600 dark:text-violet-300 hover:underline"
            >
              Owner: view sales page →
            </button>
          </div>
        ) : null}

        <div className="text-center space-y-4">
          <span className="inline-flex items-center gap-2 rounded-full border border-violet-500/40 bg-violet-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-300">
            <span className="h-1.5 w-1.5 rounded-full bg-violet-500 animate-pulse" aria-hidden />
            Beta · in development
          </span>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-gray-900 dark:text-gray-100">
            You know what an AI setter is.
            <br />
            <span className="bg-gradient-to-r from-violet-600 to-sky-500 bg-clip-text text-transparent">
              This one lives inside Sweep.
            </span>
          </h2>
          <p className="mx-auto max-w-xl text-sm text-gray-600 dark:text-gray-400 digitized-text">
            We&apos;re building SWEEP Setter with a handful of coaches right now. Here&apos;s as much as we can show.
          </p>
        </div>

        <div className="flex flex-col md:flex-row items-center justify-center gap-10">
          {/* The real demo, kept out of focus. */}
          <div className="relative">
            <div className="pointer-events-none select-none blur-[6px] opacity-70" aria-hidden>
              <PhoneDemo />
            </div>
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="glass-panel rounded-full px-4 py-2 text-xs font-semibold text-gray-800 dark:text-gray-100 shadow-lg">
                Preview locked
              </span>
            </div>
          </div>

          <div className="w-full max-w-sm space-y-5">
            <ul className="glass-card neon-glow p-6 space-y-3 text-left">
              {TEASERS.map((t) => (
                <li key={t.lead} className="text-sm leading-relaxed text-gray-700 dark:text-gray-300">
                  {t.lead} <Redacted>{t.hidden}</Redacted>
                  {t.tail ? ` ${t.tail}` : ''}.
                </li>
              ))}
            </ul>

            <div className="glass-card p-6 space-y-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Build status
              </p>
              <ol className="space-y-3">
                {BUILD.map((b) => (
                  <BuildStep key={b.label} {...b} />
                ))}
              </ol>
            </div>

            <p className="text-center text-xs text-gray-500 dark:text-gray-400">
              Beta access is invite-only for now. Watch this tab.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
