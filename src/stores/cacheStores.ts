import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// ============================================
// MESSAGE CACHE STORE
// ============================================

interface CachedMessage {
    id: string;
    channelId: string;
    content: string;
    authorId: string;
    createdAt: number;
    editedAt?: number;
    replyToMessageId?: string;
}

interface MessageCacheState {
    messages: Record<string, CachedMessage[]>; // channelId -> messages
    lastFetch: Record<string, number>; // channelId -> timestamp

    // Actions
    setMessages: (channelId: string, messages: CachedMessage[]) => void;
    addMessage: (channelId: string, message: CachedMessage) => void;
    updateMessage: (channelId: string, messageId: string, updates: Partial<CachedMessage>) => void;
    deleteMessage: (channelId: string, messageId: string) => void;
    getMessages: (channelId: string) => CachedMessage[];
    isStale: (channelId: string, maxAge?: number) => boolean;
    clearChannel: (channelId: string) => void;
    clearAll: () => void;
}

export const useMessageCache = create<MessageCacheState>()(
    persist(
        (set, get) => ({
            messages: {},
            lastFetch: {},

            setMessages: (channelId, messages) => set(state => ({
                messages: { ...state.messages, [channelId]: messages },
                lastFetch: { ...state.lastFetch, [channelId]: Date.now() },
            })),

            addMessage: (channelId, message) => set(state => {
                const existing = state.messages[channelId] || [];
                // Avoid duplicates
                if (existing.some(m => m.id === message.id)) return state;
                return {
                    messages: {
                        ...state.messages,
                        [channelId]: [...existing, message].sort((a, b) => a.createdAt - b.createdAt),
                    },
                };
            }),

            updateMessage: (channelId, messageId, updates) => set(state => {
                const existing = state.messages[channelId] || [];
                return {
                    messages: {
                        ...state.messages,
                        [channelId]: existing.map(m =>
                            m.id === messageId ? { ...m, ...updates } : m
                        ),
                    },
                };
            }),

            deleteMessage: (channelId, messageId) => set(state => {
                const existing = state.messages[channelId] || [];
                return {
                    messages: {
                        ...state.messages,
                        [channelId]: existing.filter(m => m.id !== messageId),
                    },
                };
            }),

            getMessages: (channelId) => get().messages[channelId] || [],

            isStale: (channelId, maxAge = 5 * 60 * 1000) => {
                const lastFetch = get().lastFetch[channelId];
                if (!lastFetch) return true;
                return Date.now() - lastFetch > maxAge;
            },

            clearChannel: (channelId) => set(state => {
                const { [channelId]: _, ...rest } = state.messages;
                const { [channelId]: __, ...restFetch } = state.lastFetch;
                return { messages: rest, lastFetch: restFetch };
            }),

            clearAll: () => set({ messages: {}, lastFetch: {} }),
        }),
        {
            name: 'pleiades-message-cache',
            partialize: (state) => ({
                messages: state.messages,
                lastFetch: state.lastFetch,
            }),
        }
    )
);

// ============================================
// DM CACHE STORE
// ============================================

interface CachedDM {
    id: string;
    conversationId: string;
    senderId: string;
    content: string;
    sentAt: number;
    editedAt?: number;
    replyToMessageId?: string;
}

interface DMCacheState {
    messages: Record<string, CachedDM[]>; // conversationId -> messages
    lastFetch: Record<string, number>;

    setMessages: (conversationId: string, messages: CachedDM[]) => void;
    addMessage: (conversationId: string, message: CachedDM) => void;
    getMessages: (conversationId: string) => CachedDM[];
    clearAll: () => void;
}

export const useDMCache = create<DMCacheState>()(
    persist(
        (set, get) => ({
            messages: {},
            lastFetch: {},

            setMessages: (conversationId, messages) => set(state => ({
                messages: { ...state.messages, [conversationId]: messages },
                lastFetch: { ...state.lastFetch, [conversationId]: Date.now() },
            })),

            addMessage: (conversationId, message) => set(state => {
                const existing = state.messages[conversationId] || [];
                if (existing.some(m => m.id === message.id)) return state;
                return {
                    messages: {
                        ...state.messages,
                        [conversationId]: [...existing, message].sort((a, b) => a.sentAt - b.sentAt),
                    },
                };
            }),

            getMessages: (conversationId) => get().messages[conversationId] || [],

            clearAll: () => set({ messages: {}, lastFetch: {} }),
        }),
        {
            name: 'pleiades-dm-cache',
        }
    )
);

// ============================================
// USER CACHE (for quick lookups)
// ============================================

interface CachedUser {
    id: string;
    username: string;
    displayName?: string;
    avatarUrl?: string;
}

interface UserCacheState {
    users: Record<string, CachedUser>;
    setUser: (user: CachedUser) => void;
    setUsers: (users: CachedUser[]) => void;
    getUser: (id: string) => CachedUser | undefined;
    clearAll: () => void;
}

export const useUserCache = create<UserCacheState>()((set, get) => ({
    users: {},

    setUser: (user) => set(state => ({
        users: { ...state.users, [user.id]: user },
    })),

    setUsers: (users) => set(state => ({
        users: {
            ...state.users,
            ...Object.fromEntries(users.map(u => [u.id, u])),
        },
    })),

    getUser: (id) => get().users[id],

    clearAll: () => set({ users: {} }),
}));

// ============================================
// FEED CACHE (for posts)
// ============================================

interface CachedPost {
    id: string;
    authorId: string;
    content: string;
    createdAt: number;
    postType: string;
    visibility: string;
    likesCount: number;
    repostsCount: number;
    repliesCount: number;
}

interface FeedCacheState {
    posts: CachedPost[];
    lastFetch: number;

    setPosts: (posts: CachedPost[]) => void;
    addPost: (post: CachedPost) => void;
    updatePost: (postId: string, updates: Partial<CachedPost>) => void;
    deletePost: (postId: string) => void;
    isStale: (maxAge?: number) => boolean;
    clearAll: () => void;
}

export const useFeedCache = create<FeedCacheState>()(
    persist(
        (set, get) => ({
            posts: [],
            lastFetch: 0,

            setPosts: (posts) => set({
                posts: posts.sort((a, b) => b.createdAt - a.createdAt),
                lastFetch: Date.now(),
            }),

            addPost: (post) => set(state => {
                if (state.posts.some(p => p.id === post.id)) return state;
                return {
                    posts: [post, ...state.posts].sort((a, b) => b.createdAt - a.createdAt),
                };
            }),

            updatePost: (postId, updates) => set(state => ({
                posts: state.posts.map(p => p.id === postId ? { ...p, ...updates } : p),
            })),

            deletePost: (postId) => set(state => ({
                posts: state.posts.filter(p => p.id !== postId),
            })),

            isStale: (maxAge = 2 * 60 * 1000) => {
                const lastFetch = get().lastFetch;
                return Date.now() - lastFetch > maxAge;
            },

            clearAll: () => set({ posts: [], lastFetch: 0 }),
        }),
        {
            name: 'pleiades-feed-cache',
        }
    )
);
