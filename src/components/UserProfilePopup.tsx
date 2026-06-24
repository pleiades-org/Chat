import { useEffect, useState } from 'react';
import { useTable } from 'spacetimedb/react';
import { tables } from '../module_bindings';
import { useAuth } from '../contexts/AuthContext';
import { useUsersMap } from '../hooks/useLookupMaps';
import { useReducers } from '../hooks/useDb';

interface UserProfilePopupProps {
    userId: bigint;
    onClose: () => void;
    position?: { x: number; y: number };
    onStartConversation?: (conversationId: bigint) => void;
    context?: 'chat' | 'sidebar' | 'default';
}

export default function UserProfilePopup({ userId, onClose, position, onStartConversation, context = 'default' }: UserProfilePopupProps) {
    const [users] = useTable(tables.user);
    const [friendships] = useTable(tables.friendship);
    const [conversations] = useTable(tables.directConversation);
    const [serverMembers] = useTable(tables.serverMember);
    const [roles] = useTable(tables.role);
    const [memberRoles] = useTable(tables.memberRole);
    const [userConnections] = useTable(tables.userConnection);
    const usersById = useUsersMap(users);
    const reducers = useReducers();

    const { currentUser } = useAuth();
    const user = usersById.get(userId);

    const [loading, setLoading] = useState(false);
    const [pendingConversationStart, setPendingConversationStart] = useState(false);
    const [messageError, setMessageError] = useState<string | null>(null);
    const [tab, setTab] = useState<'info' | 'mutual' | 'connections'>('info');

    if (!user) return null;

    const initials = (user.displayName || user.username).charAt(0).toUpperCase();
    const isOwnProfile = currentUser?.id === user.id;
    const profileConnections = [...userConnections].filter((connection) => connection.userId === user.id);
    const memberSinceDate = new Date(Number(user.createdAt.microsSinceUnixEpoch / 1000n));

    // Get friendship status
    const friendship = [...friendships].find(f =>
        (f.requesterId === currentUser?.id && f.requesteeId === user.id) ||
        (f.requesteeId === currentUser?.id && f.requesterId === user.id)
    );

    const isFriend = friendship?.status === 'accepted';
    const isPendingSent = friendship?.status === 'pending' && friendship.requesterId === currentUser?.id;
    const isPendingReceived = friendship?.status === 'pending' && friendship.requesteeId === currentUser?.id;

    // Get mutual servers
    const myServerIds = [...serverMembers]
        .filter(m => m.userId === currentUser?.id)
        .map(m => m.serverId);
    const userServerIds = [...serverMembers]
        .filter(m => m.userId === user.id)
        .map(m => m.serverId);
    const mutualServerIds = myServerIds.filter(id => userServerIds.includes(id));

    // Get user's roles in a shared server (for display)
    const sharedServerId = mutualServerIds[0];
    const userRoleIds = sharedServerId
        ? [...memberRoles]
            .filter(mr => mr.userId === user.id && [...roles].some(r => r.id === mr.roleId && r.serverId === sharedServerId))
            .map(mr => mr.roleId)
        : [];
    const userRoles = [...roles].filter(r => userRoleIds.includes(r.id));

    // Get existing conversation
    const existingConversation = [...conversations].find(c =>
        (c.user1Id === currentUser?.id && c.user2Id === user.id) ||
        (c.user2Id === currentUser?.id && c.user1Id === user.id)
    );

    useEffect(() => {
        if (!pendingConversationStart) return;
        if (!existingConversation) return;
        if (!onStartConversation) return;

        onStartConversation(existingConversation.id);
        setPendingConversationStart(false);
        setMessageError(null);
        onClose();
    }, [pendingConversationStart, existingConversation, onStartConversation, onClose]);

    useEffect(() => {
        if (!pendingConversationStart) return;

        // Avoid indefinite "nothing happened" state if reducer rejects.
        const timeoutId = window.setTimeout(() => {
            setPendingConversationStart(false);
            setMessageError('Could not start DM. Make sure you are friends with this user.');
        }, 3500);

        return () => window.clearTimeout(timeoutId);
    }, [pendingConversationStart]);

    const handleSendFriendRequest = async () => {
        if (!reducers) return;

        setLoading(true);
        try {
            reducers.sendFriendRequest({ requesteeId: user.id });
        } finally {
            setLoading(false);
        }
    };

    const handleAcceptRequest = async () => {
        if (!reducers || !friendship) return;

        setLoading(true);
        try {
            reducers.acceptFriendRequest({ requesterId: friendship.requesterId });
        } finally {
            setLoading(false);
        }
    };

    const handleDeclineRequest = async () => {
        if (!reducers || !friendship) return;

        setLoading(true);
        try {
            reducers.declineFriendRequest({ requesterId: friendship.requesterId });
        } finally {
            setLoading(false);
        }
    };

    const handleMessage = async () => {
        if (!reducers) return;
        setMessageError(null);

        if (existingConversation) {
            onStartConversation?.(existingConversation.id);
            onClose();
        } else {
            if (!isFriend) {
                setMessageError('You must be friends to start a new DM.');
                return;
            }

            setLoading(true);
            try {
                reducers.sendDirectMessage({
                    toUserId: user.id,
                    content: '👋',
                    replyToMessageId: undefined,
                });
                if (onStartConversation) {
                    setPendingConversationStart(true);
                } else {
                    onClose();
                }
            } catch {
                setMessageError('Could not start DM right now. Please try again.');
            } finally {
                setLoading(false);
            }
        }
    };

    // Calculate position to stay on screen
    const calculatePosition = () => {
        if (!position) return {};

        const popupWidth = 420;
        const popupHeight = 540;
        const padding = 8;

        // Default position: near the click point
        let left = position.x + 10;
        let top = position.y - 40;

        if (context === 'sidebar') {
            // For sidebar context: position flush against the right sidebar
            // Place it to the left of the sidebar, flush with the edge
            const sidebarWidth = 231; // w-60 = 240px
            const headerHeight = 40; // h-12 = 48px (title bar)
            left = window.innerWidth - sidebarWidth - popupWidth - padding;
            // Start flush with the bottom of the title bar
            top = headerHeight + padding;
        }

        // Adjust if off right edge (standard behavior)
        if (left + popupWidth > window.innerWidth - padding) {
            left = window.innerWidth - popupWidth - padding;
        }

        // Adjust if off bottom
        if (top + popupHeight > window.innerHeight - padding) {
            top = window.innerHeight - popupHeight - padding;
        }

        // Adjust if off top
        if (top < padding) {
            top = padding;
        }

        // Ensure left isn't negative
        if (left < padding) {
            left = padding;
        }

        return {
            position: 'fixed' as const,
            top,
            left,
            zIndex: 100
        };
    };

    const Content = (
        <div
            className="profile-popout-zoom w-[420px] max-h-[80vh] bg-oled-bg overflow-y-auto overflow-x-hidden shadow-2xl border border-oled-border scrollbar-thin"
            onClick={e => e.stopPropagation()}
        >
            {/* Banner */}
            <div className="h-16 bg-gradient-to-r from-accent to-purple-600 relative overflow-hidden">
                {(user as any).headerUrl && (
                    <img
                        src={(user as any).headerUrl}
                        alt={`${user.displayName || user.username} profile header`}
                        className="w-full h-full object-cover"
                    />
                )}
                {/* Close button */}
                <button
                    onClick={onClose}
                    aria-label="Close profile popup"
                    className="absolute top-2 right-2 p-1 rounded-full bg-black/30 hover:bg-black/50 transition-colors"
                >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                </button>
            </div>

            {/* Avatar */}
            <div className="relative px-4">
                <div className="absolute -top-8 w-20 h-20 rounded-full bg-oled-surface p-1.5 ring-4 ring-oled-surface">
                    <div className="w-full h-full rounded-full bg-accent/20 flex items-center justify-center text-2xl font-bold overflow-hidden">
                        {user.avatarUrl ? (
                            <img src={user.avatarUrl} alt={user.username} className="w-full h-full object-cover" />
                        ) : (
                            initials
                        )}
                    </div>
                    {user.status === 'online' && (
                        <div className="absolute bottom-0 right-0 w-5 h-5 bg-success rounded-full border-4 border-oled-surface z-10" />
                    )}
                </div>
            </div>

            {/* Content */}
            <div className="pt-14 px-4 pb-4">
                {/* Username */}
                <div className="flex items-center gap-2">
                    <h2 className="text-xl font-bold">{user.displayName || user.username}</h2>
                    {userRoles.length > 0 && (
                        <div className="flex gap-1">
                            {userRoles.slice(0, 2).map(role => (
                                <span
                                    key={role.id.toString()}
                                    className="text-xs px-1.5 py-0.5 rounded-full"
                                    style={{
                                        backgroundColor: `${role.color || '#6366f1'}20`,
                                        color: role.color || '#6366f1'
                                    }}
                                >
                                    {role.name}
                                </span>
                            ))}
                        </div>
                    )}
                </div>
                <p className="text-text-secondary text-sm">@{user.username}</p>

                {/* Custom Status */}
                {(user as any).customStatus && (
                    <div className="mt-2 flex items-center gap-2 text-sm">
                        <span className="text-text-secondary">📝</span>
                        <span className="text-text-primary italic">{(user as any).customStatus}</span>
                    </div>
                )}

                {/* Tabs */}
                <div className="flex gap-1 mt-4 mb-3 border-b border-oled-border">
                    <button
                        onClick={() => setTab('info')}
                        className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${tab === 'info'
                            ? 'border-accent text-accent'
                            : 'border-transparent text-text-secondary hover:text-text-primary'
                            }`}
                    >
                        About
                    </button>
                    <button
                        onClick={() => setTab('mutual')}
                        className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${tab === 'mutual'
                            ? 'border-accent text-accent'
                            : 'border-transparent text-text-secondary hover:text-text-primary'
                            }`}
                    >
                        Mutual ({mutualServerIds.length})
                    </button>
                    <button
                        onClick={() => setTab('connections')}
                        className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${tab === 'connections'
                            ? 'border-accent text-accent'
                            : 'border-transparent text-text-secondary hover:text-text-primary'
                            }`}
                    >
                        Connections
                    </button>
                </div>

                {/* Tab Content */}
                {tab === 'info' && (
                    <div className="space-y-3 text-sm">
                        {user.bio && (
                            <div>
                                <h4 className="text-xs font-semibold text-text-secondary uppercase mb-1">About Me</h4>
                                <p className="text-text-primary">{user.bio}</p>
                            </div>
                        )}
                        <div>
                            <h4 className="text-xs font-semibold text-text-secondary uppercase mb-1">Member Since</h4>
                            <p className="text-text-primary">
                                {memberSinceDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                            </p>
                        </div>
                    </div>
                )}

                {tab === 'mutual' && (
                    <div className="space-y-2">
                        {mutualServerIds.length === 0 ? (
                            <p className="text-text-secondary text-sm text-center py-4">No mutual servers</p>
                        ) : (
                            <p className="text-text-secondary text-sm">
                                You share {mutualServerIds.length} server{mutualServerIds.length !== 1 ? 's' : ''} with this user.
                            </p>
                        )}
                    </div>
                )}

                {tab === 'connections' && (
                    <div className="space-y-3">
                        {profileConnections.length === 0 ? (
                            <p className="text-sm text-text-secondary text-center py-4">No connected accounts</p>
                        ) : (
                            profileConnections.map((connection) => (
                                <div key={connection.id.toString()} className="flex items-center justify-between p-3 bg-oled-surface border border-oled-border rounded-lg">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className="w-8 h-8 rounded bg-accent/30 text-accent flex items-center justify-center text-xs font-semibold uppercase">
                                            {connection.provider.slice(0, 2)}
                                        </div>
                                        <div className="min-w-0">
                                            <div className="font-bold text-sm capitalize">{connection.provider}</div>
                                            <div className="text-xs text-text-secondary truncate">{connection.handle}</div>
                                        </div>
                                    </div>
                                    {connection.profileUrl ? (
                                        <a
                                            href={connection.profileUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-text-secondary hover:text-text-primary"
                                            onClick={(event) => event.stopPropagation()}
                                        >
                                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                                            </svg>
                                        </a>
                                    ) : (
                                        <span className="text-[11px] text-text-secondary uppercase">Linked</span>
                                    )}
                                </div>
                            ))
                        )}
                    </div>
                )}

                {/* Actions */}
                {!isOwnProfile && (
                    <div className="flex gap-2 mt-4">
                        {/* Friend Button */}
                        {isFriend ? (
                            <button
                                className="flex-1 px-4 py-2.5 bg-success/20 text-success rounded-lg font-medium text-sm flex items-center justify-center gap-2"
                                disabled
                            >
                                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                                </svg>
                                Friends
                            </button>
                        ) : isPendingSent ? (
                            <button
                                className="flex-1 px-4 py-2.5 bg-oled-bg border border-oled-border text-text-secondary rounded-lg font-medium text-sm"
                                disabled
                            >
                                Request Sent
                            </button>
                        ) : isPendingReceived ? (
                            <div className="flex-1 flex gap-2">
                                <button
                                    onClick={handleAcceptRequest}
                                    disabled={loading}
                                    className="flex-1 px-4 py-2.5 bg-success text-white rounded-lg font-medium text-sm hover:bg-success/90 transition-colors disabled:opacity-50"
                                >
                                    Accept
                                </button>
                                <button
                                    onClick={handleDeclineRequest}
                                    disabled={loading}
                                    className="px-4 py-2.5 bg-oled-bg border border-oled-border text-text-secondary rounded-lg font-medium text-sm hover:bg-oled-surface transition-colors disabled:opacity-50"
                                >
                                    Decline
                                </button>
                            </div>
                        ) : (
                            <button
                                onClick={handleSendFriendRequest}
                                disabled={loading}
                                className="flex-1 px-4 py-2.5 bg-accent text-white rounded-lg font-medium text-sm hover:bg-accent-hover transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                            >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                                </svg>
                                Add Friend
                            </button>
                        )}

                        {/* Message Button */}
                        <button
                            onClick={handleMessage}
                            disabled={loading || pendingConversationStart}
                            className="flex-1 px-4 py-2.5 bg-oled-bg border border-oled-border text-text-primary rounded-lg font-medium text-sm hover:bg-oled-surface transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                            </svg>
                            Message
                        </button>
                    </div>
                )}
                {messageError && (
                    <p className="mt-2 text-xs text-danger">{messageError}</p>
                )}
            </div>
        </div>
    );

    if (position) {
        return (
            <>
                <div className="fixed inset-0 z-50" onClick={onClose} />
                <div style={calculatePosition()}>
                    {Content}
                </div>
            </>
        );
    }

    return (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={onClose}>
            {Content}
        </div>
    );
}
