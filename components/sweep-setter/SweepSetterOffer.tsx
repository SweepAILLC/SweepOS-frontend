'use client';

import { useEffect, useRef, useState } from 'react';
import type { SweepSetterStatus } from '@/types/sweepSetter';

// Sweep's Stripe buy button for SWEEP Setter. Both values are public by design
// (publishable key + buy button id); env vars override them per environment.
const BUY_BUTTON_ID = process.env.NEXT_PUBLIC_SWEEP_SETTER_BUY_BUTTON_ID || 'buy_btn_1UhiAAJQvPIbNIWNsW682RQh';
const BUY_BUTTON_PK =
  process.env.NEXT_PUBLIC_SWEEP_SETTER_STRIPE_PK ||
  'pk_live_51RBNOCJQvPIbNIWNTirqPqobDrS2vACpNiMRrlCGY0j7Q1JBn6HvUSyOAAjb53FfsSuytcJSfGO0NWEuBqX9YdhP00mdfLfS2M';
const BUY_BUTTON_SCRIPT = 'https://js.stripe.com/v3/buy-button.js';

declare global {
  namespace JSX {
    interface IntrinsicElements {
      'stripe-buy-button': {
        'buy-button-id': string;
        'publishable-key': string;
        'client-reference-id'?: string;
        'customer-email'?: string;
      };
    }
  }
}

function useStripeBuyButtonScript() {
  useEffect(() => {
    if (document.querySelector(`script[src="${BUY_BUTTON_SCRIPT}"]`)) return;
    const s = document.createElement('script');
    s.src = BUY_BUTTON_SCRIPT;
    s.async = true;
    document.body.appendChild(s);
  }, []);
}

type Msg = { from: 'lead' | 'setter' | 'event'; text: string };

const DEMO: Msg[] = [
  { from: 'lead', text: 'saw your reel. how much is coaching?' },
  { from: 'setter', text: 'appreciate you 🙌 depends where you’re starting tbh. what’s the main goal?' },
  { from: 'lead', text: 'drop ~15lbs before summer, keep stalling' },
  { from: 'setter', text: 'super common. quick call? I’ve got Tue 1pm or Wed 4:30' },
  { from: 'lead', text: 'tue works' },
  { from: 'event', text: 'Call booked · Tue 1:00 PM' },
];

/** The demo DM thread inside an iPhone-shaped frame. */
export function PhoneDemo() {
  const [shown, setShown] = useState(1);
  const [run, setRun] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setShown(1);
    const timers = DEMO.slice(1).map((_, i) => window.setTimeout(() => setShown(i + 2), 1200 * (i + 1)));
    return () => timers.forEach(clearTimeout);
  }, [run]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [shown]);

  const done = shown >= DEMO.length;
  const typing = !done && DEMO[shown].from === 'setter';

  return (
    <div className="relative mx-auto w-[17rem] shrink-0">
      <div className="absolute -inset-6 rounded-[3.5rem] bg-gradient-to-br from-violet-500/25 to-sky-500/20 blur-2xl" aria-hidden />
      {/* Frame: titanium edge + black bezel */}
      <div className="relative rounded-[3rem] p-[3px] bg-gradient-to-b from-gray-500 via-gray-700 to-gray-500 shadow-2xl">
        <div className="rounded-[2.85rem] bg-black p-[9px]">
          <div className="relative flex flex-col h-[34rem] rounded-[2.35rem] overflow-hidden bg-white dark:bg-[#0b0b0f] text-left">
            {/* Status bar + Dynamic Island */}
            <div className="relative flex items-center justify-between px-6 pt-3 pb-1 text-[11px] font-semibold text-gray-900 dark:text-gray-100">
              <span>9:41</span>
              <span className="absolute left-1/2 top-2 -translate-x-1/2 h-[22px] w-[84px] rounded-full bg-black" aria-hidden />
              <span className="flex items-center gap-1" aria-hidden>
                <svg className="h-2.5 w-4" viewBox="0 0 16 10" fill="currentColor">
                  <rect x="0" y="6" width="3" height="4" rx="0.5" />
                  <rect x="4.3" y="4" width="3" height="6" rx="0.5" />
                  <rect x="8.6" y="2" width="3" height="8" rx="0.5" />
                  <rect x="12.9" y="0" width="3" height="10" rx="0.5" />
                </svg>
                <span className="relative h-2.5 w-5 rounded-[3px] border border-current">
                  <span className="absolute inset-[1.5px] right-[5px] rounded-[1px] bg-current" />
                </span>
              </span>
            </div>
            {/* DM header */}
            <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-200 dark:border-white/10">
              <span className="text-lg leading-none text-gray-700 dark:text-gray-300" aria-hidden>‹</span>
              <span className="h-7 w-7 rounded-full bg-gradient-to-br from-violet-500 to-sky-500" aria-hidden />
              <div className="min-w-0">
                <p className="text-[12px] font-semibold text-gray-900 dark:text-gray-100 truncate">jess.fit</p>
                <p className="text-[10px] text-gray-500 dark:text-gray-400 truncate">SWEEP Setter replying as you</p>
              </div>
            </div>
            {/* Thread */}
            <div ref={scroller} className="flex-1 overflow-y-auto px-3 py-3 space-y-2" aria-live="polite">
              {DEMO.slice(0, shown).map((m, i) =>
                m.from === 'event' ? (
                  <div key={i} className="flex justify-center pt-1">
                    <span className="text-[10px] font-medium px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                      ✓ {m.text}
                    </span>
                  </div>
                ) : (
                  <div key={i} className={`flex ${m.from === 'setter' ? 'justify-end' : 'justify-start'}`}>
                    <p
                      className={`max-w-[82%] text-[12.5px] leading-snug px-3 py-1.5 rounded-[18px] ${
                        m.from === 'setter'
                          ? 'bg-gradient-to-br from-violet-600 to-indigo-600 text-white rounded-br-md'
                          : 'bg-gray-200 dark:bg-white/10 text-gray-900 dark:text-gray-100 rounded-bl-md'
                      }`}
                    >
                      {m.text}
                    </p>
                  </div>
                ),
              )}
              {typing ? (
                <div className="flex justify-end">
                  <span className="flex gap-1 px-3 py-2 rounded-[18px] bg-violet-600/15" aria-label="typing">
                    {[0, 150, 300].map((d) => (
                      <span key={d} className="h-1.5 w-1.5 rounded-full bg-violet-500 animate-bounce" style={{ animationDelay: `${d}ms` }} />
                    ))}
                  </span>
                </div>
              ) : null}
            </div>
            {/* Composer + home indicator */}
            <div className="px-3 pb-2 pt-1">
              <div className="flex items-center justify-between rounded-full border border-gray-300 dark:border-white/15 px-3 py-1.5">
                <span className="text-[11px] text-gray-400">Message…</span>
                <button
                  type="button"
                  onClick={() => setRun((r) => r + 1)}
                  disabled={!done}
                  className="text-[11px] font-semibold text-violet-600 dark:text-violet-300 disabled:opacity-0"
                >
                  Replay
                </button>
              </div>
              <div className="mx-auto mt-2 h-1 w-24 rounded-full bg-gray-900/80 dark:bg-white/70" aria-hidden />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const FEATURES = [
  'Replies in your voice in under 90s',
  'Books calls into your calendar',
  'Follows up so no lead goes cold',
  'Steps back when you jump in',
  'Instagram, Facebook and iMessage',
  'Results flow into your KPIs',
];

/** Graphic: a chat bubble in the same round glass badge as the locked-tab view. */
function SetterGraphic() {
  return (
    <div className="relative mx-auto h-20 w-20">
      <div className="absolute inset-0 rounded-full bg-gradient-to-br from-violet-500/40 to-sky-500/30 blur-xl" aria-hidden />
      <div className="relative flex items-center justify-center h-20 w-20 rounded-full glass-panel">
        <svg
          className="h-10 w-10 text-violet-500 dark:text-violet-300"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.8}
            d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"
          />
        </svg>
        <span
          className="absolute -right-0.5 -top-0.5 h-4 w-4 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-gray-900"
          aria-hidden
        />
      </div>
    </div>
  );
}

export default function SweepSetterOffer({
  status,
  onViewDashboard,
  onViewComingSoon,
  onStartDemo,
}: {
  status: SweepSetterStatus;
  /** Owner preview only: switch back to the dashboard. */
  onViewDashboard?: () => void;
  /** Owner only, while in beta: see the page members see instead of this one. */
  onViewComingSoon?: () => void;
  /** Owner only: run the real onboarding without paying. */
  onStartDemo?: () => Promise<void>;
}) {
  useStripeBuyButtonScript();
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);
  const owned = status.status === 'live' || status.status === 'paused' || status.status === 'provisioning';

  const startDemo = async () => {
    if (!onStartDemo) return;
    setDemoBusy(true);
    setDemoError(null);
    try {
      await onStartDemo();
    } catch (e: unknown) {
      const detail = (e as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setDemoError(detail || 'Could not start the demo setter.');
    } finally {
      setDemoBusy(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-1.5rem)] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl w-full space-y-10">
        {onViewDashboard ? (
          <div className="flex flex-wrap items-center justify-end gap-4">
            {onViewComingSoon ? (
              <span className="mr-auto text-[11px] text-gray-500 dark:text-gray-400">
                Owners only: members see the in-development page.{' '}
                <button type="button" onClick={onViewComingSoon} className="text-violet-600 dark:text-violet-300 hover:underline">
                  View it
                </button>
              </span>
            ) : null}
            <button
              type="button"
              onClick={onViewDashboard}
              className="text-xs text-violet-600 dark:text-violet-300 hover:underline"
            >
              Owner preview: view dashboard →
            </button>
          </div>
        ) : null}

        <div className="text-center">
          <SetterGraphic />
          <h2 className="mt-6 text-3xl font-extrabold text-gray-900 dark:text-gray-100">SWEEP Setter</h2>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400 digitized-text">
            An AI setter that books calls from your DMs while you sleep.
          </p>
        </div>

        <div className="flex flex-col md:flex-row items-center justify-center gap-10">
          <PhoneDemo />

          <div className="glass-card neon-glow p-6 space-y-5 w-full max-w-sm">
            <ul className="space-y-2.5 text-left">
              {FEATURES.map((f) => (
                <li key={f} className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
                  <svg
                    className="h-4 w-4 mt-0.5 flex-shrink-0 text-emerald-500"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                  </svg>
                  {f}
                </li>
              ))}
            </ul>

            <div className="border-t border-white/10 pt-5">
              {owned ? (
                <p className="text-sm text-gray-600 dark:text-gray-400 text-center">
                  This organization already has SWEEP Setter.
                </p>
              ) : status.can_manage ? (
                <div className="flex flex-col items-center gap-2">
                  <stripe-buy-button
                    buy-button-id={BUY_BUTTON_ID}
                    publishable-key={BUY_BUTTON_PK}
                    client-reference-id={status.client_reference_id}
                    customer-email={status.customer_email || undefined}
                  />
                  <p className="text-[11px] text-gray-500 dark:text-gray-400 text-center">
                    Live about 15 minutes after checkout. Cancel any time.
                  </p>
                </div>
              ) : (
                <p className="text-sm text-gray-600 dark:text-gray-400 text-center">
                  Ask an admin or owner of your organization to start SWEEP Setter.
                </p>
              )}

              {onStartDemo && !owned ? (
                <div className="mt-4 pt-4 border-t border-dashed border-violet-500/30 text-center space-y-1.5">
                  <button
                    type="button"
                    onClick={() => void startDemo()}
                    disabled={demoBusy}
                    className="text-xs font-semibold text-violet-600 dark:text-violet-300 hover:underline disabled:opacity-50"
                  >
                    {demoBusy ? 'Starting…' : 'Owner: start onboarding without payment →'}
                  </button>
                  <p className="text-[10px] text-gray-500 dark:text-gray-400">
                    Creates a real setter for this organization. Reset it from the tab when you&apos;re done.
                  </p>
                  {demoError ? <p className="text-[11px] text-red-600 dark:text-red-400">{demoError}</p> : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
