const MENTION_EXTRACT_REGEX = /(^|[^A-Za-z0-9_])@([A-Za-z0-9_]{2,32})/g;
export const MENTION_TOKEN_REGEX = /@[A-Za-z0-9_]{2,32}/g;

export function extractMentionUsernames(text: string): string[] {
  const usernames = new Set<string>();
  let match: RegExpExecArray | null = null;

  MENTION_EXTRACT_REGEX.lastIndex = 0;
  while ((match = MENTION_EXTRACT_REGEX.exec(text)) !== null) {
    usernames.add(match[2].toLowerCase());
  }

  return [...usernames];
}

export function isUserMentioned(text: string, username: string): boolean {
  const normalizedUsername = username.trim().toLowerCase();
  if (!normalizedUsername) return false;
  return extractMentionUsernames(text).includes(normalizedUsername);
}
