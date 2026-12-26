import { useSortable } from '@dnd-kit/sortable';
import { useDroppable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { Client } from '@/types/client';
import React, { memo, useMemo, useCallback } from 'react';
import { computeLeadFollowUpBar } from '@/lib/leadFollowUp';
import { channelLabel, useFunnelNames } from '@/lib/funnelNames';
import { insightChipClass } from '@/lib/callInsightChips';
import { BALANCE_DUE_CHIP_CLASS, hasOutstandingOfferBalance } from '@/lib/clientOfferBalance';
import { isProgramProgressVisible } from '@/lib/clientProgram';
import InstagramProfileLink from '@/components/client/InstagramProfileLink';
import DialedButton from '@/components/client/DialedButton';
import { formatSpeed, speedToLeadSeconds } from '@/lib/speedToLead';
import { isHighPriority, leadScoreChipClass } from '@/lib/leadScore';
import { accountSignals, signalsMakePriority } from '@/lib/accountPriority';

const MERGE_DROP_ID = (id: string) => `merge-${id}`;

export { MERGE_DROP_ID };

interface ClientCardProps {
  client: Client;
  /** Stable across renders (see lib/useStableCallback) so memo holds. */
  onClick: (client: Client) => void;
  onDelete?: (client: Client) => void;
  /** When another card is dragged over this card as merge target */
  isMergeTarget?: boolean;
  isSelected?: boolean;
  /** Dimmed while another selected card in the batch is being dragged */
  isInDragBatch?: boolean;
  onToggleSelect?: (clientId: string) => void;
  /** Opportunity tags from call insights (subset shown) */
  insightTags?: string[];
  /** Cold / warm lead columns: show follow-up timer instead of program progress */
  isLeadColumn?: boolean;
  onDialedChange?: (client: Client) => void | Promise<void>;
  /** Active / Offboarding columns: priority from account signals (re-sign, upsell, testimonial, referral). */
  isAccountColumn?: boolean;
  /** Star toggle: on lead cards pins high priority / follows the score; on account cards turns priority on or off. */
  onPriorityPinChange?: (client: Client) => void | Promise<void>;
}

interface ClientCardBodyProps extends Omit<ClientCardProps, 'isMergeTarget' | 'isInDragBatch'> {
  isDragging: boolean;
  listeners: ReturnType<typeof useSortable>['listeners'];
}

/**
 * Everything visible on the card. Kept apart from the sortable wrapper because dnd-kit
 * re-renders every useSortable consumer whenever the board renders; memoizing the body
 * lets those re-renders stop at the thin wrapper instead of rebuilding ~150 cards.
 */
const ClientCardBody = memo(function ClientCardBody({
  client,
  onClick,
  onDelete,
  isSelected = false,
  onToggleSelect,
  insightTags = undefined,
  isLeadColumn = false,
  isAccountColumn = false,
  onDialedChange,
  onPriorityPinChange,
  isDragging,
  listeners,
}: ClientCardBodyProps) {
  const offerBalanceDue = useMemo(
    () => hasOutstandingOfferBalance(client),
    [
      client.offer_enrollment?.slot,
      client.offer_enrollment?.total_cents,
      client.offer_enrollment?.paid_cents,
      client.lifetime_revenue_cents,
    ],
  );

  const followUpBar = useMemo(() => (isLeadColumn ? computeLeadFollowUpBar(client) : null), [isLeadColumn, client]);

  // Account priority (lib/accountPriority.ts): the pin wins, else any signal.
  const signals = useMemo(
    () => (isAccountColumn ? accountSignals(client, insightTags) : []),
    [isAccountColumn, client.program_end_date, client.lifecycle_state, insightTags],
  );
  const pin = client.lead_priority_override;
  const signalsPriority = signalsMakePriority(signals);
  const accountPriority = isAccountColumn && (pin === 'high' || (pin !== 'low' && signalsPriority));
  const starOn = isAccountColumn ? accountPriority : pin === 'high';
  const starTitle = isAccountColumn
    ? accountPriority
      ? 'Priority client. Click to take off priority.'
      : pin === 'low' && signalsPriority
      ? 'Priority dismissed. Click to follow the signals again.'
      : 'Mark as priority'
    : pin === 'high'
    ? 'Pinned high priority. Click to follow the lead score.'
    : 'Pin as high priority';
  const priorityReason = [
    pin === 'high' ? 'Pinned as priority' : null,
    ...signals.map((sig) => sig.detail),
  ]
    .filter(Boolean)
    .join('\n');
  const resign = signals.find((sig) => sig.key === 'resign');
  const funnelNames = useFunnelNames();

  /** Primary line: name if set, else primary email, else first additional email — never hide email-only leads. */
  const displayTitle = useMemo(() => {
    const name = [client.first_name, client.last_name].filter(Boolean).join(' ').trim();
    if (name) return name;
    const primary = client.email?.trim();
    if (primary) return primary;
    const firstExtra = client.emails?.find((e) => e && String(e).trim());
    if (firstExtra) return String(firstExtra).trim();
    return 'Unnamed client';
  }, [client.first_name, client.last_name, client.email, client.emails]);

  const showEmailSubline = useMemo(() => {
    if (!client.email?.trim()) return false;
    return displayTitle !== client.email.trim();
  }, [client.email, displayTitle]);

  const handleClick = useCallback((e: React.MouseEvent) => {
    if (isDragging) return;
    e.stopPropagation();
    if (onToggleSelect && (e.metaKey || e.ctrlKey)) {
      onToggleSelect(client.id);
      return;
    }
    onClick(client);
  }, [isDragging, onClick, onToggleSelect, client]);

  const handleSelectChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      e.stopPropagation();
      onToggleSelect?.(client.id);
    },
    [onToggleSelect, client.id],
  );

  const handleDelete = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    if (onDelete) {
      onDelete(client);
    }
  }, [onDelete, client]);

  return (
    <>
        {onToggleSelect ? (
          <label
            className={`absolute top-2 left-2 z-10 flex cursor-pointer items-center transition-opacity ${
              isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <input
              type="checkbox"
              checked={isSelected}
              onChange={handleSelectChange}
              onClick={(e) => e.stopPropagation()}
              className="h-3.5 w-3.5 rounded border-gray-400 text-primary-600 focus:ring-primary-500"
              aria-label={`Select ${displayTitle}`}
            />
          </label>
        ) : null}
        {/* Action buttons - top right */}
        <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 z-10">
        {/* Delete button */}
        {onDelete && (
          <button
            onClick={handleDelete}
            className="w-4 h-4 text-red-400 hover:text-red-600 transition-colors"
            title="Delete client"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        )}
        {/* Drag handle - only this area is draggable */}
        <div
          {...listeners}
          className="w-4 h-4 cursor-grab active:cursor-grabbing text-gray-400 hover:text-gray-600"
          onClick={(e) => e.stopPropagation()}
          title="Drag to move"
        >
          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
            <path d="M7 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM7 8a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM7 14a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM13 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM13 8a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM13 14a2 2 0 1 1 0 4 2 2 0 0 1 0-4z" />
          </svg>
        </div>
        </div>

        {/* Clickable content */}
        <div onClick={handleClick} className="min-w-0">
          <div className="flex items-center gap-1.5 min-w-0 font-medium text-gray-900 dark:text-gray-100" title={displayTitle}>
            <span className="truncate">{displayTitle}</span>
            <InstagramProfileLink instagram={client.instagram} />
            <DialedButton
              dialed={Boolean(client.dialed_at)}
              speedLabel={(() => {
                const speed = speedToLeadSeconds(client);
                return speed == null ? undefined : formatSpeed(speed);
              })()}
              onToggle={() => onDialedChange?.(client)}
            />
            {(isLeadColumn || isAccountColumn) && onPriorityPinChange ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void onPriorityPinChange(client);
                }}
                className={`flex-shrink-0 transition-colors ${
                  starOn ? 'text-amber-500 hover:text-amber-600' : 'text-gray-300 hover:text-amber-500 dark:text-gray-600'
                }`}
                title={starTitle}
                aria-label={starOn ? 'Take off priority' : 'Mark as priority'}
                aria-pressed={starOn}
              >
                <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill={starOn ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.5} aria-hidden>
                  <path d="M10 1.8l2.47 5.01 5.53.8-4 3.9.94 5.5L10 14.42l-4.94 2.6.94-5.5-4-3.9 5.53-.8L10 1.8z" strokeLinejoin="round" />
                </svg>
              </button>
            ) : null}
          </div>
          {showEmailSubline && (
            <div className="text-sm text-gray-500 dark:text-gray-400 mt-1 min-w-0 truncate" title={client.email}>
              {client.email}
            </div>
          )}
          <div className="flex flex-wrap gap-1 mt-1 items-center">
            {isLeadColumn && client.lead_score != null && (
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border ${leadScoreChipClass(
                  isHighPriority(client) ? 'high' : client.lead_score_band,
                )}`}
                title={
                  (client.lead_score_factors || [])
                    .map((f) => `${f.points > 0 ? '+' : ''}${f.points} ${f.label}`)
                    .join('\n') || 'Lead score'
                }
              >
                Score {client.lead_score}
                {isHighPriority(client) ? <span aria-label="high priority">· High</span> : null}
              </span>
            )}
            {accountPriority ? (
              <span
                className="inline-flex items-center text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                title={priorityReason || 'Priority client'}
              >
                Priority
              </span>
            ) : null}
            {resign ? (
              <span
                className="inline-block text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                title={resign.detail}
              >
                Re-sign
              </span>
            ) : null}
            {insightTags &&
              insightTags.slice(0, 4).map((t) => (
                <span
                  key={t}
                  className={`inline-block text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border ${insightChipClass(t)}`}
                  title="ROI / call insight"
                >
                  {t.replace(/_/g, ' ')}
                </span>
              ))}
            {offerBalanceDue && (
              <span
                className={`inline-block text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded border ${BALANCE_DUE_CHIP_CLASS}`}
                title="Recorded payments are below the full offer amount"
              >
                Balance due
              </span>
            )}
            {client.source_channel === 'paid' && (
              <span
                className="inline-block max-w-[10rem] truncate align-middle text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded border border-primary-500/40 bg-primary-500/10 text-primary-700 dark:text-primary-300"
                title={`Paid · entered via ${channelLabel(client, funnelNames)}`}
              >
                {channelLabel(client, funnelNames)}
              </span>
            )}
          </div>
          {client.estimated_mrr > 0 && (
            <div className="text-sm font-semibold text-green-600 dark:text-green-400 mt-2">
              ${client.estimated_mrr.toFixed(2)}/mo
            </div>
          )}
          {isLeadColumn && followUpBar ? (
            <div
              className="mt-2"
              title={
                followUpBar.kind === 'booked_call'
                  ? 'From when the call was booked to the call. After the call it waits for the outcome: No Show, No Close or a payment.'
                  : followUpBar.hasExplicitDue
                    ? 'Specific follow-up date (profile or call insight)'
                    : 'Default 7 days from last activity (or created date)'
              }
            >
              <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-400 mb-1">
                <span className="digitized-text">{followUpBar.kind === 'booked_call' ? 'Until call' : 'Follow-up'}</span>
                <span>{followUpBar.percent.toFixed(0)}%</span>
              </div>
              <div className="w-full bg-white/20 rounded-full h-2">
                <div
                  className={`h-2 rounded-full transition-all ${
                    followUpBar.percent >= 100
                      ? 'bg-red-500'
                      : followUpBar.percent >= 75
                        ? 'bg-yellow-500'
                        : 'bg-blue-500'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(0, followUpBar.percent))}%` }}
                />
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">{followUpBar.subtitle}</div>
            </div>
          ) : (
            !isLeadColumn &&
            isProgramProgressVisible(client) && client.program_progress_percent != null && (
              <div className="mt-2">
                <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-400 mb-1">
                  <span className="digitized-text">Program Progress</span>
                  <span>{client.program_progress_percent.toFixed(0)}%</span>
                </div>
                <div className="w-full bg-white/20 rounded-full h-2">
                  <div
                    className={`h-2 rounded-full transition-all ${
                      client.program_progress_percent >= 100
                        ? 'bg-red-500'
                        : client.program_progress_percent >= 75
                          ? 'bg-yellow-500'
                          : 'bg-blue-500'
                    }`}
                    style={{
                      width: `${Math.min(100, Math.max(0, client.program_progress_percent))}%`,
                    }}
                  />
                </div>
                {client.program_end_date && (
                  <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    Ends: {new Date(client.program_end_date).toLocaleDateString()}
                  </div>
                )}
              </div>
            )
          )}
        </div>
    </>
  );
});

function ClientCard({
  client,
  onClick,
  onDelete,
  isMergeTarget = false,
  isSelected = false,
  isInDragBatch = false,
  onToggleSelect,
  insightTags = undefined,
  isLeadColumn = false,
  isAccountColumn = false,
  onDialedChange,
  onPriorityPinChange,
}: ClientCardProps) {
  const sortableId = client.id;
  const mergeDroppable = useDroppable({ id: MERGE_DROP_ID(sortableId) });
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: sortableId });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : isInDragBatch ? 0.35 : 1,
  };

  return (
    <div className="relative" data-marquee-id={client.id}>
      <div
        ref={setNodeRef}
        style={style}
        {...attributes}
        className={`glass-card neon-glow p-3 cursor-pointer hover:shadow-lg transition-all relative group ${
          isMergeTarget ? 'ring-2 ring-primary-500 ring-offset-2 ring-offset-gray-900 dark:ring-offset-gray-950 bg-primary-500/10' : ''
        } ${isSelected ? 'ring-2 ring-primary-400/80 bg-primary-500/10' : ''}`}
      >
        {/* Merge drop zone – covers card so pointer hits merge-* when over card */}
        <div ref={mergeDroppable.setNodeRef} className="absolute inset-0 rounded pointer-events-none" aria-hidden />
        <ClientCardBody
          client={client}
          onClick={onClick}
          onDelete={onDelete}
          isSelected={isSelected}
          onToggleSelect={onToggleSelect}
          insightTags={insightTags}
          isLeadColumn={isLeadColumn}
          isAccountColumn={isAccountColumn}
          onDialedChange={onDialedChange}
          onPriorityPinChange={onPriorityPinChange}
          isDragging={isDragging}
          listeners={listeners}
        />
      </div>
    </div>
  );
}

export default memo(ClientCard);
