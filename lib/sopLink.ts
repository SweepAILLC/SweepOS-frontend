/**
 * Shareable SOP links: `/?sop=<resource_id>` opens the SOP library drawer on that SOP.
 *
 * The id is also kept in sessionStorage so it survives the redirect to /login (and the
 * Google OAuth round trip) when the person opening the link is signed out.
 */

export const SOP_LINK_PARAM = 'sop';
const PENDING_KEY = 'sweep:pending-sop';

export function sopLinkUrl(resourceId: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/?${SOP_LINK_PARAM}=${encodeURIComponent(resourceId)}`;
}

function sopIdFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const id = new URLSearchParams(window.location.search).get(SOP_LINK_PARAM);
  return id && id.trim() ? id.trim() : null;
}

/** Remember the SOP in the current URL so it is still there after signing in. */
export function captureSopLinkFromUrl(): void {
  const id = sopIdFromUrl();
  if (!id) return;
  try {
    sessionStorage.setItem(PENDING_KEY, id);
  } catch {
    /* storage unavailable: the URL param alone still works when already signed in */
  }
}

/** The SOP a shared link asked to open, from the URL or from before a login redirect. */
export function peekPendingSopLink(): string | null {
  const fromUrl = sopIdFromUrl();
  if (fromUrl) return fromUrl;
  try {
    return sessionStorage.getItem(PENDING_KEY);
  } catch {
    return null;
  }
}

export function clearPendingSopLink(): void {
  try {
    sessionStorage.removeItem(PENDING_KEY);
  } catch {
    /* ignore */
  }
}
