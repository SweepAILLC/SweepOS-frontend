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

/**
 * Loads the current user's Intelligence profile (`ai_profile` in user settings) and saves it
 * automatically a moment after each edit. Shared by the Intelligence tab and the new-org setup
 * modal so both read and write the same way.
 */
export function useIntelligenceProfile(opts: { onLoaded?: () => void } = {}) {
  const { onLoaded } = opts;
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<AIProfile>({});

  // Each edit bumps `editSeq`; a save only clears "dirty" if no edit landed while it was in flight.
  const editSeq = useRef(0);
  const savedSeq = useRef(0);
  const profileRef = useRef<AIProfile>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<Promise<boolean> | null>(null);

  const loadProfile = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const settings = await apiClient.getUserSettings();
      const next = fromServer(settings?.ai_profile);
      profileRef.current = next;
      setProfile(next);
      savedSeq.current = editSeq.current;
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

  // Marketing Intel "Re-analyze" can rewrite parts of the profile; reload when it finishes,
  // unless the user has edits that are not saved yet.
  useEffect(() => {
    const onReanalyzed = () => {
      if (editSeq.current === savedSeq.current) void loadProfile();
    };
    window.addEventListener('sweep:content-studio-reanalyzed', onReanalyzed);
    return () => window.removeEventListener('sweep:content-studio-reanalyzed', onReanalyzed);
  }, [loadProfile]);

  const save = useCallback(async (): Promise<boolean> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (inFlight.current) await inFlight.current;
    if (editSeq.current === savedSeq.current) return true;

    const seq = editSeq.current;
    const snapshot = profileRef.current;
    const body = snapshot.offer_ladder
      ? { ...snapshot, offer_ladder: normalizeOfferLadder(snapshot.offer_ladder) }
      : snapshot;
    setStatus('saving');
    setError(null);
    const run = (async () => {
      try {
        await apiClient.updateUserSettings({ ai_profile: body as Record<string, unknown> });
        savedSeq.current = Math.max(savedSeq.current, seq);
        setStatus(editSeq.current === seq ? 'saved' : 'pending');
        return true;
      } catch (err: unknown) {
        setError(errorMessage(err, 'Save failed'));
        setStatus('error');
        return false;
      }
    })();
    inFlight.current = run;
    const ok = await run;
    inFlight.current = null;
    return ok;
  }, []);

  const update: UpdateProfile = useCallback(
    (key, value) => {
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

  // Save anything still pending when the tab or modal unmounts.
  useEffect(
    () => () => {
      if (editSeq.current !== savedSeq.current) void save();
    },
    [save]
  );

  const dirty = status === 'pending' || status === 'error';
  return { loading, status, error, profile, dirty, update, save, reload: loadProfile };
}
