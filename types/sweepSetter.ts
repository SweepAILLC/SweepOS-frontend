export type SweepSetterState = 'provisioning' | 'live' | 'failed' | 'paused' | 'cancelled';

export interface SweepSetterStatus {
  configured: boolean;
  status: SweepSetterState | null;
  host: string | null;
  last_error: string | null;
  client_reference_id: string;
  customer_email: string | null;
  can_manage: boolean;
}

export interface SweepSetterStage {
  key: 'invited' | 'booked' | 'showed_up' | 'closed';
  label: string;
  count: number;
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
}
