import { useEffect, useMemo, useRef, useState } from 'react';
import { AppNotification, useNotifications } from '../hooks/useNotifications';

interface NotificationsBellProps {
  onOpenConversation: (conversationId: bigint) => void;
  onOpenChannel: (serverId: bigint, channelId: bigint) => void;
  onOpenGlobalFeed: () => void;
  onOpenLfg: (serverId?: bigint) => void;
}

function formatRelativeTime(microsSinceUnixEpoch: bigint) {
  const timestampMs = Number(microsSinceUnixEpoch / 1000n);
  const ageMs = Date.now() - timestampMs;

  if (ageMs < 60_000) return 'Just now';
  if (ageMs < 3_600_000) return `${Math.floor(ageMs / 60_000)}m ago`;
  if (ageMs < 86_400_000) return `${Math.floor(ageMs / 3_600_000)}h ago`;
  if (ageMs < 604_800_000) return `${Math.floor(ageMs / 86_400_000)}d ago`;
  return new Date(timestampMs).toLocaleDateString();
}

function notificationTypeLabel(type: AppNotification['type']) {
  switch (type) {
    case 'channel_mention':
      return 'Channel mention';
    case 'dm_mention':
      return 'DM mention';
    case 'post_mention':
      return 'Post mention';
    case 'post_reply':
      return 'Post reply';
    case 'lfg_join':
      return 'LFG join';
    default:
      return 'Notification';
  }
}

export default function NotificationsBell({
  onOpenConversation,
  onOpenChannel,
  onOpenGlobalFeed,
  onOpenLfg,
}: NotificationsBellProps) {
  const { notifications, unreadCount, markAsRead, markAllAsRead } = useNotifications();
  const [isOpen, setIsOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (!panelRef.current) return;
      if (panelRef.current.contains(event.target as Node)) return;
      setIsOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, []);

  const unreadNotifications = useMemo(
    () => notifications.filter((notification) => !notification.isRead),
    [notifications]
  );

  const handleNotificationClick = (notification: AppNotification) => {
    markAsRead(notification.id);

    if (notification.type === 'dm_mention' && notification.conversationId) {
      onOpenConversation(notification.conversationId);
      setIsOpen(false);
      return;
    }

    if (notification.type === 'channel_mention' && notification.serverId && notification.channelId) {
      onOpenChannel(notification.serverId, notification.channelId);
      setIsOpen(false);
      return;
    }

    if (notification.type === 'lfg_join') {
      onOpenLfg(notification.serverId);
      setIsOpen(false);
      return;
    }

    onOpenGlobalFeed();
    setIsOpen(false);
  };

  return (
    <div className="relative" ref={panelRef}>
      <button
        onClick={() => setIsOpen((previous) => !previous)}
        className={`relative p-2 rounded transition-colors ${
          isOpen
            ? 'bg-accent/20 text-accent'
            : 'text-text-secondary hover:text-text-primary hover:bg-oled-surface'
        }`}
        title={unreadCount > 0 ? `${unreadCount} unread notifications` : 'Notifications'}
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.8}
            d="M15 17h5l-1.4-1.4a2 2 0 01-.6-1.4V11a6 6 0 10-12 0v3.2a2 2 0 01-.6 1.4L4 17h5m6 0a3 3 0 11-6 0m6 0H9"
          />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 bg-danger text-white text-[10px] font-bold rounded-full flex items-center justify-center">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-[360px] max-h-[70vh] bg-oled-surface border border-oled-border shadow-xl z-50 flex flex-col">
          <div className="px-3 py-2 border-b border-oled-border flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold">Notifications</div>
              <div className="text-xs text-text-secondary">
                {unreadNotifications.length} unread
              </div>
            </div>
            <button
              onClick={markAllAsRead}
              disabled={unreadNotifications.length === 0}
              className="text-xs px-2 py-1 border border-oled-border hover:border-accent text-text-secondary hover:text-text-primary disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              Mark all read
            </button>
          </div>

          <div className="overflow-y-auto scrollbar-thin">
            {notifications.length === 0 ? (
              <div className="p-8 text-center text-text-secondary">
                <div className="text-sm">No notifications yet.</div>
                <div className="text-xs mt-1">Mentions and replies will show up here.</div>
              </div>
            ) : (
              <div className="divide-y divide-oled-border">
                {notifications.map((notification) => (
                  <button
                    key={notification.id}
                    onClick={() => handleNotificationClick(notification)}
                    className={`w-full text-left px-3 py-2.5 hover:bg-oled-bg/50 transition-colors ${
                      notification.isRead ? '' : 'bg-accent/8'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-medium leading-snug">{notification.title}</div>
                      <span className="text-[11px] text-text-secondary whitespace-nowrap">
                        {formatRelativeTime(notification.createdAtMicros)}
                      </span>
                    </div>
                    <div className="text-xs text-text-secondary mt-1">{notification.body}</div>
                    <div className="text-[11px] text-text-secondary/90 mt-1.5 uppercase tracking-wide">
                      {notificationTypeLabel(notification.type)}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

