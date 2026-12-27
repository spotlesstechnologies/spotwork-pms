/** What a browser hears on its live connection. Ids only, never content. */
export type LiveEvent =
  /** A new message, or a reply in a thread. */
  | { type: 'message'; channelId: string; seq: number; threadId: string | null }
  /** Edited, deleted, pinned or reacted to. */
  | { type: 'changed'; channelId: string; messageId: string; threadId: string | null }
  /** Someone read up to a message. In direct and group conversations only. */
  | { type: 'read'; channelId: string }
  /** The caller's list of channels, or the settings or people of one, changed. */
  | { type: 'channels'; channelId: string }
  | { type: 'typing'; channelId: string; userId: string }
  /** The caller's notifications changed. */
  | { type: 'notification' }
  /** Something may have been missed. Ask for everything again. */
  | { type: 'refresh' };
