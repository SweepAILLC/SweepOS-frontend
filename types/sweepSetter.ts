export type SweepSetterState = 'provisioning' | 'live' | 'failed' | 'paused' | 'cancelled';

export interface SweepSetterStatus {
  configured: boolean;
  status: SweepSetterState | null;
  host: string | null;
  last_error: string | null;
  client_reference_id: string;
  customer_email: string | null;
  can_manage: boolean;
  /** Sweep platform owner: may view the dashboard without buying. */
  can_preview: boolean;
  /** The setter's own conversation dashboard (sign-in there). */
  dashboard_url: string | null;
  /** Closeloop connected under Integrations: show its dashboard, never the sales page. */
  closeloop_connected: boolean;
  /** Started by a platform owner without payment; owners can reset it. */
  demo: boolean;
}

export interface SweepSetterStage {
  key: 'invited' | 'booked' | 'showed_up' | 'closed';
  label: string;
  count: number;
}

export interface SweepSetterAiUsage {
  calls: number;
  input_tokens: number;
  output_tokens: number;
  cache_write_tokens: number;
  cache_read_tokens: number;
  estimated_cost_usd: number | null;
}

export interface SweepSetterDashboard {
  start: string;
  end: string;
  total_leads: number;
  stages: SweepSetterStage[];
  series: { date: string; leads: number }[];
  lead_quality: number | null;
  ai_active: number;
  conversations: number;
  handed_off: number;
  ai_usage: SweepSetterAiUsage | null;
  /** partner = this org's setter; closeloop / sample = owner preview. */
  source: 'partner' | 'closeloop' | 'sample';
}
