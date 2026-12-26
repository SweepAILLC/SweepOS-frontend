'use client';

import { useState, type KeyboardEvent } from 'react';

const MAX_TRIGGERS = 12;

/** Chip input for offer triggers: type a phrase, press Enter or comma to add it. */
export default function TriggerInput({
  value,
  onChange,
  placeholder,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState('');
  const items = value.filter((t) => t.trim());

  const commit = () => {
    const t = draft.trim().replace(/,$/, '').trim();
    if (!t || items.length >= MAX_TRIGGERS) return;
    if (!items.some((x) => x.toLowerCase() === t.toLowerCase())) onChange([...items, t]);
    setDraft('');
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      commit();
    } else if (e.key === 'Backspace' && !draft && items.length) {
      onChange(items.slice(0, -1));
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-md glass-input px-2 py-1.5 focus-within:ring-2 focus-within:ring-primary-500">
      {items.map((t, i) => (
        <span
          key={`${t}-${i}`}
          className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-900 dark:text-emerald-100"
        >
          {t}
          <button
            type="button"
            onClick={() => onChange(items.filter((_, j) => j !== i))}
            className="text-emerald-700/70 hover:text-emerald-900 dark:text-emerald-300/70 dark:hover:text-emerald-100"
            aria-label={`Remove trigger ${t}`}
          >
            ×
          </button>
        </span>
      ))}
      <input
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={commit}
        disabled={items.length >= MAX_TRIGGERS}
        placeholder={items.length ? '' : placeholder}
        className="min-w-[10rem] flex-1 bg-transparent py-0.5 text-sm outline-none"
        aria-label="Add a trigger"
      />
    </div>
  );
}
