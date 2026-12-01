'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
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
  { from: 'lead', text: 'saw your reel about cutting without cardio. how much is coaching?' },
  { from: 'setter', text: 'haha appreciate you 🙌 depends a bit on where you’re starting tbh' },
  { from: 'setter', text: 'what’s the one thing you want to change in the next 90 days?' },
  { from: 'lead', text: 'drop ~15lbs before summer. keep stalling on my own' },
  { from: 'setter', text: 'that stall is super common, usually an easy fix once I see what you’re doing' },
  { from: 'setter', text: 'quick call is easiest. I’ve got Tue 1:00pm or Wed 4:30pm, which works?' },
  { from: 'lead', text: 'tue works' },
  { from: 'event', text: 'Call booked · Tue 1:00 PM · added to your calendar' },
];

function DemoConversation() {
  const [shown, setShown] = useState(1);
  const [run, setRun] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setShown(1);
    const timers = DEMO.slice(1).map((_, i) => window.setTimeout(() => setShown(i + 2), 1300 * (i + 1)));
    return () => timers.forEach(clearTimeout);
  }, [run]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [shown]);

  const typing = shown < DEMO.length && DEMO[shown].from === 'setter';

  return (
    <div className="glass-card rounded-2xl border border-white/10 overflow-hidden w-full max-w-sm mx-auto">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-white/10">
        <div className="h-8 w-8 rounded-full bg-gradient-to-br from-violet-500 to-sky-500" aria-hidden />
        <div>
          <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">your.coaching</p>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">Instagram DM · SWEEP Setter replying as you</p>
        </div>
      </div>
      <div ref={scroller} className="h-80 overflow-y-auto px-3 py-3 space-y-2" aria-live="polite">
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
                className={`max-w-[80%] text-sm px-3 py-2 rounded-2xl ${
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
        {typing ? (
          <div className="flex justify-end">
            <span className="text-xs text-gray-500 px-3 py-2">typing…</span>
          </div>
        ) : null}
      </div>
      <div className="px-4 py-2 border-t border-white/10 flex justify-between items-center">
        <span className="text-[11px] text-gray-500 dark:text-gray-400">Example conversation</span>
        <button
          type="button"
          onClick={() => setRun((r) => r + 1)}
          className="text-xs text-violet-600 dark:text-violet-300 hover:underline"
        >
          Replay
        </button>
      </div>
    </div>
  );
}

const FEATURES: { title: string; body: string }[] = [
  { title: 'Sounds like you', body: 'Trained on your own DMs, so replies are short, casual and in your voice.' },
  { title: 'Replies like a human', body: 'Answers in under 90 seconds, with timing that matches how people type.' },
  { title: 'Books the call', body: 'Offers times and books straight into Calendly, Cal.com or GoHighLevel.' },
  { title: 'Follows up', body: 'Checks back in on a schedule so no lead goes cold.' },
  { title: 'Comments become DMs', body: 'A keyword comment gets a public reply and a private DM.' },
  { title: 'Steps back when you type', body: 'Jump into any thread and it stops. It skips friends and family too.' },
  { title: 'Voice notes and media', body: 'Sends your own voice notes, photos and videos when they fit.' },
  { title: 'Instagram, Facebook, iMessage', body: 'Connects through Meta’s official API.' },
];

const COMPARE: { row: string; human: string; ai: string }[] = [
  { row: 'Monthly cost', human: '$2,000+', ai: 'A fixed monthly plan' },
  { row: 'Hours', human: 'Business hours', ai: '24/7, including midnight' },
  { row: 'Lead to call', human: '10–20%', ai: '30–40%' },
  { row: 'Sick days and commission', human: 'Yes', ai: 'None' },
];

const STEPS = [
  { title: 'Start below', body: 'Check out securely with Stripe.' },
  { title: 'We build your setter', body: 'Your account is ready in about 15 minutes. This tab updates on its own.' },
  {
    title: 'Connect and train',
    body: 'Open setter settings to connect Instagram and your calendar, and teach it your voice.',
  },
  { title: 'Watch it book', body: 'Leads, bookings and shows land here and in your KPI snapshot automatically.' },
];

const FAQ: { q: string; a: string }[] = [
  {
    q: 'Will leads know it is AI?',
    a: 'It is trained on real coaching conversations and on your own messages, so it writes the way you do: short, casual and moving toward a call.',
  },
  { q: 'What if I want to reply myself?', a: 'Type in any conversation and the setter steps back from that thread.' },
  {
    q: 'Where do I see results?',
    a: 'Right here in this tab, and in Team KPIs: leads, conversations and bookings fill in your daily numbers without anyone logging them.',
  },
  { q: 'Can I cancel?', a: 'Yes. Cancel the subscription any time and the setter stops at the end of the period.' },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">{title}</h2>
      {children}
    </section>
  );
}

function Checkout({ status }: { status: SweepSetterStatus }) {
  useStripeBuyButtonScript();
  if (!status.can_manage) {
    return (
      <p className="text-sm text-gray-600 dark:text-gray-300">
        Ask an admin or owner of your organization to start SWEEP Setter.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <stripe-buy-button
        buy-button-id={BUY_BUTTON_ID}
        publishable-key={BUY_BUTTON_PK}
        client-reference-id={status.client_reference_id}
        customer-email={status.customer_email || undefined}
      />
      <p className="text-[11px] text-gray-500 dark:text-gray-400">
        Billed by Sweep through Stripe. Your setter is linked to this organization.
      </p>
    </div>
  );
}

export default function SweepSetterOffer({ status }: { status: SweepSetterStatus }) {
  return (
    <div className="space-y-8 max-w-5xl">
      <div className="grid lg:grid-cols-2 gap-8 items-center">
        <div className="space-y-4">
          <span className="inline-block text-[11px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-600 dark:text-violet-300">
            SWEEP Setter
          </span>
          <h1 className="text-3xl font-bold leading-tight text-gray-900 dark:text-gray-100">
            An AI setter that books calls from your DMs while you sleep.
          </h1>
          <p className="text-gray-600 dark:text-gray-300">
            It replies to your Instagram, Facebook and iMessage leads in your voice, follows up, and books calls into
            your calendar around the clock, without a $2,000-a-month human setter.
          </p>
          <div className="grid grid-cols-3 gap-3">
            {[
              { k: '40%', v: 'more calls booked' },
              { k: '20x', v: 'cheaper than a human setter' },
              { k: '<90s', v: 'reply time' },
            ].map((s) => (
              <div key={s.k} className="glass-card rounded-xl border border-white/10 p-3">
                <p className="text-xl font-bold text-gray-900 dark:text-gray-100">{s.k}</p>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">{s.v}</p>
              </div>
            ))}
          </div>
          <Checkout status={status} />
        </div>
        <DemoConversation />
      </div>

      <Section title="Everything a setter does, without the setter">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="glass-card rounded-xl border border-white/10 p-4">
              <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">{f.title}</p>
              <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">{f.body}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Human setter vs SWEEP Setter">
        <div className="glass-card rounded-xl border border-white/10 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-gray-500 dark:text-gray-400">
                <th className="px-4 py-2 font-medium">
                  <span className="sr-only">Compare</span>
                </th>
                <th className="px-4 py-2 font-medium">Human setter</th>
                <th className="px-4 py-2 font-medium text-violet-600 dark:text-violet-300">SWEEP Setter</th>
              </tr>
            </thead>
            <tbody>
              {COMPARE.map((r) => (
                <tr key={r.row} className="border-t border-white/10">
                  <td className="px-4 py-2 text-gray-600 dark:text-gray-300">{r.row}</td>
                  <td className="px-4 py-2 text-gray-500 dark:text-gray-400">{r.human}</td>
                  <td className="px-4 py-2 font-medium text-gray-900 dark:text-gray-100">{r.ai}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="How it works">
        <ol className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="glass-card rounded-xl border border-white/10 p-4">
              <span className="text-xs font-semibold text-violet-600 dark:text-violet-300">Step {i + 1}</span>
              <p className="mt-1 text-sm font-semibold text-gray-900 dark:text-gray-100">{s.title}</p>
              <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">{s.body}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="Questions">
        <div className="space-y-2">
          {FAQ.map((f) => (
            <details key={f.q} className="glass-card rounded-xl border border-white/10 px-4 py-3">
              <summary className="cursor-pointer text-sm font-medium text-gray-900 dark:text-gray-100">{f.q}</summary>
              <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">{f.a}</p>
            </details>
          ))}
        </div>
      </Section>

      <div className="glass-card rounded-2xl border border-violet-500/30 p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <p className="text-lg font-semibold text-gray-900 dark:text-gray-100">Ready to stop living in your DMs?</p>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            Your setter is ready about 15 minutes after checkout.
          </p>
        </div>
        <Checkout status={status} />
      </div>
    </div>
  );
}
