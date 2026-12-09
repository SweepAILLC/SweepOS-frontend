'use client';

import type { SaveStatus } from './useIntelligenceProfile';

/** One quiet line saying where autosave is, with a retry when a save failed. */
export default function SaveStatusLine({ status, onRetry }: { status: SaveStatus; onRetry: () => void }) {
  if (status === 'error') {
    return (
      <span className="text-xs text-red-600 dark:text-red-400" role="status">
        Not saved.{' '}
        <button type="button" onClick={onRetry} className="font-medium underline">
          Try again
        </button>
      </span>
    );
  }
  const text =
    status === 'saving' ? 'Saving…' : status === 'pending' ? 'Unsaved changes' : status === 'saved' ? 'All changes saved' : 'Changes save automatically';
  return (
    <span
      className={`text-xs ${status === 'saved' ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-400 dark:text-gray-500'}`}
      role="status"
      aria-live="polite"
    >
      {text}
    </span>
  );
}
