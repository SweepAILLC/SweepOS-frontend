'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import type { DatesSetArg, EventClickArg, EventDropArg, EventInput, EventMountArg } from '@fullcalendar/core';
import { apiClient, type CalendarEventRow } from '@/lib/api';
import { CALENDAR_BOOKINGS_UPDATED_EVENT } from '@/lib/cache';
import EventDetailsModal from '@/components/calendar/EventDetailsModal';
import CalcomMoveConfirm, { type PendingCalcomMove } from '@/components/calendar/CalcomMoveConfirm';
import { calcomMoveBlockReason, isMovableBooking, moveErrorMessage } from '@/lib/calendarMove';

type GridView = 'week' | 'month';

const FC_VIEW: Record<GridView, string> = { week: 'timeGridWeek', month: 'dayGridMonth' };

const PROVIDER_LABEL: Record<CalendarEventRow['provider'], string> = {
  calcom: 'Cal.com',
  calendly: 'Calendly',
  ghl: 'GHL',
  manual: 'Manual',
};

type Selected = { checkInId: string; provider: 'calcom' | 'calendly' | 'manual'; id: string; uri?: string };

/** GHL rows have no detail modal yet (it talks only to Cal.com and Calendly); see TerminalBookingsTable. */
function isDetailable(row: CalendarEventRow): row is CalendarEventRow & { provider: Selected['provider'] } {
  return row.provider === 'calcom' || row.provider === 'calendly' || row.provider === 'manual';
}

function kindClass(row: CalendarEventRow): string {
  if (row.cancelled) return 'sweep-ev-cancelled';
  if (row.no_show) return 'sweep-ev-noshow';
  if (row.is_sales_call) return 'sweep-ev-sales';
  return 'sweep-ev-checkin';
}

function toEvent(row: CalendarEventRow): EventInput | null {
  if (!row.start_time) return null;
  const who = row.client_name || row.attendee_name;
  const movable = isMovableBooking(row);
  return {
    id: row.id,
    title: who ? `${who} · ${row.title || 'Booking'}` : row.title || 'Booking',
    start: row.start_time,
    end: row.end_time || undefined,
    classNames: [kindClass(row), isDetailable(row) ? 'sweep-ev-clickable' : '', movable ? 'sweep-ev-movable' : ''],
    startEditable: movable,
    durationEditable: false,
    extendedProps: { row },
  };
}

/** Hover title with the provider. Plain DOM: React chip content makes FullCalendar call flushSync on unmount. */
function onEventDidMount(arg: EventMountArg) {
  const row = arg.event.extendedProps.row as CalendarEventRow;
  arg.el.title = `${arg.event.title} · ${PROVIDER_LABEL[row.provider]}`;
}

export default function CalendarGrid({ view }: { view: GridView }) {
  const calendarRef = useRef<FullCalendar | null>(null);
  const rangeRef = useRef<{ start: string; end: string } | null>(null);
  const requestRef = useRef(0);
  const [rows, setRows] = useState<CalendarEventRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [pendingMove, setPendingMove] = useState<(PendingCalcomMove & { drop: EventDropArg; row: CalendarEventRow }) | null>(null);
  const [moveBusy, setMoveBusy] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const range = rangeRef.current;
    if (!range) return;
    const requestId = ++requestRef.current;
    setLoading(true);
    try {
      const data = await apiClient.getCalendarEvents(range.start, range.end);
      if (requestId !== requestRef.current) return; // a newer range won
      setRows(data.events || []);
      setTruncated(Boolean(data.truncated));
      setError(null);
    } catch {
      if (requestId === requestRef.current) setError('Could not load bookings for this range.');
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, []);

  // Webhooks, syncs, drags and modal edits all announce changes with this event. One edit
  // can announce it more than once, so bursts collapse into a single refetch.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onUpdated = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void load(), 200);
    };
    window.addEventListener(CALENDAR_BOOKINGS_UPDATED_EVENT, onUpdated);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener(CALENDAR_BOOKINGS_UPDATED_EVENT, onUpdated);
    };
  }, [load]);

  useEffect(() => {
    calendarRef.current?.getApi().changeView(FC_VIEW[view]);
  }, [view]);

  const onDatesSet = useCallback(
    (arg: DatesSetArg) => {
      const next = { start: arg.start.toISOString(), end: arg.end.toISOString() };
      const prev = rangeRef.current;
      if (prev && prev.start === next.start && prev.end === next.end) return;
      rangeRef.current = next;
      void load();
    },
    [load]
  );

  const onEventClick = useCallback((arg: EventClickArg) => {
    const row = arg.event.extendedProps.row as CalendarEventRow;
    if (!isDetailable(row)) return;
    setSelected({ checkInId: row.id, provider: row.provider, id: row.event_id, uri: row.event_uri || undefined });
  }, []);

  const applyMoved = useCallback((moved: CalendarEventRow) => {
    setRows((prev) => prev.map((r) => (r.id === moved.id ? moved : r)));
    window.dispatchEvent(new CustomEvent(CALENDAR_BOOKINGS_UPDATED_EVENT));
  }, []);

  /** Manual rows save straight away; Cal.com rows wait for the confirm dialog. Failures snap back. */
  const onEventDrop = useCallback(
    async (drop: EventDropArg) => {
      const row = drop.event.extendedProps.row as CalendarEventRow;
      const newStart = drop.event.start;
      setNotice(null);
      if (!newStart || !isMovableBooking(row)) {
        drop.revert();
        return;
      }
      if (row.provider === 'calcom') {
        const blocked = calcomMoveBlockReason(newStart);
        if (blocked) {
          drop.revert();
          setNotice({ kind: 'error', text: blocked });
          return;
        }
        setMoveError(null);
        setPendingMove({
          drop,
          row,
          who: row.client_name || row.attendee_name || row.title || 'this booking',
          from: row.start_time as string,
          to: newStart,
        });
        return;
      }
      try {
        const { event } = await apiClient.moveCalendarEvent(row.id, newStart.toISOString());
        applyMoved(event);
        setNotice({ kind: 'ok', text: 'Booking moved.' });
      } catch (err) {
        drop.revert();
        setNotice({ kind: 'error', text: moveErrorMessage(err) });
      }
    },
    [applyMoved]
  );

  const cancelCalcomMove = useCallback(() => {
    if (moveBusy) return;
    pendingMove?.drop.revert();
    setPendingMove(null);
    setMoveError(null);
  }, [moveBusy, pendingMove]);

  const confirmCalcomMove = useCallback(async () => {
    if (!pendingMove) return;
    setMoveBusy(true);
    setMoveError(null);
    try {
      const { event } = await apiClient.moveCalendarEvent(pendingMove.row.id, new Date(pendingMove.to).toISOString());
      applyMoved(event);
      setPendingMove(null);
      setNotice({ kind: 'ok', text: 'Rescheduled in Cal.com. The attendee has been notified.' });
    } catch (err) {
      // Keep the dialog open with the reason; closing it snaps the booking back.
      setMoveError(moveErrorMessage(err));
    } finally {
      setMoveBusy(false);
    }
  }, [applyMoved, pendingMove]);

  const events = useMemo(() => rows.map(toEvent).filter((e): e is EventInput => e !== null), [rows]);

  return (
    <div className="glass-card sweep-calendar relative min-w-0 p-3 sm:p-4">
      {error ? (
        <p role="alert" className="mb-2 text-sm text-red-600 dark:text-red-400">
          {error}{' '}
          <button type="button" onClick={() => void load()} className="underline">
            Retry
          </button>
        </p>
      ) : null}
      {notice ? (
        <p
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`mb-2 text-sm ${notice.kind === 'error' ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}
        >
          {notice.text}{' '}
          <button type="button" onClick={() => setNotice(null)} className="ml-1 underline opacity-70">
            Dismiss
          </button>
        </p>
      ) : null}
      {truncated ? (
        <p className="mb-2 text-xs text-amber-700 dark:text-amber-300">
          Showing the first 2,000 bookings in this range.
        </p>
      ) : null}
      <div className="mb-2 flex flex-wrap items-center gap-3 text-xs text-gray-600 dark:text-gray-400" aria-label="Legend">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primary-500" />Sales call</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-slate-400" />Check-in</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />No-show</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border border-dashed border-gray-400" />Cancelled</span>
        {loading ? <span className="ml-auto animate-pulse">Loading…</span> : null}
      </div>
      <FullCalendar
        ref={calendarRef}
        plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
        initialView={FC_VIEW[view]}
        headerToolbar={{ left: 'prev,next today', center: 'title', right: '' }}
        height={view === 'week' ? 760 : 'auto'}
        expandRows
        nowIndicator
        allDaySlot={false}
        firstDay={1}
        slotDuration="00:30:00"
        snapDuration="00:15:00"
        scrollTime="07:00:00"
        slotMinTime="00:00:00"
        slotMaxTime="24:00:00"
        dayMaxEvents={3}
        eventDisplay="block"
        events={events}
        eventDidMount={onEventDidMount}
        eventClick={onEventClick}
        datesSet={onDatesSet}
        editable
        eventDurationEditable={false}
        eventDrop={onEventDrop}
      />

      <CalcomMoveConfirm
        pending={pendingMove}
        busy={moveBusy}
        error={moveError}
        onCancel={cancelCalcomMove}
        onConfirm={confirmCalcomMove}
      />

      {selected ? (
        <EventDetailsModal
          isOpen
          onClose={() => setSelected(null)}
          provider={selected.provider}
          eventId={selected.id}
          eventUri={selected.uri}
          checkInId={selected.checkInId}
          onSalesUpdated={() => {
            window.dispatchEvent(new CustomEvent('calendarSalesFlagsUpdated'));
            window.dispatchEvent(new CustomEvent(CALENDAR_BOOKINGS_UPDATED_EVENT));
          }}
        />
      ) : null}

      <style jsx global>{`
        .sweep-calendar .fc {
          --fc-border-color: rgba(148, 163, 184, 0.25);
          --fc-page-bg-color: transparent;
          --fc-neutral-bg-color: rgba(148, 163, 184, 0.08);
          --fc-today-bg-color: rgba(168, 102, 255, 0.08);
          --fc-now-indicator-color: #a866ff;
          --fc-event-border-color: transparent;
          --fc-button-bg-color: transparent;
          --fc-button-border-color: rgba(148, 163, 184, 0.35);
          --fc-button-text-color: inherit;
          --fc-button-hover-bg-color: rgba(168, 102, 255, 0.12);
          --fc-button-hover-border-color: rgba(168, 102, 255, 0.5);
          --fc-button-active-bg-color: rgba(168, 102, 255, 0.2);
          --fc-button-active-border-color: #a866ff;
          font-size: 0.8125rem;
        }
        .sweep-calendar .fc .fc-toolbar-title {
          font-size: 1rem;
          font-weight: 600;
        }
        .sweep-calendar .fc .fc-button {
          font-size: 0.75rem;
          padding: 0.3rem 0.65rem;
          box-shadow: none !important;
        }
        .sweep-calendar .fc .fc-col-header-cell-cushion,
        .sweep-calendar .fc .fc-daygrid-day-number,
        .sweep-calendar .fc .fc-timegrid-slot-label-cushion {
          color: inherit;
          opacity: 0.75;
          text-decoration: none;
        }
        .sweep-calendar .fc-event {
          border: none !important;
          border-left: 3px solid transparent !important;
          border-radius: 4px;
          cursor: default;
        }
        .sweep-calendar .fc-event.sweep-ev-clickable {
          cursor: pointer;
        }
        .sweep-calendar .fc-event.sweep-ev-movable {
          cursor: grab;
        }
        .sweep-calendar .fc-event.fc-event-dragging {
          cursor: grabbing;
          box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
        }
        .sweep-calendar .fc-event.sweep-ev-sales {
          background: rgba(168, 102, 255, 0.22);
          border-left-color: #a866ff !important;
          color: inherit;
        }
        .sweep-calendar .fc-event.sweep-ev-checkin {
          background: rgba(148, 163, 184, 0.22);
          border-left-color: #94a3b8 !important;
          color: inherit;
        }
        .sweep-calendar .fc-event.sweep-ev-noshow {
          background: rgba(245, 158, 11, 0.18);
          border-left-color: #f59e0b !important;
          color: inherit;
        }
        .sweep-calendar .fc-event.sweep-ev-cancelled {
          background: transparent;
          border-left: 3px dashed rgba(148, 163, 184, 0.6) !important;
          color: inherit;
          opacity: 0.6;
          text-decoration: line-through;
        }
        .sweep-calendar .fc-event .fc-event-main,
        .sweep-calendar .fc-event .fc-event-time,
        .sweep-calendar .fc-event .fc-event-title {
          color: inherit;
          font-size: 11px;
        }
        .sweep-calendar .fc-event .fc-event-title {
          font-weight: 500;
        }
        .sweep-calendar .fc .fc-timegrid-slot {
          height: 2.5rem;
        }
        .sweep-calendar .fc-timegrid-event .fc-event-main {
          padding: 2px 4px;
        }
        .sweep-calendar .fc-daygrid-event-dot {
          display: none;
        }
      `}</style>
    </div>
  );
}
