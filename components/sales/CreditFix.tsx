'use client';

import { useEffect, useState } from 'react';
import { apiClient, type SalesDealCredit } from '@/lib/api';
import { formatApiError } from '@/lib/apiError';

const select =
  'w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2.5 py-1.5 text-sm text-gray-900 dark:text-gray-100';
const label = 'block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1';

const AI = 'ai';
const NONE = 'none';

function fmtDay(ymd: string) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function fmtDate(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function setterValue(c: SalesDealCredit): string {
  if (!c.setter) return NONE;
  return c.setter.ai ? AI : c.setter.user_id;
}

/** What the lead's Instagram thread in the SWEEP Setter inbox says about who set the deal. */
function DmEvidence({ c }: { c: SalesDealCredit }) {
  const dm = c.dm;
  if (!dm) {
    return (
      <p className="text-xs text-gray-500 dark:text-gray-400">
        No Instagram conversation is linked to this client in the SWEEP Setter inbox.
      </p>
    );
  }
  return (
    <div className="space-y-1 text-xs text-gray-600 dark:text-gray-400">
      <p>
        <span className="font-medium text-gray-800 dark:text-gray-200">
          Instagram{dm.username ? ` @${dm.username}` : ''}
        </span>
        {dm.first_message_at ? ` · first message ${fmtDate(dm.first_message_at)}` : ''}
        {dm.pitched_at ? ` · pitched ${fmtDate(dm.pitched_at)}` : ''}
      </p>
      <p>
        Owner when it booked: {dm.booked_by?.name ?? 'nobody'}
        {dm.owner && dm.owner.user_id !== dm.booked_by?.user_id ? ` · owner now: ${dm.owner.name}` : ''}
      </p>
      <p>
        Replies from Sweep:{' '}
        {dm.team_messages.length
          ? dm.team_messages.map((t) => `${t.name} (${t.count})`).join(', ')
          : 'none from the team'}
        {' · '}
        {dm.business_messages} from the business account outside Sweep
        {c.ai_setter_connected ? ' (SWEEP Setter or the Instagram app)' : ' (the Instagram app)'}
      </p>
    </div>
  );
}

/**
 * Admin control to fix who closed and who set one deal. Shows the SWEEP Setter (Instagram)
 * activity behind it and the setter the rules would pick. Saving moves every payment from the deal.
 */
export default function CreditFix({
  clientId,
  closeDay,
  onSaved,
  onCancel,
}: {
  clientId: string;
  closeDay: string;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [credit, setCredit] = useState<SalesDealCredit | null>(null);
  const [closer, setCloser] = useState(NONE);
  const [setter, setSetter] = useState(NONE);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    apiClient
      .getSalesDealCredit(clientId, closeDay)
      .then((c) => {
        if (!live) return;
        setCredit(c);
        setCloser(c.closer?.user_id ?? NONE);
        setSetter(setterValue(c));
      })
      .catch((e) => {
        if (live) setError(formatApiError(e));
      });
    return () => {
      live = false;
    };
  }, [clientId, closeDay]);

  if (!credit) {
    return error ? (
      <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>
    ) : (
      <p className="text-sm text-gray-500 animate-pulse">Loading deal…</p>
    );
  }

  const changed = closer !== (credit.closer?.user_id ?? NONE) || setter !== setterValue(credit);
  const samePerson = setter !== NONE && setter !== AI && setter === closer;
  const s = credit.suggested_setter;
  const suggestedValue = s.ai ? AI : s.user_id;
  const showSuggestion = !!suggestedValue && suggestedValue !== setter;
  // People who left the team still show while they hold the credit.
  const memberIds = new Set(credit.members.map((m) => m.user_id));
  const holders = [credit.closer, credit.setter && !credit.setter.ai ? credit.setter : null];
  const extra = holders.filter(
    (p): p is { user_id: string; name: string } => !!p && !!p.user_id && !memberIds.has(p.user_id)
  );
  const people = [...credit.members, ...extra];

  const save = async () => {
    if (!changed || samePerson || saving) return;
    setSaving(true);
    setError(null);
    try {
      const body: { closer?: string; setter?: string; note?: string } = {};
      if (closer !== (credit.closer?.user_id ?? NONE)) body.closer = closer;
      if (setter !== setterValue(credit)) body.setter = setter;
      if (note.trim()) body.note = note.trim();
      await apiClient.fixSalesDealCredit(clientId, closeDay, body);
      onSaved();
    } catch (e) {
      setError(formatApiError(e));
      setSaving(false);
    }
  };

  return (
    <div
      className="space-y-3 rounded-lg border border-primary-500/30 bg-primary-500/5 p-3"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onCancel();
      }}
    >
      <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">
        Fix credit: {credit.client_name} · closed {fmtDay(credit.close_day)}
      </p>

      <DmEvidence c={credit} />

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor={`closer-${clientId}`}>
            Closer
          </label>
          <select id={`closer-${clientId}`} className={select} value={closer} onChange={(e) => setCloser(e.target.value)}>
            <option value={NONE}>Nobody</option>
            {people.map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={label} htmlFor={`setter-${clientId}`}>
            Setter
          </label>
          <select id={`setter-${clientId}`} className={select} value={setter} onChange={(e) => setSetter(e.target.value)}>
            <option value={NONE}>Nobody</option>
            {credit.ai_setter_connected || setterValue(credit) === AI ? (
              <option value={AI}>SWEEP Setter (AI) · no commission</option>
            ) : null}
            {people.map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <p className="text-xs text-gray-600 dark:text-gray-400">
        {s.name ? (
          <>
            Suggested setter: <span className="font-medium text-gray-800 dark:text-gray-200">{s.name}</span>. {s.reason}
            {showSuggestion ? (
              <>
                {' '}
                <button
                  type="button"
                  onClick={() => setSetter(suggestedValue as string)}
                  className="font-medium text-primary-700 dark:text-primary-300 underline"
                >
                  Use it
                </button>
              </>
            ) : null}
          </>
        ) : (
          s.reason
        )}
      </p>

      <div>
        <label className={label} htmlFor={`note-${clientId}`}>
          Note (optional)
        </label>
        <input
          id={`note-${clientId}`}
          className={select}
          value={note}
          maxLength={500}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Why the credit changed"
        />
      </div>

      {samePerson ? (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          Same person as the closer. Someone who set and closed a deal is credited once, as closer.
        </p>
      ) : null}
      {error ? <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p> : null}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void save()}
          disabled={!changed || samePerson || saving}
          className="rounded-lg bg-primary-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save credit'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg px-3 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
        >
          Cancel
        </button>
        <span className="text-xs text-gray-500 dark:text-gray-400">Moves every payment from this deal.</span>
      </div>

      {credit.history.length ? (
        <div className="border-t border-primary-500/20 pt-2">
          <p className={label}>Changes</p>
          <ul className="space-y-0.5 text-xs text-gray-600 dark:text-gray-400">
            {credit.history.map((h, i) => (
              <li key={`${h.at}-${h.role}-${i}`}>
                {fmtDate(h.at)} · {h.role}: {h.from} → {h.to}
                {h.by ? ` · by ${h.by}` : ''}
                {h.note ? ` · “${h.note}”` : ''}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
