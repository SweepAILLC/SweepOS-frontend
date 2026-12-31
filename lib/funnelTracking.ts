/**
 * Copy-ready setup values for funnels hosted outside Sweep (GoHighLevel today).
 * Tracking snippets come from the backend: see components/funnels/TrackingSnippet.
 */

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000').replace(/\/$/, '');

export const GHL_WEBHOOK_SECRET_HEADER = 'x-ghl-webhook-secret';

export function ghlWebhookUrl(orgId: string, apiBase: string = API_BASE_URL): string {
  return `${apiBase}/webhooks/ghl/${orgId}`;
}
