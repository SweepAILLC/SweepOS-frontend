/** Instagram Conversations inbox, served by /instagram-dm/inbox. */

export type InboxFilter = 'all' | 'unread' | 'awaiting_reply' | 'ads' | 'not_leads';

/** What opened the thread: click-to-DM ad, ig.me link, story reply, or a plain DM. */
export type ThreadSource = 'ad' | 'link' | 'story' | 'dm';

export interface InboxThread {
  id: string;
  participant_username: string | null;
  source_type: ThreadSource | null;
  ad_id: string | null;
  referral_ref: string | null;
  last_message_at: string | null;
  last_inbound_at: string | null;
  last_direction: 'inbound' | 'outbound' | null;
  /** text, audio, image, video, share, story_mention, template, ... */
  last_message_type: string | null;
  last_message_preview: string | null;
  message_count: number;
  /** The lead wrote last. */
  awaiting_reply: boolean;
  /** Meta's 24-hour reply window, counted from the lead's last message, is still open. */
  window_open: boolean;
  window_closes_at: string | null;
  /** What a manual reply can do now: any reply (24h), a human-agent reply (up to 7 days), or nothing. */
  reply_window: ReplyWindow;
  /** Pipeline stage tag, read from the linked client's pipeline column. */
  stage: InboxStage | null;
  client_id: string | null;
  /** Name on the linked pipeline card. */
  client_name?: string | null;
  tags: string[];
  /** The lead wrote last and nobody in the workspace has opened the thread since. */
  unread: boolean;
  /** Off for friends and family: no pipeline card, left out of stats and automatic KPIs. */
  is_lead: boolean;
  /** Every stage of the DM copilot's awareness checklist is met. */
  pitch_ready?: boolean;
  /** The teammate who owns (sets) this thread; null = unassigned. */
  assignee_user_id?: string | null;
}

/** Who gets credit on the thread's pipeline card. */
export interface InboxAttribution {
  /** Owner when the lead booked (follows the owner until then). */
  setter_user_id: string | null;
  /** Close Survey closer, else the booked call's host. */
  closer_user_id: string | null;
}

/** Assigned filter: everyone, the signed-in rep, nobody, or one teammate's user id. */
export type InboxAssigneeFilter = '' | 'me' | 'unassigned' | string;

export interface LeadToggleResult {
  thread: InboxThread;
  /** Turning Lead off deleted the thread's pipeline card. */
  card_removed: boolean;
  /** Why the card stayed on the Pipeline, when it is more than this chat's lead. */
  card_kept_reason: string | null;
}

/** What turning Lead off would do to the thread's pipeline card. */
export interface LeadOffPreview {
  /** The card is only this chat's lead, so it would be deleted. */
  card_removed: boolean;
  /** Why the card would stay; null when it goes or the thread is on no card. */
  card_kept_reason: string | null;
}

/** A lead or client a conversation can be linked to. */
export interface LinkCandidate {
  id: string;
  name: string;
  email: string | null;
  instagram: string | null;
  lifecycle_state: string;
  /** Why it is suggested; null for a plain search hit. */
  match: 'instagram' | 'email' | 'name' | null;
}

/** The conversations on one pipeline card. */
export interface ClientThreads {
  linked: InboxThread[];
  /** The card has more conversations than are listed. */
  more_linked: boolean;
  /** Likely theirs, offered while none is linked. */
  suggestions: InboxThread[];
  has_conversations: boolean;
}

export type ReplyWindow = 'open' | 'human_agent' | 'closed';

export type InboxStage = 'cold_lead' | 'engaged_lead' | 'booked' | 'no_show' | 'no_close' | 'closed';

/** Stage tags in pipeline order, with the pipeline column each one moves the lead to. */
export const INBOX_STAGES: { key: InboxStage; label: string; column: string }[] = [
  { key: 'cold_lead', label: 'Cold lead', column: 'Cold Lead' },
  { key: 'engaged_lead', label: 'Engaged lead', column: 'Engaged' },
  { key: 'booked', label: 'Booked', column: 'Booked' },
  { key: 'no_show', label: 'No show', column: 'No Show' },
  { key: 'no_close', label: 'No close', column: 'No Close' },
  { key: 'closed', label: 'Closed', column: 'Active' },
];

export interface InboxThreadList {
  items: InboxThread[];
  total: number;
  limit: number;
  offset: number;
}

export interface InboxMessage {
  id: string;
  direction: 'inbound' | 'outbound';
  sent_by: 'lead' | 'business' | 'human_sweep' | null;
  sent_at: string;
  message_type: string | null;
  text: string | null;
  attachments: InboxAttachment[];
  /** Voice note transcript, once someone has asked for it. */
  transcript: string | null;
}

/** One attachment. Files stream through /media/{index}; only link cards carry a link. */
export interface InboxAttachment {
  index: number;
  type: string;
  title: string | null;
  link: string | null;
  /** A file the backend can stream; false for link cards and shared reels/posts (instagram.com links). */
  has_media: boolean;
}

export interface InboxThreadDetail {
  thread: InboxThread;
  messages: InboxMessage[];
  /** Older messages exist: ask again with before=<first message id>. */
  has_more?: boolean;
  /** Null until the thread has a pipeline card. */
  attribution?: InboxAttribution | null;
}

export interface InboxStats {
  days: number;
  threads: number;
  inbound_messages: number;
  awaiting_reply: number;
  window_closing_soon: number;
  missed_windows: number;
  ad_threads: number;
  ad_threads_awaiting_reply: number;
  median_first_reply_minutes: number | null;
  /** Lead threads whose newest message nobody has opened. */
  unread?: number;
}

export interface InstagramDmStatus {
  connected: boolean;
  configured: boolean;
  login_type: string | null;
  ig_username: string | null;
  page_id?: string | null;
  /** False when Meta is not delivering this account's DMs (subscription failed or dropped). */
  webhook_subscribed?: boolean | null;
  /** The server can run Instagram Login (no Facebook Page needed). */
  instagram_login_available?: boolean;
  message?: string | null;
}

/** Reasons the connect redirect can carry back in `?instagram_dm=error&reason=`. */
export const INSTAGRAM_DM_CONNECT_ERRORS: Record<string, string> = {
  no_ig_user_id: 'Instagram did not return the account. Try again.',
  access_denied: 'You cancelled the Facebook login, so nothing was connected.',
  missing_state_or_code: 'The login link expired or was opened in another workspace. Start again from here.',
  token_exchange_failed: 'Facebook did not confirm the login. Try again in a minute.',
  no_pages: 'That Facebook login has no Pages. Instagram DMs come through the Page your Instagram account is linked to.',
  no_linked_instagram_account:
    'None of your Pages has an Instagram professional account linked. Link one in Instagram settings, then try again.',
  account_connected_to_another_org:
    'That Instagram account is already connected to another Sweep workspace. Disconnect it there first.',
};

/** DM copilot (served by /instagram-dm/inbox/.../copilot): summary, awareness checklist, reply suggestions. */

export type CopilotStageKey = 'unaware' | 'problem' | 'solution' | 'product';

export interface CopilotItem {
  /** Stable "stage:index" key, lined up with the playbook's criteria. */
  key: string;
  criterion: string;
  /** The lead's answer when met; what is still missing when not. */
  text: string;
  met: boolean;
  /** The one question that would meet it (empty when met). */
  ask: string;
  evidence_message_id: string | null;
  /** "rep" when someone ticked or unticked it by hand. */
  source: 'ai' | 'rep';
}

export interface CopilotStage {
  key: CopilotStageKey;
  label: string;
  met: boolean;
  items: CopilotItem[];
}

export type CopilotIntent = 'rapport' | 'goal' | 'pain' | 'tried' | 'position' | 'objection' | 'invite' | 'follow_up';

export interface CopilotSuggestion {
  id: string;
  text: string;
  intent: CopilotIntent;
  confidence: number;
}

export interface ThreadCopilot {
  thread_id: string;
  summary: string[];
  stages: CopilotStage[];
  suggestions: CopilotSuggestion[];
  pitch_ready: boolean;
  pitched: boolean;
  analyzed_at: string | null;
  /** The thread has messages the analysis has not read yet. */
  stale: boolean;
  /** Lead toggle off, lead closed or Instagram disconnected: no model calls, no suggestions. */
  paused?: 'not_lead' | 'closed' | 'disconnected' | null;
  has_analysis: boolean;
  has_playbook: boolean;
  voice_samples: number;
  /** Fewer than 20 sent DMs: suggestions follow the SOP more than your own voice. */
  learning_voice: boolean;
  /** A refresh could not run; the stored analysis is still returned. */
  error: 'busy' | 'unavailable' | 'limit' | null;
}

export interface DmPlaybookObjection {
  objection: string;
  response: string;
}

export interface DmPlaybook {
  stage_criteria: Record<CopilotStageKey, string[]>;
  process: { phases: string[]; call_invite_rules: string[] };
  voice: {
    description?: string;
    do?: string[];
    avoid?: string[];
    examples?: string[];
    stats?: { sample_count?: number; median_words?: number };
  };
  objection_plays: DmPlaybookObjection[];
  offer: { name?: string; one_liner?: string; call_name?: string };
  source?: string;
}

export interface DmPlaybookResponse {
  playbook: DmPlaybook;
  overrides: Record<string, unknown>;
  built: boolean;
  built_at: string | null;
  source: string;
  voice_samples: number;
  can_edit: boolean;
}
