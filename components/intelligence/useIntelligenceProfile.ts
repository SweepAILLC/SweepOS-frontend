import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from '@/lib/api';
import { normalizeOfferLadder } from '@/lib/offerLadder';
import type { AIProfile, UpdateProfile } from './types';

const AUTOSAVE_MS = 1500;

function errorMessage(err: unknown, fallback: string): string {
  return (
    (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
    (err as Error)?.message ||
    fallback
  );
}

function fromServer(saved: unknown): AIProfile {
  if (saved == null || typeof saved !== 'object') return {};
  const next = saved as AIProfile;
  return {
    ...next,
    ...(next.offer_ladder ? { offer_ladder: normalizeOfferLadder(next.offer_ladder) } : {}),
  };
}

export type SaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

// Fired after any instance saves, so other open copies (the tab behind the setup modal) reload
// instead of later overwriting the newer profile with their stale one.
const SAVED_EVENT = 'sweep:intelligence-profile-saved';

/**
 * Loads the current user's Intelligence profile (`ai_profile` in user settings) and saves it
 * automatically a moment after each edit. Shared by the Intelligence tab and the new-org setup
 * modal so both read and write the same way.
 *
 * The server replaces `ai_profile` whole on every save, so two rules keep data safe:
 * edits are refused until a load has succeeded (an empty form after a failed load must never be
 * saved over the real profile), and saves run one at a time in order (an older save can never
 * land after a newer one).
 */
export function useIntelligenceProfile(opts: { onLoaded?: () => void } = {}) {
  const { onLoaded } = opts;
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<AIProfile>({});

  // Each edit bumps `editSeq`; a save only clears "dirty" if no edit landed while it was in flight.
  const editSeq = useRef(0);
  const savedSeq = useRef(0);
  const profileRef = useRef<AIProfile>({});
  const loadedRef = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));
  const instanceId = useRef(Math.random().toString(36).slice(2));

  const loadProfile = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const settings = await apiClient.getUserSettings();
      const next = fromServer(settings?.ai_profile);
      profileRef.current = next;
      setProfile(next);
      savedSeq.current = editSeq.current;
      loadedRef.current = true;
      setLoaded(true);
      setStatus('idle');
    } catch (err: unknown) {
      setError(errorMessage(err, 'Failed to load'));
    } finally {
      setLoading(false);
      onLoaded?.();
    }
  }, [onLoaded]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  // Reload when the profile changed elsewhere (Marketing Intel "Re-analyze", or another open
  // copy of this hook saved), unless this copy has edits that are not saved yet.
  useEffect(() => {
    const onReanalyzed = () => {
      if (editSeq.current === savedSeq.current) void loadProfile();
    };
    const onSaved = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== instanceId.current) onReanalyzed();
    };
    window.addEventListener('sweep:content-studio-reanalyzed', onReanalyzed);
    window.addEventListener(SAVED_EVENT, onSaved);
    return () => {
      window.removeEventListener('sweep:content-studio-reanalyzed', onReanalyzed);
      window.removeEventListener(SAVED_EVENT, onSaved);
    };
  }, [loadProfile]);

  const saveNow = useCallback(async (): Promise<boolean> => {
    if (!loadedRef.current) return false;
    if (editSeq.current === savedSeq.current) return true;
    const seq = editSeq.current;
    const snapshot = profileRef.current;
    const body = snapshot.offer_ladder
      ? { ...snapshot, offer_ladder: normalizeOfferLadder(snapshot.offer_ladder) }
      : snapshot;
    setStatus('saving');
    setError(null);
    try {
      await apiClient.updateUserSettings({ ai_profile: body as Record<string, unknown> });
      savedSeq.current = Math.max(savedSeq.current, seq);
      setStatus(editSeq.current === seq ? 'saved' : 'pending');
      window.dispatchEvent(new CustomEvent(SAVED_EVENT, { detail: instanceId.current }));
      return true;
    } catch (err: unknown) {
      setError(errorMessage(err, 'Save failed'));
      setStatus('error');
      return false;
    }
  }, []);

  // Saves are chained so they reach the server in the order they were asked for.
  const save = useCallback((): Promise<boolean> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const next = queue.current.then(saveNow, saveNow);
    queue.current = next;
    return next;
  }, [saveNow]);

  const update: UpdateProfile = useCallback(
    (key, value) => {
      if (!loadedRef.current) return;
      const next = { ...profileRef.current, [key]: value };
      profileRef.current = next;
      setProfile(next);
      editSeq.current += 1;
      setStatus('pending');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void save(), AUTOSAVE_MS);
    },
    [save]
  );

  // Save anything still pending when the tab or modal unmounts, and warn before the page is
  // closed or reloaded with edits the debounce has not sent yet.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (editSeq.current === savedSeq.current) return;
      void save();
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      if (editSeq.current !== savedSeq.current) void save();
    };
  }, [save]);

  const dirty = status === 'pending' || status === 'error';
  return { loading, loaded, status, error, profile, dirty, update, save, reload: loadProfile };
}
