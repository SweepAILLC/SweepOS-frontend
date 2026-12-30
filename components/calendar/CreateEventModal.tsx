import { Fragment, useEffect, useState } from 'react';
import { Dialog, Transition } from '@headlessui/react';
import { apiClient, type CalendarEventRow } from '@/lib/api';
import ClientSearchCombobox from '@/components/client/ClientSearchCombobox';
import { deduplicateClientsForAssign } from '@/lib/clientBoardSearch';
import { moveErrorMessage } from '@/lib/calendarMove';
import { isCalendarPlaceholderEmail } from '@/lib/calendarColors';
import type { Client } from '@/types/client';
import EventColorPicker from '@/components/calendar/EventColorPicker';
import { timeZoneLabel } from '@/lib/timeZone';

export type NewEventDraft = { start: Date; end: Date };

function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * New custom event from the Calendar grid (a dragged range in week view, or + on a month day).
 * The lead is optional: without one it is an internal event that never touches the pipeline.
 */
export default function CreateEventModal({
  draft,
  onClose,
  onCreated,
}: {
  draft: NewEventDraft | null;
  onClose: () => void;
  onCreated: (event: CalendarEventRow) => void;
}) {
  const [title, setTitle] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [clientId, setClientId] = useState('');
  const [isSalesCall, setIsSalesCall] = useState(false);
  const [color, setColor] = useState<string | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [clientsLoading, setClientsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = draft !== null;

  useEffect(() => {
    if (!draft) return;
    setTitle('');
    setStart(toLocalInput(draft.start));
    setEnd(toLocalInput(draft.end));
    setClientId('');
    setIsSalesCall(false);
    setColor(null);
    setError(null);
  }, [draft]);

  // Leads reload each time the dialog opens, so one added since the last open is there.
  useEffect(() => {
    if (!open) return;
    let live = true;
    setClientsLoading(true);
    apiClient
      .getClients()
      .then((list: Client[]) => {
        if (!live) return;
        const leads = (list || []).filter((c) => !isCalendarPlaceholderEmail(c.email));
        setClients(deduplicateClientsForAssign(leads));
      })
      .catch(() => live && setClients([]))
      .finally(() => live && setClientsLoading(false));
    return () => {
      live = false;
    };
  }, [open]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const startDate = new Date(start);
    const endDate = new Date(end);
    if (!title.trim()) return setError('Give the event a title.');
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      return setError('Enter a valid start and end.');
    }
    if (endDate.getTime() <= startDate.getTime()) return setError('End time must be after the start time.');
    if (endDate.getTime() - startDate.getTime() > 24 * 60 * 60 * 1000) {
      return setError('An event can last at most 24 hours.');
    }
    setSaving(true);
    try {
      const { event } = await apiClient.createCalendarEvent({
        title: title.trim(),
        start: startDate.toISOString(),
        end: endDate.toISOString(),
        clientId: clientId || undefined,
        isSalesCall,
        color,
      });
      onCreated(event);
    } catch (err) {
      setError(moveErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Transition appear show={open} as={Fragment}>
      <Dialog as="div" className="relative z-[210]" onClose={saving ? () => {} : onClose}>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-200"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-150"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/40 dark:bg-black/60" aria-hidden />
        </Transition.Child>
        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-200"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-150"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <Dialog.Panel className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-5 shadow-xl dark:border-white/10 dark:bg-gray-900">
                <Dialog.Title className="text-base font-semibold text-gray-900 dark:text-gray-100">New event</Dialog.Title>
                <form onSubmit={submit} className="mt-4 space-y-3 text-sm">
                  <label className="block">
                    <span className="mb-1 block font-medium text-gray-700 dark:text-gray-300">Title</span>
                    <input
                      autoFocus
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      maxLength={255}
                      placeholder="e.g. Team sync"
                      className="w-full rounded-md px-3 py-2 glass-input"
                    />
                  </label>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1 block font-medium text-gray-700 dark:text-gray-300">Start</span>
                      <input
                        type="datetime-local"
                        value={start}
                        onChange={(e) => setStart(e.target.value)}
                        className="w-full rounded-md px-3 py-2 glass-input"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block font-medium text-gray-700 dark:text-gray-300">End</span>
                      <input
                        type="datetime-local"
                        value={end}
                        onChange={(e) => setEnd(e.target.value)}
                        className="w-full rounded-md px-3 py-2 glass-input"
                      />
                    </label>
                  </div>
                  <p className="-mt-1 text-xs text-gray-500 dark:text-gray-400">
                    Times in {timeZoneLabel(undefined, start ? new Date(start) : new Date())}
                  </p>
                  <div>
                    <span className="mb-1 block font-medium text-gray-700 dark:text-gray-300">Colour</span>
                    <EventColorPicker value={color} onChange={setColor} disabled={saving} />
                  </div>
                  <ClientSearchCombobox
                    clients={clients}
                    loading={clientsLoading}
                    clientId={clientId}
                    onClientIdChange={(id) => {
                      setClientId(id);
                      if (!id) setIsSalesCall(false);
                    }}
                    resetKey={open}
                    inputId="new-event-client-search"
                    label="Lead (optional)"
                  />
                  <label className={`flex items-center gap-2 ${clientId ? '' : 'opacity-50'}`}>
                    <input
                      type="checkbox"
                      checked={isSalesCall}
                      disabled={!clientId}
                      onChange={(e) => setIsSalesCall(e.target.checked)}
                      className="rounded"
                    />
                    <span className="text-gray-700 dark:text-gray-300">
                      Sales call{clientId ? '' : ' (pick a lead first)'}
                    </span>
                  </label>
                  {error ? (
                    <p role="alert" className="text-red-600 dark:text-red-400">
                      {error}
                    </p>
                  ) : null}
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={onClose}
                      disabled={saving}
                      className="rounded-lg px-4 py-2 font-medium glass-button-secondary hover:bg-white/20 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="rounded-lg px-4 py-2 font-medium glass-button neon-glow disabled:opacity-50"
                    >
                      {saving ? 'Saving…' : 'Create event'}
                    </button>
                  </div>
                </form>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}
