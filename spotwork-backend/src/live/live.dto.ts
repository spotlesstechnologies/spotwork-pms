/** What a browser hears on its live connection. Ids only, never content: a whiteboard also tells where the pointers of others are. */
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
  /** A call of the caller began to ring, was answered or ended. */
  | { type: 'call'; callId: string }
  /** The other browser in a call has something to say about how to reach it. */
  | { type: 'signal'; callId: string }
  /** Something on a whiteboard that is open here changed. */
  | { type: 'whiteboard'; boardId: string; seq: number }
  | { type: 'pointer'; boardId: string; userId: string; x: number; y: number }
  /** The board may no longer be open to the caller. Ask for it again. */
  | { type: 'whiteboardClosed'; boardId: string }
  /** The caller's notifications changed. */
  | { type: 'notification' }
  /** Something may have been missed. Ask for everything again. */
  | { type: 'refresh' };
