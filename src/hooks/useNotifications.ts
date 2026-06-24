import { useMemo } from 'react';
import { useTable } from 'spacetimedb/react';
import { tables } from '../module_bindings';
import { extractMentionUsernames } from '../utils/mentions';
import { useNotificationStore } from '../stores/notificationStore';
import { useCurrentUser } from './useCurrentUser';

export type NotificationType =
  | 'channel_mention'
  | 'dm_mention'
  | 'post_mention'
  | 'post_reply'
  | 'lfg_join';

export interface AppNotification {
  id: string;
  type: NotificationType;
  createdAtMicros: bigint;
  actorId: bigint;
  actorName: string;
  title: string;
  body: string;
  isRead: boolean;
  channelId?: bigint;
  serverId?: bigint;
  conversationId?: bigint;
  postId?: bigint;
}

function previewText(content: string, maxLength = 120): string {
  const normalized = content.replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 1)}...`;
}

function actorLabel(user: { displayName: string; username: string }) {
  return user.displayName?.trim() || user.username;
}

export function useNotifications() {
  const [users] = useTable(tables.user);
  const [posts] = useTable(tables.post);
  const [channels] = useTable(tables.channel);
  const [channelMessages] = useTable(tables.channelMessage);
  const [directMessages] = useTable(tables.directMessage);
  const [directConversations] = useTable(tables.directConversation);

  const markReadState = useNotificationStore((state) => state.markRead);
  const markAllReadState = useNotificationStore((state) => state.markAllRead);
  const readByUser = useNotificationStore((state) => state.readByUser);

  const currentUser = useCurrentUser(users);

  const notifications = useMemo<AppNotification[]>(() => {
    if (!currentUser) return [];

    const myUserId = currentUser.id;
    const myUsername = currentUser.username.toLowerCase();
    const userIdKey = myUserId.toString();
    const readMap = readByUser[userIdKey] || {};

    const allUsers = [...users];
    const allPosts = [...posts];
    const allChannels = [...channels];
    const allChannelMessages = [...channelMessages];
    const allDirectMessages = [...directMessages];
    const allDirectConversations = [...directConversations];

    const usersById = new Map(allUsers.map((user) => [user.id, user]));
    const postsById = new Map(allPosts.map((post) => [post.id, post]));
    const channelsById = new Map(allChannels.map((channel) => [channel.id, channel]));
    const myConversationIds = new Set(
      allDirectConversations
        .filter((conversation) => conversation.user1Id === myUserId || conversation.user2Id === myUserId)
        .map((conversation) => conversation.id)
    );

    const out: AppNotification[] = [];

    const mentionsCurrentUser = (text: string) => {
      if (!text.trim()) return false;
      return extractMentionUsernames(text).includes(myUsername);
    };

    for (const message of allChannelMessages) {
      if (message.authorId === myUserId) continue;
      if (!mentionsCurrentUser(message.content)) continue;

      const actor = usersById.get(message.authorId);
      if (!actor) continue;

      const channel = channelsById.get(message.channelId);
      const actorName = actorLabel(actor);
      const notificationId = `channel-mention:${message.id.toString()}:${myUserId.toString()}`;

      out.push({
        id: notificationId,
        type: 'channel_mention',
        createdAtMicros: message.createdAt.microsSinceUnixEpoch,
        actorId: actor.id,
        actorName,
        title: channel ? `Mention in #${channel.name}` : 'Mention in channel',
        body: `${actorName}: ${previewText(message.content)}`,
        isRead: Boolean(readMap[notificationId]),
        channelId: message.channelId,
        serverId: channel?.serverId,
      });
    }

    for (const message of allDirectMessages) {
      if (message.senderId === myUserId) continue;
      if (!myConversationIds.has(message.conversationId)) continue;
      if (!mentionsCurrentUser(message.content)) continue;

      const actor = usersById.get(message.senderId);
      if (!actor) continue;

      const actorName = actorLabel(actor);
      const notificationId = `dm-mention:${message.id.toString()}:${myUserId.toString()}`;

      out.push({
        id: notificationId,
        type: 'dm_mention',
        createdAtMicros: message.sentAt.microsSinceUnixEpoch,
        actorId: actor.id,
        actorName,
        title: `Direct mention from ${actorName}`,
        body: previewText(message.content),
        isRead: Boolean(readMap[notificationId]),
        conversationId: message.conversationId,
      });
    }

    for (const post of allPosts) {
      if (post.authorId === myUserId) continue;

      const actor = usersById.get(post.authorId);
      if (!actor) continue;

      const actorName = actorLabel(actor);
      const parentPost = post.parentPostId ? postsById.get(post.parentPostId) : null;

      if (parentPost && parentPost.authorId === myUserId) {
        if (post.postType === 'lfg_join' && parentPost.postType === 'lfg') {
          const notificationId = `lfg-join:${post.id.toString()}:${myUserId.toString()}`;

          out.push({
            id: notificationId,
            type: 'lfg_join',
            createdAtMicros: post.createdAt.microsSinceUnixEpoch,
            actorId: actor.id,
            actorName,
            title: `${actorName} joined your LFG`,
            body: parentPost.title || previewText(parentPost.content) || 'Your LFG post',
            isRead: Boolean(readMap[notificationId]),
            postId: parentPost.id,
            serverId: parentPost.targetServerId,
          });
        } else {
          const notificationId = `post-reply:${post.id.toString()}:${myUserId.toString()}`;

          out.push({
            id: notificationId,
            type: 'post_reply',
            createdAtMicros: post.createdAt.microsSinceUnixEpoch,
            actorId: actor.id,
            actorName,
            title: `${actorName} replied to your post`,
            body: previewText(post.content),
            isRead: Boolean(readMap[notificationId]),
            postId: parentPost.id,
            serverId: parentPost.targetServerId,
          });
        }

        continue;
      }

      if (post.postType === 'lfg_join') {
        continue;
      }

      const mentionSource = `${post.title || ''}\n${post.content}`;
      if (!mentionsCurrentUser(mentionSource)) continue;

      const notificationId = `post-mention:${post.id.toString()}:${myUserId.toString()}`;

      out.push({
        id: notificationId,
        type: 'post_mention',
        createdAtMicros: post.createdAt.microsSinceUnixEpoch,
        actorId: actor.id,
        actorName,
        title: `${actorName} mentioned you in a post`,
        body: previewText(post.content),
        isRead: Boolean(readMap[notificationId]),
        postId: post.id,
        serverId: post.targetServerId,
      });
    }

    out.sort((a, b) => Number(b.createdAtMicros - a.createdAtMicros));
    return out;
  }, [channelMessages, channels, currentUser, directConversations, directMessages, posts, readByUser, users]);

  const unreadCount = useMemo(
    () => notifications.reduce((count, item) => count + (item.isRead ? 0 : 1), 0),
    [notifications]
  );

  const markAsRead = (notificationId: string) => {
    if (!currentUser) return;
    markReadState(currentUser.id.toString(), notificationId);
  };

  const markAllAsRead = () => {
    if (!currentUser) return;
    markAllReadState(
      currentUser.id.toString(),
      notifications.filter((item) => !item.isRead).map((item) => item.id)
    );
  };

  return {
    notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
    currentUser,
  };
}
