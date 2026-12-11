/** Instagram Conversations inbox (read-only), served by /instagram-dm/inbox. */

export type InboxFilter = 'all' | 'awaiting_reply' | 'ads';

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
  last_message_preview: string | null;
  message_count: number;
  /** The lead wrote last. */
  awaiting_reply: boolean;
  /** Meta's 24-hour reply window, counted from the lead's last message, is still open. */
  window_open: boolean;
  window_closes_at: string | null;
}

export interface InboxThreadList {
  items: InboxThread[];
  total: number;
  limit: number;
  offset: number;
}

export interface InboxMessage {
  id: string;
  direction: 'inbound' | 'outbound';
  sent_by: 'lead' | 'business' | null;
  sent_at: string;
  message_type: string | null;
  text: string | null;
}

export interface InboxThreadDetail {
  thread: InboxThread;
  messages: InboxMessage[];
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
}

export interface InstagramDmStatus {
  connected: boolean;
  configured: boolean;
  login_type: string | null;
  ig_username: string | null;
}
