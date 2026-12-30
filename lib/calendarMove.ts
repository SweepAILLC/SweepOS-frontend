/** Shared rules and copy for moving bookings (Calendar tab drag, event details modal). */

export type MovableProvider = 'manual' | 'calcom';

/**
 * Manual rows move in our database, past or future. Cal.com rows are rescheduled in Cal.com,
 * so only bookings that haven't ended yet can move (a call that already happened stays put).
 */
export function isMovableBooking(
  row: {
    provider?: string | null;
    cancelled?: boolean | null;
    start_time?: string | null;
    end_time?: string | null;
  },
  now: Date = new Date()
): boolean {
  if (!row.start_time || row.cancelled) return false;
  if (row.provider === 'manual') return true;
  if (row.provider !== 'calcom') return false;
  const ends = new Date(row.end_time || row.start_time).getTime();
  return ends > now.getTime();
}

/** Cal.com won't take a booking into the past; manual rows may be logged after the fact. */
export function calcomMoveBlockReason(newStart: Date, now: Date = new Date()): string | null {
  return newStart.getTime() < now.getTime() ? "Cal.com bookings can't be moved into the past." : null;
}

const WHEN: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
};

export function formatMoveTime(value: Date | string): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  return d.toLocaleString(undefined, WHEN);
}

/** Pull a readable message out of an axios error from the move endpoint. */
export function moveErrorMessage(err: unknown): string {
  const e = err as { response?: { data?: { detail?: unknown } }; message?: string };
  const detail = e?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  return e?.message || 'Could not move the booking.';
}
