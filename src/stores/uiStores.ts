import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// ============================================
// SERVER CHANNEL MEMORY
// Remembers which channel was last viewed per server
// ============================================

interface ServerChannelMemoryState {
    lastChannels: Record<string, string>; // serverId -> channelId (as strings for JSON)

    setLastChannel: (serverId: bigint, channelId: bigint) => void;
    getLastChannel: (serverId: bigint) => bigint | null;
    clearServer: (serverId: bigint) => void;
    clearAll: () => void;
}

export const useServerChannelMemory = create<ServerChannelMemoryState>()(
    persist(
        (set, get) => ({
            lastChannels: {},

            setLastChannel: (serverId, channelId) => set(state => ({
                lastChannels: {
                    ...state.lastChannels,
                    [serverId.toString()]: channelId.toString(),
                },
            })),

            getLastChannel: (serverId) => {
                const channelId = get().lastChannels[serverId.toString()];
                if (channelId) {
                    try {
                        return BigInt(channelId);
                    } catch {
                        return null;
                    }
                }
                return null;
            },

            clearServer: (serverId) => set(state => {
                const { [serverId.toString()]: _, ...rest } = state.lastChannels;
                return { lastChannels: rest };
            }),

            clearAll: () => set({ lastChannels: {} }),
        }),
        {
            name: 'pleiades-server-channel-memory',
        }
    )
);

// ============================================
// UI PREFERENCES
// General UI state that should persist
// ============================================

interface UIPreferencesState {
    rightSidebarCollapsed: boolean;
    setRightSidebarCollapsed: (collapsed: boolean) => void;

    // Could add more preferences here
}

export const useUIPreferences = create<UIPreferencesState>()(
    persist(
        (set) => ({
            rightSidebarCollapsed: false,
            setRightSidebarCollapsed: (collapsed) => set({ rightSidebarCollapsed: collapsed }),
        }),
        {
            name: 'pleiades-ui-preferences',
        }
    )
);
