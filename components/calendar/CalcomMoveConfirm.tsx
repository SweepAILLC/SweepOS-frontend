import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { formatMoveTime } from '@/lib/calendarMove';

export type PendingCalcomMove = {
  who: string;
  from: Date | string;
  to: Date | string;
};

/**
 * Confirm before rescheduling a Cal.com booking: Cal.com emails the new time to the attendees,
 * so the move is never sent without an explicit yes.
 */
export default function CalcomMoveConfirm({
  pending,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  pending: PendingCalcomMove | null;
  busy: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}) {
  return (
    <ConfirmDialog
      isOpen={pending !== null}
      onClose={onCancel}
      title="Reschedule in Cal.com?"
      confirmLabel="Reschedule and notify"
      cancelLabel="Keep original time"
      busy={busy}
      zClassName="z-[260]"
      onConfirm={onConfirm}
      description={
        pending ? (
          <div className="space-y-2">
            <p>
              Move <span className="font-medium text-gray-900 dark:text-gray-100">{pending.who}</span>
            </p>
            <p>
              from <span className="font-medium">{formatMoveTime(pending.from)}</span>
              <br />
              to <span className="font-medium text-gray-900 dark:text-gray-100">{formatMoveTime(pending.to)}</span>
            </p>
            <p>Cal.com will email the new time to the attendee and host, and update their calendars.</p>
            {error ? (
              <p role="alert" className="text-red-600 dark:text-red-400">
                {error}
              </p>
            ) : null}
          </div>
        ) : null
      }
    />
  );
}
