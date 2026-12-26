/** Display-name helpers for team lists (Organic team cards, Needs attention, Rep filter). */

const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

/**
 * The email to show beside a person's name, or null. Shown only when someone else on the list
 * has the same name (case and spacing ignored) but a different email, so the two can be told
 * apart. One person with two accounts under the same email gets nothing: it wouldn't help.
 */
export function disambiguatingEmail(
  person: { user_id: string; name: string },
  all: ReadonlyArray<{ user_id: string; name: string }>,
  emailById: Readonly<Record<string, string | null | undefined>> | undefined,
): string | null {
  const email = emailById?.[person.user_id] ?? null;
  if (!email) return null;
  const name = norm(person.name);
  const clash = all.some(
    (o) => o.user_id !== person.user_id && norm(o.name) === name && norm(emailById?.[o.user_id]) !== norm(email),
  );
  return clash ? email : null;
}
