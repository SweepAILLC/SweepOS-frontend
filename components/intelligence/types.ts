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
  {
    id: 'samples',
    title: 'Writing Samples',
    subtitle: 'Voice examples plus optional branded HTML for referral, upsell, and re-sign campaigns',
  },
  { id: 'business', title: 'Your Business', subtitle: 'Help the AI understand what you do' },
  { id: 'offers', title: 'Offers & Ladder', subtitle: 'Core offer, upsells and add-ons, and referral offer' },
  { id: 'sales', title: 'Sales', subtitle: 'Frameworks and tactics — also used to lens call analysis' },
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

export const SALES_FRAMEWORK_OPTIONS = [
  'Consultative selling',
  'SPIN selling',
  'Challenger sale',
  'Value-based selling',
  'Relationship selling',
  'Social selling',
  'None / custom',
];

export type UpdateProfile = <K extends keyof AIProfile>(key: K, value: AIProfile[K]) => void;

/** Props every Intelligence section takes: the profile and a typed field setter. */
export interface SectionProps {
  profile: AIProfile;
  update: UpdateProfile;
}
