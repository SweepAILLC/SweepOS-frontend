'use client';

import type { OfferEntry, OfferLadder, ReferralOffer } from '@/lib/offerLadder';
import type { SectionProps } from './types';

export default function OffersSection({ profile, update }: SectionProps) {
  // ── Offer ladder helpers ──
  const updateLadder = (next: OfferLadder) => update('offer_ladder', { version: 1, ...next });

  const updateCoreOffer = (field: keyof OfferEntry, value: string) => {
    const ladder = profile.offer_ladder || {};
    const core = { ...(ladder.core_offer || {}), [field]: value };
    updateLadder({ ...ladder, core_offer: core });
  };

  const addLadderItem = (kind: 'upsells') => {
    const ladder = profile.offer_ladder || {};
    const items = [...(ladder[kind] || []), { name: '', promise: '' } as OfferEntry];
    updateLadder({ ...ladder, [kind]: items });
  };

  const updateLadderItem = (
    kind: 'upsells',
    idx: number,
    field: keyof OfferEntry,
    value: string | string[],
  ) => {
    const ladder = profile.offer_ladder || {};
    const items = [...(ladder[kind] || [])];
    items[idx] = { ...(items[idx] || {}), [field]: value };
    updateLadder({ ...ladder, [kind]: items });
  };

  const removeLadderItem = (kind: 'upsells', idx: number) => {
    const ladder = profile.offer_ladder || {};
    const items = (ladder[kind] || []).filter((_, i) => i !== idx);
    updateLadder({ ...ladder, [kind]: items });
  };

  const updateReferralOffer = (field: keyof ReferralOffer, value: string) => {
    const ladder = profile.offer_ladder || {};
    const referral = { ...(ladder.referral_offer || {}), [field]: value };
    updateLadder({ ...ladder, referral_offer: referral });
  };

  return (
      <>
        <div>
          <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Offers & Ladder</h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Define your core offer plus any upsells, add-ons, and referral offer. Performance ROI rows
            will prescribe the best fit when a client&apos;s buying signals match — and the AI will tailor
            pitch language using each client&apos;s prospect voice profile.
          </p>
        </div>

        {/* Core offer */}
        <div className="rounded-lg border border-violet-500/30 bg-violet-500/5 p-4 space-y-3">
          <div>
            <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Core offer</h4>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">
              The flagship thing you sell. Used as the default prescription for active clients without a
              stronger signal.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={profile.offer_ladder?.core_offer?.name || ''}
              onChange={(e) => updateCoreOffer('name', e.target.value)}
              placeholder="Name (e.g. Inner Circle 12-week 1:1)"
              className="px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
            <input
              type="text"
              value={profile.offer_ladder?.core_offer?.price_terms || ''}
              onChange={(e) => updateCoreOffer('price_terms', e.target.value)}
              placeholder="Price / terms (e.g. $9k or 3x $3.5k)"
              className="px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
          </div>
          <textarea
            value={profile.offer_ladder?.core_offer?.promise || ''}
            onChange={(e) => updateCoreOffer('promise', e.target.value)}
            rows={2}
            placeholder="Promise / outcome (e.g. Add $10k MRR in 90 days with a single repeatable offer)"
            className="w-full px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <textarea
              value={profile.offer_ladder?.core_offer?.ideal_for || ''}
              onChange={(e) => updateCoreOffer('ideal_for', e.target.value)}
              rows={2}
              placeholder="Ideal for (audience + their situation)"
              className="w-full px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
            <textarea
              value={profile.offer_ladder?.core_offer?.not_for || ''}
              onChange={(e) => updateCoreOffer('not_for', e.target.value)}
              rows={2}
              placeholder="Not for (who you'd turn away)"
              className="w-full px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
          </div>
        </div>

        {/* Upsells and add-ons */}
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Upsells and add-ons</h4>
              <p className="text-[11px] text-gray-500 dark:text-gray-400">
                Expansion and complementary offers matched to each client&apos;s goals and signals. Add the
                triggers and guardrails that make each option the right fit.
              </p>
            </div>
            <button
              type="button"
              onClick={() => addLadderItem('upsells')}
              className="text-xs text-emerald-700 dark:text-emerald-300 hover:underline whitespace-nowrap"
            >
              + Add upsell or add-on
            </button>
          </div>
          {(profile.offer_ladder?.upsells || []).length === 0 && (
            <p className="text-xs text-gray-400 dark:text-gray-500">
              None yet. Add relevant next-step offers or complementary services.
            </p>
          )}
          {(profile.offer_ladder?.upsells || []).map((u, idx) => (
            <div key={idx} className="rounded-md border border-gray-200 dark:border-white/10 p-3 space-y-2">
              <div className="flex items-start gap-2">
                <input
                  type="text"
                  value={u.name || ''}
                  onChange={(e) => updateLadderItem('upsells', idx, 'name', e.target.value)}
                  placeholder="Name (e.g. Done-with-you sprint)"
                  className="flex-1 px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <input
                  type="text"
                  value={u.price_terms || ''}
                  onChange={(e) => updateLadderItem('upsells', idx, 'price_terms', e.target.value)}
                  placeholder="Price / terms"
                  className="w-40 px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => removeLadderItem('upsells', idx)}
                  className="mt-1 p-1.5 text-gray-400 hover:text-red-500"
                  title="Remove"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <textarea
                value={u.promise || ''}
                onChange={(e) => updateLadderItem('upsells', idx, 'promise', e.target.value)}
                rows={2}
                placeholder="Promise / outcome of this offer"
                className="w-full px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <input
                type="text"
                value={(u.triggers || []).join(', ')}
                onChange={(e) =>
                  updateLadderItem(
                    'upsells',
                    idx,
                    'triggers',
                    e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  )
                }
                placeholder="Triggers (comma-separated, e.g. wants done-for-you, hit revenue ceiling, ready to hire)"
                className="w-full px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <textarea
                  value={u.ideal_for || ''}
                  onChange={(e) => updateLadderItem('upsells', idx, 'ideal_for', e.target.value)}
                  rows={2}
                  placeholder="Who it's for"
                  className="w-full px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <textarea
                  value={u.contraindications || ''}
                  onChange={(e) => updateLadderItem('upsells', idx, 'contraindications', e.target.value)}
                  rows={2}
                  placeholder="Skip if (e.g. still pre-product, cashflow tight)"
                  className="w-full px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>
          ))}
        </div>

        {/* Referral offer */}
        <div className="rounded-lg border border-sky-500/30 bg-sky-500/5 p-4 space-y-3">
          <div>
            <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Referral offer</h4>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">
              Prescribed to active clients with a testimonial-class win or referral intent on their last call.
            </p>
          </div>
          <input
            type="text"
            value={profile.offer_ladder?.referral_offer?.incentive || ''}
            onChange={(e) => updateReferralOffer('incentive', e.target.value)}
            placeholder="Incentive (e.g. 1 month free for both, $500 cash, lifetime upgrade)"
            className="w-full px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
          <input
            type="text"
            value={profile.offer_ladder?.referral_offer?.eligibility || ''}
            onChange={(e) => updateReferralOffer('eligibility', e.target.value)}
            placeholder="Eligibility (e.g. active 60+ days, on a paying plan)"
            className="w-full px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
          <textarea
            value={profile.offer_ladder?.referral_offer?.ask_script_hints || ''}
            onChange={(e) => updateReferralOffer('ask_script_hints', e.target.value)}
            rows={3}
            placeholder="Ask-script hints — how you'd phrase the referral request to feel natural for this client"
            className="w-full px-3 py-2 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>
      </>
  );
}
