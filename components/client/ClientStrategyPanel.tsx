'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { apiClient } from '@/lib/api';
import type { Client } from '@/types/client';
import IntelligenceSection from './IntelligenceSection';
import ClientHealthScoreContent from './ClientHealthScoreContent';
import AIRecommendationsSection from './aiRecommendations/AIRecommendationsSection';

interface ClientStrategyPanelProps {
  client: Client;
  healthRefreshToken?: number;
  onClientUpdated?: () => void;
  onClientPatched?: (client: Client) => void;
  onHealthScoreLoaded?: (clientId: string, score: number, grade: string) => void;
  onOpenEmailComposerWithDraft?: (draft: {
    subject: string;
    bodyHtml: string;
    bodyText: string;
  }) => void;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{title}</h3>
      {children}
    </div>
  );
}

export default function ClientStrategyPanel({
  client,
  healthRefreshToken = 0,
  onClientUpdated,
  onClientPatched,
  onHealthScoreLoaded,
  onOpenEmailComposerWithDraft,
}: ClientStrategyPanelProps) {
  // Clients who run their own consulting org: call takeaways go to that org's roadmap
  // as draft tasks instead of living here.
  const [linkedOrg, setLinkedOrg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setLinkedOrg(null);
    apiClient
      .getClientLinkedOrg(client.id)
      .then((r) => {
        if (live) setLinkedOrg(r.linked ? r.org_name || 'their org' : null);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [client.id]);

  if (linkedOrg) {
    return (
      <section className="space-y-6">
        <div className="rounded-lg border border-primary-400/30 bg-primary-500/10 px-3 py-2.5 text-sm text-primary-900 dark:text-primary-100">
          <p className="font-semibold">Call takeaways now live on {linkedOrg}&apos;s roadmap</p>
          <p className="mt-0.5 text-xs opacity-80">
            Each analysed call adds its next steps and priorities as draft tasks in that week. Approve them on the roadmap
            (Owner → Organizations → {linkedOrg} → Dashboard) to show them to the client. Program dates here and on the
            roadmap stay in sync.
          </p>
        </div>
        <Section title="Health score">
          <ClientHealthScoreContent
            client={client}
            refreshToken={healthRefreshToken}
            engagementStrip
            showFactors={false}
            onScoreLoaded={onHealthScoreLoaded}
          />
        </Section>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <Section title="Call & opportunity">
        <IntelligenceSection
          client={client}
          refreshToken={healthRefreshToken}
          showChecklist={false}
          variant="strategy"
          onClientUpdated={onClientUpdated}
          onClientPatched={onClientPatched}
          onOpenEmailComposerWithDraft={onOpenEmailComposerWithDraft}
        />
      </Section>

      <Section title="Health score">
        <ClientHealthScoreContent
          client={client}
          refreshToken={healthRefreshToken}
          engagementStrip
          showFactors={false}
          onScoreLoaded={onHealthScoreLoaded}
        />
      </Section>

      <Section title="Next steps">
        <AIRecommendationsSection
          client={client}
          refreshToken={healthRefreshToken}
          embedded
          onOpenEmailComposerWithDraft={onOpenEmailComposerWithDraft}
        />
      </Section>
    </section>
  );
}
