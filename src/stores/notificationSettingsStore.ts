import { create } from 'zustand';
import { persist } from 'zustand/middleware';

type DeliveredMap = Record<string, true>;

interface NotificationSettingsStoreState {
  desktopEnabled: boolean;
  soundEnabled: boolean;
  deliveredByUser: Record<string, DeliveredMap>;
  setDesktopEnabled: (enabled: boolean) => void;
  setSoundEnabled: (enabled: boolean) => void;
  markDelivered: (userId: string, notificationIds: string | string[]) => void;
  hasDelivered: (userId: string, notificationId: string) => boolean;
}

export const useNotificationSettingsStore = create<NotificationSettingsStoreState>()(
  persist(
    (set, get) => ({
      desktopEnabled: false,
      soundEnabled: true,
      deliveredByUser: {},

      setDesktopEnabled: (enabled) => {
        set({ desktopEnabled: enabled });
      },

      setSoundEnabled: (enabled) => {
        set({ soundEnabled: enabled });
      },

      markDelivered: (userId, notificationIds) => {
        if (!userId) return;
        const ids = Array.isArray(notificationIds) ? notificationIds : [notificationIds];
        if (ids.length === 0) return;

        set((state) => {
          const existing = state.deliveredByUser[userId] || {};
          const next: DeliveredMap = { ...existing };
          for (const id of ids) {
            next[id] = true;
          }

          return {
            deliveredByUser: {
              ...state.deliveredByUser,
              [userId]: next,
            },
          };
        });
      },

      hasDelivered: (userId, notificationId) => {
        if (!userId) return false;
        return Boolean(get().deliveredByUser[userId]?.[notificationId]);
      },
    }),
    {
      name: 'pleiades-notification-settings',
    }
  )
);
