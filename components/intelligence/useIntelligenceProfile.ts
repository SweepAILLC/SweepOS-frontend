import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '@/lib/api';
import { normalizeOfferLadder } from '@/lib/offerLadder';
import type { AIProfile, UpdateProfile } from './types';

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

/**
 * Loads and saves the current user's Intelligence profile (`ai_profile` in user settings).
 * Shared by the Intelligence tab and the new-org setup modal so both read and write the same way.
 */
export function useIntelligenceProfile(opts: { onLoaded?: () => void } = {}) {
  const { onLoaded } = opts;
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<AIProfile>({});
  const [dirty, setDirty] = useState(false);

  const loadProfile = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const settings = await apiClient.getUserSettings();
      setProfile(fromServer(settings?.ai_profile));
      setDirty(false);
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

  // Marketing Intel "Re-analyze" can rewrite parts of the profile; reload when it finishes.
  useEffect(() => {
    const onReanalyzed = () => void loadProfile();
    window.addEventListener('sweep:content-studio-reanalyzed', onReanalyzed);
    return () => window.removeEventListener('sweep:content-studio-reanalyzed', onReanalyzed);
  }, [loadProfile]);

  const update: UpdateProfile = useCallback((key, value) => {
    setProfile((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
    setSaved(false);
  }, []);

  const save = useCallback(async () => {
    try {
      setSaving(true);
      setError(null);
      setSaved(false);
      const profileToSave = profile.offer_ladder
        ? { ...profile, offer_ladder: normalizeOfferLadder(profile.offer_ladder) }
        : profile;
      await apiClient.updateUserSettings({ ai_profile: profileToSave as Record<string, unknown> });
      // Confirm round-trip: reload so the UI reflects exactly what was persisted.
      try {
        const settings = await apiClient.getUserSettings();
        if (settings?.ai_profile != null && typeof settings.ai_profile === 'object') {
          setProfile(fromServer(settings.ai_profile));
        }
      } catch {
        // Reload failed: keep local state, which is already correct.
      }
      setSaved(true);
      setDirty(false);
      setTimeout(() => setSaved(false), 3000);
      return true;
    } catch (err: unknown) {
      setError(errorMessage(err, 'Save failed'));
      return false;
    } finally {
      setSaving(false);
    }
  }, [profile]);

  return { loading, saving, saved, error, profile, dirty, update, save, reload: loadProfile };
}
