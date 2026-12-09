import type { OfferLadder } from '@/lib/offerLadder';

export const CAMPAIGN_SAMPLE_KINDS = [
  'onboarding_email',
  'referral_campaign',
  'upsell_campaign',
  're_sign_campaign',
] as const;
export type CampaignSampleKind = (typeof CAMPAIGN_SAMPLE_KINDS)[number];

export function isCampaignSampleKind(k: string): k is CampaignSampleKind {
  return (CAMPAIGN_SAMPLE_KINDS as readonly string[]).includes(k);
}

export interface AssetLink {
  label: string;
  url: string;
}

export type WritingSampleKind =
  | 'email'
  | 'message'
  | 'other'
  | 'onboarding_email'
  | 'referral_campaign'
  | 'upsell_campaign'
  | 're_sign_campaign';

export const WRITING_SAMPLE_KIND_OPTIONS: { value: WritingSampleKind; label: string; description: string }[] = [
  { value: 'email', label: 'Voice example — email', description: 'Past email that sounds like you' },
  { value: 'message', label: 'Voice example — message', description: 'DM, SMS, or chat snippet for tone' },
  { value: 'other', label: 'Voice example — other', description: 'Any other writing that captures your voice' },
  { value: 'onboarding_email', label: 'Onboarding email', description: 'Welcome / first-steps email for new clients' },
  { value: 'referral_campaign', label: 'Referral campaign', description: 'Asks clients to share with a friend' },
  { value: 'upsell_campaign', label: 'Upsell campaign', description: 'Offers a higher tier / next step' },
  { value: 're_sign_campaign', label: 'Re-sign / renewal', description: 'Win-back / commitment renewal' },
];

export interface WritingSample {
  kind: WritingSampleKind;
  title?: string;
  /** Plain text version. Used when format = 'plain', and as a fallback / voice anchor when format = 'html'. */
  body?: string;
  /** Branded HTML. Optional even for campaign kinds — only used when format = 'html'. */
  html_template?: string;
  /**
   * Which side is the source of truth for this sample. Defaults to 'plain' so
   * voice examples stay simple and HTML wrappers are explicitly opt-in.
   */
  format?: 'plain' | 'html';
}

export interface AIProfile {
  writing_style?: string;
  writing_tone?: string;
  coaching_style?: string;
  client_management_philosophy?: string;
  business_description?: string;
  target_audience?: string;
  unique_selling_proposition?: string;
  personal_story?: string;
  mission_statement?: string;
  sales_framework?: string;
  sales_tactics?: string;
  pipeline_priorities?: string[];
  asset_links?: AssetLink[];
  offer_ladder?: OfferLadder;
  writing_samples?: WritingSample[];
}

export type SectionId =
  | 'voice'
  | 'samples'
  | 'business'
  | 'offers'
  | 'sales'
  | 'brand'
  ;

export const MAX_WRITING_SAMPLES = 12;

export const SECTIONS: { id: SectionId; title: string; subtitle: string }[] = [
  { id: 'voice', title: 'Voice & Coaching', subtitle: 'How emails and copy should sound on your behalf' },
  { id: 'business', title: 'Your Business', subtitle: 'Help the AI understand what you do' },
  { id: 'offers', title: 'Offers & Ladder', subtitle: 'Core offer, upsells and add-ons, and referral offer' },
  { id: 'samples', title: 'Email Templates', subtitle: 'Your voice, plus the templates your automations send' },
  { id: 'sales', title: 'Sales', subtitle: 'Talk tracks and tactics, also used to read your calls' },
  { id: 'brand', title: 'Your Brand', subtitle: 'USP, story, and mission that shape your voice' },
];

export const WRITING_STYLE_OPTIONS = [
  'Conversational & warm',
  'Professional & polished',
  'Direct & concise',
  'Storytelling & narrative',
  'Motivational & energizing',
  'Educational & informative',
];

export const WRITING_TONE_OPTIONS = [
  'Friendly',
  'Authoritative',
  'Empathetic',
  'Casual',
  'Urgent',
  'Inspirational',
];

export const COACHING_STYLE_OPTIONS = [
  'Accountability-driven',
  'Supportive & nurturing',
  'Data & results-focused',
  'Challenge-based / tough love',
  'Holistic / whole-person',
  'Systems & process-oriented',
];


export type UpdateProfile = <K extends keyof AIProfile>(key: K, value: AIProfile[K]) => void;

/** Props every Intelligence section takes: the profile and a typed field setter. */
export interface SectionProps {
  profile: AIProfile;
  update: UpdateProfile;
}

export type TemplateGroupId = 'voice' | 'onboarding' | 'referral' | 'upsell' | 're_sign';

/** Email templates grouped by what uses them. Kinds map to `writing_samples[].kind` (stored key unchanged). */
export const TEMPLATE_GROUPS: {
  id: TemplateGroupId;
  title: string;
  usedBy: string;
  addKind: WritingSampleKind;
  empty: string;
}[] = [
  {
    id: 'voice',
    title: 'Voice examples',
    usedBy: 'Every AI draft copies your tone from these.',
    addKind: 'email',
    empty: 'None yet. One real email you sent is enough to start.',
  },
  {
    id: 'onboarding',
    title: 'Onboarding',
    usedBy: 'Sent by the Post-booking, Pre-meeting and Onboarding automations.',
    addKind: 'onboarding_email',
    empty: 'None yet. Add the welcome email new clients get.',
  },
  {
    id: 'referral',
    title: 'Referral',
    usedBy: 'Sent by the Referral ask and Combined ask automations.',
    addKind: 'referral_campaign',
    empty: 'None yet. Add how you ask happy clients for an intro.',
  },
  {
    id: 'upsell',
    title: 'Upsell',
    usedBy: 'Used when the AI recommends a next offer to a client.',
    addKind: 'upsell_campaign',
    empty: 'None yet. Add how you pitch your next step.',
  },
  {
    id: 're_sign',
    title: 'Re-sign',
    usedBy: 'Sent by the Recap & ask automation when a client is finishing.',
    addKind: 're_sign_campaign',
    empty: 'None yet. Add how you invite clients to keep going.',
  },
];

export function templateGroupOf(kind: string | undefined): TemplateGroupId {
  switch (kind) {
    case 'onboarding_email':
      return 'onboarding';
    case 'referral_campaign':
      return 'referral';
    case 'upsell_campaign':
      return 'upsell';
    case 're_sign_campaign':
      return 're_sign';
    default:
      return 'voice';
  }
}

const has = (v: unknown) => typeof v === 'string' && v.trim().length > 0;

/** How much of a section is filled in: the key fields the AI leans on, counted. */
export function sectionFill(profile: AIProfile, id: SectionId): { done: number; total: number } {
  const count = (checks: boolean[]) => ({ done: checks.filter(Boolean).length, total: checks.length });
  switch (id) {
    case 'voice':
      return count([
        has(profile.writing_style),
        has(profile.writing_tone),
        has(profile.coaching_style),
        has(profile.client_management_philosophy),
      ]);
    case 'business':
      return count([has(profile.business_description), has(profile.target_audience)]);
    case 'offers': {
      const l = profile.offer_ladder || {};
      return count([
        has(l.core_offer?.name),
        has(l.core_offer?.promise),
        (l.upsells || []).some((u) => has(u.name)),
        has(l.referral_offer?.incentive),
      ]);
    }
    case 'samples': {
      const filled = (profile.writing_samples || []).filter((s) => has(s.body) || has(s.html_template));
      return count(TEMPLATE_GROUPS.map((g) => filled.some((s) => templateGroupOf(s.kind) === g.id)));
    }
    case 'sales':
      return count([has(profile.sales_tactics)]);
    case 'brand':
      return count([
        has(profile.unique_selling_proposition),
        has(profile.personal_story),
        has(profile.mission_statement),
      ]);
    default:
      return { done: 0, total: 1 };
  }
}

/** Backend document section for each tab section (Email Templates is "templates" server-side). */
export function docSectionFor(id: SectionId): 'voice' | 'business' | 'offers' | 'templates' | 'sales' | 'brand' {
  return id === 'samples' ? 'templates' : id;
}

/** What to drop into each section. */
export const DOC_HINTS: Record<SectionId, string> = {
  voice: 'Drop emails, posts or scripts you wrote, so the AI picks up how you sound.',
  business: 'Drop a one-pager, about page or pitch deck.',
  offers: 'Drop sales pages, offer docs or price sheets.',
  samples: 'Drop email sequences or newsletters you already send.',
  sales: 'Drop call scripts, objection notes or a sales playbook.',
  brand: 'Drop your brand guide, story or positioning doc.',
};
