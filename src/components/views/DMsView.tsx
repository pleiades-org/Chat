import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTable } from 'spacetimedb/react';
import { tables } from '../../module_bindings';
import EmojiPicker, { EmojiClickData, Theme } from 'emoji-picker-react';
import { Virtuoso, type VirtuosoHandle } from 'react-virtuoso';
import GifPicker from '../GifPicker';
import LinkEmbed, { extractUrls, isImageUrl as isEmbedImageUrl } from '../LinkEmbed';
import { useGifFavourites } from '../../hooks/useGifFavourites';
import { useContextMenu } from '../ContextMenu';
import { useUI } from '../../contexts/UIContext';
import { useTheme } from '../../contexts/ThemeContext';
import { MENTION_TOKEN_REGEX } from '../../utils/mentions';
import ImageViewerModal from '../ImageViewerModal';
import { useUsersByUsernameMap, useUsersMap } from '../../hooks/useLookupMaps';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useReducers } from '../../hooks/useDb';
import ChatMarkdown from '../ChatMarkdown';

const CHARACTER_LIMIT = 2000;

interface DMsViewProps {
  conversationId: bigint;
}

export default function DMsView({ conversationId }: DMsViewProps) {
  const [messages] = useTable(tables.directMessage);
  const [conversations] = useTable(tables.directConversation);
  const [users] = useTable(tables.user);
  const [dmReactions] = useTable(tables.directMessageReaction);

  const [input, setInput] = useState('');
  const [replyingTo, setReplyingTo] = useState<any | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<bigint | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [viewerImageUrl, setViewerImageUrl] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [highlightedMessageId, setHighlightedMessageId] = useState<bigint | null>(null);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const { theme } = useTheme();
  const emojiTheme = theme === 'light' || theme === 'offwhite' ? Theme.LIGHT : Theme.DARK;

  const inputRef = useRef<HTMLInputElement>(null);
  const messagesVirtuosoRef = useRef<VirtuosoHandle | null>(null);
  const highlightTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { ContextMenuComponent, openContextMenu } = useContextMenu();
  const reducers = useReducers();

  const usersById = useUsersMap(users);
  const usersByUsernameLower = useUsersByUsernameMap(users);
  const conversationsById = useMemo(() => new Map([...conversations].map(c => [c.id, c])), [conversations]);
  const messagesById = useMemo(() => new Map([...messages].map(m => [m.id, m])), [messages]);
  const dmReactionsByMessageId = useMemo(() => {
    const out = new Map<bigint, any[]>();
    for (const reaction of [...dmReactions]) {
      const existing = out.get(reaction.messageId);
      if (existing) {
        existing.push(reaction);
      } else {
        out.set(reaction.messageId, [reaction]);
      }
    }
    return out;
  }, [dmReactions]);

  const conversation = conversationsById.get(conversationId);
  const myUser = useCurrentUser(users);
  if (!conversation) return null;
  if (!myUser) return null;

  const otherUserId = conversation.user1Id === myUser.id ? conversation.user2Id : conversation.user1Id;
  const otherUser = usersById.get(otherUserId);
  if (!otherUser) return null;

  const conversationMessages = useMemo(
    () => [...messages]
      .filter(m => m.conversationId === conversationId)
      .sort((a, b) => {
        const aTime = Number(a.sentAt.microsSinceUnixEpoch);
        const bTime = Number(b.sentAt.microsSinceUnixEpoch);
        return aTime - bTime;
      }),
    [conversationId, messages]
  );



  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    if (!reducers) return;

    reducers.sendDirectMessage({
      toUserId: otherUserId,
      content: input.trim(),
      replyToMessageId: replyingTo ? replyingTo.id : undefined,
    });
    setInput('');
  };

  const handleGifSelect = (gifUrl: string) => {
    if (!reducers) return;

    reducers.sendDirectMessage({
      toUserId: otherUserId,
      content: gifUrl,
      replyToMessageId: replyingTo ? replyingTo.id : undefined,
    });

    setShowGifPicker(false);
  };

  const handleEmojiSelect = (emojiData: EmojiClickData) => {
    setInput(prev => prev + emojiData.emoji);
    setShowEmojiPicker(false);
    inputRef.current?.focus();
  };

  const dmReactionKeySet = useMemo(
    () => new Set([...dmReactions].map(r => `${r.messageId}:${r.userId}:${r.emoji}`)),
    [dmReactions]
  );

  const handleReaction = useCallback((messageId: bigint, emoji: string) => {
    if (!reducers) return;

    const existing = dmReactionKeySet.has(`${messageId}:${myUser.id}:${emoji}`);

    if (existing) {
      reducers.removeDmReaction({ messageId, emoji });
    } else {
      reducers.addDmReaction({ messageId, emoji });
    }
  }, [dmReactionKeySet, myUser.id, reducers]);

  const handleDelete = useCallback((messageId: bigint) => {
    if (window.confirm('Are you sure you want to delete this message?')) {
      reducers?.deleteDirectMessage({ messageId });
    }
  }, [reducers]);

  const handleContextMenu = useCallback((e: React.MouseEvent, message: any, author: any) => {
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
          setInput('');
          inputRef.current?.focus();
        }
      },
      {
        label: 'Copy User ID',
        icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>,
        onClick: () => navigator.clipboard.writeText(author?.id.toString() || '')
      },
      { type: 'separator' }
    ];

    if (isOwner) {
      items.push(
        {
          label: 'Edit Message',
          icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>,
          onClick: () => {
            setEditingMessageId(message.id);
            setEditingDraft(message.content);
            setReplyingTo(null);
          }
        },
        {
          label: 'Delete Message',
          variant: 'danger',
          icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>,
          onClick: () => handleDelete(message.id)
        }
      );
    }

    openContextMenu(e, items);
  }, [myUser?.id, openContextMenu]);
  const handleReply = useCallback((msg: any) => {
    setReplyingTo(msg);
    setEditingMessageId(null);
    setEditingDraft('');
    setInput('');
    inputRef.current?.focus();
  }, []);

  const handleEdit = useCallback((msg: any) => {
    setEditingMessageId(msg.id);
    setEditingDraft(msg.content);
    setReplyingTo(null);
  }, []);

  const handleInlineEditSave = useCallback((messageId: bigint) => {
    const content = editingDraft.trim();
    if (!content || content.length > CHARACTER_LIMIT) return;
    if (!reducers) return;
    reducers.editDirectMessage({ messageId, content });
    setEditingMessageId(null);
    setEditingDraft('');
  }, [editingDraft, reducers]);

  const handleInlineEditCancel = useCallback(() => {
    setEditingMessageId(null);
    setEditingDraft('');
  }, []);

  const handleOpenImage = useCallback((url: string) => {
    setViewerImageUrl(url);
  }, []);


  const formatTime = (timestamp: { microsSinceUnixEpoch: bigint }) => {
    const date = new Date(Number(timestamp.microsSinceUnixEpoch / 1000n));
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();

    if (isToday) {
      return `Today at ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    }
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' }) +
      ` at ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  };

  const isImageUrl = (content: string) => {
    return /\.(gif|jpg|jpeg|png|webp)(\?.*)?$/i.test(content) ||
      content.includes('giphy.com') ||
      content.includes('tenor.com');
  };

  // Check if messages should be grouped (same sender, within 5 mins)
  const shouldGroup = (curr: any, prev: any) => {
    if (!prev) return false;
    if (prev.senderId !== curr.senderId) return false;
    if (curr.replyToMessageId || prev.replyToMessageId) return false;
    const diff = Number(curr.sentAt.microsSinceUnixEpoch - prev.sentAt.microsSinceUnixEpoch);
    return diff < 5n * 60n * 1000000n;
  };

  const hasMessages: boolean = conversationMessages.length > 0;

  const jumpToMessage = (messageId: bigint) => {
    const targetIndex = conversationMessages.findIndex((message) => message.id === messageId);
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

  return (
    <div className="flex-1 flex flex-col relative min-h-0 overflow-hidden">
      {/* Messages */}
      <div className="flex-1 overflow-hidden p-4 py-0 min-h-0">
        {!hasMessages ? (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <div className="w-20 h-20 rounded-full bg-accent/20 flex items-center justify-center text-3xl font-bold mb-4 overflow-hidden">
              {otherUser.avatarUrl ? (
                <img src={otherUser.avatarUrl} alt={`${otherUser.displayName || otherUser.username} avatar`} className="w-full h-full object-cover" />
              ) : (
                <span>{(otherUser.displayName || otherUser.username).charAt(0).toUpperCase()}</span>
              )}
            </div>
            <h2 className="text-xl font-bold">{otherUser.displayName || otherUser.username}</h2>
            <p className="text-text-secondary text-sm">@{otherUser.username}</p>
            <p className="text-text-secondary mt-4">
              This is the beginning of your direct message history with <strong>{otherUser.displayName || otherUser.username}</strong>.
            </p>
          </div>
        ) : (
          <Virtuoso
            ref={messagesVirtuosoRef}
            className="h-full scrollbar-thin overscroll-y-contain"
            data={conversationMessages}
            followOutput={() => (isAtBottom ? 'auto' : false)}
            atBottomStateChange={setIsAtBottom}
            initialTopMostItemIndex={Math.max(0, conversationMessages.length - 1)}
            computeItemKey={(_: number, message: any) => message.id.toString()}
            itemContent={(index: number, message: any) => {
              const sender = usersById.get(message.senderId);
              const prevMessage = index > 0 ? conversationMessages[index - 1] : null;
              const isCompact = shouldGroup(message, prevMessage);

              const reactions = dmReactionsByMessageId.get(message.id) || [];
              const parentMessage = message.replyToMessageId
                ? messagesById.get(message.replyToMessageId) || null
                : null;
              const parentAuthor = parentMessage
                ? usersById.get(parentMessage.senderId) || null
                : null;

              return (
                <DMMessageItem
                  message={message}
                  author={sender}
                  isCompact={isCompact}
                  reactions={reactions}
                  parentMessage={parentMessage}
                  parentAuthor={parentAuthor}
                  myUser={myUser}
                  usersByUsernameLower={usersByUsernameLower}
                  formatTime={formatTime}
                  isImageUrl={isImageUrl}
                  onOpenImage={handleOpenImage}
                  onReply={handleReply}
                  onEdit={handleEdit}
                  onSaveEdit={handleInlineEditSave}
                  onCancelEdit={handleInlineEditCancel}
                  onEditValueChange={setEditingDraft}
                  onDelete={handleDelete}
                  onReact={handleReaction}
                  onContextMenu={handleContextMenu}
                  onJumpToMessage={jumpToMessage}
                  isHighlighted={highlightedMessageId === message.id}
                  isEditing={editingMessageId === message.id}
                  editValue={editingMessageId === message.id ? editingDraft : ''}
                />
              );
            }}
          />
        )}
      </div>

      {/* Input */}
      <div className="pb-[0.2rem] relative">
        <form onSubmit={handleSubmit} className="relative">
          {replyingTo && (
            <div className="absolute left-0 right-0 bottom-full mb-0 z-10">
              <div className="flex items-center justify-between gap-1.5 px-2 py-2 border border-oled-border bg-oled-surface/95 backdrop-blur-md text-sm text-text-secondary shadow-md">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="text-accent">↩</span>
                  <span className="shrink-0">
                    Replying to <strong className="text-text-primary">{usersById.get(replyingTo.senderId)?.displayName || 'User'}</strong>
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
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
          )}
          <div className="h-px bg-oled-border mb-1" />
          <div className="relative flex items-center bg-oled-surface rounded-lg px-3 py-2">
            {/* Input */}
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className="flex-1 bg-transparent border-none py-3 px-1 focus:outline-none"
              placeholder={`Message @${otherUser.username}`}
              autoFocus
            />

            <div className="flex items-center gap-1">
              {/* Emoji Button */}
              <button
                type="button"
                onClick={() => { setShowEmojiPicker(!showEmojiPicker); setShowGifPicker(false); }}
                className="p-1.5 text-text-secondary hover:text-text-primary hover:bg-oled-bg rounded transition-colors"
                title="Emoji"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </button>

              {/* GIF Button */}
              <button
                type="button"
                onClick={() => { setShowGifPicker(!showGifPicker); setShowEmojiPicker(false); }}
                className="p-1.5 text-text-secondary hover:text-text-primary rounded hover:bg-oled-bg transition-colors font-bold text-xs border border-transparent hover:border-oled-border"
                title="GIF"
              >
                GIF
              </button>

              {/* Send Button */}
              <button
                type="submit"
                disabled={!input.trim()}
                className="p-1.5 text-accent hover:text-accent-hover disabled:text-text-secondary disabled:cursor-not-allowed"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                </svg>
              </button>
            </div>
          </div>

          {/* Emoji Picker */}
          {showEmojiPicker && (
            <div className="absolute bottom-full right-0 mb-0 z-50">
              <EmojiPicker
                onEmojiClick={handleEmojiSelect}
                theme={emojiTheme}
                width={350}
                height={400}
              />
              <div className="fixed inset-0 -z-10" onClick={() => setShowEmojiPicker(false)} />
            </div>
          )}

          {/* GIF Picker */}
          {showGifPicker && (
            <div className="absolute bottom-full right-0 mb-0 z-50">
              <GifPicker onSelect={handleGifSelect} onClose={() => setShowGifPicker(false)} />
            </div>
          )}
        </form>
      </div>
      <ImageViewerModal imageUrl={viewerImageUrl} onClose={() => setViewerImageUrl(null)} />
      {ContextMenuComponent}
    </div>
  );
}

// ==================== DM MESSAGE ITEM COMPONENT ====================

interface DMMessageItemProps {
  message: any;
  author: any;
  isCompact: boolean;
  reactions: any[];
  parentMessage?: any;
  parentAuthor?: any;
  myUser: any;
  usersByUsernameLower: Map<string, any>;
  formatTime: (ts: any) => string;
  isImageUrl: (content: string) => boolean;
  onOpenImage: (url: string) => void;
  onReply: (msg: any) => void;
  onEdit: (msg: any) => void;
  onSaveEdit: (messageId: bigint) => void;
  onCancelEdit: () => void;
  onEditValueChange: (value: string) => void;
  onDelete: (id: bigint) => void;
  onReact: (id: bigint, emoji: string) => void;
  onContextMenu: (e: React.MouseEvent, message: any, author: any) => void;
  onJumpToMessage: (id: bigint) => void;
  isHighlighted: boolean;
  isEditing: boolean;
  editValue: string;
}

function DMMessageItem({
  message,
  author,
  isCompact,
  reactions,
  parentMessage,
  parentAuthor,
  myUser,
  usersByUsernameLower,
  formatTime,
  isImageUrl,
  onOpenImage,
  onReply,
  onEdit,
  onSaveEdit,
  onCancelEdit,
  onEditValueChange,
  onDelete,
  onReact,
  onContextMenu,
  onJumpToMessage,
  isHighlighted,
  isEditing,
  editValue,
}: DMMessageItemProps) {
  const { openProfile } = useUI();
  const { theme } = useTheme();
  const { isFavorited: isGifFavorited, toggleFavorite: toggleGifFavorite } = useGifFavourites();
  const emojiTheme = theme === 'light' || theme === 'offwhite' ? Theme.LIGHT : Theme.DARK;
  const [showActions, setShowActions] = useState(false);
  const [showReactionPicker, setShowReactionPicker] = useState(false);

  const isOwner = author && myUser && author.id === myUser.id;

  // Group reactions by emoji
  const reactionGroups = reactions.reduce((acc: any, r: any) => {
    if (!acc[r.emoji]) acc[r.emoji] = { count: 0, me: false };
    acc[r.emoji].count++;
    if (myUser && r.userId === myUser.id) acc[r.emoji].me = true;
    return acc;
  }, {});

  const renderContent = (content: string) => {
    // Check if the entire content is just an image URL
    if (isImageUrl(content)) {
      const isGif = content.toLowerCase().includes('.gif') || content.includes('giphy.com') || content.includes('tenor.com');
      return (
        <div className="mt-1 relative group/gif w-fit">
          <img
            src={content}
            alt="Image"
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
                toggleGifFavorite({ url: content, previewUrl: content, title: 'GIF from DM' });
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
    // Filter out image URLs (they're handled inline) and only show embeds for non-image URLs
    const embedUrls = urls.filter(url => !isEmbedImageUrl(url));

    // Handle mentions and inline URLs
    const urlRegex = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;
    const mentionRegex = new RegExp(MENTION_TOKEN_REGEX.source, 'g');
    const combinedRegex = new RegExp(`(${urlRegex.source}|${mentionRegex.source})`, 'gi');

    const parts = content.split(combinedRegex).filter(Boolean);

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
              // For image URLs, render inline
              if (isEmbedImageUrl(part)) {
                return (
                  <span key={i}>
                    <a
                      href={part}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-accent hover:underline break-all"
                    >
                      {part}
                    </a>
                    <div className="mt-1 relative group/gif w-fit">
                      <img
                        src={part}
                        alt="Shared direct message image"
                        className="max-w-sm border border-oled-border shadow-md max-h-80 object-contain cursor-zoom-in"
                        loading="lazy"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onOpenImage(part);
                        }}
                      />
                      {(part.toLowerCase().includes('.gif') || part.includes('giphy.com') || part.includes('tenor.com')) && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleGifFavorite({ url: part, previewUrl: part, title: 'GIF from DM' });
                          }}
                          className={`absolute top-2 right-2 p-1.5 rounded-full transition-all shadow-lg scale-90 opacity-0 group-hover/gif:opacity-100 group-hover/gif:scale-100 ${isGifFavorited(part) ? 'bg-danger text-white' : 'bg-black/60 text-white/80 hover:bg-black/80 hover:text-white'
                            }`}
                        >
                          <svg className="w-4 h-4" fill={isGifFavorited(part) ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </span>
                );
              }
              // Regular URL - just make it clickable, embed will be shown below
              return (
                <a
                  key={i}
                  href={part}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-accent hover:underline break-all"
                >
                  {part}
                </a>
              );
            }

            return <ChatMarkdown key={i} content={part} />;
          })}
        </div>

        {/* Render embeds for non-image URLs */}
        {embedUrls.length > 0 && (
          <div className="mt-2 space-y-2">
            {embedUrls.slice(0, 3).map((url, i) => (
              <LinkEmbed key={`${url}-${i}`} url={url} />
            ))}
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
          <span
            className="font-medium hover:underline cursor-pointer opacity-90"
            onClick={(e) => parentAuthor && openProfile(parentAuthor.id, e)}
          >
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
            {formatTime(message.sentAt).split(' at ')[1]}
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
              >
                {author?.displayName || author?.username || 'Unknown User'}
              </button>
              <span className="text-xs text-text-secondary ml-1">
                {formatTime(message.sentAt)}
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
              onClick={() => setShowReactionPicker(!showReactionPicker)}
              className="p-1.5 text-text-secondary hover:text-text-primary hover:bg-oled-bg rounded transition-colors"
              title="Add Reaction"
            >
              <span className="text-lg leading-none">☺</span>
            </button>
            {showReactionPicker && (
              <div className="absolute right-0 bottom-full mb-2 z-50">
                <EmojiPicker
                  theme={emojiTheme}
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
}
