import { parseApiUtcMs } from './leadFollowUp';
import type { Client } from '@/types/client';
import { peekCachedClientsList } from '@/lib/api';
import { orgIdFromAccessToken } from '@/lib/orgScope';
import { normalizeLifecycleColumn, PIPELINE_COLUMNS } from '@/lib/pipelineColumns';

type Listener = () => void;

const PIPELINE_FILTER_STORAGE_PREFIX = 'pipelineColumnFilter';

let scopedOrgId: string | null = null;
let clients: Client[] = [];
const listeners = new Set<Listener>();

function pipelineFilterStorageKey(): string {
  return `${PIPELINE_FILTER_STORAGE_PREFIX}_${orgIdFromAccessToken()}`;
}

/** Drop in-memory board rows when JWT org_id changes (org switch / impersonation). */
function syncOrgScope(): void {
  const org = orgIdFromAccessToken();
  if (scopedOrgId === org) return;
  scopedOrgId = org;
  clients = [];
}

export function pipelineClientsEqual(a: Client[], b: Client[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].id !== b[i].id) return false;
    if (a[i].updated_at !== b[i].updated_at) return false;
    if (a[i].lifecycle_state !== b[i].lifecycle_state) return false;
  }
  return true;
}

/** In-memory pipeline board state — scoped by org; survives tab switches within the same org. */
export function getPipelineClients(): Client[] {
  syncOrgScope();
  return clients;
}

/** Prime store from GET /clients cache so snapshot + board match before network returns. */
export function hydratePipelineStoreFromCache(): boolean {
  syncOrgScope();
  if (clients.length > 0) return true;
  const cached = peekCachedClientsList();
  if (!cached?.length) return false;
  clients = cached.map((client) => {
    const column = normalizeLifecycleColumn(client.lifecycle_state);
    return column && column !== client.lifecycle_state
      ? { ...client, lifecycle_state: column }
      : client;
  });
  notifyPipelineListeners();
  return true;
}

function notifyPipelineListeners(): void {
  listeners.forEach((listener) => listener());
}

export function setPipelineClients(next: Client[]): void {
  syncOrgScope();
  if (pipelineClientsEqual(clients, next)) return;
  clients = next;
  notifyPipelineListeners();
}

/** Whether row is an earlier copy of the same client than other. */
export function isOlderClientRow(row: Client, other: Client): boolean {
  const rowMs = parseApiUtcMs(row.updated_at);
  const otherMs = parseApiUtcMs(other.updated_at);
  return rowMs > 0 && otherMs > 0 && rowMs < otherMs;
}

/** A board row with a newer response laid over it. */
export function mergeClientRow(existing: Client, incoming: Client): Client {
  const incomingIsStale = isOlderClientRow(incoming, existing);

  // Skip undefined so optimistic patches don't wipe fields they didn't set
  // (e.g. program_end_date: undefined clearing a saved end date).
  const incomingDefined = Object.fromEntries(
    Object.entries(incoming).filter(([, value]) => value !== undefined),
  ) as Partial<Client>;

  const merged: Client = {
    ...existing,
    ...incomingDefined,
    offer_enrollment:
      'offer_enrollment' in incoming ? incoming.offer_enrollment : existing.offer_enrollment,
    meta: 'meta' in incoming ? incoming.meta : existing.meta,
  };
  // Only the board list sends booked_call; single-client responses carry null. Keep the
  // known call while the card is still Booked.
  if (!incoming.booked_call && merged.lifecycle_state === 'booked') {
    merged.booked_call = existing.booked_call ?? null;
  }

  // Avoid a slower PATCH (e.g. program clear while still dead) overwriting a newer column move.
  if (incomingIsStale && incoming.lifecycle_state !== existing.lifecycle_state) {
    merged.lifecycle_state = existing.lifecycle_state;
  }

  return merged;
}

export function patchPipelineClient(updated: Client): void {
  syncOrgScope();
  const normalized = {
    ...updated,
    lifecycle_state:
      normalizeLifecycleColumn(updated.lifecycle_state) ?? updated.lifecycle_state,
  } as Client;
  const idx = clients.findIndex((c) => c.id === normalized.id);
  if (idx >= 0) {
    clients = clients.map((c, i) => (i === idx ? normalized : c));
  } else {
    clients = [normalized, ...clients];
  }
  notifyPipelineListeners();
}

export function removePipelineClient(clientId: string): void {
  syncOrgScope();
  clients = clients.filter((c) => c.id !== clientId);
  notifyPipelineListeners();
}

/** Lay a fresh server copy over its board row. A card that is not on the board, or was removed
 * while this was read, is not added, and an older copy is dropped. */
export function refreshPipelineClient(fresh: Client): void {
  const row = getPipelineClients().find((c) => c.id === fresh.id);
  if (!row || isOlderClientRow(fresh, row)) return;
  patchPipelineClient(
    mergeClientRow(row, {
      ...fresh,
      lifecycle_state: normalizeLifecycleColumn(fresh.lifecycle_state) ?? fresh.lifecycle_state,
    } as Client),
  );
}

/** Take a card off the board that was combined into another, keeping its upcoming sales call. */
export function foldPipelineClient(removedId: string, keptId: string): void {
  const rows = getPipelineClients();
  const call = rows.find((c) => c.id === removedId)?.booked_call;
  const kept = rows.find((c) => c.id === keptId);
  if (kept && call && !kept.booked_call) patchPipelineClient({ ...kept, booked_call: call });
  removePipelineClient(removedId);
}

export function clearPipelineStore(): void {
  scopedOrgId = orgIdFromAccessToken();
  clients = [];
  notifyPipelineListeners();
}

export function subscribePipelineClients(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function pipelineCountsFromClients(clientList: Client[]): Record<string, number> {
  const counts = Object.fromEntries(PIPELINE_COLUMNS.map((col) => [col.id, 0]));
  for (const client of clientList) {
    const col = normalizeLifecycleColumn(client.lifecycle_state);
    if (col && col in counts) counts[col]++;
  }
  return counts;
}

/** Persist snapshot funnel filter across tab switches (session only, per org). */
export function setPipelineColumnFilter(column: string | null): void {
  if (typeof sessionStorage === 'undefined') return;
  const key = pipelineFilterStorageKey();
  if (column) sessionStorage.setItem(key, column);
  else sessionStorage.removeItem(key);
}

export function peekPipelineColumnFilter(): string | null {
  if (typeof sessionStorage === 'undefined') return null;
  return sessionStorage.getItem(pipelineFilterStorageKey());
}

export function consumePipelineColumnFilter(): string | null {
  const v = peekPipelineColumnFilter();
  if (v) sessionStorage.removeItem(pipelineFilterStorageKey());
  return v;
}

const PIPELINE_GRID_INTENT_PREFIX = 'pipelineGridIntent';

/** Deep-link hand-off into the Pipeline Grid (e.g. Funnels dashboard "View in Pipeline Grid"). */
export type PipelineGridIntent = {
  /** Board source-filter keys (OR): 'organic', 'paid', or 'funnel:<id>'. */
  sourceKeys?: string[];
  /** Open this client's drawer (stays on the current board view). */
  openClientId?: string;
  /** With openClientId: scroll to + highlight the offer / deal value editor. */
  focusDealValue?: boolean;
};

function pipelineGridIntentKey(): string {
  return `${PIPELINE_GRID_INTENT_PREFIX}_${orgIdFromAccessToken()}`;
}

/** Fired after an intent is stored, so a Pipeline board that is already open picks it up. */
export const PIPELINE_GRID_INTENT_EVENT = 'pipeline-grid-intent';

export function setPipelineGridIntent(intent: PipelineGridIntent): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(pipelineGridIntentKey(), JSON.stringify(intent));
  } catch {
    /* storage blocked: link still opens the Pipeline tab, just unfiltered */
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PIPELINE_GRID_INTENT_EVENT));
}

export function consumePipelineGridIntent(): PipelineGridIntent | null {
  if (typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(pipelineGridIntentKey());
    if (!raw) return null;
    sessionStorage.removeItem(pipelineGridIntentKey());
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as PipelineGridIntent) : null;
  } catch {
    return null;
  }
}

/** Reset org scope without clearing listeners — used after org switch before reload. */
export function resetPipelineOrgScope(): void {
  scopedOrgId = null;
  clients = [];
  notifyPipelineListeners();
}
