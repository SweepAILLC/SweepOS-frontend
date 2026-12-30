/**
 * `?sub=` parsers for tabs whose sub-views are picked from the sidebar.
 *
 * They live here, not in the panels, so the shell (Navbar, pages/index) can read
 * the URL without pulling each panel's code into the first bundle.
 */

/** Sales (?tab=call_library): Overview | Reps | Call Library. */
export type SalesDataSub = 'dashboard' | 'reps' | 'library';

export function parseSalesDataSub(raw: string | string[] | undefined): SalesDataSub {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return v === 'library' || v === 'reps' ? v : 'dashboard';
}

/** Marketing (?tab=content_studio): Organic | Ads | Content Engine. */
export type MarketingSub = 'organic' | 'ads' | 'content_engine';

export function parseMarketingSub(raw: string | string[] | undefined): MarketingSub {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return v === 'ads' || v === 'content_engine' ? v : 'organic';
}

/** Consulting Program (?tab=org_portal): Roadmap | Learning | Book a Call. */
export type PortalSection = 'roadmap' | 'learning' | 'book_call';

/** Anything unknown falls back to the roadmap. */
export function parsePortalSection(raw: unknown): PortalSection {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return v === 'learning' || v === 'book_call' || v === 'roadmap' ? v : 'roadmap';
}

/**
 * Home (`?tab=terminal&sub=`): Overview is the default and has no sub in the URL.
 * The old `sub=bookings` section moved to the Calendar tab's List view (see pages/index.tsx).
 */
export type HomeSub = 'overview' | 'money';
export function parseHomeSub(raw: unknown): HomeSub {
  const v = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw[0] : '';
  return v === 'money' ? v : 'overview';
}
