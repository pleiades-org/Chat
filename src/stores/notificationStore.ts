import { create } from 'zustand';
import { persist } from 'zustand/middleware';

type ReadMap = Record<string, true>;

interface NotificationStoreState {
  readByUser: Record<string, ReadMap>;
  markRead: (userId: string, notificationIds: string | string[]) => void;
  markAllRead: (userId: string, notificationIds: string[]) => void;
  isRead: (userId: string, notificationId: string) => boolean;
}

export const useNotificationStore = create<NotificationStoreState>()(
  persist(
    (set, get) => ({
      readByUser: {},

      markRead: (userId, notificationIds) => {
        const ids = Array.isArray(notificationIds) ? notificationIds : [notificationIds];
        if (!userId || ids.length === 0) return;

        set((state) => {
          const existing = state.readByUser[userId] || {};
          const next: ReadMap = { ...existing };
          for (const id of ids) {
            next[id] = true;
          }
          return {
            readByUser: {
              ...state.readByUser,
              [userId]: next,
            },
          };
        });
      },

      markAllRead: (userId, notificationIds) => {
        get().markRead(userId, notificationIds);
      },

      isRead: (userId, notificationId) => {
        if (!userId) return false;
        return Boolean(get().readByUser[userId]?.[notificationId]);
      },
    }),
    {
      name: 'pleiades-notification-read-state',
    }
  )
);

