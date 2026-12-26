'use client';

import { useRef, useState } from 'react';
import type { OfferEntry, OfferLadder, ReferralOffer } from '@/lib/offerLadder';
import TriggerInput from './TriggerInput';
import type { SectionProps } from './types';

const MAX_UPSELLS = 10;

const inputCls =
  'w-full px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary-500';

function hasContent(o: OfferEntry | undefined): boolean {
  return !!(o && ((o.name || '').trim() || (o.promise || '').trim()));
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
    </svg>
  );
}

/** Collapsed summary of one offer: name, price, promise, and when the AI suggests it. */
function OfferSummary({ offer, when, placeholder }: { offer: OfferEntry; when: string; placeholder: string }) {
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-baseline gap-2">
        <p className="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate">
          {(offer.name || '').trim() || <span className="text-gray-400 dark:text-gray-500 font-normal">{placeholder}</span>}
        </p>
        {(offer.price_terms || '').trim() ? (
          <span className="text-xs tabular-nums text-gray-600 dark:text-gray-300">{offer.price_terms}</span>
        ) : null}
      </div>
      {(offer.promise || '').trim() ? (
        <p className="mt-0.5 text-xs text-gray-600 dark:text-gray-300 line-clamp-2">{offer.promise}</p>
      ) : null}
      <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">{when}</p>
    </div>
  );
}

export default function OffersSection({ profile, update }: SectionProps) {
  const ladder: OfferLadder = profile.offer_ladder || {};
  const core = ladder.core_offer || {};
  const upsells = ladder.upsells || [];
  const referral = ladder.referral_offer || {};

  // Which cards are open for editing. New, empty offers start open.
  const [coreOpen, setCoreOpen] = useState(!hasContent(core));
  const [referralOpen, setReferralOpen] = useState(!(referral.incentive || '').trim());
  const [openRungs, setOpenRungs] = useState<boolean[]>(() => upsells.map((u) => !hasContent(u)));
  // Stable key per rung: moves with the rung so per-rung UI state (a half-typed trigger) follows its offer.
  const nextKey = useRef(0);
  const newKey = () => `rung-${nextKey.current++}`;
  const [rungKeys, setRungKeys] = useState<string[]>(() => upsells.map(() => newKey()));
  const keyFor = (idx: number) => rungKeys[idx] ?? `rung-fallback-${idx}`;

  const setLadder = (next: OfferLadder) => update('offer_ladder', { ...next, version: 2 });

  const setCore = (field: keyof OfferEntry, value: string) =>
    setLadder({ ...ladder, core_offer: { ...core, [field]: value } });

  const setReferral = (field: keyof ReferralOffer, value: string) =>
    setLadder({ ...ladder, referral_offer: { ...referral, [field]: value } });

  const setUpsell = (idx: number, patch: Partial<OfferEntry>) => {
    const items = [...upsells];
    items[idx] = { ...(items[idx] || {}), ...patch };
    setLadder({ ...ladder, upsells: items });
  };

  const addUpsell = () => {
    if (upsells.length >= MAX_UPSELLS) return;
    setLadder({ ...ladder, upsells: [...upsells, { name: '', promise: '', triggers: [] }] });
    setOpenRungs((prev) => [...prev, true]);
    setRungKeys((prev) => [...prev, newKey()]);
  };

  const removeUpsell = (idx: number) => {
    setLadder({ ...ladder, upsells: upsells.filter((_, i) => i !== idx) });
    setOpenRungs((prev) => prev.filter((_, i) => i !== idx));
    setRungKeys((prev) => prev.filter((_, i) => i !== idx));
  };

  /** Swap a rung with its neighbour. Index 0 sits right above the core offer. */
  const moveUpsell = (idx: number, dir: 1 | -1) => {
    const to = idx + dir;
    if (to < 0 || to >= upsells.length) return;
    const items = [...upsells];
    [items[idx], items[to]] = [items[to], items[idx]];
    setLadder({ ...ladder, upsells: items });
    const swap = <T,>(prev: T[]) => {
      const next = [...prev];
      [next[idx], next[to]] = [next[to], next[idx]];
      return next;
    };
    setOpenRungs(swap);
    setRungKeys(swap);
  };

  const toggleRung = (idx: number) =>
    setOpenRungs((prev) => {
      const next = [...prev];
      next[idx] = !next[idx];
      return next;
    });

  const upsellWhen = (u: OfferEntry) => {
    const t = (u.triggers || []).filter(Boolean);
    if (t.length === 0) return 'Add triggers so the AI knows when to suggest this.';
    return `Suggested when a client ${t.slice(0, 3).join(', ')}${t.length > 3 ? ', …' : ''}.`;
  };

  // Highest rung first, so the ladder reads top to bottom down to the core offer.
  const rungOrder = upsells.map((_, i) => i).reverse();

  return (
    <>
      <div>
        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Offers & Ladder</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          What you sell, from your core offer up to the next steps a client can take. The AI recommends the offer
          whose triggers match what a client says on their calls.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
        {/* The ladder: upsells stacked above the core offer */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Next steps ({upsells.length}/{MAX_UPSELLS})
            </p>
            <button
              type="button"
              onClick={addUpsell}
              disabled={upsells.length >= MAX_UPSELLS}
              className="text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:underline disabled:opacity-40"
            >
              + Add upsell or add-on
            </button>
          </div>

          {upsells.length === 0 ? (
            <p className="rounded-lg border border-dashed border-gray-300 dark:border-white/15 px-4 py-3 text-xs text-gray-500 dark:text-gray-400">
              No next steps yet. Add the offer a happy client should move to after your core offer.
            </p>
          ) : (
            <ol className="space-y-2" aria-label="Upsells and add-ons, highest first">
              {rungOrder.map((idx) => {
                const u = upsells[idx];
                const open = !!openRungs[idx];
                return (
                  <li
                    key={keyFor(idx)}
                    className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-3"
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className="mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200"
                        aria-label={`Rung ${idx + 1}`}
                      >
                        {idx + 1}
                      </span>
                      <div className="flex-1 min-w-0">
                        <OfferSummary offer={u} when={upsellWhen(u)} placeholder="Untitled offer" />
                      </div>
                      <div className="flex items-center gap-0.5 text-gray-400">
                        <button
                          type="button"
                          onClick={() => moveUpsell(idx, 1)}
                          disabled={idx === upsells.length - 1}
                          className="p-1 hover:text-gray-700 dark:hover:text-gray-200 disabled:opacity-30"
                          aria-label="Move up the ladder"
                          title="Move up"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          onClick={() => moveUpsell(idx, -1)}
                          disabled={idx === 0}
                          className="p-1 hover:text-gray-700 dark:hover:text-gray-200 disabled:opacity-30"
                          aria-label="Move down the ladder"
                          title="Move down"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleRung(idx)}
                          aria-expanded={open}
                          className="ml-1 inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10"
                        >
                          {open ? 'Done' : 'Edit'}
                          <ChevronIcon open={open} />
                        </button>
                      </div>
                    </div>

                    {open ? (
                      <div className="space-y-2 pl-9">
                        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_10rem] gap-2">
                          <input
                            type="text"
                            value={u.name || ''}
                            onChange={(e) => setUpsell(idx, { name: e.target.value })}
                            placeholder="Name (e.g. Done-with-you sprint)"
                            className={inputCls}
                            aria-label="Offer name"
                          />
                          <input
                            type="text"
                            value={u.price_terms || ''}
                            onChange={(e) => setUpsell(idx, { price_terms: e.target.value })}
                            placeholder="Price / terms"
                            className={inputCls}
                            aria-label="Price or terms"
                          />
                        </div>
                        <textarea
                          value={u.promise || ''}
                          onChange={(e) => setUpsell(idx, { promise: e.target.value })}
                          rows={2}
                          placeholder="What the client gets from it"
                          className={inputCls}
                          aria-label="Promise"
                        />
                        <div>
                          <p className="mb-1 text-xs font-medium text-gray-600 dark:text-gray-300">
                            Suggest it when a client…
                          </p>
                          <TriggerInput
                            value={u.triggers || []}
                            onChange={(triggers) => setUpsell(idx, { triggers })}
                            placeholder="e.g. wants done-for-you help, then press Enter"
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <textarea
                            value={u.ideal_for || ''}
                            onChange={(e) => setUpsell(idx, { ideal_for: e.target.value })}
                            rows={2}
                            placeholder="Who it's for"
                            className={inputCls}
                            aria-label="Who it's for"
                          />
                          <textarea
                            value={u.contraindications || ''}
                            onChange={(e) => setUpsell(idx, { contraindications: e.target.value })}
                            rows={2}
                            placeholder="Skip it if (e.g. cashflow is tight)"
                            className={inputCls}
                            aria-label="Skip it if"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => removeUpsell(idx)}
                          className="text-xs text-gray-500 hover:text-red-600 dark:text-gray-400 dark:hover:text-red-400"
                        >
                          Remove this offer
                        </button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          )}

          {/* Core offer: the base of the ladder */}
          <div className="rounded-lg border-2 border-primary-500/40 bg-primary-500/5 p-3 space-y-3">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 rounded-md bg-primary-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary-800 dark:text-primary-200">
                Core
              </span>
              <div className="flex-1 min-w-0">
                <OfferSummary
                  offer={core}
                  when="The default recommendation for clients without a stronger signal."
                  placeholder="Your core offer"
                />
              </div>
              <button
                type="button"
                onClick={() => setCoreOpen((o) => !o)}
                aria-expanded={coreOpen}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-primary-700 dark:text-primary-300 hover:bg-primary-500/10"
              >
                {coreOpen ? 'Done' : 'Edit'}
                <ChevronIcon open={coreOpen} />
              </button>
            </div>
            {coreOpen ? (
              <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_10rem] gap-2">
                  <input
                    type="text"
                    value={core.name || ''}
                    onChange={(e) => setCore('name', e.target.value)}
                    placeholder="Name (e.g. Inner Circle 12-week 1:1)"
                    className={inputCls}
                    aria-label="Core offer name"
                  />
                  <input
                    type="text"
                    value={core.price_terms || ''}
                    onChange={(e) => setCore('price_terms', e.target.value)}
                    placeholder="Price / terms"
                    className={inputCls}
                    aria-label="Core offer price or terms"
                  />
                </div>
                <textarea
                  value={core.promise || ''}
                  onChange={(e) => setCore('promise', e.target.value)}
                  rows={2}
                  placeholder="The outcome you promise (e.g. Add $10k MRR in 90 days)"
                  className={inputCls}
                  aria-label="Core offer promise"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <textarea
                    value={core.ideal_for || ''}
                    onChange={(e) => setCore('ideal_for', e.target.value)}
                    rows={2}
                    placeholder="Who it's for"
                    className={inputCls}
                    aria-label="Core offer is for"
                  />
                  <textarea
                    value={core.not_for || ''}
                    onChange={(e) => setCore('not_for', e.target.value)}
                    rows={2}
                    placeholder="Who you'd turn away"
                    className={inputCls}
                    aria-label="Core offer is not for"
                  />
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {/* Referral offer, beside the ladder */}
        <div className="rounded-lg border border-sky-500/30 bg-sky-500/5 p-3 space-y-3 self-start">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-sky-800 dark:text-sky-200">
                Referral offer
              </p>
              <p className="mt-1 text-sm font-semibold text-gray-900 dark:text-gray-100">
                {(referral.incentive || '').trim() || (
                  <span className="font-normal text-gray-400 dark:text-gray-500">What a client gets for an intro</span>
                )}
              </p>
              <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
                Suggested after a client has a win or mentions a friend who needs help.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setReferralOpen((o) => !o)}
              aria-expanded={referralOpen}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-500/10"
            >
              {referralOpen ? 'Done' : 'Edit'}
              <ChevronIcon open={referralOpen} />
            </button>
          </div>
          {referralOpen ? (
            <div className="space-y-2">
              <input
                type="text"
                value={referral.incentive || ''}
                onChange={(e) => setReferral('incentive', e.target.value)}
                placeholder="Incentive, e.g. 1 month free"
                className={inputCls}
                aria-label="Referral incentive"
              />
              <input
                type="text"
                value={referral.eligibility || ''}
                onChange={(e) => setReferral('eligibility', e.target.value)}
                placeholder="Who can refer"
                className={inputCls}
                aria-label="Referral eligibility"
              />
              <textarea
                value={referral.ask_script_hints || ''}
                onChange={(e) => setReferral('ask_script_hints', e.target.value)}
                rows={4}
                placeholder="How you'd phrase the ask so it feels natural"
                className={inputCls}
                aria-label="How you ask for referrals"
              />
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}
