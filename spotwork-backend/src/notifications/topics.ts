import type { NotificationTopic } from '../generated/prisma/client.js';

export interface Channels {
  inApp: boolean;
  email: boolean;
  push: boolean;
}
export interface TopicRules {
  /** Until someone chooses otherwise. */
  defaults: Channels;
  /** Always on, because missing one could cost the person their account. */
  fixed?: (keyof Channels)[];
  /** Makes no sense for this topic. */
  never?: (keyof Channels)[];
  /** How long an email waits, so that whatever is read meanwhile is not sent. */
  emailAfterMinutes: number;
}

const HOUR = 60;
export const TOPICS: Record<NotificationTopic, TopicRules> = {
  TASKS: { defaults: { inApp: true, email: true, push: true }, emailAfterMinutes: 10 },
  MENTIONS: { defaults: { inApp: true, email: true, push: true }, emailAfterMinutes: 10 },
  // Chat counts these itself, so the list of notifications would only repeat it.
  MESSAGES: { defaults: { inApp: false, email: false, push: true }, never: ['inApp'], emailAfterMinutes: HOUR },
  DEADLINES: { defaults: { inApp: true, email: true, push: false }, emailAfterMinutes: 0 },
  REPORTS: { defaults: { inApp: true, email: false, push: false }, emailAfterMinutes: 10 },
  EVENTS: { defaults: { inApp: true, email: true, push: true }, emailAfterMinutes: 10 },
  APPROVALS: { defaults: { inApp: true, email: true, push: true }, emailAfterMinutes: 10 },
  CALLS: { defaults: { inApp: true, email: false, push: true }, emailAfterMinutes: HOUR },
  KNOWLEDGE: { defaults: { inApp: true, email: false, push: false }, emailAfterMinutes: 60 },
  GOALS: { defaults: { inApp: true, email: true, push: false }, emailAfterMinutes: 60 },
  FORMS: { defaults: { inApp: true, email: true, push: false }, emailAfterMinutes: 60 },
  ANNOUNCEMENTS: { defaults: { inApp: true, email: true, push: true }, emailAfterMinutes: 10 },
  SECURITY: { defaults: { inApp: true, email: true, push: true }, fixed: ['inApp', 'email'], emailAfterMinutes: 0 },
};
export const TOPIC_KEYS = Object.keys(TOPICS) as NotificationTopic[];

/** What someone gets for a topic: their own choice, within what the topic allows. */
export function channelsFor(topic: NotificationTopic, chosen?: Channels): Channels {
  const { defaults, fixed = [], never = [] } = TOPICS[topic];
  const pick = (c: keyof Channels) => fixed.includes(c) || (!never.includes(c) && (chosen ?? defaults)[c]);
  return { inApp: pick('inApp'), email: pick('email'), push: pick('push') };
}
