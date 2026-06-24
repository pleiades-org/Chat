/** Channel type values supported by the backend. */
export const CHANNEL_TYPES = ['text', 'voice', 'media', 'forum', 'announcement'] as const;
export type ChannelType = (typeof CHANNEL_TYPES)[number];

export function isMessageChannel(type: string): boolean {
  return ['text', 'media', 'forum', 'announcement'].includes(type);
}

export function isVoiceChannel(type: string): boolean {
  return type === 'voice';
}

export const CHANNEL_TYPE_LABELS: Record<string, string> = {
  text: 'Text',
  voice: 'Voice',
  media: 'Media',
  forum: 'Forum',
  announcement: 'Announcement',
};

export const CHANNEL_TYPE_DESCRIPTIONS: Record<ChannelType, string> = {
  text: 'General chat and discussion messages.',
  voice: 'Live voice room for talking with members.',
  media: 'Image, video, and link-focused sharing.',
  forum: 'Thread-style topics for organized discussions.',
  announcement: 'Important updates and server broadcasts.',
};
