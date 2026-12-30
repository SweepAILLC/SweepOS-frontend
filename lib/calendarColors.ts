import type { CalendarEventRow } from '@/lib/api';

/** Colours a custom event can use. Keys match the backend's CALENDAR_EVENT_COLORS. */
export const CALENDAR_EVENT_COLORS = [
  { key: 'purple', label: 'Purple', hex: '#a866ff' },
  { key: 'blue', label: 'Blue', hex: '#3b82f6' },
  { key: 'teal', label: 'Teal', hex: '#14b8a6' },
  { key: 'green', label: 'Green', hex: '#22c55e' },
  { key: 'amber', label: 'Amber', hex: '#f59e0b' },
  { key: 'orange', label: 'Orange', hex: '#f97316' },
  { key: 'red', label: 'Red', hex: '#ef4444' },
  { key: 'pink', label: 'Pink', hex: '#ec4899' },
  { key: 'gray', label: 'Gray', hex: '#94a3b8' },
] as const;

export type CalendarEventColor = (typeof CALENDAR_EVENT_COLORS)[number]['key'];

export function colorHex(key: string | null | undefined): string | null {
  return CALENDAR_EVENT_COLORS.find((c) => c.key === key)?.hex ?? null;
}

/** The internal holder of events with no lead (never a real contact). Mirrors the backend check. */
export function isCalendarPlaceholderEmail(email: string | null | undefined): boolean {
  return !!email && email.startsWith('calendar-events-') && email.endsWith('@internal.sweep.local');
}

/** A custom colour applies to Sweep-made events that aren't cancelled; synced bookings keep status colours. */
export function customColorHex(row: Pick<CalendarEventRow, 'provider' | 'cancelled' | 'color'>): string | null {
  if (row.provider !== 'manual' || row.cancelled) return null;
  return colorHex(row.color);
}
