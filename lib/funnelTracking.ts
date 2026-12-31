/**
 * Copy-ready setup values for funnels hosted outside Sweep (GoHighLevel today).
 * Tracking snippets come from the backend: see components/funnels/TrackingSnippet.
 */

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000').replace(/\/$/, '');

export const GHL_WEBHOOK_SECRET_HEADER = 'x-ghl-webhook-secret';

export function ghlWebhookUrl(orgId: string, apiBase: string = API_BASE_URL): string {
  return `${apiBase}/webhooks/ghl/${orgId}`;
}

/** Events sent by the video snippet (video_play, vsl_50, video_hero_play, …). Same rule as the backend. */
export function isVideoTrackingEvent(eventName: string | undefined): boolean {
  return /^(?:video|vsl)_(?:.*_)?(?:play|pause|watch_heartbeat|complete|25|50|75|90|100)$/i.test((eventName ?? '').trim());
}

/** Steps the page reports itself with sweepStep(); page views and videos have their own snippets. */
export function isQuestionStep(eventName: string): boolean {
  return !eventName.startsWith('view:') && !isVideoTrackingEvent(eventName);
}
