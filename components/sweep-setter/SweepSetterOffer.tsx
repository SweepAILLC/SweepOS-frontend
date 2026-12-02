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

function DemoConversation() {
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

  return (
    <div className="glass-card rounded-2xl border border-white/10 overflow-hidden text-left">
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          <span className="h-6 w-6 rounded-full bg-gradient-to-br from-violet-500 to-sky-500 flex-shrink-0" aria-hidden />
          <span className="text-xs text-gray-500 dark:text-gray-400 truncate">Instagram DM · replying as you</span>
        </div>
        <button
          type="button"
          onClick={() => setRun((r) => r + 1)}
          disabled={!done}
          className="text-[11px] text-violet-600 dark:text-violet-300 hover:underline disabled:opacity-0"
        >
          Replay
        </button>
      </div>
      <div ref={scroller} className="h-52 overflow-y-auto px-3 py-3 space-y-2" aria-live="polite">
        {DEMO.slice(0, shown).map((m, i) =>
          m.from === 'event' ? (
            <div key={i} className="flex justify-center pt-1">
              <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                ✓ {m.text}
              </span>
            </div>
          ) : (
            <div key={i} className={`flex ${m.from === 'setter' ? 'justify-end' : 'justify-start'}`}>
              <p
                className={`max-w-[80%] text-[13px] leading-snug px-3 py-1.5 rounded-2xl ${
                  m.from === 'setter'
                    ? 'bg-violet-600 text-white rounded-br-md'
                    : 'bg-gray-200 dark:bg-white/10 text-gray-900 dark:text-gray-100 rounded-bl-md'
                }`}
              >
                {m.text}
              </p>
            </div>
          ),
        )}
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
}: {
  status: SweepSetterStatus;
  /** Owner preview only: switch back to the dashboard. */
  onViewDashboard?: () => void;
}) {
  useStripeBuyButtonScript();

  return (
    <div className="min-h-[calc(100vh-1.5rem)] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-6 text-center">
        {onViewDashboard ? (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onViewDashboard}
              className="text-xs text-violet-600 dark:text-violet-300 hover:underline"
            >
              Owner preview: view dashboard →
            </button>
          </div>
        ) : null}

        <div>
          <SetterGraphic />
          <h2 className="mt-6 text-3xl font-extrabold text-gray-900 dark:text-gray-100">SWEEP Setter</h2>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400 digitized-text">
            An AI setter that books calls from your DMs while you sleep.
          </p>
        </div>

        <DemoConversation />

        <div className="glass-card neon-glow p-6 space-y-5">
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-left">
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
            {status.can_manage ? (
              <div className="flex flex-col items-center gap-2">
                <stripe-buy-button
                  buy-button-id={BUY_BUTTON_ID}
                  publishable-key={BUY_BUTTON_PK}
                  client-reference-id={status.client_reference_id}
                  customer-email={status.customer_email || undefined}
                />
                <p className="text-[11px] text-gray-500 dark:text-gray-400">
                  Live about 15 minutes after checkout. Cancel any time.
                </p>
              </div>
            ) : (
              <p className="text-sm text-gray-600 dark:text-gray-400">
                Ask an admin or owner of your organization to start SWEEP Setter.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
