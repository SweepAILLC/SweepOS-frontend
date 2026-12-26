import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cx } from './cx';

export interface TabItem<K extends string = string> {
  key: K;
  label: ReactNode;
  /** Optional count shown after the label. */
  count?: number;
  disabled?: boolean;
}

export interface TabsProps<K extends string = string> {
  items: ReadonlyArray<TabItem<K>>;
  value: K;
  onChange: (key: K) => void;
  /** Accessible name for the tab list. */
  label: string;
  className?: string;
  /** Prefix for tab ids so a panel can use aria-labelledby={`${idPrefix}-${key}`}. Unique per instance by default. */
  idPrefix?: string;
  /** Set when each tab controls a panel with id `${panelIdPrefix}-${key}`. */
  panelIdPrefix?: string;
}

/** Underline tabs with arrow-key navigation (WAI-ARIA tabs pattern). */
export default function Tabs<K extends string = string>({
  items,
  value,
  onChange,
  label,
  className,
  idPrefix,
  panelIdPrefix,
}: TabsProps<K>) {
  const autoId = useId();
  const prefix = idPrefix ?? `tabs${autoId.replace(/:/g, '')}`;
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
    const enabled = items.map((t, i) => (t.disabled ? -1 : i)).filter((i) => i >= 0);
    if (!enabled.length) return;
    const pos = enabled.indexOf(items.findIndex((t) => t.key === value));
    let next = enabled[0];
    if (e.key === 'ArrowRight') next = enabled[(pos + 1) % enabled.length];
    else if (e.key === 'ArrowLeft') next = enabled[(pos - 1 + enabled.length) % enabled.length];
    else if (e.key === 'End') next = enabled[enabled.length - 1];
    e.preventDefault();
    onChange(items[next].key);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cx('flex gap-1 overflow-x-auto border-b border-gray-200 dark:border-white/10', className)}
    >
      {items.map((t, i) => {
        const active = t.key === value;
        return (
          <button
            key={t.key}
            ref={(el) => {
              refs.current[i] = el;
            }}
            id={`${prefix}-${t.key}`}
            aria-controls={panelIdPrefix ? `${panelIdPrefix}-${t.key}` : undefined}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            disabled={t.disabled}
            onClick={() => onChange(t.key)}
            className={cx(
              '-mb-px inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors duration-150',
              'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded-t',
              'disabled:opacity-50 disabled:cursor-not-allowed',
              active
                ? 'border-primary-600 text-primary-700 dark:border-primary-400 dark:text-primary-300'
                : 'border-transparent text-gray-600 hover:text-gray-900 hover:border-gray-300 dark:text-gray-400 dark:hover:text-gray-200',
            )}
          >
            {t.label}
            {typeof t.count === 'number' ? (
              <span
                className={cx(
                  'rounded-full px-1.5 text-xs tabular-nums',
                  active ? 'bg-primary-100 text-primary-700 dark:bg-primary-500/20 dark:text-primary-200' : 'bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-300',
                )}
              >
                {t.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
