import { useState, useEffect, useRef, type MouseEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { apiClient } from '@/lib/api';
import { Funnel } from '@/types/funnel';
import Button from './ui/primitives/Button';
import GhlBadge from './funnels/GhlBadge';

export default function FunnelListPanel() {
  const router = useRouter();
  const [funnels, setFunnels] = useState<Funnel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadFunnels();
  }, []);

  const loadFunnels = async () => {
    try {
      setLoading(true);
      const data = await apiClient.getFunnels();
      setFunnels(data);
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Failed to load funnels');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateFunnel = () => {
    router.push('/funnels/new');
  };

  const handleFunnelClick = (funnelId: string) => {
    router.push({ pathname: '/', query: { tab: 'funnels', funnelId } }, undefined, { shallow: true });
  };

  const openChannel = (channel: 'organic' | 'paid') => {
    router.push({ pathname: '/', query: { tab: 'funnels', channel } }, undefined, { shallow: true });
  };

  // Each card's title is a real link: keyboard and screen-reader users open the dashboard
  // there, and Cmd/middle-click opens it in a new tab. A click anywhere else on the card
  // is a mouse shortcut to the same place, except on the card's own links and buttons
  // (Delete) and when the user was selecting text to copy.
  // The card waits a moment before opening so the second click of a double-click (which
  // selects a word) can cancel it.
  const cardOpenTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (cardOpenTimer.current) clearTimeout(cardOpenTimer.current);
  }, []);
  const cardProps = (open: () => void) => ({
    // Capture phase, so it runs even for buttons that stop propagation (Delete): a click
    // on the card's own links or buttons cancels a card click still waiting to open.
    onClickCapture: (e: MouseEvent<HTMLDivElement>) => {
      if (cardOpenTimer.current && (e.target as HTMLElement).closest('a, button')) {
        clearTimeout(cardOpenTimer.current);
        cardOpenTimer.current = null;
      }
    },
    onClick: (e: MouseEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement).closest('a, button')) return;
      if (cardOpenTimer.current) clearTimeout(cardOpenTimer.current);
      cardOpenTimer.current = null;
      if (e.detail > 1) return;
      if (window.getSelection()?.toString()) return;
      cardOpenTimer.current = setTimeout(() => {
        cardOpenTimer.current = null;
        if (!window.getSelection()?.toString()) open();
      }, 250);
    },
    className:
      'glass-card neon-glow p-4 flex flex-col justify-between cursor-pointer transition-shadow hover:shadow-lg has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-primary-500',
  });
  const titleLinkClass =
    'rounded hover:underline underline-offset-2 focus:outline-none focus-visible:underline';
  const funnelsHref = (query: Record<string, string>) => ({ pathname: '/', query: { tab: 'funnels', ...query } });

  // Every org has organic activity (DMs, content), so its card is always there.
  const organicCard = (
    <div {...cardProps(() => openChannel('organic'))}>
      <div>
        <div className="flex items-center gap-2 mb-2">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
            <Link href={funnelsHref({ channel: 'organic' })} shallow className={titleLinkClass}>
              Organic
            </Link>
          </h3>
          <span className="text-xs uppercase tracking-wide rounded-full px-2 py-0.5 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
            Always on
          </span>
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-300 mb-2">
          Daily outreach calendar, team EODs, setter notes and targets.
        </p>
      </div>
    </div>
  );

  // With two or more paid funnels, one card adds them up. With one it would repeat that
  // funnel's own card.
  const paidRollupCard =
    funnels.length >= 2 ? (
      <div {...cardProps(() => openChannel('paid'))}>
        <div>
          <div className="flex items-center gap-2 mb-2">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
              <Link href={funnelsHref({ channel: 'paid' })} shallow className={titleLinkClass}>
                All paid funnels
              </Link>
            </h3>
            <span className="text-xs uppercase tracking-wide rounded-full px-2 py-0.5 bg-primary-500/15 text-primary-700 dark:text-primary-300">
              Roll-up
            </span>
          </div>
          <p className="text-sm text-gray-600 dark:text-gray-300 mb-2">
            One scorecard adding up all {funnels.length} paid funnels: spend, leads, calls and cash.
          </p>
        </div>
      </div>
    ) : null;

  if (loading) {
    return (
      <div className="p-6">
        <div className="text-center py-8">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-gray-900 dark:border-gray-100"></div>
          <p className="mt-2 text-gray-600 dark:text-gray-400">Loading funnels...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <div className="glass-card p-4 border-red-400/40">
          <p className="text-red-800 dark:text-red-200">Error: {error}</p>
          <button
            onClick={loadFunnels}
            className="mt-2 text-red-600 dark:text-red-300 hover:text-red-800 underline"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Funnels</h2>
        <Button variant="primary" onClick={handleCreateFunnel}>
          + New funnel
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {organicCard}
          {paidRollupCard}
          {funnels.length === 0 ? (
            <div className="glass-card p-4 flex flex-col items-center justify-center text-center">
              <p className="text-gray-600 dark:text-gray-300 mb-4">No paid funnels yet</p>
              <Button variant="primary" onClick={handleCreateFunnel}>
                Create your first funnel
              </Button>
            </div>
          ) : null}
          {funnels.map((funnel) => (
            <div key={funnel.id} {...cardProps(() => handleFunnelClick(funnel.id))}>
              <div>
                <h3 className="flex items-center gap-2 text-lg font-semibold text-gray-900 dark:text-gray-100 mb-2">
                  {funnel.source === 'ghl' ? <GhlBadge /> : null}
                  <Link href={funnelsHref({ funnelId: funnel.id })} shallow className={titleLinkClass}>
                    {funnel.name}
                  </Link>
                </h3>
                {funnel.domain && (
                  <p className="text-sm text-gray-600 dark:text-gray-300 mb-2">Domain: {funnel.domain}</p>
                )}
                {funnel.steps && funnel.steps.length > 0 && (
                  <p className="text-sm text-gray-600 dark:text-gray-300 mb-2">
                    {funnel.steps.length} step{funnel.steps.length !== 1 ? 's' : ''}
                  </p>
                )}
                <p className="text-xs text-gray-500 dark:text-gray-400 digitized-text">
                  Created: {new Date(funnel.created_at).toLocaleDateString()}
                </p>
              </div>
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={async (e) => {
                    e.stopPropagation();
                    const confirmed = window.confirm(`Delete funnel “${funnel.name}”? This cannot be undone.`);
                    if (!confirmed) return;
                    try {
                      await apiClient.deleteFunnel(funnel.id);
                      await loadFunnels();
                    } catch (err: any) {
                      // Surface error via alert; list will still reload on next open
                      alert(err.response?.data?.detail || err.message || 'Failed to delete funnel');
                    }
                  }}
                  className="text-xs px-3 py-1.5 rounded-md border border-red-300/70 text-red-600 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
      </div>

    </div>
  );
}

