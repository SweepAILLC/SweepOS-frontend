import { Fragment, useState, useEffect, useMemo, useReducer, useRef } from 'react';
import dynamic from 'next/dynamic';
import { Dialog, Transition } from '@headlessui/react';
import { Client, ClientPaymentsResponse } from '@/types/client';
import { isOlderClientRow } from '@/lib/pipelineStore';
import { apiClient } from '@/lib/api';
import { dispatchManualPaymentCreated } from '@/lib/cache';
import {
  computeLeadFollowUpBar,
  followUpIsoToDateInput,
  dateInputToFollowUpIso,
  hasFollowUpDate,
  LEAD_PIPELINE_COLUMNS,
} from '@/lib/leadFollowUp';
import {
  getNextPipelineStage,
  getPipelineStageTitle,
  normalizeLifecycleColumn,
  withNormalizedLifecycle,
} from '@/lib/pipelineColumns';
import {
  isProgramProgressVisible,
  buildOptimisticClientFromTimerFields,
  dateInputToProgramIso,
  programIsoToDateInput,
} from '@/lib/clientProgram';
import { BrevoStatus } from '@/types/integration';
import EmailComposer from '../brevo/EmailComposer';
import ClientCheckInCalendar from './ClientCheckInCalendar';
import ClientNotesSection from './ClientNotesSection';
import ClientStrategyPanel from './ClientStrategyPanel';
import ClientProfileRail from './ClientProfileRail';
import LeadScoreBreakdown from './LeadScoreBreakdown';

// Loaded on first use: it brings the whole Instagram thread view with it.
const ClientConversationPanel = dynamic(() => import('./ClientConversationPanel'), {
  ssr: false,
  loading: () => <p className="p-4 text-sm text-gray-500">Loading conversation…</p>,
});

interface ClientDetailDrawerProps {
  client: Client | null;
  isOpen: boolean;
  onClose: () => void;
  onUpdate: () => void;
  /** After PATCH /clients/:id — merge into board + drawer before full reload (instant follow-up, etc.). */
  onClientSaved?: (client: Client) => void;
  healthRefreshToken?: number;
  /** Called when the in-drawer health score loads so the board card tag can update instantly. */
  onHealthScoreLoaded?: (clientId: string, score: number, grade: string) => void;
  /** Scroll to + highlight the offer / deal value editor (Terminal "Set revenue"). */
  highlightDealValue?: boolean;
}

type ClientForm = {
  first_name: string;
  last_name: string;
  email: string;
  emails: string[];
  phone: string;
  instagram: string;
  notes: string;
  source_channel: '' | 'organic' | 'paid';
  source_funnel_id: string;
  program_start_date: string;
  program_end_date: string;
  follow_up_due_date: string;
};

type CardLock = {
  /** Changes in progress; the last one to finish reads the card back. */
  running: number;
  /** The card could not be read back. */
  failed: boolean;
  /** Goes up when a change finishes: a read that started before that is out of date. */
  version: number;
  /** Edits made before the change could not be saved. */
  unsaved: boolean;
  /** Resolves when earlier edits are saved. */
  ready: Promise<void>;
};

/** The drawer form for a client as the server has it. */
function clientToForm(client: Client): ClientForm {
  return {
    first_name: client.first_name || '',
    last_name: client.last_name || '',
    email: client.email || '',
    emails: Array.isArray(client.emails) ? [...client.emails] : [],
    phone: client.phone || '',
    instagram: client.instagram || '',
    notes: client.notes || '',
    source_channel: (client.source_channel as 'organic' | 'paid' | null | undefined) || '',
    source_funnel_id: client.source_funnel_id || '',
    program_start_date: programIsoToDateInput(client.program_start_date),
    program_end_date: programIsoToDateInput(client.program_end_date),
    follow_up_due_date: followUpIsoToDateInput(
      typeof client.meta?.follow_up_due_at === 'string' ? client.meta.follow_up_due_at : null,
    ),
  };
}

/** The fields of a form that differ from the client, as an update request. Null when its
 * follow-up date is not a date. */
function changedFields(client: Client, snapshot: ClientForm): Record<string, unknown> | null {
  const updateData: Record<string, unknown> = {};

  const setIfChanged = (key: keyof typeof snapshot, value: unknown, current: unknown) => {
    const normalized = value === '' ? null : value;
    const currentNorm = current === '' || current === undefined ? null : current;
    if (JSON.stringify(normalized) !== JSON.stringify(currentNorm)) {
      updateData[key as string] = normalized;
    }
  };

  setIfChanged('first_name', snapshot.first_name, client.first_name ?? '');
  setIfChanged('last_name', snapshot.last_name, client.last_name ?? '');
  setIfChanged('email', snapshot.email || null, client.email ?? null);
  setIfChanged(
    'emails',
    // A row added but left blank is not an address.
    snapshot.emails?.some((e) => e.trim()) ? snapshot.emails.filter((e) => e.trim()) : null,
    client.emails?.length ? client.emails : null,
  );
  setIfChanged('phone', snapshot.phone, client.phone ?? '');
  setIfChanged('instagram', snapshot.instagram, client.instagram ?? '');
  setIfChanged('notes', snapshot.notes, client.notes ?? '');
  setIfChanged('source_channel', snapshot.source_channel || null, client.source_channel ?? null);
  setIfChanged('source_funnel_id', snapshot.source_funnel_id || null, client.source_funnel_id ?? null);

  const currentStartDate = programIsoToDateInput(client.program_start_date);
  const currentEndDate = programIsoToDateInput(client.program_end_date);

  if (snapshot.program_start_date !== currentStartDate) {
    updateData.program_start_date = dateInputToProgramIso(snapshot.program_start_date);
  }

  if (snapshot.program_end_date !== currentEndDate) {
    updateData.program_end_date = dateInputToProgramIso(snapshot.program_end_date);
  }

  // When either date changes, send both so the backend can recompute duration.
  if ('program_start_date' in updateData || 'program_end_date' in updateData) {
    updateData.program_start_date =
      dateInputToProgramIso(snapshot.program_start_date) ?? null;
    updateData.program_end_date = dateInputToProgramIso(snapshot.program_end_date) ?? null;
  }

  // Only lead columns with a follow-up date (not Booked or No Close) save one.
  if (hasFollowUpDate(client.lifecycle_state)) {
    const currentInput = followUpIsoToDateInput(
      typeof client.meta?.follow_up_due_at === 'string' ? client.meta.follow_up_due_at : null,
    );
    const nextInput = (snapshot.follow_up_due_date || '').trim();
    if (currentInput !== nextInput) {
      const nextMeta: Record<string, unknown> = {
        ...(client.meta && typeof client.meta === 'object' ? { ...client.meta } : {}),
      };
      if (nextInput) {
        try {
          nextMeta.follow_up_due_at = dateInputToFollowUpIso(nextInput);
        } catch {
          return null;
        }
      } else {
        delete nextMeta.follow_up_due_at;
      }
      updateData.meta = nextMeta;
    }
  }

  return updateData;
}

/**
 * The form after the server copy changed from base to fresh: what the user edited stays, the
 * rest follows the server.
 */
function rebaseForm(typed: ClientForm, base: ClientForm, fresh: ClientForm): ClientForm {
  const next = { ...typed };
  // An email row added but left blank is not an edit.
  const text = (form: ClientForm, key: keyof ClientForm) =>
    JSON.stringify(key === 'emails' ? form.emails.filter((e) => e.trim()) : form[key]);
  for (const key of Object.keys(fresh) as (keyof ClientForm)[]) {
    if (text(base, key) !== text(fresh, key) && text(typed, key) === text(base, key)) {
      Object.assign(next, { [key]: fresh[key] });
    }
  }
  return next;
}

export default function ClientDetailDrawer({
  client,
  isOpen,
  onClose,
  onUpdate,
  onClientSaved,
  healthRefreshToken = 0,
  onHealthScoreLoaded,
  highlightDealValue = false,
}: ClientDetailDrawerProps) {
  const [savingFields, setSavingFields] = useState(false);
  const [advancingStage, setAdvancingStage] = useState(false);
  const [payments, setPayments] = useState<ClientPaymentsResponse | null>(null);
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [brevoStatus, setBrevoStatus] = useState<BrevoStatus | null>(null);
  const [brevoLoading, setBrevoLoading] = useState(false);
  const [addingToBrevo, setAddingToBrevo] = useState(false);
  const [clientInBrevo, setClientInBrevo] = useState(false);
  const [checkingBrevoContact, setCheckingBrevoContact] = useState(false);
  const [showEmailComposer, setShowEmailComposer] = useState(false);
  const [emailComposerDraft, setEmailComposerDraft] = useState<{
    initialSubject?: string;
    initialHtmlContent?: string;
    initialTextContent?: string;
  } | null>(null);
  const [showManualPaymentForm, setShowManualPaymentForm] = useState(false);
  const [manualPaymentForm, setManualPaymentForm] = useState({
    amount: '',
    revenue: '',
    payment_date: new Date().toISOString().split('T')[0],
    description: '',
    payment_method: '',
    receipt_url: '',
  });
  const [submittingManualPayment, setSubmittingManualPayment] = useState(false);
  const [deletingPaymentId, setDeletingPaymentId] = useState<string | null>(null);
  const [showCheckInCalendar, setShowCheckInCalendar] = useState(false);
  const [showConversation, setShowConversation] = useState(false);
  // The calendar and the conversation share the side column, so opening one closes the other.
  const openCalendar = () => {
    setShowConversation(false);
    setShowCheckInCalendar(true);
  };
  const [nextCheckIn, setNextCheckIn] = useState<any>(null);
  const [funnels, setFunnels] = useState<{ id: string; name: string }[]>([]);
  const [engagementOpen, setEngagementOpen] = useState(false);

  // Form state
  const [formData, setFormData] = useState<ClientForm>({
    first_name: '',
    last_name: '',
    email: '',
    emails: [] as string[],
    phone: '',
    instagram: '',
    notes: '',
    source_channel: '' as '' | 'organic' | 'paid',
    source_funnel_id: '',
    program_start_date: '',
    program_end_date: '',
    follow_up_due_date: '',
  });
  const formDataRef = useRef(formData);
  formDataRef.current = formData;
  // The server values the form was last filled from: a field that differs was edited here.
  const formBase = useRef(formData);

  const fieldBlurSave = () => {
    void saveClientFields();
  };

  const clientId = client?.id ?? null;
  const openClientId = useRef(clientId);
  openClientId.current = clientId;
  // The newest server copy of the open client: what the form is compared with.
  const serverClient = useRef(client);
  // A failed save elsewhere or a slow read can hand back an earlier row: keep the newer one.
  if (!client || serverClient.current?.id !== client.id || !isOlderClientRow(client, serverClient.current)) {
    serverClient.current = client;
  }
  // A field save in flight, resolved when it lands.
  const pendingSave = useRef<Promise<void> | null>(null);
  // Counts how often the form was filled by opening the drawer or switching clients.
  const formFill = useRef(0);
  // Edits made while another save or stage move ran, by the form fill they were typed in.
  // They are saved when that lands.
  const queuedEdits = useRef(new Map<number, { client: Client; form: ClientForm; base: ClientForm }>());
  // A stage move in flight, resolved when it lands.
  const pendingStage = useRef<Promise<void> | null>(null);
  // Clients whose card is being changed by a conversation action (link, combine, new stage). Their
  // fields stay locked until the form has been read back from the server, so no edit can be lost
  // or saved over the result.
  const cardLocks = useRef(new Map<string, CardLock>());
  const [, redrawLocks] = useReducer((n: number) => n + 1, 0);
  const cardLock = clientId ? cardLocks.current.get(clientId) : undefined;

  // Sync form when opening the drawer or switching clients — not on every board
  // optimistic update (that was wiping in-progress timeline edits).
  useEffect(() => {
    if (isOpen) {
      setShowCheckInCalendar(false);
      setShowConversation(false);
    }

    if (!client || !isOpen) return;

    const opened = clientToForm(client);
    formFill.current += 1;
    formBase.current = opened;
    formDataRef.current = opened;
    setFormData(opened);
    loadPayments();
    loadBrevoStatus();
    loadNextCheckIn();

    // Always loaded (not only when a funnel is already set) so the Channel editor's
    // funnel dropdown has options to pick from.
    apiClient
      .getFunnels()
      .then((rows: any[]) => {
        setFunnels(Array.isArray(rows) ? rows.map((f) => ({ id: f.id, name: f.name })) : []);
      })
      .catch(() => setFunnels([]));

    if (client.program_start_date && client.program_end_date) {
      apiClient.getClient(client.id).then((updatedClient) => {
        const normalized = withNormalizedLifecycle(updatedClient);
        if (normalized.lifecycle_state !== client.lifecycle_state) {
          onClientSaved?.(normalized);
        }
      }).catch((error) => {
        console.error('[ClientDetailDrawer] Error fetching updated client:', error);
      });
    }
    // intentionally clientId + isOpen only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, isOpen]);

  const takeServerCopy = (fresh: Client) => {
    const base = clientToForm(fresh);
    const next = rebaseForm(formDataRef.current, formBase.current, base);
    formBase.current = base;
    if (JSON.stringify(next) === JSON.stringify(formDataRef.current)) return;
    formDataRef.current = next;
    setFormData(next);
  };

  // The board can open the drawer with an older row and replace it with a fresh one, or refresh
  // the row later. Saves and card changes in flight update the form themselves.
  useEffect(() => {
    if (!client || !isOpen || pendingSave.current || pendingStage.current || cardLocks.current.has(client.id)) return;
    if (serverClient.current) takeServerCopy(serverClient.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the client row changes
  }, [client, isOpen]);

  // When the board triggers a refresh (Stripe/Whop/calendar sync), reload the drawer's
  // transactions + calendar summary even if the selected client didn't change.
  useEffect(() => {
    if (!isOpen || !client) return;
    loadPayments();
    loadNextCheckIn();
  }, [healthRefreshToken]);

  const getAllClientEmails = (c: Client) => {
    const set = new Set<string>();
    if (c.email?.trim()) set.add(c.email.trim());
    if (Array.isArray(c.emails)) c.emails.forEach((e) => e?.trim() && set.add(e.trim()));
    return Array.from(set);
  };

  // Check if client is in Brevo when Brevo status is loaded
  // Keyed on the email text, not the array, so a client refresh with the same emails does not
  // look the contact up again.
  const brevoEmailKey = client ? getAllClientEmails(client)[0] ?? '' : '';
  const brevoCheckGenRef = useRef(0);
  // The client the drawer shows now, so an add that finishes after a switch does not re-check
  // the earlier client into the new one's header.
  const shownClientIdRef = useRef<string | null>(null);
  shownClientIdRef.current = client?.id ?? null;
  useEffect(() => {
    if (brevoStatus?.connected && brevoEmailKey) {
      void checkClientInBrevo();
    } else {
      brevoCheckGenRef.current += 1;
      setClientInBrevo(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- checkClientInBrevo reads the current client
  }, [brevoStatus?.connected, brevoEmailKey]);

  const loadBrevoStatus = async () => {
    setBrevoLoading(true);
    try {
      const status = await apiClient.getBrevoStatus();
      setBrevoStatus(status);
    } catch (error) {
      console.error('Failed to load Brevo status:', error);
      setBrevoStatus({ connected: false });
    } finally {
      setBrevoLoading(false);
    }
  };

  const checkClientInBrevo = async () => {
    const emails = client ? getAllClientEmails(client) : [];
    if (!client || emails.length === 0 || !brevoStatus?.connected) {
      setClientInBrevo(false);
      return;
    }

    // A drawer switched to another client drops the earlier client's answer.
    const gen = ++brevoCheckGenRef.current;
    setCheckingBrevoContact(true);
    try {
      const existingContact = await apiClient.getBrevoContactByEmail(emails[0]);
      if (gen === brevoCheckGenRef.current) setClientInBrevo(existingContact !== null);
    } catch (error) {
      // getBrevoContactByEmail already maps 404 to null; anything else is a real error.
      console.error('Error checking if client is in Brevo:', error);
      if (gen === brevoCheckGenRef.current) setClientInBrevo(false);
    } finally {
      if (gen === brevoCheckGenRef.current) setCheckingBrevoContact(false);
    }
  };

  const handleEmailClient = () => {
    const emails = client ? getAllClientEmails(client) : [];
    if (!client || emails.length === 0) {
      alert('Client must have at least one email address to send email');
      return;
    }
    setEmailComposerDraft(null);
    setShowEmailComposer(true);
  };

  const loadPayments = async () => {
    if (!client) return;
    setPaymentsLoading(true);
    try {
      // If this is a merged client, pass all merged client IDs to fetch payments from all
      const mergedClientIds = client.meta?.merged_client_ids;
      const data = await apiClient.getClientPayments(client.id, mergedClientIds);
      setPayments(data);
    } catch (error) {
      console.error('Failed to load payments:', error);
    } finally {
      setPaymentsLoading(false);
    }
  };

  const loadNextCheckIn = async () => {
    if (!client) return;
    try {
      const data = await apiClient.getNextCheckIn(client.id);
      setNextCheckIn(data);
    } catch (error) {
      console.error('Failed to load next check-in:', error);
      setNextCheckIn(null);
    }
  };


  /** Take what the server saved into the open form and the board. */
  const takeSaved = (saved: Client) => {
    if (openClientId.current === saved.id) {
      serverClient.current = saved;
      takeServerCopy(saved);
    }
    onClientSaved?.(saved);
  };

  /** The newest copy of a client, for its edits that still wait. */
  const updateQueuedClient = (fresh: Client) => {
    queuedEdits.current.forEach((edit) => {
      if (edit.client.id === fresh.id) edit.client = fresh;
    });
  };

  /** Save the edits that waited. Called whenever a save or stage move lands. */
  const saveQueuedEdits = async (): Promise<void> => {
    if (pendingSave.current || pendingStage.current) return;
    const left = Array.from(queuedEdits.current).find(
      ([fill]) => fill !== formFill.current || !openClientId.current,
    );
    if (!left) {
      if (queuedEdits.current.delete(formFill.current)) void saveClientFields();
      return;
    }
    // The drawer moved on, so these are no longer in the form.
    const [fill, { client: from, form, base }] = left;
    queuedEdits.current.delete(fill);
    const updates = changedFields(from, rebaseForm(form, base, clientToForm(from)));
    if (updates && Object.keys(updates).length > 0) {
      let landed: () => void = () => undefined;
      pendingSave.current = new Promise((resolve) => {
        landed = resolve;
      });
      try {
        const updated = await apiClient.updateClient(from.id, updates);
        if (updated) {
          const saved = withNormalizedLifecycle(updated);
          updateQueuedClient(saved);
          takeSaved(saved);
        }
      } catch (error) {
        console.error('Failed to save the last edit:', error);
        alert(`Your last edit to ${from.first_name || 'this client'} was not saved. Please try again.`);
      } finally {
        pendingSave.current = null;
        landed();
      }
    }
    await saveQueuedEdits();
  };

  /** Save changed fields. False when the server did not take them. */
  const saveClientFields = async (data?: ClientForm, beforeCardChange = false): Promise<boolean> => {
    const client = serverClient.current;
    if (!client) return true;
    if (pendingSave.current || pendingStage.current) {
      queuedEdits.current.set(formFill.current, {
        client,
        form: data ?? formDataRef.current,
        base: formBase.current,
      });
      return true;
    }
    if (cardLocks.current.has(client.id) && !beforeCardChange) return true;
    // Only what was edited here is sent; every other field takes the newest server value.
    const snapshot = rebaseForm(data ?? formDataRef.current, formBase.current, clientToForm(client));
    formBase.current = clientToForm(client);
    if (JSON.stringify(snapshot) !== JSON.stringify(formDataRef.current)) {
      formDataRef.current = snapshot;
      setFormData(snapshot);
    }

    const updateData = changedFields(client, snapshot);
    if (!updateData) {
      alert('Invalid follow-up date');
      return false;
    }

      if (Object.keys(updateData).length === 0) {
        return true;
      }

      const previous = client;
      const hasTimerUpdate =
        'program_start_date' in updateData ||
        'program_end_date' in updateData ||
        'meta' in updateData;

      if (hasTimerUpdate) {
        const optimistic = buildOptimisticClientFromTimerFields(client, snapshot);
        const fieldUpdates = Object.fromEntries(
          Object.entries(updateData).filter(
            ([key]) => key !== 'meta' && key !== 'program_start_date' && key !== 'program_end_date',
          ),
        );
        onClientSaved?.(
          withNormalizedLifecycle({ ...optimistic, ...fieldUpdates } as Client),
        );
      }

      const fill = formFill.current;
      queuedEdits.current.delete(fill);
      setSavingFields(true);
      let landed: () => void = () => undefined;
      pendingSave.current = new Promise((resolve) => {
        landed = resolve;
      });
      try {
        const updated = await apiClient.updateClient(client.id, updateData);
        if (updated) {
          const saved = withNormalizedLifecycle(updated);
          updateQueuedClient(saved);
          // Compared with what was sent, so a field changed back during the save stays an edit.
          const waiting = queuedEdits.current.get(fill);
          if (waiting) waiting.base = snapshot;
          // Not when the form was filled again meanwhile: it holds the values from before.
          if (openClientId.current === client.id && formFill.current === fill) formBase.current = snapshot;
          takeSaved(saved);
        }
        return true;
      } catch (error) {
        console.error('Failed to update client:', error);
        // Not sent again on its own: the person decides after the message below.
        queuedEdits.current.delete(fill);
        if (hasTimerUpdate) {
          // Right away, so a card change waiting for this save sees that it did not land.
          if (openClientId.current === client.id) serverClient.current = previous;
          onClientSaved?.(previous);
        }
        alert('Failed to update client. Please try again.');
        return false;
      } finally {
        setSavingFields(false);
        pendingSave.current = null;
        landed();
        void saveQueuedEdits();
      }
  };

  /** Read a locked client back into the form and unlock it. On failure it stays locked, with a Reload button. */
  const readCardBack = async (id: string) => {
    const lock = cardLocks.current.get(id);
    if (!lock) return;
    const { version } = lock;
    let fresh: Client | null = null;
    for (let attempt = 0; attempt < 2 && !fresh; attempt += 1) {
      fresh = await apiClient.getClient(id, { fresh: true }).then(withNormalizedLifecycle, () => null);
    }
    // Another change started or finished since, or another read came first: that one unlocks the card.
    if (lock.running || lock.version !== version || cardLocks.current.get(id) !== lock) return;
    const open = openClientId.current === id;
    if (!fresh) {
      lock.failed = true;
      redrawLocks();
      if (open) onUpdate();
      return;
    }
    cardLocks.current.delete(id);
    redrawLocks();
    onClientSaved?.(fresh);
    if (!open) return;
    serverClient.current = fresh;
    if (lock.unsaved) {
      // The save before the change failed and the user was told: keep what they typed.
      takeServerCopy(fresh);
    } else {
      const form = clientToForm(fresh);
      formBase.current = form;
      formDataRef.current = form;
      setFormData(form);
    }
    loadPayments();
    loadNextCheckIn();
  };

  /**
   * Run a request that changes this client's card on the server, or with none, follow a change
   * already made. Edits are saved first and the fields are locked until the form is read back.
   */
  const changeClient = async (request?: () => Promise<unknown>) => {
    const opened = serverClient.current;
    if (!opened) return;
    const id = opened.id;
    let lock = cardLocks.current.get(id);
    if (lock) {
      lock.running += 1;
    } else {
      const created: CardLock = {
        running: 1,
        failed: false,
        version: 0,
        unsaved: false,
        ready: Promise.resolve(),
      };
      lock = created;
      cardLocks.current.set(id, created);
      created.ready = (async () => {
        while (pendingSave.current || pendingStage.current) {
          await pendingSave.current;
          await pendingStage.current;
        }
        if (openClientId.current !== id || !serverClient.current) return;
        created.unsaved = !(await saveClientFields(undefined, true));
      })();
    }
    lock.failed = false;
    redrawLocks();
    try {
      await lock.ready;
      if (request) {
        if (lock.unsaved) throw new Error('unsaved edits');
        await request();
      }
    } finally {
      lock.running -= 1;
      lock.version += 1;
      if (!lock.running) await readCardBack(id);
    }
  };

  const handleAdvanceStage = async () => {
    if (!client || advancingStage) return;
    const normalizedLifecycle =
      normalizeLifecycleColumn(client.lifecycle_state) ?? client.lifecycle_state;
    const nextStage = getNextPipelineStage(normalizedLifecycle);
    if (!nextStage) return;

    const previous = client;
    const updateData: Record<string, unknown> = { lifecycle_state: nextStage.id };
    if (normalizedLifecycle === 'offboarding' && nextStage.id !== 'offboarding') {
      updateData.program_progress_percent = null;
      updateData.program_duration_days = null;
      updateData.program_start_date = null;
      updateData.program_end_date = null;
    }

    const optimistic = withNormalizedLifecycle({
      ...client,
      lifecycle_state: nextStage.id,
    });
    onClientSaved?.(optimistic);

    setAdvancingStage(true);
    let landed: () => void = () => undefined;
    pendingStage.current = new Promise((resolve) => {
      landed = resolve;
    });
    try {
      const updated = await apiClient.updateClient(client.id, updateData);
      if (updated) {
        const moved = withNormalizedLifecycle(updated);
        updateQueuedClient(moved);
        takeSaved(moved);
      }
    } catch (error: unknown) {
      updateQueuedClient(previous);
      // Right away, so an edit that waited for the move is not compared with the new stage.
      if (openClientId.current === previous.id) serverClient.current = previous;
      onClientSaved?.(previous);
      console.error('Failed to advance client stage:', error);
      const detail =
        (error as { response?: { data?: { detail?: string } } })?.response?.data?.detail ??
        'Failed to move client to the next stage. Please try again.';
      alert(typeof detail === 'string' ? detail : 'Failed to move client to the next stage. Please try again.');
    } finally {
      setAdvancingStage(false);
      pendingStage.current = null;
      landed();
      void saveQueuedEdits();
    }
  };

  const handleAddToBrevo = async () => {
    if (!client || !client.email) {
      alert('Client must have an email address to add to Brevo');
      return;
    }

    if (!client.first_name || !client.last_name) {
      alert('Client must have both first name and last name to add to Brevo');
      return;
    }

    if (!brevoStatus?.connected) {
      alert('Brevo is not connected. Please connect Brevo first.');
      return;
    }

    if (!confirm(`Add/Update ${client.first_name} ${client.last_name} (${client.email}) in Brevo?`)) {
      return;
    }

    setAddingToBrevo(true);
    const addedClientId = client.id;
    try {
      const attributes: Record<string, any> = {
        FIRSTNAME: client.first_name,
        LASTNAME: client.last_name,
      };
      
      if (client.phone) {
        attributes.SMS = client.phone;
        attributes.PHONE = client.phone;
      }

      // First, try to check if contact exists by trying to get it
      // If it exists, update it; if not, create it
      let contactExists = false;
      try {
        // Fresh read: whether to create or update must not rest on a cached answer.
        const existingContact = await apiClient.getBrevoContactByEmail(client.email, { fresh: true });
        contactExists = existingContact !== null;
      } catch (error: any) {
        // If 404, contact doesn't exist - that's fine, we'll create it
        if (error.response?.status !== 404) {
          console.warn('Error checking for existing contact:', error);
        }
      }

      if (contactExists) {
        // Update existing contact using PUT endpoint
        // According to Brevo API: https://developers.brevo.com/reference/update-contact
        // We can use email as identifier with identifierType=email_id
        await apiClient.updateBrevoContact(
          client.email,
          { attributes },
          'email_id'
        );
        alert(`Successfully updated ${client.first_name} ${client.last_name} in Brevo!`);
      } else {
        // Create new contact
        await apiClient.createBrevoContact({
          email: client.email,
          attributes,
          updateEnabled: false, // Don't update on create, we handle that separately
        });
        alert(`Successfully added ${client.first_name} ${client.last_name} to Brevo!`);
      }
      
      // Refresh Brevo status in case it changed, then the contact state (the write above
      // cleared the lookup cache), so the header switches to the Email button.
      await loadBrevoStatus();
      if (shownClientIdRef.current === addedClientId) void checkClientInBrevo();
    } catch (error: any) {
      console.error('Failed to add/update client in Brevo:', error);
      const errorMessage = error.response?.data?.detail || error.message || 'Failed to add/update client in Brevo';
      
      // If update failed with 404, try creating instead
      if (error.response?.status === 404 && errorMessage.includes('not found')) {
        try {
          const attributes: Record<string, any> = {
            FIRSTNAME: client.first_name,
            LASTNAME: client.last_name,
          };
          if (client.phone) {
            attributes.SMS = client.phone;
            attributes.PHONE = client.phone;
          }
          await apiClient.createBrevoContact({
            email: client.email!,
            attributes,
            updateEnabled: false,
          });
          alert(`Successfully added ${client.first_name} ${client.last_name} to Brevo!`);
          if (shownClientIdRef.current === addedClientId) void checkClientInBrevo();
        } catch (createError: any) {
          alert(`Error adding to Brevo: ${createError.response?.data?.detail || createError.message || 'Failed to create contact'}`);
        }
      } else {
        alert(`Error adding/updating in Brevo: ${errorMessage}`);
      }
    } finally {
      setAddingToBrevo(false);
    }
  };

  const followUpBar = useMemo(() => {
    if (!client) return null;
    const isLeadLocal =
      (LEAD_PIPELINE_COLUMNS as readonly string[]).includes(client.lifecycle_state);
    if (!isLeadLocal) return null;
    let effective: Client = client;
    const baseMeta: Record<string, unknown> =
      client.meta && typeof client.meta === 'object' ? { ...client.meta } : {};
    const trimmed = formData.follow_up_due_date?.trim();
    if (trimmed) {
      try {
        baseMeta.follow_up_due_at = dateInputToFollowUpIso(trimmed);
        effective = { ...client, meta: baseMeta as Client['meta'] };
      } catch {
        effective = client;
      }
    } else {
      delete baseMeta.follow_up_due_at;
      effective = { ...client, meta: baseMeta as Client['meta'] };
    }
    return computeLeadFollowUpBar(effective);
  }, [client, formData.follow_up_due_date]);

  if (!client) return null;

  const conversationPanel = showConversation ? (
    <ClientConversationPanel
      key={client.id}
      client={client}
      onClose={() => setShowConversation(false)}
      changeClient={changeClient}
    />
  ) : null;

  const isLead =
    (LEAD_PIPELINE_COLUMNS as readonly string[]).includes(client.lifecycle_state);

  const normalizedLifecycle =
    normalizeLifecycleColumn(client.lifecycle_state) ?? client.lifecycle_state;
  const nextStage = getNextPipelineStage(normalizedLifecycle);
  const currentStageTitle = getPipelineStageTitle(normalizedLifecycle);

  const formatDate = (date: string | null | undefined) => {
    if (!date) return 'Never';
    return new Date(date).toLocaleDateString();
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  const totalPaid = payments?.total_amount_paid || (client?.lifetime_revenue_cents ?? 0) / 100;
  const recordedPaidCents =
    payments?.total_amount_paid_cents ?? client?.lifetime_revenue_cents ?? 0;
  const planContractCents = client.offer_enrollment?.total_cents ?? 0;
  const planOwedCents =
    planContractCents > 0 ? Math.max(0, planContractCents - recordedPaidCents) : null;

  return (
    <>
    <Transition show={isOpen} as={Fragment}>
      <Dialog 
        as="div" 
        className="relative z-[70]" 
        onClose={onClose}
      >
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-300"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-200"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/40" />
        </Transition.Child>

        <div className="fixed inset-0 overflow-hidden">
          <div className="absolute inset-0 overflow-hidden">
            <div className="pointer-events-none fixed inset-y-0 right-0 flex max-w-full pl-0 sm:pl-10">
              <Transition.Child
                as={Fragment}
                enter="transform transition ease-in-out duration-500 sm:duration-700"
                enterFrom="translate-x-full"
                enterTo="translate-x-0"
                leave="transform transition ease-in-out duration-500 sm:duration-700"
                leaveFrom="translate-x-0"
                leaveTo="translate-x-full"
              >
                <Dialog.Panel className="pointer-events-auto w-full sm:w-[min(92vw,1400px)] max-w-none flex h-full max-h-[100dvh] flex-col bg-white dark:bg-gray-950 rounded-none sm:rounded-lg shadow-lg border border-gray-200 dark:border-white/10">
                  <div className="flex flex-1 min-h-0 overflow-hidden flex flex-col">
                    <div className="flex-1 min-w-0 flex flex-col overflow-hidden relative">
                    <div className="flex-shrink-0 px-3 py-3 sm:px-6 sm:py-4 border-b border-gray-200 dark:border-white/10">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                        <Dialog.Title className="text-base sm:text-lg font-semibold text-gray-900 dark:text-gray-100 truncate min-w-0 pr-8 sm:pr-0 relative">
                          Client Profile
                          <button
                            type="button"
                            onClick={onClose}
                            className="absolute right-0 top-1/2 -translate-y-1/2 p-2 rounded-lg text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-white/10 transition-colors sm:hidden"
                            aria-label="Close"
                          >
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                          </button>
                        </Dialog.Title>
                            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap min-w-0">
                              {savingFields || cardLock?.running ? (
                                <span className="text-xs text-gray-400 dark:text-gray-500" aria-live="polite">
                                  Saving…
                                </span>
                              ) : null}
                              {client?.first_name && client?.last_name && brevoStatus?.connected && (
                                clientInBrevo && getAllClientEmails(client).length > 0 ? (
                                  <button
                                    type="button"
                                    onClick={handleEmailClient}
                                    disabled={checkingBrevoContact}
                                    className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 py-1.5 sm:px-4 sm:py-2 text-xs sm:text-sm font-medium rounded-lg border border-gray-300 dark:border-white/20 bg-white dark:bg-white/5 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/10 transition-colors disabled:opacity-50"
                                    title="Send email to this client via Brevo"
                                  >
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                                    </svg>
                                    <span>{checkingBrevoContact ? 'Checking...' : 'Email'}</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={handleAddToBrevo}
                                    disabled={addingToBrevo || getAllClientEmails(client).length === 0}
                                    className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 py-1.5 sm:px-4 sm:py-2 text-xs sm:text-sm font-medium rounded-lg border border-gray-300 dark:border-white/20 bg-white dark:bg-white/5 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/10 transition-colors disabled:opacity-50"
                                    title="Add this client as a contact in Brevo"
                                  >
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                                    </svg>
                                    <span className="truncate max-w-[6.5rem] sm:max-w-none">{addingToBrevo ? 'Adding...' : 'Add to Brevo'}</span>
                                  </button>
                                )
                              )}
                              <button
                                type="button"
                                onClick={openCalendar}
                                className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 py-1.5 sm:px-4 sm:py-2 text-xs sm:text-sm font-medium rounded-lg border border-green-300 dark:border-green-500/50 bg-green-50 dark:bg-green-900/20 text-green-800 dark:text-green-200 hover:bg-green-100 dark:hover:bg-green-900/30 transition-colors"
                                title="View and sync check-in calendar"
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                </svg>
                                Calendar
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setShowCheckInCalendar(false);
                                  setShowConversation((v) => !v);
                                }}
                                aria-pressed={showConversation}
                                className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 py-1.5 sm:px-4 sm:py-2 text-xs sm:text-sm font-medium rounded-lg border border-gray-300 dark:border-white/20 bg-white dark:bg-white/5 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/10 transition-colors"
                                title="Open their Instagram conversation"
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.86 9.86 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                                </svg>
                                Conversation
                              </button>
                              {nextStage ? (
                                <button
                                  type="button"
                                  onClick={() => void handleAdvanceStage()}
                                  disabled={advancingStage || savingFields || !!cardLock}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:px-4 sm:py-2 text-xs sm:text-sm font-medium rounded-lg border border-primary-300 dark:border-primary-500/50 bg-primary-50 dark:bg-primary-900/20 text-primary-800 dark:text-primary-200 hover:bg-primary-100 dark:hover:bg-primary-900/30 transition-colors disabled:opacity-50 min-w-0"
                                  title={`Move from ${currentStageTitle} to ${nextStage.title}`}
                                >
                                  <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                                  </svg>
                                  <span className="truncate max-w-[7rem] sm:max-w-[10rem] md:max-w-none">
                                    {advancingStage ? 'Moving…' : `→ ${nextStage.title}`}
                                  </span>
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={onClose}
                                className="hidden sm:inline-flex p-2 rounded-lg text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-white/10 transition-colors"
                                aria-label="Close"
                              >
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                </svg>
                              </button>
                            </div>
                        </div>
                    </div>

                    {cardLock?.failed ? (
                      <p role="alert" className="px-4 py-2 text-xs text-red-600 dark:text-red-400 sm:px-6">
                        Could not reload this client, so editing is paused.{' '}
                        <button type="button" className="underline" onClick={() => void readCardBack(client.id)}>
                          Reload
                        </button>
                      </p>
                    ) : null}
                    <div className="flex flex-1 min-h-0 flex-col lg:flex-row overflow-hidden">
                      {showCheckInCalendar ? (
                        <div className="lg:hidden absolute inset-0 z-20 flex flex-col bg-white dark:bg-gray-900 border-l border-gray-200 dark:border-white/10">
                          <ClientCheckInCalendar
                            client={client}
                            isOpen={showCheckInCalendar}
                            onClose={() => {
                              setShowCheckInCalendar(false);
                              loadNextCheckIn();
                            }}
                            onCloseBoth={() => {
                              setShowCheckInCalendar(false);
                              onClose();
                            }}
                            inline
                          />
                        </div>
                      ) : null}

                      <div className="flex flex-1 min-w-0 flex-col lg:flex-row overflow-hidden">
                        <fieldset disabled={!!cardLock} className="contents">
                        <div className="flex-1 min-w-0 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5 space-y-5">
                          <ClientNotesSection
                            value={formData.notes}
                            onChange={(notes) => setFormData({ ...formData, notes })}
                            onBlurSave={fieldBlurSave}
                          />
                          <ClientStrategyPanel
                            client={client}
                            healthRefreshToken={healthRefreshToken}
                            onClientUpdated={onUpdate}
                            onClientPatched={onClientSaved}
                            onHealthScoreLoaded={onHealthScoreLoaded}
                            onOpenEmailComposerWithDraft={(draft) => {
                              const emails = getAllClientEmails(client);
                              if (emails.length === 0) {
                                alert('Add an email address to this client to compose a message.');
                                return;
                              }
                              setEmailComposerDraft({
                                initialSubject: draft.subject,
                                initialHtmlContent: draft.bodyHtml,
                                initialTextContent: draft.bodyText,
                              });
                              setShowEmailComposer(true);
                            }}
                          />
                        </div>

                        <aside className="w-full lg:w-80 xl:w-96 shrink-0 border-t lg:border-t-0 lg:border-l border-gray-200 dark:border-white/10 overflow-y-auto bg-gray-50 dark:bg-gray-900">
                          <LeadScoreBreakdown client={client} />
                          <ClientProfileRail
                            client={client}
                            highlightDealValue={highlightDealValue}
                            funnels={funnels}
                            formData={{
                              first_name: formData.first_name,
                              last_name: formData.last_name,
                              email: formData.email,
                              emails: formData.emails,
                              phone: formData.phone,
                              instagram: formData.instagram,
                              source_channel: formData.source_channel,
                              source_funnel_id: formData.source_funnel_id,
                              program_start_date: formData.program_start_date,
                              program_end_date: formData.program_end_date,
                              follow_up_due_date: formData.follow_up_due_date,
                            }}
                            setFormData={(action) => {
                              setFormData((prev) => {
                                const patch =
                                  typeof action === 'function'
                                    ? action({
                                        first_name: prev.first_name,
                                        last_name: prev.last_name,
                                        email: prev.email,
                                        emails: prev.emails,
                                        phone: prev.phone,
                                        instagram: prev.instagram,
                                        source_channel: prev.source_channel,
                                        source_funnel_id: prev.source_funnel_id,
                                        program_start_date: prev.program_start_date,
                                        program_end_date: prev.program_end_date,
                                        follow_up_due_date: prev.follow_up_due_date,
                                      })
                                    : action;
                                // Do not pushTimerOptimistic on every keystroke — that updated
                                // `client` and used to reset this form mid-edit. Optimistic
                                // board updates run on blur via saveClientFields instead.
                                return { ...prev, ...patch };
                              });
                            }}
                            fieldBlurSave={fieldBlurSave}
                            saveClientFields={(data) =>
                              saveClientFields(
                                data ? { ...formDataRef.current, ...data } : undefined,
                              )
                            }
                            isLead={isLead}
                            followUpBar={followUpBar}
                            payments={payments}
                            paymentsLoading={paymentsLoading}
                            totalPaid={totalPaid}
                            recordedPaidCents={recordedPaidCents}
                            planContractCents={planContractCents}
                            planOwedCents={planOwedCents}
                            formatCurrency={formatCurrency}
                            formatDate={formatDate}
                            nextCheckIn={nextCheckIn}
                            onOpenCalendar={openCalendar}
                            onAddManualPayment={() => setShowManualPaymentForm(true)}
                            onDeletePayment={async (payment) => {
                              const isManual = payment.type === 'manual_payment';
                              const isWhop = payment.type === 'whop';
                              if (
                                !confirm(
                                  isManual
                                    ? 'Delete this manual payment?'
                                    : isWhop
                                      ? 'Remove this Whop payment from Sweep? Whop itself is unchanged.'
                                      : 'Remove this Stripe payment from Sweep? Use this for refunds or incorrect imports. Stripe itself is unchanged.'
                                )
                              ) {
                                return;
                              }
                              setDeletingPaymentId(payment.id);
                              try {
                                if (isManual) {
                                  await apiClient.deleteManualPayment(client.id, payment.id);
                                } else {
                                  await apiClient.deleteStripePayment(payment.id, true);
                                }
                                loadPayments();
                                onUpdate();
                              } catch (error: unknown) {
                                const err = error as { response?: { data?: { detail?: string } } };
                                alert(err?.response?.data?.detail || 'Failed to delete payment');
                              } finally {
                                setDeletingPaymentId(null);
                              }
                            }}
                            deletingPaymentId={deletingPaymentId}
                            onClientSaved={onClientSaved}
                            onReloadPayments={loadPayments}
                          />
                        </aside>
                        </fieldset>

                        {/* One panel for both layouts: full screen on small widths, a side column on large ones. */}
                        {conversationPanel ? (
                          <div className="absolute inset-0 z-20 flex overflow-hidden bg-white dark:bg-gray-900 lg:static lg:z-auto lg:w-[min(460px,36vw)] lg:shrink-0 lg:border-l lg:border-gray-200 dark:lg:border-white/10">
                            {conversationPanel}
                          </div>
                        ) : null}

                        {showCheckInCalendar ? (
                          <div className="hidden lg:flex w-[min(420px,32vw)] shrink-0 border-l border-gray-200 dark:border-white/10 overflow-hidden">
                            <ClientCheckInCalendar
                              client={client}
                              isOpen={showCheckInCalendar}
                              onClose={() => {
                                setShowCheckInCalendar(false);
                                loadNextCheckIn();
                              }}
                              onCloseBoth={() => {
                                setShowCheckInCalendar(false);
                                onClose();
                              }}
                              inline
                            />
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {showManualPaymentForm && (
                      <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60]">
                        <div className="bg-white dark:bg-gray-800 rounded-lg p-6 max-w-md w-full mx-4">
                          <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">
                            Add Manual Payment
                          </h3>
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              if (!client) return;
                              setSubmittingManualPayment(true);
                              try {
                                let paymentDateISO: string | undefined;
                                if (manualPaymentForm.payment_date) {
                                  const [year, month, day] = manualPaymentForm.payment_date
                                    .split('-')
                                    .map(Number);
                                  const localDate = new Date(year, month - 1, day, 0, 0, 0, 0);
                                  paymentDateISO = localDate.toISOString();
                                }
                                await apiClient.createManualPayment(
                                  client.id,
                                  parseFloat(manualPaymentForm.amount),
                                  paymentDateISO,
                                  manualPaymentForm.description || undefined,
                                  manualPaymentForm.payment_method || undefined,
                                  manualPaymentForm.receipt_url || undefined,
                                  parseFloat(manualPaymentForm.revenue),
                                );
                                setShowManualPaymentForm(false);
                                setManualPaymentForm({
                                  amount: '',
                                  revenue: '',
                                  payment_date: new Date().toISOString().split('T')[0],
                                  description: '',
                                  payment_method: '',
                                  receipt_url: '',
                                });
                                loadPayments();
                                onUpdate();
                                dispatchManualPaymentCreated();
                              } catch (error: unknown) {
                                const err = error as { response?: { data?: { detail?: string } } };
                                console.error('Failed to create manual payment:', error);
                                alert(err?.response?.data?.detail || 'Failed to create manual payment');
                              } finally {
                                setSubmittingManualPayment(false);
                              }
                            }}
                          >
                            <div className="space-y-4">
                              <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                  Cash collected ($)
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0.01"
                                  required
                                  value={manualPaymentForm.amount}
                                  onChange={(e) => {
                                    const amount = e.target.value;
                                    setManualPaymentForm((f) => ({
                                      ...f,
                                      amount,
                                      revenue: f.revenue === '' || f.revenue === f.amount ? amount : f.revenue,
                                    }));
                                  }}
                                  className="w-full rounded-md glass-input focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                                  placeholder="0.00"
                                />
                              </div>
                              <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                  Revenue ($)
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  required
                                  value={manualPaymentForm.revenue}
                                  onChange={(e) =>
                                    setManualPaymentForm({ ...manualPaymentForm, revenue: e.target.value })
                                  }
                                  className="w-full rounded-md glass-input focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                                  placeholder="0.00"
                                />
                              </div>
                              <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                  Payment Date
                                </label>
                                <input
                                  type="date"
                                  required
                                  value={manualPaymentForm.payment_date}
                                  onChange={(e) =>
                                    setManualPaymentForm({
                                      ...manualPaymentForm,
                                      payment_date: e.target.value,
                                    })
                                  }
                                  className="w-full rounded-md glass-input focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                                />
                              </div>
                              <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                  Payment Method (optional)
                                </label>
                                <select
                                  value={manualPaymentForm.payment_method}
                                  onChange={(e) =>
                                    setManualPaymentForm({
                                      ...manualPaymentForm,
                                      payment_method: e.target.value,
                                    })
                                  }
                                  className="w-full rounded-md glass-input focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                                >
                                  <option value="">Select method...</option>
                                  <option value="cash">Cash</option>
                                  <option value="check">Check</option>
                                  <option value="bank_transfer">Bank Transfer</option>
                                  <option value="other">Other</option>
                                </select>
                              </div>
                              <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                  Description (optional)
                                </label>
                                <textarea
                                  value={manualPaymentForm.description}
                                  onChange={(e) =>
                                    setManualPaymentForm({
                                      ...manualPaymentForm,
                                      description: e.target.value,
                                    })
                                  }
                                  className="w-full rounded-md glass-input focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                                  rows={3}
                                />
                              </div>
                              <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                  Receipt URL (optional)
                                </label>
                                <input
                                  type="url"
                                  value={manualPaymentForm.receipt_url}
                                  onChange={(e) =>
                                    setManualPaymentForm({
                                      ...manualPaymentForm,
                                      receipt_url: e.target.value,
                                    })
                                  }
                                  className="w-full rounded-md glass-input focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                                  placeholder="https://..."
                                />
                              </div>
                            </div>
                            <div className="mt-6 flex justify-end space-x-3">
                              <button
                                type="button"
                                onClick={() => setShowManualPaymentForm(false)}
                                className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 rounded-md hover:bg-gray-200 dark:hover:bg-gray-600"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={submittingManualPayment}
                                className="px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700 disabled:opacity-50"
                              >
                                {submittingManualPayment ? 'Adding...' : 'Add Payment'}
                              </button>
                            </div>
                          </form>
                        </div>
                      </div>
                    )}

                  </div>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </div>
      </Dialog>
    </Transition>

    {/* Email Composer Modal */}
    {showEmailComposer && client && getAllClientEmails(client).length > 0 && (
      <EmailComposer
        key={`email-${client.id}-${emailComposerDraft?.initialSubject ?? 'blank'}-${(emailComposerDraft?.initialTextContent ?? '').length}`}
        recipients={getAllClientEmails(client).map((email) => ({
          email,
          name: client.first_name && client.last_name ? `${client.first_name} ${client.last_name}` : undefined,
        }))}
        initialSubject={emailComposerDraft?.initialSubject}
        initialHtmlContent={emailComposerDraft?.initialHtmlContent}
        initialTextContent={emailComposerDraft?.initialTextContent}
        onClose={() => {
          setShowEmailComposer(false);
          setEmailComposerDraft(null);
        }}
        onSuccess={() => {
          setShowEmailComposer(false);
          setEmailComposerDraft(null);
        }}
      />
    )}

    </>
  );
}
