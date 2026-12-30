/** The viewer's IANA time zone, e.g. "America/Los_Angeles". Calendar times are shown in it. */
export function viewerTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** Short name of a zone at a moment, e.g. "PST" or "GMT+1" (daylight saving is taken into account). */
export function timeZoneAbbr(timeZone: string = viewerTimeZone(), at: Date = new Date()): string {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName');
    return part?.value || timeZone;
  } catch {
    return timeZone;
  }
}

/** "America/Los Angeles (PST)": the zone and its short name at that moment. */
export function timeZoneLabel(timeZone: string = viewerTimeZone(), at: Date = new Date()): string {
  const abbr = timeZoneAbbr(timeZone, at);
  const name = timeZone.replace(/_/g, ' ');
  return abbr && abbr !== timeZone ? `${name} (${abbr})` : name;
}

/** A moment's local time in another zone, e.g. "Tue 6:00 PM GMT", or null if the zone is unknown. */
export function timeInZone(value: string | Date, timeZone: string): string | null {
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return null;
  try {
    return d.toLocaleString('en-US', {
      timeZone,
      weekday: 'short',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    });
  } catch {
    return null;
  }
}
