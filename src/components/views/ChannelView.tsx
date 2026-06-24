import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTable, useSpacetimeDB } from 'spacetimedb/react';
import { tables } from '../../module_bindings';
import type { Timestamp } from 'spacetimedb';
import EmojiPicker, { EmojiClickData, Theme } from 'emoji-picker-react';
import { useContextMenu } from '../ContextMenu';
import { Virtuoso, type VirtuosoHandle } from 'react-virtuoso';
import { canModerateTarget, getChannelPermissions, hasServerPermission, PERMISSION_ALL, PERMISSIONS } from '../../utils/permissions';
import GifPicker from '../GifPicker';
import LinkEmbed, { extractUrls, getMediaItemsFromContent, isImageOrGifUrl } from '../LinkEmbed';
import { useGifFavourites } from '../../hooks/useGifFavourites';
import { MENTION_TOKEN_REGEX } from '../../utils/mentions';
import ImageViewerModal from '../ImageViewerModal';
import { useVoice } from '../../contexts/VoiceContext';
import { useAudioActivity } from '../../hooks/useAudioActivity';
import { VoiceControlBar } from '../VoiceControlBar';
import { useUI } from '../../contexts/UIContext';
import { useUsersByUsernameMap, useUsersMap } from '../../hooks/useLookupMaps';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useReducers } from '../../hooks/useDb';
import ChannelTypeIcon from '../ChannelTypeIcon';
import ChatMarkdown from '../ChatMarkdown';

const CHARACTER_LIMIT = 2000;

interface ChannelViewProps {
    channelId: bigint;
}

interface VoiceUserItemProps {
    voiceState: any;
    stream?: MediaStream | null;
}

function getChannelVariant(channelType: string) {
    switch (channelType) {
        case 'media':
            return {
                accentClass: 'text-accent',
                bannerClass: 'border-accent/25 bg-accent/10',
                iconBgClass: 'bg-accent/15',
                subtitle: 'Share images, videos, and links.',
                startLine: 'Drop media-rich updates and visual content here.',
                placeholder: 'Share media in #' + channelType,
            };
        case 'forum':
            return {
                accentClass: 'text-warning',
                bannerClass: 'border-warning/30 bg-warning/10',
                iconBgClass: 'bg-warning/15',
                subtitle: 'Organized, topic-first conversation space.',
                startLine: 'Start focused topics and keep each thread on one subject.',
                placeholder: 'Start a topic in #' + channelType,
            };
        case 'announcement':
            return {
                accentClass: 'text-success',
                bannerClass: 'border-success/30 bg-success/10',
                iconBgClass: 'bg-success/15',
                subtitle: 'Important updates and broadcast posts.',
                startLine: 'Official announcements and critical updates appear here.',
                placeholder: 'Post announcement to #' + channelType,
            };
        default:
            return {
                accentClass: 'text-text-secondary',
                bannerClass: 'border-oled-border bg-oled-bg/60',
                iconBgClass: 'bg-accent/15',
                subtitle: 'General channel conversation.',
                startLine: 'This is the start of the conversation.',
                placeholder: 'Message #' + channelType,
            };
    }
}

function VoiceUserItem({ voiceState: vs, stream }: VoiceUserItemProps) {
    const isSpeaking = useAudioActivity(stream);
    const videoRef = useRef<HTMLVideoElement>(null);

    const hasVideo = stream && stream.getVideoTracks().length > 0 && stream.getVideoTracks()[0].enabled;
    const displayName = vs.user!.displayName || vs.user!.username;
    const accentSoft = { backgroundColor: 'color-mix(in srgb, var(--accent) 18%, transparent)' };
    const speakingOutline = isSpeaking ? { boxShadow: '0 0 0 1px color-mix(in srgb, var(--accent) 55%, transparent)' } : undefined;

    useEffect(() => {
        if (videoRef.current && stream) {
            videoRef.current.srcObject = stream;
        }
    }, [stream, hasVideo]);

    return (
        <div className="rounded-lg overflow-hidden border border-oled-border bg-oled-surface transition-colors" style={speakingOutline}>
            <div className="relative aspect-video bg-oled-bg flex items-center justify-center">
                {hasVideo ? (
                    <video
                        ref={videoRef}
                        autoPlay
                        muted
                        playsInline
                        className="absolute inset-0 w-full h-full object-cover"
                    />
                ) : (
                    <div className="w-14 h-14 rounded-full flex items-center justify-center text-xl font-semibold" style={accentSoft}>
                        {displayName.charAt(0).toUpperCase()}
                    </div>
                )}

                {isSpeaking && (
                    <div className="absolute top-2 left-2 px-1.5 py-0.5 text-[10px] border border-accent text-accent bg-oled-bg rounded">
                        Speaking
                    </div>
                )}
            </div>

            <div className="px-3 py-2 border-t border-oled-border flex items-center justify-between gap-2">
                <span className="text-sm truncate">{displayName}</span>
                <div className="flex items-center gap-1 text-text-secondary">
                    {vs.isMuted && (
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3l18 18" />
                        </svg>
                    )}
                    {vs.isDeafened && (
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 9v6h4l5 4V5L9 9H5z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3l18 18" />
                        </svg>
                    )}
                </div>
            </div>
        </div>
    );
}

export default function ChannelView({ channelId }: ChannelViewProps) {
    const [channels] = useTable(tables.channel);
    const [messages] = useTable(tables.channelMessage);
    const [users] = useTable(tables.user);
    const [memberRoles] = useTable(tables.memberRole);
    const [roles] = useTable(tables.role);
    const [servers] = useTable(tables.server);
    const [serverMembers] = useTable(tables.serverMember);
    const [permissionOverrides] = useTable(tables.channelPermissionOverride);
    const [voiceStates] = useTable(tables.voiceState);
    const [messageReactions] = useTable(tables.messageReaction);
    const [typingIndicators] = useTable(tables.typingIndicator);
    const [pinnedMessages] = useTable(tables.pinnedMessage);
    const [roleDisplaySettings] = useTable(tables.roleDisplaySetting);

    const [messageInput, setMessageInput] = useState('');
    const [mediaSearchQuery, setMediaSearchQuery] = useState('');
    const [forumSearchQuery, setForumSearchQuery] = useState('');
    const [expandedForumMessageId, setExpandedForumMessageId] = useState<bigint | null>(null);
    const [forumModalReplyInput, setForumModalReplyInput] = useState('');
    const [mediaTitle, setMediaTitle] = useState('');
    const [showGifPicker, setShowGifPicker] = useState(false);
    const [showEmojiPicker, setShowEmojiPicker] = useState(false);
    const [showPinned, setShowPinned] = useState(false);
    const [viewerImageUrl, setViewerImageUrl] = useState<string | null>(null);
    const [isAtBottom, setIsAtBottom] = useState(true);

    // Reply & Edit State
    const [replyingTo, setReplyingTo] = useState<any | null>(null);
    const [editingMessageId, setEditingMessageId] = useState<bigint | null>(null);
    const [editingDraft, setEditingDraft] = useState('');
    const [highlightedMessageId, setHighlightedMessageId] = useState<bigint | null>(null);

    // Typing indicator state
    const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const lastTypingRef = useRef<number>(0);

    // Refs for click-outside detection
    const emojiPickerRef = useRef<HTMLDivElement>(null);
    const gifPickerRef = useRef<HTMLDivElement>(null);
    const emojiButtonRef = useRef<HTMLButtonElement>(null);
    const gifButtonRef = useRef<HTMLButtonElement>(null);
    const messagesVirtuosoRef = useRef<VirtuosoHandle | null>(null);
    const highlightTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Close pickers on click outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as Node;

            // Don't close if clicking the buttons - let the toggle logic handle it
            if (emojiButtonRef.current?.contains(target) || gifButtonRef.current?.contains(target)) {
                return;
            }

            // Close emoji picker if clicking outside it
            if (showEmojiPicker && emojiPickerRef.current && !emojiPickerRef.current.contains(target)) {
                setShowEmojiPicker(false);
            }

            // Close GIF picker if clicking outside it
            if (showGifPicker && gifPickerRef.current && !gifPickerRef.current.contains(target)) {
                setShowGifPicker(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [showEmojiPicker, showGifPicker]);


    const { ContextMenuComponent, openContextMenu } = useContextMenu();
    const { setHeaderActions } = useUI(); // Inject header actions
    const reducers = useReducers();

    const conn = useSpacetimeDB();

    // Use Global Voice Context
    const { localStream, peers, joinChannel, currentChannelId } = useVoice();

    const isConnected = currentChannelId === channelId;

    const usersById = useUsersMap(users);
    const usersByUsernameLower = useUsersByUsernameMap(users);
    const channelsById = useMemo(() => new Map([...channels].map(c => [c.id, c])), [channels]);
    const serversById = useMemo(() => new Map([...servers].map(server => [server.id, server])), [servers]);
    const messagesById = useMemo(() => new Map([...messages].map(m => [m.id, m])), [messages]);
    const messageReactionsByMessageId = useMemo(() => {
        const out = new Map<bigint, any[]>();
        for (const reaction of [...messageReactions]) {
            const existing = out.get(reaction.messageId);
            if (existing) {
                existing.push(reaction);
            } else {
                out.set(reaction.messageId, [reaction]);
            }
        }
        return out;
    }, [messageReactions]);
    const pinnedMessageIdSet = useMemo(() => new Set([...pinnedMessages].map(p => p.messageId)), [pinnedMessages]);

    const myUser = useCurrentUser(users);
    const channel = channelsById.get(channelId);
    const currentServer = channel ? serversById.get(channel.serverId) || null : null;

    const serverRoles = useMemo(
        () => (currentServer ? [...roles].filter(role => role.serverId === currentServer.id) : []),
        [currentServer, roles]
    );
    const serverMemberRoles = useMemo(
        () => (currentServer ? [...memberRoles].filter(entry => entry.serverId === currentServer.id) : []),
        [currentServer, memberRoles]
    );
    const serverMemberRows = useMemo(
        () => (currentServer ? [...serverMembers].filter(entry => entry.serverId === currentServer.id) : []),
        [currentServer, serverMembers]
    );
    const authorNameColors = useMemo(() => {
        if (!currentServer) return new Map<bigint, string>();
        const displayByRoleId = new Map(
            [...roleDisplaySettings]
                .filter(s => s.serverId === currentServer.id)
                .map(s => [s.roleId, s])
        );
        const rolesById = new Map(serverRoles.map(r => [r.id, r]));
        const out = new Map<bigint, string>();
        const userIds = new Set(serverMemberRoles.map(mr => mr.userId));
        for (const userId of userIds) {
            const userRoles = [...serverMemberRoles]
                .filter(m => m.userId === userId)
                .map(m => rolesById.get(m.roleId))
                .filter(Boolean) as typeof serverRoles;
            const colorizeRole = userRoles
                .filter(r => displayByRoleId.get(r.id)?.colorizeName ?? false)
                .sort((a, b) => b.position - a.position)[0];
            if (colorizeRole?.color) out.set(userId, colorizeRole.color);
        }
        return out;
    }, [currentServer, roleDisplaySettings, serverRoles, serverMemberRoles]);
    const channelOverrides = useMemo(
        () => [...permissionOverrides].filter(entry => entry.channelId === channelId),
        [channelId, permissionOverrides]
    );

    const effectiveChannelPermissions = useMemo(() => {
        if (!myUser || !currentServer) return 0n;
        return getChannelPermissions({
            serverId: currentServer.id,
            channelId,
            userId: myUser.id,
            ownerId: currentServer.ownerId,
            roles: serverRoles,
            memberRoles: serverMemberRoles,
            serverMembers: serverMemberRows,
            overrides: channelOverrides,
        });
    }, [channelId, channelOverrides, currentServer, myUser, serverMemberRoles, serverMemberRows, serverRoles]);

    const canViewChannel =
        effectiveChannelPermissions === PERMISSION_ALL ||
        (effectiveChannelPermissions & PERMISSIONS.ADMINISTRATOR) !== 0n ||
        (effectiveChannelPermissions & PERMISSIONS.VIEW_CHANNELS) !== 0n;
    const canSendMessages =
        effectiveChannelPermissions === PERMISSION_ALL ||
        (effectiveChannelPermissions & PERMISSIONS.ADMINISTRATOR) !== 0n ||
        (effectiveChannelPermissions & PERMISSIONS.SEND_MESSAGES) !== 0n;
    const canManageMessages =
        effectiveChannelPermissions === PERMISSION_ALL ||
        (effectiveChannelPermissions & PERMISSIONS.ADMINISTRATOR) !== 0n ||
        (effectiveChannelPermissions & PERMISSIONS.MANAGE_MESSAGES) !== 0n;
    const canConnectVoice =
        effectiveChannelPermissions === PERMISSION_ALL ||
        (effectiveChannelPermissions & PERMISSIONS.ADMINISTRATOR) !== 0n ||
        (effectiveChannelPermissions & PERMISSIONS.CONNECT) !== 0n;
    const canKickMembers = currentServer && myUser
        ? hasServerPermission(
            {
                serverId: currentServer.id,
                userId: myUser.id,
                ownerId: currentServer.ownerId,
                roles: serverRoles,
                memberRoles: serverMemberRoles,
                serverMembers: serverMemberRows,
            },
            PERMISSIONS.KICK_MEMBERS
        )
        : false;
    const canBanMembers = currentServer && myUser
        ? hasServerPermission(
            {
                serverId: currentServer.id,
                userId: myUser.id,
                ownerId: currentServer.ownerId,
                roles: serverRoles,
                memberRoles: serverMemberRoles,
                serverMembers: serverMemberRows,
            },
            PERMISSIONS.BAN_MEMBERS
        )
        : false;

    const channelType = channel?.channelType ?? 'text';
    const channelVariant = getChannelVariant(channelType);
    const isAnnouncementChannel = channelType === 'announcement';
    const canCompose =
        canSendMessages &&
        (!isAnnouncementChannel || canManageMessages || effectiveChannelPermissions === PERMISSION_ALL);
    const channelName = channel?.name ?? 'channel';
    const composerPlaceholder = canCompose
        ? (channelType === 'forum'
            ? `Start a topic in #${channelName}`
            : channelType === 'media'
                ? `Share media in #${channelName}`
                : channelType === 'announcement'
                    ? `Post announcement to #${channelName}`
                    : `Message #${channelName}`)
        : 'Read only channel';

    // Get users currently typing (excluding self, and only within last 10 seconds)
    const typingUsers = useMemo(() => {
        return [...typingIndicators]
            .filter(t => {
                if (t.channelId !== channelId) return false;
                if (myUser && t.userId === myUser.id) return false;
                const ageMs = Date.now() - Number(t.startedAt.microsSinceUnixEpoch / 1000n);
                return ageMs < 10000;
            })
            .map(t => usersById.get(t.userId))
            .filter(Boolean);
    }, [channelId, myUser, typingIndicators, usersById]);

    // Get pinned messages for this channel
    const channelPins = useMemo(() => {
        return [...pinnedMessages]
            .filter(p => p.channelId === channelId)
            .map(p => {
                const msg = messagesById.get(p.messageId);
                const author = msg ? usersById.get(msg.authorId) || null : null;
                return { ...p, message: msg, author };
            })
            .filter(p => p.message);
    }, [channelId, messagesById, pinnedMessages, usersById]);

    // Inject Pins button into main header
    useEffect(() => {
        if (!channel || channel.channelType === 'voice') {
            setHeaderActions(null);
            return;
        }

        setHeaderActions(
            <button
                onClick={() => setShowPinned(prev => !prev)}
                className={`p-2 rounded transition-colors relative ${showPinned ? 'bg-accent/20 text-accent' : 'text-text-secondary hover:text-text-primary hover:bg-oled-surface'}`}
                title={`Pinned Messages (${channelPins.length})`}
            >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
                </svg>
                {channelPins.length > 0 && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 bg-accent text-white text-[10px] rounded-full flex items-center justify-center font-bold">
                        {channelPins.length}
                    </span>
                )}
            </button>
        );

        return () => setHeaderActions(null);
    }, [channelId, channel?.channelType, showPinned, channelPins.length, setHeaderActions]);

    // Handle typing indicator
    const sendTypingIndicator = () => {
        if (!reducers || !conn.isActive || !canCompose) return;

        const now = Date.now();
        // Only send typing every 3 seconds to avoid spam
        if (now - lastTypingRef.current < 3000) return;
        lastTypingRef.current = now;

        reducers.startTyping({ channelId });

        // Clear typing after 5 seconds of no input
        if (typingTimeoutRef.current) {
            clearTimeout(typingTimeoutRef.current);
        }
        typingTimeoutRef.current = setTimeout(() => {
            reducers.stopTyping({ channelId });
        }, 5000);
    };

    const stopTyping = () => {
        if (!reducers) return;

        if (typingTimeoutRef.current) {
            clearTimeout(typingTimeoutRef.current);
            typingTimeoutRef.current = null;
        }
        reducers.stopTyping({ channelId });
    };

    // Clear typing on unmount
    useEffect(() => {
        return () => {
            if (typingTimeoutRef.current) {
                clearTimeout(typingTimeoutRef.current);
            }
            if (reducers) {
                reducers.stopTyping({ channelId });
            }
        };
    }, [channelId]);

    // Get messages for this channel, sorted by creation time
    const channelMessages = useMemo(
        () => [...messages]
            .filter(m => m.channelId === channelId)
            .sort((a, b) => Number(a.createdAt.microsSinceUnixEpoch - b.createdAt.microsSinceUnixEpoch)),
        [channelId, messages]
    );

    const galleryItems = useMemo(() => {
        if (channel?.channelType !== 'media') return [];
        const list: { message: any; author: any; media: import('../LinkEmbed').MediaItemFromContent; createdAt: any }[] = [];
        for (const message of channelMessages) {
            const author = usersById.get(message.authorId);
            const items = getMediaItemsFromContent(message.content);
            for (const media of items) {
                list.push({ message, author: author ?? null, media, createdAt: message.createdAt });
            }
        }
        list.sort((a, b) => Number(b.createdAt.microsSinceUnixEpoch - a.createdAt.microsSinceUnixEpoch));
        return list;
    }, [channel?.channelType, channelMessages, usersById]);

    const filteredGalleryItems = useMemo(() => {
        if (!mediaSearchQuery.trim()) return galleryItems;
        const q = mediaSearchQuery.trim().toLowerCase();
        return galleryItems.filter(item => {
            const contentMatch = item.message.content.toLowerCase().includes(q);
            const authorName = (item.author?.displayName || item.author?.username || '').toLowerCase();
            return contentMatch || authorName.includes(q);
        });
    }, [galleryItems, mediaSearchQuery]);

    const forumTopics = useMemo(() => {
        if (channel?.channelType !== 'forum') return [];
        return channelMessages.filter(m => !m.replyToMessageId).sort((a, b) => Number(b.createdAt.microsSinceUnixEpoch - a.createdAt.microsSinceUnixEpoch));
    }, [channel?.channelType, channelMessages]);

    const forumReplyCountByTopic = useMemo(() => {
        const map = new Map<string, number>();
        for (const m of channelMessages) {
            if (m.replyToMessageId) {
                const key = m.replyToMessageId.toString();
                map.set(key, (map.get(key) ?? 0) + 1);
            }
        }
        return map;
    }, [channelMessages]);

    const filteredForumTopics = useMemo(() => {
        if (!forumSearchQuery.trim()) return forumTopics;
        const q = forumSearchQuery.trim().toLowerCase();
        return forumTopics.filter(msg => {
            const contentMatch = msg.content.toLowerCase().includes(q);
            const author = usersById.get(msg.authorId);
            const authorName = (author?.displayName || author?.username || '').toLowerCase();
            return contentMatch || authorName.includes(q);
        });
    }, [forumTopics, forumSearchQuery, usersById]);

    const jumpToMessage = (messageId: bigint) => {
        const targetIndex = channelMessages.findIndex((message) => message.id === messageId);
        if (targetIndex === -1) return;

        messagesVirtuosoRef.current?.scrollToIndex({
            index: targetIndex,
            align: 'center',
            behavior: 'smooth',
        });

        setHighlightedMessageId(messageId);
        if (highlightTimeoutRef.current !== null) {
            clearTimeout(highlightTimeoutRef.current);
        }
        highlightTimeoutRef.current = setTimeout(() => {
            setHighlightedMessageId((current) => (current === messageId ? null : current));
        }, 1800);
    };

    useEffect(() => {
        return () => {
            if (highlightTimeoutRef.current !== null) {
                clearTimeout(highlightTimeoutRef.current);
            }
        };
    }, []);

    const handleSendMessage = (content: string, replyToMessageIdOverride?: bigint) => {
        if (!content.trim() || content.length > CHARACTER_LIMIT) return;
        if (!canCompose) return;

        if (!reducers || !conn.isActive) {
            alert('Not connected to database');
            return;
        }

        const replyToId = replyToMessageIdOverride !== undefined ? replyToMessageIdOverride : (replyingTo ? replyingTo.id : undefined);
        reducers.sendChannelMessage({
            channelId,
            content: content.trim(),
            replyToMessageId: replyToId,
        });

        setMessageInput('');
        setForumModalReplyInput('');
        setShowGifPicker(false);
        setShowEmojiPicker(false);
        stopTyping();
    };

    const handleFormSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const isMediaOrForum = channel?.channelType === 'media' || channel?.channelType === 'forum';
        const content = isMediaOrForum && (mediaTitle.trim() || messageInput.trim())
            ? (mediaTitle.trim() ? mediaTitle.trim() + (messageInput.trim() ? '\n\n' + messageInput.trim() : '') : messageInput)
            : messageInput;
        handleSendMessage(content);
        setMessageInput('');
        if (isMediaOrForum) setMediaTitle('');
    };

    const onEmojiClick = (emojiData: EmojiClickData) => {
        setMessageInput(prev => prev + emojiData.emoji);
    };

    // Message Actions
    const myReactionKeySet = useMemo(
        () =>
            myUser
                ? new Set(
                    [...messageReactions]
                        .filter(r => r.userId === myUser.id)
                        .map(r => `${r.messageId}:${r.emoji}`)
                )
                : new Set<string>(),
        [messageReactions, myUser]
    );

    const handleReaction = useCallback((messageId: bigint, emoji: string) => {
        if (!reducers) return;
        if (!myUser) return;

        const existing = myReactionKeySet.has(`${messageId}:${emoji}`);

        if (existing) {
            reducers.removeReaction({ messageId, emoji });
        } else {
            reducers.addReaction({ messageId, emoji });
        }
    }, [myReactionKeySet, myUser, reducers]);



    // Context Menu Handler
    const handleMessageContextMenu = useCallback((e: React.MouseEvent, message: any, author: any) => {
        e.preventDefault();
        const isOwner = myUser?.id === author?.id;

        const items: any[] = [
            {
                label: 'Reply',
                icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" /></svg>,
                onClick: () => {
                    setReplyingTo(message);
                    setEditingMessageId(null);
                    setEditingDraft('');
                    setMessageInput('');
                }
            },
            {
                label: 'Copy User ID',
                icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>,
                onClick: () => navigator.clipboard.writeText(author?.id.toString() || '')
            },
        ];

        const isPinned = pinnedMessageIdSet.has(message.id);
        const canPinMessage = isOwner || canManageMessages;

        if (canPinMessage) {
            items.push({
                label: isPinned ? 'Unpin Message' : 'Pin Message',
                icon: <svg className="w-4 h-4" fill={isPinned ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" /></svg>,
                onClick: () => {
                    if (!reducers) return;
                    if (isPinned) {
                        reducers.unpinMessage({ messageId: message.id });
                    } else {
                        reducers.pinMessage({ messageId: message.id });
                    }
                }
            });
        }

        items.push({ type: 'separator' });

        let canDeleteMessage = isOwner || canManageMessages;

        if (isOwner) {
            items.push({
                label: 'Edit Message',
                icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>,
                onClick: () => {
                    setEditingMessageId(message.id);
                    setEditingDraft(message.content);
                    setReplyingTo(null);
                }
            });
        }

        if (currentServer && myUser && author && myUser.id !== author.id) {
            const canModerateAuthor = canModerateTarget(
                currentServer.id,
                myUser.id,
                author.id,
                currentServer.ownerId,
                serverRoles,
                serverMemberRoles,
                serverMemberRows,
            );

            const showKick = canKickMembers && canModerateAuthor;
            const showBan = canBanMembers && canModerateAuthor;

            if (showKick || showBan) {
                items.push({ type: 'separator' });
            }

            if (showKick) {
                items.push({
                    label: 'Kick Member',
                    variant: 'danger',
                    icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7a4 4 0 11-8 0 4 4 0 018 0zM9 14a6 6 0 00-6 2.172V17h12v-.828A6 6 0 009 14z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12h-6" /></svg>,
                    onClick: () => {
                        if (confirm(`Kick ${author.displayName || author.username}?`)) {
                            reducers?.kickMember({ serverId: currentServer.id, userId: author.id });
                        }
                    }
                });
            }

            if (showBan) {
                items.push({
                    label: 'Ban Member',
                    variant: 'danger',
                    icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" /></svg>,
                    onClick: () => {
                        const reason = prompt('Ban reason (optional):');
                        if (reason !== null) {
                            reducers?.banMember({ serverId: currentServer.id, userId: author.id, reason: reason || undefined });
                        }
                    }
                });
            }
        }

        if (canDeleteMessage) {
            items.push({
                label: 'Delete Message',
                variant: 'danger',
                icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>,
                onClick: () => {
                    if (window.confirm('Are you sure you want to delete this message?')) {
                        reducers?.deleteChannelMessage({ messageId: message.id });
                    }
                }
            });
        }

        openContextMenu(e, items);
    }, [
        canBanMembers,
        canKickMembers,
        canManageMessages,
        currentServer,
        myUser,
        openContextMenu,
        pinnedMessageIdSet,
        serverMemberRoles,
        serverMemberRows,
        serverRoles,
    ]);

    if (!channel) {
        return (
            <div className="flex-1 flex items-center justify-center text-text-secondary">
                <p>Channel not found</p>
            </div>
        );
    }

    if (!canViewChannel) {
        return (
            <div className="flex-1 flex items-center justify-center text-text-secondary">
                <p>You do not have permission to view this channel.</p>
            </div>
        );
    }

    const usersInVoiceChannel = useMemo(
        () => [...voiceStates]
            .filter(vs => vs.channelId === channelId)
            .map(vs => ({ ...vs, user: usersById.get(vs.userId) }))
            .filter(vs => vs.user),
        [channelId, usersById, voiceStates]
    );

    const handleReply = useCallback((msg: any) => {
        setReplyingTo(msg);
        setEditingMessageId(null);
        setEditingDraft('');
        setMessageInput('');
    }, []);

    const handleEdit = useCallback((msg: any) => {
        setEditingMessageId(msg.id);
        setEditingDraft(msg.content);
        setReplyingTo(null);
    }, []);

    const handleInlineEditSave = useCallback((messageId: bigint) => {
        const content = editingDraft.trim();
        if (!content || content.length > CHARACTER_LIMIT) return;
        if (!reducers || !conn.isActive) return;
        reducers.editChannelMessage({ messageId, content });
        setEditingMessageId(null);
        setEditingDraft('');
    }, [conn.isActive, editingDraft, reducers]);

    const handleInlineEditCancel = useCallback(() => {
        setEditingMessageId(null);
        setEditingDraft('');
    }, []);

    const handleDelete = useCallback((id: bigint) => {
        if (conn.isActive) {
            reducers?.deleteChannelMessage({ messageId: id });
        }
    }, [conn.isActive, reducers]);

    const handleOpenImage = useCallback((url: string) => {
        setViewerImageUrl(url);
    }, []);

    // Media channel: searchable gallery
    if (channel.channelType === 'media') {
        const formatGalleryDate = (ts: any) => {
            const ms = Number(ts.microsSinceUnixEpoch / 1000n);
            const d = new Date(ms);
            const now = new Date();
            const sameDay = d.toDateString() === now.toDateString();
            if (sameDay) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            return d.toLocaleDateString();
        };
        return (
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                <div className="flex-shrink-0 p-4 pb-2">
                    <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none">
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                            </svg>
                        </span>
                        <input
                            type="text"
                            value={mediaSearchQuery}
                            onChange={(e) => setMediaSearchQuery(e.target.value)}
                            placeholder="Search by caption or author..."
                            className="w-full bg-oled-bg border border-oled-border pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:border-accent placeholder:text-text-muted"
                        />
                        {mediaSearchQuery && (
                            <button
                                type="button"
                                onClick={() => setMediaSearchQuery('')}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-text-secondary hover:text-text-primary"
                                aria-label="Clear search"
                            >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            </button>
                        )}
                    </div>
                </div>
                <div className="flex-1 overflow-y-auto p-4 pt-0 min-h-0">
                    {filteredGalleryItems.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-16 text-text-secondary">
                            <div className={`rounded-xl p-4 mb-4 ${channelVariant.iconBgClass} ${channelVariant.accentClass}`}>
                                <ChannelTypeIcon type="media" className="w-12 h-12" />
                            </div>
                            <h3 className="text-lg font-semibold text-text-primary mb-1">
                                {galleryItems.length === 0 ? 'No media yet' : 'No matches'}
                            </h3>
                            <p className="text-sm text-center max-w-sm">
                                {galleryItems.length === 0
                                    ? 'Share images, GIFs, or video links in this channel and they’ll appear here.'
                                    : 'Try a different search or clear the filter.'}
                            </p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                            {filteredGalleryItems.map((item, idx) => {
                                const thumbUrl = item.media.type === 'image' ? item.media.url : item.media.thumbnailUrl ?? item.media.url;
                                const authorName = item.author?.displayName || item.author?.username || 'Unknown';
                                const textOnly = item.message.content.replace(/https?:\/\/[^\s]+/gi, '').trim();
                                const firstLine = textOnly.split('\n')[0]?.trim() ?? '';
                                const rest = textOnly.slice(firstLine.length).replace(/^\n+/, '').trim().slice(0, 80);
                                return (
                                    <div
                                        key={`${item.message.id}-${idx}-${item.media.url}`}
                                        className="group border border-oled-border bg-oled-surface overflow-hidden hover:border-accent/40 transition-colors"
                                    >
                                        <div className="relative w-full aspect-video bg-oled-bg flex items-center justify-center overflow-hidden">
                                            {firstLine && (
                                                <div className="absolute top-0 left-0 right-0 z-10 px-2 py-1.5 bg-black/70 backdrop-blur-sm border-b border-white/10">
                                                    <p className="text-[11px] text-white font-medium truncate">{firstLine}</p>
                                                </div>
                                            )}
                                            <button
                                                type="button"
                                                className="absolute inset-0 w-full h-full flex items-center justify-center overflow-hidden focus:outline-none focus:ring-2 focus:ring-accent focus:ring-inset"
                                                onClick={() => {
                                                    if (item.media.type === 'image') {
                                                        handleOpenImage(item.media.url);
                                                    } else {
                                                        window.open(item.media.url, '_blank', 'noopener,noreferrer');
                                                    }
                                                }}
                                            >
                                                <img
                                                    src={thumbUrl}
                                                    alt=""
                                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                                    loading="lazy"
                                                />
                                                {item.media.type === 'video' && (
                                                    <span className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-black/70 flex items-center justify-center">
                                                        <svg className="w-4 h-4 text-white" fill="currentColor" viewBox="0 0 24 24">
                                                            <path d="M8 5v14l11-7z" />
                                                        </svg>
                                                    </span>
                                                )}
                                            </button>
                                        </div>
                                        <div className="p-2 border-t border-oled-border flex items-center gap-2 min-h-0">
                                            <div className="flex flex-col min-w-0 shrink-0">
                                                <p className="text-xs text-text-primary font-medium truncate" style={item.author && authorNameColors.get(item.author.id) ? { color: authorNameColors.get(item.author.id)! } : undefined}>
                                                    {authorName}
                                                </p>
                                                <p className="text-[11px] text-text-secondary truncate">{formatGalleryDate(item.createdAt)}</p>
                                            </div>
                                            {rest && <p className="text-[11px] text-text-muted truncate text-right flex-1 min-w-0">{rest}</p>}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
                {/* Message Input - same as normal channel view */}
                <div className="pb-[0.2rem] relative flex-shrink-0">
                    {canCompose && typingUsers.length > 0 && (
                        <div className="flex items-center gap-2 px-3 py-1 text-sm text-text-secondary animate-pulse">
                            <div className="flex gap-0.5">
                                <span className="w-1.5 h-1.5 bg-text-secondary rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                                <span className="w-1.5 h-1.5 bg-text-secondary rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                                <span className="w-1.5 h-1.5 bg-text-secondary rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                            </div>
                            <span>
                                {typingUsers.length === 1 ? `${typingUsers[0]?.displayName || typingUsers[0]?.username} is typing...` : typingUsers.length === 2 ? `${typingUsers[0]?.displayName || typingUsers[0]?.username} and ${typingUsers[1]?.displayName || typingUsers[1]?.username} are typing...` : `${typingUsers.length} people are typing...`}
                            </span>
                        </div>
                    )}
                    {!canCompose && (
                        <div className="px-3 py-2 text-sm text-warning bg-warning/10 border border-warning/20 rounded mb-2">
                            You do not have permission to send messages in this channel.
                        </div>
                    )}
                    <form onSubmit={handleFormSubmit} className="relative">
                        {replyingTo && (
                            <div className="absolute left-0 right-0 bottom-full mb-0 z-10">
                                <div className="flex items-center justify-between gap-1.5 px-2 py-2 border border-oled-border bg-oled-surface/95 backdrop-blur-md text-sm text-text-secondary shadow-md">
                                    <div className="flex min-w-0 items-center gap-2">
                                        <span className="text-accent">↩</span>
                                        <span className="shrink-0">Replying to <strong className="text-text-primary" style={authorNameColors.get(replyingTo.authorId) ? { color: authorNameColors.get(replyingTo.authorId)! } : undefined}>{usersById.get(replyingTo.authorId)?.displayName || 'User'}</strong></span>
                                        <button type="button" onClick={() => jumpToMessage(replyingTo.id)} className="truncate max-w-[28rem] text-left text-xs opacity-70 hover:opacity-100 hover:underline" title="Jump to referenced message">{replyingTo.content || 'Jump to referenced message'}</button>
                                    </div>
                                    <button onClick={() => setReplyingTo(null)} className="hover:text-text-primary p-0.5 rounded-full hover:bg-oled-bg">
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                                    </button>
                                </div>
                            </div>
                        )}
                        <div className="h-px bg-oled-border mb-1" />
                        {channel.channelType === 'media' && (
                            <div className="mb-1">
                                <input
                                    type="text"
                                    value={mediaTitle}
                                    onChange={(e) => setMediaTitle(e.target.value)}
                                    placeholder="Title (optional)"
                                    className="w-full bg-oled-surface border border-oled-border px-3 py-2 text-sm focus:outline-none focus:border-accent placeholder:text-text-muted"
                                    maxLength={200}
                                />
                            </div>
                        )}
                        <div className="relative flex items-center bg-oled-surface rounded-lg px-3 py-2">
                            <input
                                type="text"
                                value={messageInput}
                                onChange={(e) => { if (!canCompose) return; setMessageInput(e.target.value); if (e.target.value.length > 0) sendTypingIndicator(); }}
                                placeholder={composerPlaceholder}
                                className="flex-1 bg-transparent border-none py-3 px-1 focus:outline-none"
                                maxLength={CHARACTER_LIMIT + 100}
                                disabled={!canCompose}
                            />
                            <div className="flex items-center gap-1">
                                <div className="relative">
                                    <button type="button" ref={emojiButtonRef} onClick={() => { setShowEmojiPicker(!showEmojiPicker); setShowGifPicker(false); }} disabled={!canCompose} className="p-1.5 text-text-secondary hover:text-text-primary hover:bg-oled-bg rounded transition-colors" title="Emoji">
                                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                                    </button>
                                    {showEmojiPicker && (
                                        <div ref={emojiPickerRef} className="absolute bottom-full right-[-100px] mb-5 z-50">
                                            <EmojiPicker theme={Theme.DARK} onEmojiClick={onEmojiClick} searchDisabled={false} skinTonesDisabled width={400} height={500} />
                                        </div>
                                    )}
                                </div>
                                <div className="relative">
                                    <button type="button" ref={gifButtonRef} onClick={() => { setShowGifPicker(!showGifPicker); setShowEmojiPicker(false); }} disabled={!canCompose} className="p-1.5 text-text-secondary hover:text-text-primary rounded hover:bg-oled-bg transition-colors font-bold text-xs border border-transparent hover:border-oled-border" title="GIF">GIF</button>
                                    {showGifPicker && (
                                        <div ref={gifPickerRef} className="absolute bottom-full right-0 mb-3 z-50">
                                            <GifPicker onSelect={(url) => handleSendMessage(url)} onClose={() => setShowGifPicker(false)} />
                                        </div>
                                    )}
                                </div>
                                <button type="submit" disabled={!canCompose || (!messageInput.trim() && !mediaTitle.trim()) || (mediaTitle.trim() ? mediaTitle.length + (messageInput.trim() ? 2 + messageInput.length : 0) : messageInput.length) > CHARACTER_LIMIT} className="p-1.5 text-accent hover:text-accent-hover disabled:text-text-secondary disabled:cursor-not-allowed">
                                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>
                                </button>
                                {messageInput.length > 0 && (
                                    <span className={`text-xs tabular-nums pl-1 ${messageInput.length > CHARACTER_LIMIT ? 'text-danger font-semibold' : messageInput.length > CHARACTER_LIMIT - 100 ? 'text-warning' : 'text-text-secondary'}`}>
                                        {messageInput.length}/{CHARACTER_LIMIT}
                                    </span>
                                )}
                            </div>
                        </div>
                    </form>
                </div>
                <ImageViewerModal imageUrl={viewerImageUrl} onClose={() => setViewerImageUrl(null)} />
                {ContextMenuComponent}
            </div>
        );
    }

    // Forum channel: searchable topic cards (similar to media)
    if (channel.channelType === 'forum') {
        const formatForumDate = (ts: any) => {
            const ms = Number(ts.microsSinceUnixEpoch / 1000n);
            const d = new Date(ms);
            const now = new Date();
            if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            return d.toLocaleDateString();
        };
        const forumReplies = (topicId: bigint) => channelMessages.filter(m => m.replyToMessageId === topicId);
        const urlRegex = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;
        const forumRenderContent = (content: string) => {
            const urls = extractUrls(content);
            const embedUrls = urls.filter((url: string) => !isImageOrGifUrl(url));
            const parts = content.split(new RegExp(`(${urlRegex.source})`, 'gi')).filter(Boolean);
            const renderedImages = new Set<string>();
            return (
                <>
                    <div className="text-text-primary whitespace-pre-wrap leading-relaxed">
                        {parts.map((part, i) => {
                            if (part.match(urlRegex)) {
                                if (isImageOrGifUrl(part)) {
                                    if (renderedImages.has(part)) {
                                        return <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline break-all">{part}</a>;
                                    }
                                    renderedImages.add(part);
                                    return (
                                        <span key={i} className="block w-fit mt-1">
                                            <img
                                                src={part}
                                                alt="Forum image"
                                                className="max-w-sm max-h-80 object-contain border border-oled-border rounded cursor-zoom-in"
                                                loading="lazy"
                                                onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleOpenImage(part); }}
                                            />
                                        </span>
                                    );
                                }
                                return <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline break-all">{part}</a>;
                            }
                            return <ChatMarkdown key={i} content={part} />;
                        })}
                    </div>
                    {embedUrls.length > 0 && (
                        <div className="mt-2 max-w-full overflow-hidden">
                            <LinkEmbed key={embedUrls[0]} url={embedUrls[0]} />
                        </div>
                    )}
                </>
            );
        };
        return (
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                <div className="flex-shrink-0 p-4 pb-2">
                    <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none">
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                            </svg>
                        </span>
                        <input
                            type="text"
                            value={forumSearchQuery}
                            onChange={(e) => setForumSearchQuery(e.target.value)}
                            placeholder="Search topics by content or author..."
                            className="w-full bg-oled-bg border border-oled-border rounded-lg pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:border-accent placeholder:text-text-muted"
                        />
                        {forumSearchQuery && (
                            <button type="button" onClick={() => setForumSearchQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-secondary hover:text-text-primary" aria-label="Clear search">
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                            </button>
                        )}
                    </div>
                </div>
                <div className="flex-1 overflow-y-auto p-4 pt-0 min-h-0">
                    {filteredForumTopics.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-16 text-text-secondary">
                            <div className={`rounded-xl p-4 mb-4 ${channelVariant.iconBgClass} ${channelVariant.accentClass}`}>
                                <ChannelTypeIcon type="forum" className="w-12 h-12" />
                            </div>
                            <h3 className="text-lg font-semibold text-text-primary mb-1">{forumTopics.length === 0 ? 'No topics yet' : 'No matches'}</h3>
                            <p className="text-sm text-center max-w-sm">
                                {forumTopics.length === 0 ? 'Start a topic using the composer below.' : 'Try a different search or clear the filter.'}
                            </p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            {filteredForumTopics.map((msg) => {
                                const author = usersById.get(msg.authorId);
                                const authorName = author?.displayName || author?.username || 'Unknown';
                                const textOnly = msg.content.replace(/https?:\/\/[^\s]+/gi, '').trim();
                                const firstLine = textOnly.split('\n')[0]?.trim() ?? '';
                                const rest = textOnly.slice(firstLine.length).replace(/^\n+/, '').trim().slice(0, 120);
                                const replyCount = forumReplyCountByTopic.get(msg.id.toString()) ?? 0;
                                return (
                                    <div key={msg.id.toString()} className="border border-oled-border bg-oled-surface overflow-hidden hover:border-accent/40 transition-colors cursor-pointer" onClick={() => setExpandedForumMessageId(msg.id)}>
                                        {firstLine && (
                                            <div className="px-2 py-1.5 bg-black/40 border-b border-white/10">
                                                <p className="text-[11px] text-white font-medium truncate">{firstLine}</p>
                                            </div>
                                        )}
                                        <div className="p-2 min-h-[4rem]">
                                            {rest ? <div className="text-xs text-text-secondary line-clamp-2"><ChatMarkdown content={rest} /></div> : <p className="text-xs text-text-muted italic">No description</p>}
                                        </div>
                                        <div className="p-2 border-t border-oled-border flex items-center gap-2 min-h-0">
                                            <div className="flex flex-col min-w-0 shrink-0">
                                                <p className="text-xs text-text-primary font-medium truncate" style={author && authorNameColors.get(author.id) ? { color: authorNameColors.get(author.id)! } : undefined}>{authorName}</p>
                                                <p className="text-[11px] text-text-secondary truncate">{formatForumDate(msg.createdAt)}</p>
                                            </div>
                                            <p className="text-[11px] text-text-muted truncate text-right flex-1 min-w-0">
                                                {replyCount === 0 ? 'No replies' : `${replyCount} reply${replyCount !== 1 ? 's' : ''}`}
                                            </p>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {/* Forum topic modal */}
                    {expandedForumMessageId !== null && (() => {
                        const topicMsg = messagesById.get(expandedForumMessageId);
                        if (!topicMsg) return null;
                        const topicAuthor = usersById.get(topicMsg.authorId);
                        const topicAuthorName = topicAuthor?.displayName || topicAuthor?.username || 'Unknown';
                        const topicTextOnly = topicMsg.content.replace(/https?:\/\/[^\s]+/gi, '').trim();
                        const topicTitle = topicTextOnly.split('\n')[0]?.trim() ?? 'Topic';
                        const replies = forumReplies(expandedForumMessageId);
                        const handleModalReplySubmit = (e: React.FormEvent) => {
                            e.preventDefault();
                            const content = forumModalReplyInput.trim();
                            if (!content || content.length > CHARACTER_LIMIT) return;
                            handleSendMessage(content, expandedForumMessageId);
                            setForumModalReplyInput('');
                        };
                        return (
                            <div
                                className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
                                onClick={() => { setExpandedForumMessageId(null); setEditingMessageId(null); setEditingDraft(''); }}
                            >
                                <div
                                    className="bg-oled-surface border border-oled-border rounded-lg shadow-xl flex flex-col w-full max-w-2xl max-h-[85vh] overflow-hidden"
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <div className="flex-shrink-0 flex items-center justify-between gap-3 px-4 py-3 border-b border-oled-border">
                                        <h2 className="text-lg font-semibold text-text-primary truncate">{topicTitle}</h2>
                                        <button type="button" onClick={() => { setExpandedForumMessageId(null); setEditingMessageId(null); setEditingDraft(''); }} className="p-2 text-text-secondary hover:text-text-primary hover:bg-oled-bg rounded-full transition-colors" aria-label="Close">
                                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                                        </button>
                                    </div>
                                    <div className="flex-1 overflow-y-auto min-h-0 p-4 space-y-4">
                                        <div>
                                            <div className="flex items-center gap-2 mb-2 flex-wrap">
                                                <span className="font-medium text-sm text-text-primary" style={topicAuthor && authorNameColors.get(topicAuthor.id) ? { color: authorNameColors.get(topicAuthor.id)! } : undefined}>{topicAuthorName}</span>
                                                <span className="text-xs text-text-secondary">{formatForumDate(topicMsg.createdAt)}</span>
                                                {myUser && topicAuthor && myUser.id === topicAuthor.id && (
                                                    editingMessageId === topicMsg.id ? (
                                                        <span className="flex items-center gap-1 ml-auto">
                                                            <button type="button" onClick={() => handleInlineEditSave(topicMsg.id)} className="text-xs text-accent hover:underline">Save</button>
                                                            <span className="text-text-muted">·</span>
                                                            <button type="button" onClick={handleInlineEditCancel} className="text-xs text-text-secondary hover:underline">Cancel</button>
                                                        </span>
                                                    ) : (
                                                        <button type="button" onClick={() => handleEdit(topicMsg)} className="text-xs text-accent hover:underline ml-auto">Edit</button>
                                                    )
                                                )}
                                            </div>
                                            {editingMessageId === topicMsg.id ? (
                                                <textarea
                                                    value={editingDraft}
                                                    onChange={(e) => setEditingDraft(e.target.value)}
                                                    className="w-full bg-oled-bg border border-oled-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-accent min-h-[80px] resize-y"
                                                    maxLength={CHARACTER_LIMIT}
                                                    autoFocus
                                                />
                                            ) : (
                                                <div className="text-sm text-text-primary">{forumRenderContent(topicMsg.content)}</div>
                                            )}
                                        </div>
                                        {replies.length > 0 && (
                                            <div className="border-t border-oled-border pt-4">
                                                <h3 className="text-sm font-medium text-text-secondary mb-3">{replies.length} {replies.length === 1 ? 'Reply' : 'Replies'}</h3>
                                                <div className="space-y-3">
                                                    {replies.map(r => {
                                                        const replyAuthor = usersById.get(r.authorId);
                                                        const isReplyAuthor = myUser && replyAuthor && myUser.id === replyAuthor.id;
                                                        const isEditingReply = editingMessageId === r.id;
                                                        return (
                                                            <div key={r.id.toString()} className="pl-3 border-l-2 border-oled-border">
                                                                <div className="flex items-center gap-2 flex-wrap mb-0.5">
                                                                    <p className="text-xs font-medium text-text-primary" style={replyAuthor && authorNameColors.get(replyAuthor.id) ? { color: authorNameColors.get(replyAuthor.id)! } : undefined}>
                                                                        {replyAuthor?.displayName || replyAuthor?.username || 'Unknown'} · {formatForumDate(r.createdAt)}
                                                                    </p>
                                                                    {isReplyAuthor && (
                                                                        isEditingReply ? (
                                                                            <span className="flex items-center gap-1">
                                                                                <button type="button" onClick={() => handleInlineEditSave(r.id)} className="text-xs text-accent hover:underline">Save</button>
                                                                                <span className="text-text-muted">·</span>
                                                                                <button type="button" onClick={handleInlineEditCancel} className="text-xs text-text-secondary hover:underline">Cancel</button>
                                                                            </span>
                                                                        ) : (
                                                                            <button type="button" onClick={() => handleEdit(r)} className="text-xs text-accent hover:underline">Edit</button>
                                                                        )
                                                                    )}
                                                                </div>
                                                                {isEditingReply ? (
                                                                    <textarea
                                                                        value={editingDraft}
                                                                        onChange={(e) => setEditingDraft(e.target.value)}
                                                                        className="w-full bg-oled-bg border border-oled-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-accent min-h-[60px] resize-y mt-1"
                                                                        maxLength={CHARACTER_LIMIT}
                                                                        autoFocus
                                                                    />
                                                                ) : (
                                                                    <div className="text-sm text-text-secondary">{forumRenderContent(r.content)}</div>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                    {canCompose && (
                                        <form onSubmit={handleModalReplySubmit} className="flex-shrink-0 p-4 border-t border-oled-border">
                                            <div className="flex gap-2">
                                                <input
                                                    type="text"
                                                    value={forumModalReplyInput}
                                                    onChange={(e) => setForumModalReplyInput(e.target.value)}
                                                    placeholder="Reply to this topic..."
                                                    className="flex-1 bg-oled-bg border border-oled-border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-accent placeholder:text-text-muted"
                                                    maxLength={CHARACTER_LIMIT}
                                                />
                                                <button
                                                    type="submit"
                                                    disabled={!forumModalReplyInput.trim() || forumModalReplyInput.length > CHARACTER_LIMIT}
                                                    className="px-4 py-2.5 bg-accent text-white rounded-lg text-sm font-medium hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
                                                >
                                                    Send
                                                </button>
                                            </div>
                                            {forumModalReplyInput.length > CHARACTER_LIMIT * 0.9 && (
                                                <p className="text-xs text-text-muted mt-1">{forumModalReplyInput.length} / {CHARACTER_LIMIT}</p>
                                            )}
                                        </form>
                                    )}
                                </div>
                            </div>
                        );
                    })()}
                </div>
                {/* Message Input - same as normal channel view */}
                <div className="pb-[0.2rem] relative flex-shrink-0">
                    {canCompose && typingUsers.length > 0 && (
                        <div className="flex items-center gap-2 px-3 py-1 text-sm text-text-secondary animate-pulse">
                            <div className="flex gap-0.5">
                                <span className="w-1.5 h-1.5 bg-text-secondary rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                                <span className="w-1.5 h-1.5 bg-text-secondary rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                                <span className="w-1.5 h-1.5 bg-text-secondary rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                            </div>
                            <span>{typingUsers.length === 1 ? `${typingUsers[0]?.displayName || typingUsers[0]?.username} is typing...` : typingUsers.length === 2 ? `${typingUsers[0]?.displayName || typingUsers[0]?.username} and ${typingUsers[1]?.displayName || typingUsers[1]?.username} are typing...` : `${typingUsers.length} people are typing...`}</span>
                        </div>
                    )}
                    {!canCompose && (
                        <div className="px-3 py-2 text-sm text-warning bg-warning/10 border border-warning/20 rounded mb-2">You do not have permission to send messages in this channel.</div>
                    )}
                    <form onSubmit={handleFormSubmit} className="relative">
                        {replyingTo && (
                            <div className="absolute left-0 right-0 bottom-full mb-0 z-10">
                                <div className="flex items-center justify-between gap-1.5 px-2 py-2 border border-oled-border bg-oled-surface/95 backdrop-blur-md text-sm text-text-secondary shadow-md">
                                    <div className="flex min-w-0 items-center gap-2">
                                        <span className="text-accent">↩</span>
                                        <span className="shrink-0">Replying to <strong className="text-text-primary" style={authorNameColors.get(replyingTo.authorId) ? { color: authorNameColors.get(replyingTo.authorId)! } : undefined}>{usersById.get(replyingTo.authorId)?.displayName || 'User'}</strong></span>
                                        <button type="button" onClick={() => jumpToMessage(replyingTo.id)} className="truncate max-w-[28rem] text-left text-xs opacity-70 hover:opacity-100 hover:underline" title="Jump to referenced message">{replyingTo.content || 'Jump to referenced message'}</button>
                                    </div>
                                    <button onClick={() => setReplyingTo(null)} className="hover:text-text-primary p-0.5 rounded-full hover:bg-oled-bg">
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                                    </button>
                                </div>
                            </div>
                        )}
                        <div className="h-px bg-oled-border mb-1" />
                        <div className="mb-1">
                            <input type="text" value={mediaTitle} onChange={(e) => setMediaTitle(e.target.value)} placeholder="Topic title (optional)" className="w-full bg-oled-surface border border-oled-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-accent placeholder:text-text-muted" maxLength={200} />
                        </div>
                        <div className="relative flex items-center bg-oled-surface rounded-lg px-3 py-2">
                            <input type="text" value={messageInput} onChange={(e) => { if (!canCompose) return; setMessageInput(e.target.value); if (e.target.value.length > 0) sendTypingIndicator(); }} placeholder={composerPlaceholder} className="flex-1 bg-transparent border-none py-3 px-1 focus:outline-none" maxLength={CHARACTER_LIMIT + 100} disabled={!canCompose} />
                            <div className="flex items-center gap-1">
                                <div className="relative">
                                    <button type="button" ref={emojiButtonRef} onClick={() => { setShowEmojiPicker(!showEmojiPicker); setShowGifPicker(false); }} disabled={!canCompose} className="p-1.5 text-text-secondary hover:text-text-primary hover:bg-oled-bg rounded transition-colors" title="Emoji">
                                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                                    </button>
                                    {showEmojiPicker && <div ref={emojiPickerRef} className="absolute bottom-full right-[-100px] mb-5 z-50"><EmojiPicker theme={Theme.DARK} onEmojiClick={onEmojiClick} searchDisabled={false} skinTonesDisabled width={400} height={500} /></div>}
                                </div>
                                <div className="relative">
                                    <button type="button" ref={gifButtonRef} onClick={() => { setShowGifPicker(!showGifPicker); setShowEmojiPicker(false); }} disabled={!canCompose} className="p-1.5 text-text-secondary hover:text-text-primary rounded hover:bg-oled-bg transition-colors font-bold text-xs border border-transparent hover:border-oled-border" title="GIF">GIF</button>
                                    {showGifPicker && <div ref={gifPickerRef} className="absolute bottom-full right-0 mb-3 z-50"><GifPicker onSelect={(url) => handleSendMessage(url)} onClose={() => setShowGifPicker(false)} /></div>}
                                </div>
                                <button type="submit" disabled={!canCompose || (!messageInput.trim() && !mediaTitle.trim()) || (mediaTitle.trim() ? mediaTitle.length + (messageInput.trim() ? 2 + messageInput.length : 0) : messageInput.length) > CHARACTER_LIMIT} className="p-1.5 text-accent hover:text-accent-hover disabled:text-text-secondary disabled:cursor-not-allowed">
                                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>
                                </button>
                                {messageInput.length > 0 && <span className={`text-xs tabular-nums pl-1 ${messageInput.length > CHARACTER_LIMIT ? 'text-danger font-semibold' : messageInput.length > CHARACTER_LIMIT - 100 ? 'text-warning' : 'text-text-secondary'}`}>{messageInput.length}/{CHARACTER_LIMIT}</span>}
                            </div>
                        </div>
                    </form>
                </div>
                {ContextMenuComponent}
            </div>
        );
    }

    // Voice channel view
    if (channel.channelType === 'voice') {
        const amInChannel = usersInVoiceChannel.some(vs => vs.userId === myUser?.id);
        const liveUsersLabel = `${usersInVoiceChannel.length} ${usersInVoiceChannel.length === 1 ? 'person' : 'people'}`;

        const handleJoinVoice = () => {
            joinChannel(channelId);
        };

        return (
            <div className="flex-1 overflow-y-auto p-4 md:p-6">
                <div className="max-w-5xl mx-auto space-y-4">
                    <section className="bg-oled-surface border border-oled-border rounded-lg p-4 md:p-5">
                        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                            <div className="min-w-0">
                                <h2 className="text-xl md:text-2xl font-semibold flex items-center gap-2">
                                    <svg className="w-5 h-5 text-text-secondary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                                    </svg>
                                    <span className="truncate">{channel.name}</span>
                                </h2>
                                {channel.topic && (
                                    <p className="text-text-secondary text-sm mt-1">{channel.topic}</p>
                                )}
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="px-2 py-1 text-xs border border-oled-border bg-oled-bg rounded text-text-secondary">
                                    {liveUsersLabel}
                                </span>
                                {isConnected && (
                                    <span className="px-2 py-1 text-xs border border-success/30 bg-success/10 text-success rounded flex items-center gap-1">
                                        <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
                                        Connected
                                    </span>
                                )}
                            </div>
                        </div>
                    </section>

                    <section className="bg-oled-surface border border-oled-border rounded-lg p-4">
                        <div className="flex items-center justify-between mb-3">
                            <h3 className="font-semibold">Participants</h3>
                            <span className="text-xs text-text-secondary">{liveUsersLabel} in this room</span>
                        </div>

                        {usersInVoiceChannel.length > 0 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                {usersInVoiceChannel.map(vs => (
                                    <VoiceUserItem
                                        key={vs.userId.toString()}
                                        voiceState={vs}
                                        stream={
                                            vs.userId === myUser?.id
                                                ? localStream
                                                : peers.find(p => p.peerId === vs.userId)?.stream
                                        }
                                    />
                                ))}
                            </div>
                        ) : (
                            <div className="border border-oled-border bg-oled-bg rounded-lg p-6 text-center text-text-secondary text-sm">
                                No one is in this channel yet.
                            </div>
                        )}
                    </section>

                    <section className="bg-oled-surface border border-oled-border rounded-lg p-4">
                        {amInChannel ? (
                            <div className="space-y-3">
                                <p className="text-xs text-text-secondary">
                                    Manage your microphone, camera, screen share, and voice settings.
                                </p>
                                <VoiceControlBar />
                            </div>
                        ) : (
                            <div className="max-w-lg space-y-3">
                                {!canConnectVoice && (
                                    <div className="text-sm text-warning bg-warning/10 border border-warning/20 rounded px-3 py-2">
                                        You do not have permission to connect to this voice channel.
                                    </div>
                                )}
                                <button
                                    onClick={handleJoinVoice}
                                    disabled={!canConnectVoice}
                                    className="w-full h-11 bg-accent text-white rounded-lg hover:bg-accent-hover transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    Join Voice Channel
                                </button>
                                <p className="text-xs text-text-secondary">
                                    Once connected, you can enable camera, screen share, and push-to-talk from the controls below.
                                </p>
                            </div>
                        )}
                    </section>
                </div>
            </div>
        );
    }

    // Text channel view
    return (
        <div className="flex-1 flex flex-col relative min-h-0 overflow-hidden">

            {/* Pinned Messages Panel */}
            {showPinned && (
                <div className="absolute top-0 right-0 w-80 max-h-96 bg-oled-surface border border-oled-border rounded-bl-lg shadow-xl z-20 overflow-hidden flex flex-col">
                    <div className="p-3 border-b border-oled-border">
                        <h3 className="font-semibold">Pinned Messages</h3>
                        <p className="text-xs text-text-secondary">{channelPins.length} pinned message{channelPins.length !== 1 ? 's' : ''}</p>
                    </div>
                    <div className="flex-1 overflow-y-auto">
                        {channelPins.length === 0 ? (
                            <div className="p-6 text-center text-text-secondary">
                                <svg className="w-12 h-12 mx-auto mb-3 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
                                </svg>
                                <p className="text-sm">No pinned messages yet</p>
                                <p className="text-xs mt-1">Right-click a message to pin it!</p>
                            </div>
                        ) : (
                            <div className="divide-y divide-oled-border">
                                {channelPins.map(pin => (
                                    <div key={pin.id.toString()} className="p-3 hover:bg-oled-bg/50 transition-colors">
                                        <div className="flex items-center gap-2 mb-1">
                                            <div className="w-5 h-5 rounded-full bg-accent/20 flex items-center justify-center text-[10px]">
                                                {pin.author?.displayName?.charAt(0) || pin.author?.username?.charAt(0) || '?'}
                                            </div>
                                            <span className="font-medium text-sm" style={pin.author && authorNameColors.get(pin.author.id) ? { color: authorNameColors.get(pin.author.id)! } : undefined}>{pin.author?.displayName || pin.author?.username}</span>
                                        </div>
                                        <div className="text-sm text-text-secondary line-clamp-3">{pin.message?.content != null ? <ChatMarkdown content={pin.message.content} /> : null}</div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Messages Area */}
            <div className="flex-1 overflow-hidden p-4 py-0 min-h-0">
                {channelMessages.length === 0 ? (
                    <div className="flex flex-col items-center justify-center flex-1 text-text-secondary">
                        <div className={`rounded-xl p-3 mb-4 ${channelVariant.iconBgClass} ${channelVariant.accentClass}`}>
                            <ChannelTypeIcon type={channelType} className="w-8 h-8" />
                        </div>
                        <h3 className="text-xl font-bold text-text-primary mb-2">
                            Welcome to #{channel.name}!
                        </h3>
                        <p className="text-sm">{channelVariant.startLine}</p>
                    </div>
                ) : (
                    <Virtuoso
                        ref={messagesVirtuosoRef}
                        className="h-full scrollbar-thin overscroll-y-contain"
                        data={channelMessages}
                        followOutput={() => (isAtBottom ? 'auto' : false)}
                        atBottomStateChange={setIsAtBottom}
                        initialTopMostItemIndex={Math.max(0, channelMessages.length - 1)}
                        computeItemKey={(_: number, message: any) => message.id.toString()}
                        itemContent={(index: number, message: any) => {
                            const author = usersById.get(message.authorId);
                            const prevMessage = index > 0 ? channelMessages[index - 1] : null;
                            const isCompact = prevMessage &&
                                prevMessage.authorId === message.authorId &&
                                !message.replyToMessageId &&
                                !prevMessage.replyToMessageId &&
                                Number(message.createdAt.microsSinceUnixEpoch - prevMessage.createdAt.microsSinceUnixEpoch) < 5n * 60n * 1000000n;

                            const parentMessage = message.replyToMessageId ? messagesById.get(message.replyToMessageId) || null : null;
                            const parentAuthor = parentMessage ? usersById.get(parentMessage.authorId) || null : null;
                            const reactions = messageReactionsByMessageId.get(message.id) || [];

                            return (
                                <MessageItem
                                    message={message}
                                    author={author}
                                    authorNameColor={author ? authorNameColors.get(author.id) : undefined}
                                    isEditing={editingMessageId === message.id}
                                    editValue={editingMessageId === message.id ? editingDraft : ''}
                                    isCompact={!!isCompact}
                                    reactions={reactions}
                                    parentMessage={parentMessage}
                                    parentAuthor={parentAuthor}
                                    onReply={handleReply}
                                    onEdit={handleEdit}
                                    onSaveEdit={handleInlineEditSave}
                                    onCancelEdit={handleInlineEditCancel}
                                    onEditValueChange={setEditingDraft}
                                    onDelete={handleDelete}
                                    onReact={handleReaction}
                                    onContextMenu={handleMessageContextMenu}
                                    myUser={myUser}
                                    usersByUsernameLower={usersByUsernameLower}
                                    onOpenImage={handleOpenImage}
                                    onJumpToMessage={jumpToMessage}
                                    isHighlighted={highlightedMessageId === message.id}
                                />
                            );
                        }}
                    />
                )}
            </div>

            {/* Message Input */}
            <div className="pb-[0.2rem] relative">
                {/* Typing Indicator */}
                {canCompose && typingUsers.length > 0 && (
                    <div className="flex items-center gap-2 px-3 py-1 text-sm text-text-secondary animate-pulse">
                        <div className="flex gap-0.5">
                            <span className="w-1.5 h-1.5 bg-text-secondary rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                            <span className="w-1.5 h-1.5 bg-text-secondary rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                            <span className="w-1.5 h-1.5 bg-text-secondary rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                        </div>
                        <span>
                            {typingUsers.length === 1
                                ? `${typingUsers[0]?.displayName || typingUsers[0]?.username} is typing...`
                                : typingUsers.length === 2
                                    ? `${typingUsers[0]?.displayName || typingUsers[0]?.username} and ${typingUsers[1]?.displayName || typingUsers[1]?.username} are typing...`
                                    : `${typingUsers.length} people are typing...`
                            }
                        </span>
                    </div>
                )}

                {!canCompose && (
                    <div className="px-3 py-2 text-sm text-warning bg-warning/10 border border-warning/20 rounded mb-2">
                        {isAnnouncementChannel
                            ? 'Announcements are restricted. You need moderation permissions to post here.'
                            : 'You do not have permission to send messages in this channel.'}
                    </div>
                )}

                <form onSubmit={handleFormSubmit} className="relative">
                    {replyingTo && (
                        <div className="absolute left-0 right-0 bottom-full mb-0 z-10">
                            <div className="flex items-center justify-between gap-1.5 px-2 py-2 border border-oled-border bg-oled-surface/95 backdrop-blur-md text-sm text-text-secondary shadow-md">
                                <div className="flex min-w-0 items-center gap-2">
                                    <span className="text-accent">↩</span>
                                    <span className="shrink-0">
                                        Replying to <strong className="text-text-primary" style={authorNameColors.get(replyingTo.authorId) ? { color: authorNameColors.get(replyingTo.authorId)! } : undefined}>{usersById.get(replyingTo.authorId)?.displayName || 'User'}</strong>
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => jumpToMessage(replyingTo.id)}
                                        className="truncate max-w-[28rem] text-left text-xs opacity-70 hover:opacity-100 hover:underline"
                                        title="Jump to referenced message"
                                    >
                                        {replyingTo.content || 'Jump to referenced message'}
                                    </button>
                                </div>
                                <button onClick={() => setReplyingTo(null)} className="hover:text-text-primary p-0.5 rounded-full hover:bg-oled-bg">
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                                </button>
                            </div>
                        </div>
                    )}
                    {/* Horizontal separator line */}
                    <div className="h-px bg-oled-border mb-1" />
                    <div className={`relative flex items-center bg-oled-surface rounded-lg px-3 py-2`}>
                        <input
                            type="text"
                            value={messageInput}
                            onChange={(e) => {
                                if (!canCompose) return;
                                setMessageInput(e.target.value);
                                if (e.target.value.length > 0) {
                                    sendTypingIndicator();
                                }
                            }}
                            placeholder={composerPlaceholder}
                            className="flex-1 bg-transparent border-none py-3 px-1 focus:outline-none"
                            maxLength={CHARACTER_LIMIT + 100} // Allow typing a bit over for UX
                            autoFocus
                            disabled={!canCompose}
                        />

                        <div className="flex items-center gap-1">
                            {/* Emoji Button */}
                            <div className="relative">
                                <button
                                    ref={emojiButtonRef}
                                    type="button"
                                    onClick={() => { setShowEmojiPicker(!showEmojiPicker); setShowGifPicker(false); }}
                                    disabled={!canCompose}
                                    className="p-1.5 text-text-secondary hover:text-text-primary hover:bg-oled-bg rounded transition-colors"
                                    title="Emoji"
                                >
                                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                    </svg>
                                </button>
                                {showEmojiPicker && (
                                    <div ref={emojiPickerRef} className="absolute bottom-full right-[-100px] mb-5 z-50">
                                        <EmojiPicker
                                            theme={Theme.DARK}
                                            onEmojiClick={onEmojiClick}
                                            searchDisabled={false}
                                            skinTonesDisabled
                                            width={400}
                                            height={500}
                                        />
                                    </div>
                                )}
                            </div>

                            {/* GIF Button */}
                            <div className="relative">
                                <button
                                    ref={gifButtonRef}
                                    type="button"
                                    onClick={() => { setShowGifPicker(!showGifPicker); setShowEmojiPicker(false); }}
                                    disabled={!canCompose}
                                    className="p-1.5 text-text-secondary hover:text-text-primary rounded hover:bg-oled-bg transition-colors font-bold text-xs border border-transparent hover:border-oled-border"
                                    title="GIF"
                                >
                                    GIF
                                </button>
                                {showGifPicker && (
                                    <div ref={gifPickerRef} className="absolute bottom-full right-0 mb-3 z-50">
                                        <GifPicker
                                            onSelect={(url) => handleSendMessage(url)}
                                            onClose={() => setShowGifPicker(false)}
                                        />
                                    </div>
                                )}
                            </div>

                            {/* Send Button */}
                            <button
                                type="submit"
                                disabled={!canCompose || !messageInput.trim() || messageInput.length > CHARACTER_LIMIT}
                                className="p-1.5 text-accent hover:text-accent-hover disabled:text-text-secondary disabled:cursor-not-allowed"
                            >
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                                </svg>
                            </button>

                            {/* Character Count */}
                            {messageInput.length > 0 && (
                                <span className={`text-xs tabular-nums pl-1 ${messageInput.length > CHARACTER_LIMIT
                                    ? 'text-danger font-semibold'
                                    : messageInput.length > CHARACTER_LIMIT - 100
                                        ? 'text-warning'
                                        : 'text-text-secondary'
                                    }`}>
                                    {messageInput.length}/{CHARACTER_LIMIT}
                                </span>
                            )}
                        </div>
                    </div>
                </form>
            </div>
            <ImageViewerModal imageUrl={viewerImageUrl} onClose={() => setViewerImageUrl(null)} />
            {ContextMenuComponent}
        </div>
    );
}

// ... (existing helper function code)

interface MessageItemProps {
    message: any;
    author: any;
    authorNameColor?: string;
    isEditing: boolean;
    editValue: string;
    isCompact: boolean;
    reactions: any[];
    parentMessage?: any;
    parentAuthor?: any;
    onReply: (msg: any) => void;
    onEdit: (msg: any) => void;
    onSaveEdit: (messageId: bigint) => void;
    onCancelEdit: () => void;
    onEditValueChange: (value: string) => void;
    onDelete: (id: bigint) => void;
    onReact: (id: bigint, emoji: string) => void;
    onContextMenu: (e: React.MouseEvent, message: any, author: any) => void;
    myUser: any;
    usersByUsernameLower: Map<string, any>;
    onOpenImage: (url: string) => void;
    onJumpToMessage: (id: bigint) => void;
    isHighlighted: boolean;
}

const MessageItem = memo(function MessageItem({
    message,
    author,
    authorNameColor,
    isEditing,
    editValue,
    isCompact,
    reactions,
    parentMessage,
    parentAuthor,
    onReply,
    onEdit,
    onSaveEdit,
    onCancelEdit,
    onEditValueChange,
    onDelete,
    onReact,
    onContextMenu,
    myUser,
    usersByUsernameLower,
    onOpenImage,
    onJumpToMessage,
    isHighlighted,
}: MessageItemProps) {
    const { openProfile } = useUI();
    const { isFavorited: isGifFavorited, toggleFavorite: toggleGifFavorite } = useGifFavourites();
    const [showActions, setShowActions] = useState(false);
    const [showReactionPicker, setShowReactionPicker] = useState(false);
    const [revealedUrls, setRevealedUrls] = useState<Set<string>>(new Set());

    const isOwner = author && myUser && author.id === myUser.id;

    // Group reactions
    const reactionGroups = reactions.reduce((acc: any, r: any) => {
        if (!acc[r.emoji]) acc[r.emoji] = { count: 0, me: false };
        acc[r.emoji].count++;
        if (myUser && r.userId === myUser.id) acc[r.emoji].me = true;
        return acc;
    }, {});

    const formatTime = (timestamp: Timestamp) => {
        const date = new Date(Number(timestamp.microsSinceUnixEpoch / 1000n));
        return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    };

    const formatDate = (timestamp: Timestamp) => {
        const date = new Date(Number(timestamp.microsSinceUnixEpoch / 1000n));
        const today = new Date();
        const yesterday = new Date(today);
        yesterday.setDate(yesterday.getDate() - 1);

        if (date.toDateString() === today.toDateString()) {
            return `Today at ${formatTime(timestamp)}`;
        } else if (date.toDateString() === yesterday.toDateString()) {
            return `Yesterday at ${formatTime(timestamp)}`;
        } else {
            return date.toLocaleDateString() + ' ' + formatTime(timestamp);
        }
    };


    // Helper to check if URL is an image (including Giphy/Tenor)
    const isImageOrGifUrl = (url: string): boolean => {
        const imageExtRegex = /\.(gif|jpg|jpeg|png|webp|svg)([\?#].*)?$/i;
        const giphyRegex = /giphy\.com/i;
        const tenorRegex = /tenor\.com/i;
        return imageExtRegex.test(url) || giphyRegex.test(url) || tenorRegex.test(url);
    };

    // Helper to format URL for display (truncated alias)
    const formatUrlDisplay = (url: string): string => {
        try {
            const urlObj = new URL(url);
            const domain = urlObj.hostname.replace(/^www\./, '');

            // Special handling for known platforms
            if (domain.includes('youtube.com') || domain.includes('youtu.be')) return 'YouTube';
            if (domain.includes('twitter.com') || domain.includes('x.com')) return 'X/Twitter';
            if (domain.includes('spotify.com')) return 'Spotify';
            if (domain.includes('twitch.tv')) return 'Twitch';
            if (domain.includes('github.com')) return 'GitHub';
            if (domain.includes('discord.com') || domain.includes('discord.gg')) return 'Discord';
            if (domain.includes('reddit.com')) return 'Reddit';
            if (domain.includes('instagram.com')) return 'Instagram';
            if (domain.includes('tiktok.com')) return 'TikTok';
            if (domain.includes('linkedin.com')) return 'LinkedIn';

            // For other URLs, show domain + truncated path
            const path = urlObj.pathname;
            if (path && path !== '/') {
                const shortPath = path.length > 20 ? path.slice(0, 20) + '...' : path;
                return `${domain}${shortPath}`;
            }
            return domain;
        } catch {
            // If URL parsing fails, just truncate
            return url.length > 40 ? url.slice(0, 40) + '...' : url;
        }
    };

    const renderContent = (content: string) => {
        const imageRegex = /^(http(s?):)([/|.|\w|\s|-])*\.(?:jpg|gif|png|webp|jpeg)$/i;
        const giphyRegex = /giphy\.com\/media/i;
        const tenorRegex = /tenor\.com/i;

        // Check if the entire content is just an image URL
        if (imageRegex.test(content) || (giphyRegex.test(content) && content.startsWith('http')) || (tenorRegex.test(content) && content.startsWith('http'))) {
            const isGif = content.toLowerCase().includes('.gif') || content.includes('giphy.com') || content.includes('tenor.com');
            return (
                <div className="mt-1 relative group/gif w-fit">
                    <img
                        src={content}
                        alt="GIF"
                        className="max-w-sm border border-oled-border shadow-md max-h-80 object-contain cursor-zoom-in"
                        loading="lazy"
                        onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onOpenImage(content);
                        }}
                    />
                    {isGif && (
                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                toggleGifFavorite({ url: content, previewUrl: content, title: 'GIF from chat' });
                            }}
                            className={`absolute top-2 right-2 p-1.5 rounded-full transition-all shadow-lg scale-90 opacity-0 group-hover/gif:opacity-100 group-hover/gif:scale-100 ${isGifFavorited(content) ? 'bg-danger text-white' : 'bg-black/60 text-white/80 hover:bg-black/80 hover:text-white'
                                }`}
                        >
                            <svg className="w-4 h-4" fill={isGifFavorited(content) ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                            </svg>
                        </button>
                    )}
                </div>
            );
        }

        // Extract URLs from content for embed previews
        const urls = extractUrls(content);
        // Filter out image URLs (including Giphy/Tenor) - they're handled inline
        const embedUrls = urls.filter(url => !isImageOrGifUrl(url));

        // Handle mentions and inline URLs
        const urlRegex = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;
        const mentionRegex = new RegExp(MENTION_TOKEN_REGEX.source, 'g');
        const combinedRegex = new RegExp(`(${urlRegex.source}|${mentionRegex.source})`, 'gi');

        const parts = content.split(combinedRegex).filter(Boolean);

        // Track which image URLs we've already rendered to avoid duplicates
        const renderedImageUrls = new Set<string>();
        const renderStyledLink = (url: string, key: number) => {
            const isRevealed = revealedUrls.has(url);
            return (
                <span key={key} className="inline-flex items-center gap-1 flex-wrap align-middle">
                    <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-accent hover:underline inline-flex items-center gap-1"
                        title={url}
                    >
                        {formatUrlDisplay(url)}
                    </a>
                    <button
                        type="button"
                        onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setRevealedUrls((prev) => {
                                const next = new Set(prev);
                                if (next.has(url)) {
                                    next.delete(url);
                                } else {
                                    next.add(url);
                                }
                                return next;
                            });
                        }}
                        className="p-0.5 text-text-secondary hover:text-text-primary rounded transition-all opacity-0 group-hover:opacity-100 focus:opacity-100"
                        title={isRevealed ? 'Hide full URL' : 'Reveal full URL'}
                    >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5s8.268 2.943 9.542 7c-1.274 4.057-5.065 7-9.542 7S3.732 16.057 2.458 12z" />
                        </svg>
                    </button>
                    <button
                        type="button"
                        onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            navigator.clipboard.writeText(url);
                        }}
                        className="p-0.5 text-text-secondary hover:text-text-primary rounded transition-all opacity-0 group-hover:opacity-100 focus:opacity-100"
                        title="Copy full URL"
                    >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                        </svg>
                    </button>
                    {isRevealed && (
                        <span className="text-[11px] text-text-secondary break-all">{url}</span>
                    )}
                </span>
            );
        };

        return (
            <>
                <div className="text-text-primary whitespace-pre-wrap leading-relaxed">
                    {parts.map((part, i) => {
                        // Handle mentions
                        if (part.startsWith('@')) {
                            const username = part.slice(1);
                            const mentionedUser = usersByUsernameLower.get(username.toLowerCase());
                            if (mentionedUser) {
                                return (
                                    <span
                                        key={i}
                                        className="bg-accent/20 text-accent rounded px-1 cursor-pointer hover:underline"
                                        onClick={(e) => openProfile(mentionedUser.id, e, 'chat')}
                                    >
                                        {part}
                                    </span>
                                );
                            }
                            return <ChatMarkdown key={i} content={part} />;
                        }

                        // Handle URLs - render as clickable links
                        if (part.match(urlRegex)) {
                            // For image URLs (including Giphy/Tenor), render inline with image
                            if (isImageOrGifUrl(part)) {
                                // Skip if we've already rendered this image
                                if (renderedImageUrls.has(part)) {
                                    return renderStyledLink(part, i);
                                }
                                renderedImageUrls.add(part);
                                return (
                                    <span key={i} className="block relative group/gif w-fit">
                                        {renderStyledLink(part, i)}
                                        <div className="relative">
                                            <img
                                                src={part}
                                                alt="Shared chat image"
                                                className="max-w-sm border border-oled-border shadow-md max-h-80 object-contain mt-1 cursor-zoom-in"
                                                loading="lazy"
                                                onClick={(e) => {
                                                    e.preventDefault();
                                                    e.stopPropagation();
                                                    onOpenImage(part);
                                                }}
                                            />
                                            {part.toLowerCase().includes('.gif') || part.includes('giphy.com') || part.includes('tenor.com') ? (
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        toggleGifFavorite({ url: part, previewUrl: part, title: 'GIF from chat' });
                                                    }}
                                                    className={`absolute top-2 right-2 p-1.5 rounded-full transition-all shadow-lg scale-90 opacity-0 group-hover/gif:opacity-100 group-hover/gif:scale-100 ${isGifFavorited(part) ? 'bg-danger text-white' : 'bg-black/60 text-white/80 hover:bg-black/80 hover:text-white'
                                                        }`}
                                                >
                                                    <svg className="w-4 h-4" fill={isGifFavorited(part) ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                                                    </svg>
                                                </button>
                                            ) : null}
                                        </div>
                                    </span>
                                );
                            }
                            // Regular URL - just make it clickable, embed will be shown below
                            return renderStyledLink(part, i);
                        }

                        return <ChatMarkdown key={i} content={part} />;
                    })}
                </div>

                {/* Render embeds for non-image URLs - limit to 1 to avoid duplicates */}
                {embedUrls.length > 0 && (
                    <div className="mt-2 max-w-full overflow-hidden">
                        <LinkEmbed key={embedUrls[0]} url={embedUrls[0]} />
                    </div>
                )}
            </>
        );
    };

    return (
        <div
            className={`group relative flex flex-col px-2 ${isCompact ? 'py-0.5' : 'py-1 mt-2'} hover:bg-white/[0.03] transition-colors`}
            style={isHighlighted ? { backgroundColor: 'color-mix(in srgb, var(--accent) 20%, transparent)' } : undefined}
            onMouseEnter={() => setShowActions(true)}
            onMouseLeave={() => { setShowActions(false); setShowReactionPicker(false); }}
            onContextMenu={(e) => onContextMenu(e, message, author)}
        >
            {/* Reply Header */}
            {!isCompact && parentMessage && (
                <div className="flex items-center gap-2 mb-1 pl-12 text-xs text-text-secondary">
                    <div className="w-8 h-3 border-l-2 border-t-2 border-oled-border rounded-tl-lg -ml-9 -mb-2 border-b-0" />
                    <span className="opacity-70">Replying to</span>
                    <span className="font-medium hover:underline cursor-pointer opacity-90" onClick={(e) => parentAuthor && openProfile(parentAuthor.id, e)}>
                        @{parentAuthor?.displayName || parentAuthor?.username || 'Unknown'}
                    </span>
                    <button
                        type="button"
                        onClick={() => onJumpToMessage(parentMessage.id)}
                        className="opacity-50 truncate max-w-xs hover:opacity-90 hover:underline text-left"
                        title="Jump to referenced message"
                    >
                        {parentMessage.content}
                    </button>
                </div>
            )}

            <div className="flex items-start gap-4">
                {/* Avatar / Time */}
                {isCompact ? (
                    <span className="w-10 text-[10px] text-text-secondary opacity-0 group-hover:opacity-100 text-right shrink-0 select-none pt-1">
                        {formatTime(message.createdAt)}
                    </span>
                ) : (
                    <button
                        onClick={(e) => author && openProfile(author.id, e)}
                        className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center text-sm font-medium flex-shrink-0 cursor-pointer hover:opacity-80 transition-opacity mt-0.5 overflow-hidden"
                    >
                        {author?.avatarUrl ? (
                            <img src={author.avatarUrl} alt={`${author?.displayName || author?.username || 'User'} avatar`} className="w-full h-full object-cover" />
                        ) : (
                            author ? (author.displayName || author.username).charAt(0).toUpperCase() : '?'
                        )}
                    </button>
                )}

                <div className="flex-1 min-w-0">
                    {/* Header (Username + Time) */}
                    {!isCompact && (
                        <div className="flex items-baseline gap-2 mb-0.5">
                            <button
                                onClick={(e) => author && openProfile(author.id, e)}
                                className="font-medium text-text-primary hover:underline cursor-pointer"
                                style={authorNameColor ? { color: authorNameColor } : undefined}
                            >
                                {author?.displayName || author?.username || 'Unknown User'}
                            </button>
                            <span className="text-xs text-text-secondary ml-1">
                                {formatDate(message.createdAt)}
                            </span>
                        </div>
                    )}

                    {/* Content */}
                    <div className="relative overflow-hidden">
                        {isEditing ? (
                            <div className="space-y-2">
                                <textarea
                                    value={editValue}
                                    onChange={(e) => onEditValueChange(e.target.value)}
                                    className="w-full min-h-[84px] bg-oled-bg border border-oled-border px-3 py-2 text-sm focus:outline-none focus:border-accent resize-y"
                                    maxLength={CHARACTER_LIMIT + 100}
                                    autoFocus
                                    onKeyDown={(e) => {
                                        if (e.key === 'Escape') {
                                            e.preventDefault();
                                            onCancelEdit();
                                        } else if (e.key === 'Enter' && !e.shiftKey) {
                                            e.preventDefault();
                                            onSaveEdit(message.id);
                                        }
                                    }}
                                />
                                <div className="flex items-center justify-between gap-2">
                                    <span className={`text-xs tabular-nums ${editValue.length > CHARACTER_LIMIT
                                        ? 'text-danger font-semibold'
                                        : editValue.length > CHARACTER_LIMIT - 100
                                            ? 'text-warning'
                                            : 'text-text-secondary'
                                        }`}>
                                        {editValue.length}/{CHARACTER_LIMIT}
                                    </span>
                                    <div className="flex items-center gap-2">
                                        <button
                                            onClick={onCancelEdit}
                                            className="px-2.5 py-1 text-xs border border-oled-border rounded-md text-text-secondary hover:text-text-primary hover:bg-oled-bg transition-colors"
                                        >
                                            Cancel
                                        </button>
                                        <button
                                            onClick={() => onSaveEdit(message.id)}
                                            disabled={!editValue.trim() || editValue.length > CHARACTER_LIMIT}
                                            className="px-2.5 py-1 text-xs bg-accent text-white rounded-md hover:bg-accent-hover transition-colors disabled:opacity-50"
                                        >
                                            Save
                                        </button>
                                    </div>
                                </div>
                                <p className="text-[10px] text-text-secondary">Press Enter to save, Shift+Enter for newline, Esc to cancel.</p>
                            </div>
                        ) : (
                            <>
                                {renderContent(message.content)}
                                {message.editedAt && (
                                    <span className="text-[10px] text-text-secondary ml-1 select-none">(edited)</span>
                                )}
                            </>
                        )}
                    </div>

                    {/* Reactions */}
                    {Object.keys(reactionGroups).length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1.5">
                            {Object.entries(reactionGroups).map(([emoji, data]: [string, any]) => (
                                <button
                                    key={emoji}
                                    onClick={() => onReact(message.id, emoji)}
                                    className={`flex items-center gap-1.5 px-1.5 py-0.5 rounded border text-xs transition-colors ${data.me
                                        ? 'bg-accent/20 border-accent/50 text-accent-hover'
                                        : 'bg-oled-bg border-oled-border text-text-secondary hover:border-text-secondary'
                                        }`}
                                >
                                    <span>{emoji}</span>
                                    <span className="font-semibold">{data.count}</span>
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Hover Actions Menu */}
            {showActions && !isEditing && (
                <div className="absolute right-4 -top-2 bg-oled-surface border border-oled-border rounded shadow-lg flex items-center p-0.5 z-10 transition-opacity animate-in fade-in zoom-in-95 duration-100">
                    <div className="flex items-center border-r border-oled-border mr-1 pr-1 gap-0.5">
                        {['👍', '❤️', '😂'].map(emoji => (
                            <button
                                key={emoji}
                                onClick={() => onReact(message.id, emoji)}
                                className="p-1.5 text-lg leading-none hover:bg-oled-bg rounded transition-colors hover:scale-110"
                                title={`React with ${emoji}`}
                            >
                                {emoji}
                            </button>
                        ))}
                    </div>

                    <div className="relative">
                        <button
                            ref={(el) => {
                                if (el && showReactionPicker) {
                                    const rect = el.getBoundingClientRect();
                                    const pickerHeight = 360; // Approximate height of picker
                                    const spaceBelow = window.innerHeight - rect.bottom;
                                    const showAbove = spaceBelow < pickerHeight;

                                    // Use a data attribute or class to style the picker container dynamically if needed,
                                    // or just render the picker with inline styles for position.
                                    // For simplicity in this render loop, we'll set a ref or style the picker div directly.
                                    const pickerContainer = document.getElementById(`picker-${message.id}`);
                                    if (pickerContainer) {
                                        if (showAbove) {
                                            pickerContainer.style.bottom = '100%';
                                            pickerContainer.style.top = 'auto';
                                            pickerContainer.style.marginTop = '0';
                                            pickerContainer.style.marginBottom = '0.5rem';
                                        } else {
                                            pickerContainer.style.top = '100%';
                                            pickerContainer.style.bottom = 'auto';
                                            pickerContainer.style.marginTop = '0.5rem';
                                            pickerContainer.style.marginBottom = '0';
                                        }
                                    }
                                }
                            }}
                            onClick={() => setShowReactionPicker(!showReactionPicker)}
                            className="p-1.5 text-text-secondary hover:text-text-primary hover:bg-oled-bg rounded transition-colors"
                            title="Add Reaction"
                        >
                            <span className="text-lg leading-none">☺</span>
                        </button>
                        {showReactionPicker && (
                            <div
                                id={`picker-${message.id}`}
                                className="absolute right-0 z-50 mt-2" // Default to bottom implementation, overridden by ref callback
                            >
                                <EmojiPicker
                                    theme={Theme.DARK}
                                    onEmojiClick={(data) => { onReact(message.id, data.emoji); setShowReactionPicker(false); setShowActions(false); }}
                                    searchDisabled
                                    skinTonesDisabled
                                    width={280}
                                    height={350}
                                    previewConfig={{ showPreview: false }}
                                />
                                <div className="fixed inset-0 -z-10" onClick={() => setShowReactionPicker(false)} />
                            </div>
                        )}
                    </div>

                    <button
                        onClick={() => onReply(message)}
                        className="p-1.5 text-text-secondary hover:text-text-primary hover:bg-oled-bg rounded transition-colors"
                        title="Reply"
                    >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" /></svg>
                    </button>

                    {isOwner && (
                        <>
                            <button
                                onClick={() => onEdit(message)}
                                className="p-1.5 text-text-secondary hover:text-text-primary hover:bg-oled-bg rounded transition-colors"
                                title="Edit"
                            >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                            </button>
                            <button
                                onClick={() => onDelete(message.id)}
                                className="p-1.5 text-text-secondary hover:text-danger hover:bg-oled-bg rounded transition-colors"
                                title="Delete"
                            >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                            </button>
                        </>
                    )}
                </div>
            )}
        </div>
    );
});
