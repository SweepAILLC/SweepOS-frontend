/** Shared tab identifiers — keep in sync with Navbar and pages/index routing. */
export type TabId =
  | 'terminal'
  | 'calendar'
  | 'pipeline'
  | 'finances'
  | 'funnels'
  | 'content_studio'
  | 'call_library'
  | 'kpi_command_center'
  | 'resources'
  | 'integrations'
  | 'owner'
  | 'calcom'
  | 'intelligence'
  | 'sweep_setter'
  | 'automations'
  | 'settings'
  | 'org_portal';

export const VALID_TAB_IDS: TabId[] = [
  'terminal',
  'calendar',
  'pipeline',
  'finances',
  'funnels',
  'content_studio',
  'call_library',
  'kpi_command_center',
  'resources',
  'integrations',
  'owner',
  'calcom',
  'intelligence',
  'sweep_setter',
  'automations',
  'settings',
  'org_portal',
];

export const TAB_DISPLAY_NAMES: Record<string, string> = {
  terminal: 'Home',
  pipeline: 'Pipeline',
  calendar: 'Calendar',
  finances: 'Finances',
  funnels: 'Funnels',
  content_studio: 'Marketing',
  call_library: 'Sales',
  kpi_command_center: 'Team KPIs',
  resources: 'Resources',
  integrations: 'Integrations',
  owner: 'Owner',
  calcom: 'Calendar',
  intelligence: 'Intelligence',
  sweep_setter: 'Conversations',
  automations: 'Automations',
  settings: 'Settings',
  org_portal: 'Org Portal',
  performance: 'Priorities',
  clients: 'Pipeline',
  stripe: 'Finances',
};

/** Map legacy localStorage / deep-link tab names to current tabs. */
export function resolveLegacyTab(saved: string | null): TabId | null {
  if (!saved) return null;
  if (saved === 'calcom') return 'calendar';
  if (saved === 'stripe' || saved === 'finances') return 'terminal';
  if (saved === 'brevo' || saved === 'integrations') return 'settings';
  if (saved === 'performance' || saved === 'clients') return null;
  if (VALID_TAB_IDS.includes(saved as TabId)) return saved as TabId;
  return null;
}

/** Whether legacy tab should open terminal (priorities live there now). */
export function legacyTabOpensTerminal(saved: string): boolean {
  return saved === 'performance';
}

/** Whether legacy tab should open pipeline (kanban moved from terminal). */
export function legacyTabOpensPipeline(saved: string): boolean {
  return saved === 'clients';
}
