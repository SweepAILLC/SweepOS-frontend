import { CALENDAR_EVENT_COLORS } from '@/lib/calendarColors';

/** Row of colour swatches for a custom event; the dashed swatch clears the colour. */
export default function EventColorPicker({
  value,
  onChange,
  disabled = false,
  label = 'Colour',
}: {
  value: string | null;
  onChange: (color: string | null) => void;
  disabled?: boolean;
  label?: string;
}) {
  const ring = 'ring-2 ring-offset-2 ring-gray-900 ring-offset-white dark:ring-white dark:ring-offset-gray-900';
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        role="radio"
        aria-checked={!value}
        aria-label="Default colour"
        title="Default"
        disabled={disabled}
        onClick={() => onChange(null)}
        className={`h-6 w-6 rounded-full border border-dashed border-gray-400 text-[10px] leading-none text-gray-500 transition disabled:opacity-50 dark:text-gray-400 ${
          !value ? ring : ''
        }`}
      >
        ∅
      </button>
      {CALENDAR_EVENT_COLORS.map((c) => {
        const selected = value === c.key;
        return (
          <button
            key={c.key}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={c.label}
            title={c.label}
            disabled={disabled}
            onClick={() => onChange(c.key)}
            style={{ backgroundColor: c.hex }}
            className={`h-6 w-6 rounded-full transition hover:scale-110 disabled:opacity-50 ${selected ? ring : ''}`}
          />
        );
      })}
    </div>
  );
}
