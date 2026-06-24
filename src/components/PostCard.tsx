import { useState, useRef, useEffect, useMemo } from 'react';
import { useTable } from 'spacetimedb/react';
import { tables } from '../module_bindings';
import GameSelector from './GameSelector';
import { useFavourites } from '../hooks/useFavourites';
import LinkEmbed, { extractUrls, isImageUrl } from './LinkEmbed';
import { useGifFavourites } from '../hooks/useGifFavourites';
import { useUI } from '../contexts/UIContext';
import { MENTION_TOKEN_REGEX } from '../utils/mentions';
import ImageViewerModal from './ImageViewerModal';
import { useUsersByUsernameMap, useUsersMap } from '../hooks/useLookupMaps';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useReducers } from '../hooks/useDb';
import ChatMarkdown from './ChatMarkdown';

// Reusing the SlotSlider from LFGPostCreator (duplicate for now to avoid large refactor, or extract later)
function SlotSlider({ value, onChange, min, max }: { value: number, onChange: (val: number) => void, min: number, max: number }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleInteraction = (clientX: number) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const percentage = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const rawValue = min + percentage * (max - min);
    const snappedValue = Math.round(rawValue);
    onChange(snappedValue);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    handleInteraction(e.clientX);
  };

  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      if (isDragging) handleInteraction(e.clientX);
    };
    const handleUp = () => setIsDragging(false);

    if (isDragging) {
      window.addEventListener('mousemove', handleMove);
      window.addEventListener('mouseup', handleUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [isDragging]);

  const percentage = ((value - min) / (max - min)) * 100;

  return (
    <div
      ref={containerRef}
      className="h-6 relative cursor-pointer group flex items-center select-none w-32"
      onMouseDown={handleMouseDown}
    >
      <div className="absolute left-0 right-0 h-1.5 bg-oled-bg border border-oled-border rounded-full overflow-hidden">
        <div className="h-full bg-accent/50 transition-all duration-75 ease-out" style={{ width: `${percentage}%` }} />
      </div>
      <div className="absolute w-3 h-3 bg-text-primary rounded-full shadow border border-oled-bg transform -translate-x-1/2" style={{ left: `${percentage}%` }} />
    </div>
  );
}

interface PostCardProps {
  post: any; // Post row type
  tableData?: {
    users: any[];
    posts: any[];
    postLikes: any[];
    postReposts: any[];
  };
}

export default function PostCard({ post, tableData }: PostCardProps) {
  if (tableData) {
    return <PostCardContent post={post} tableData={tableData} />;
  }

  return <PostCardWithSubscriptions post={post} />;
}

function PostCardWithSubscriptions({ post }: { post: any }) {
  const [users] = useTable(tables.user);
  const [postLikes] = useTable(tables.postLike);
  const [postReposts] = useTable(tables.postRepost);
  const [posts] = useTable(tables.post);

  return (
    <PostCardContent
      post={post}
      tableData={{
        users: [...users],
        posts: [...posts],
        postLikes: [...postLikes],
        postReposts: [...postReposts],
      }}
    />
  );
}

function PostCardContent({ post, tableData }: { post: any; tableData: { users: any[]; posts: any[]; postLikes: any[]; postReposts: any[] } }) {
  const users = tableData.users;
  const postLikes = tableData.postLikes;
  const postReposts = tableData.postReposts;
  const allPosts = tableData.posts;
  const { openProfile } = useUI();
  const reducers = useReducers();
  const { toggleFavourite, isFavourite } = useFavourites();
  const { isFavorited: isGifFavorited, toggleFavorite: toggleGifFavorite } = useGifFavourites();
  const usersById = useUsersMap(users);
  const usersByUsernameLower = useUsersByUsernameMap(users);
  const myUser = useCurrentUser(users);

  const author = usersById.get(post.authorId);
  const isAuthor = Boolean(myUser && post.authorId === myUser.id);

  // Post interaction counts
  const likes = useMemo(() => [...postLikes].filter(l => l.postId === post.id), [post.id, postLikes]);
  const reposts = useMemo(() => [...postReposts].filter(r => r.postId === post.id), [post.id, postReposts]);
  const likeCount = likes.length;
  const repostCount = reposts.length;
  const hasLiked = myUser ? likes.some(l => l.userId === myUser.id) : false;
  const hasReposted = myUser ? reposts.some(r => r.userId === myUser.id) : false;
  const isFavourited = isFavourite(post.id);

  // Reply state
  const [showReplyInput, setShowReplyInput] = useState(false);
  const [replyContent, setReplyContent] = useState('');
  const [isExpanded, setIsExpanded] = useState(false);
  const [viewerImageUrl, setViewerImageUrl] = useState<string | null>(null);

  // Parse Metadata for LFG
  let lfgData: { activity?: string, slots?: string, participants?: string[] } = {};
  if (post.postType === 'lfg' && post.metadata) {
    try {
      lfgData = JSON.parse(post.metadata);
    } catch (e) { }
  }

  // LFG State (Slots & Participants)
  // STRATEGY: We track joins via child posts (replies) of type 'lfg_join' 
  // because only the author can edit the main post metadata.

  // 1. Find all join replies for this post
  const replyPosts = useMemo(
    () => allPosts.filter(p => p.parentPostId === post.id && p.postType !== 'lfg_join'),
    [allPosts, post.id]
  );
  const sortedReplyPosts = useMemo(
    () => [...replyPosts].sort((a, b) => Number(a.createdAt.microsSinceUnixEpoch - b.createdAt.microsSinceUnixEpoch)),
    [replyPosts]
  );
  const joinReplies = allPosts.filter(p => {
    if (p.postType !== 'lfg_join') return false;
    // Handle Option<BigInt> vs BigInt safely
    // parentPostId is option.
    if (!p.parentPostId) return false;
    return p.parentPostId === post.id;
  });

  // 2. Derive participants from replies
  // We use a Map to ensure distinct users (though UI should prevent double joining)
  const participantIds = Array.from(new Set(joinReplies.map(p => p.authorId)));

  // 3. Add the HOST (author) to the count/list if not already implied?
  // Usually host is slot 1. Let's assume Host is ALWAYS in slot 1 and doesn't need a join-reply.
  // So Total Joined = 1 (Host) + JoinReplies (Guests).
  // Check if Host is already in the list to avoid double count?
  // If author created a join-reply, ignore it? Or just count distinctive IDs.

  const allParticipantIds = Array.from(new Set([post.authorId, ...participantIds]));
  const joinedCount = allParticipantIds.length;
  const parsedSlots = Number.parseInt(lfgData.slots || '2', 10);
  const maxSlots = Number.isFinite(parsedSlots) && parsedSlots > 0 ? parsedSlots : 2;

  const [isJoined, setIsJoined] = useState(false);
  const myJoinReply = myUser ? joinReplies.find(p => p.authorId === myUser.id) : null;

  // Effect to update isJoined
  useEffect(() => {
    if (!myUser) return;
    if (isAuthor) {
      setIsJoined(true);
    } else {
      setIsJoined(!!myJoinReply);
    }
  }, [isAuthor, myJoinReply, myUser]);

  // Inline Edit State
  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState(post.content);
  const [editActivity, setEditActivity] = useState(lfgData.activity || '');
  const [editSlots, setEditSlots] = useState(maxSlots);

  const handleJoinToggle = () => {
    if (!reducers || !myUser) return;

    if (isAuthor) return; // Author cannot leave their own post (delete it instead)

    if (isJoined) {
      // LEAVE: Delete my join reply
      if (myJoinReply) {
        reducers.deletePost({ postId: myJoinReply.id });
      }
    } else {
      // JOIN: Create a join reply
      if (joinedCount >= maxSlots) return; // Full

      // Create 'lfg_join' post
      reducers.createPost({
        title: undefined,
        content: 'joined',
        postType: 'lfg_join',
        visibility: post.visibility, // Match parent visibility
        targetServerId: post.targetServerId,
        parentPostId: post.id,
        metadata: undefined
      });
    }
  };

  const handleSaveEdit = () => {
    if (!reducers) return;

    const newMetadata = JSON.stringify({
      ...lfgData,
      activity: editActivity,
      slots: editSlots.toString(),
      // We don't store participants in metadata anymore to avoid sync issues,
      // but we keep the field clean or legacy-compatible.
      // Let's just remove it or keep it empty.
      participants: []
    });

    reducers.editPost({
      postId: post.id,
      content: editContent,
      title: post.title,
      metadata: newMetadata
    });
    setIsEditing(false);
  }

  // Helper to find Game Icon
  // We need the GAMES constant or helper from GameSelector used here. 
  // For now, let's assume we can pass the name and get a generic icon if not found, 
  // OR we just use a generic game icon if we can't easily import the list. 
  // Actually, let's just use the GameSelector triggered by an icon in Edit mode,
  // Is there a way to get the icon for View mode? 
  // I will cheat slightly and parse the GameSelector imports if needed, but 
  // for this step I'll just show the text name + generic icon if I can't access the list easily 
  // without exporting it from GameSelector.
  // Ideally `GAMES` should be exported.

  const [showEditModal, setShowEditModal] = useState(false);

  if (!author) return null;

  const createdAt = new Date(Number(post.createdAt.microsSinceUnixEpoch / 1000n));
  const editedAt = post.editedAt
    ? new Date(Number(post.editedAt.microsSinceUnixEpoch / 1000n))
    : null;

  const getTypeColor = (type: string) => {
    switch (type) {
      case 'lfg':
        return 'bg-[#00D1FF33]';
      case 'news':
        return 'bg-[#FFD00033]';
      case 'event':
        return 'bg-[#A020F033]';
      default:
        return 'bg-oled-surface';
    }
  };

  const handleOpenDetail = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, input, textarea, select, a, label')) return;
    setIsExpanded(true);
  };

  const handleDelete = () => {
    if (confirm('Are you sure you want to delete this post?')) {
      if (reducers) {
        reducers.deletePost({ postId: post.id });
      }
    }
  };

  // Helper to check if URL is a GIF/image
  const isGifOrImageUrl = (content: string) => {
    return /\.(gif|jpg|jpeg|png|webp)([?#].*)?$/i.test(content) ||
      content.includes('giphy.com') ||
      content.includes('tenor.com');
  };

  // Render post content with GIF/image support and link embeds
  const renderPostContent = (content: string) => {
    // Check if the entire content is just an image/GIF URL
    if (isGifOrImageUrl(content.trim()) && content.trim().startsWith('http')) {
      const gifUrl = content.trim();
      const isGif = gifUrl.toLowerCase().includes('.gif') || gifUrl.includes('giphy.com') || gifUrl.includes('tenor.com');

      return (
        <div className="mb-3 relative group/gif w-fit">
          <img
            src={gifUrl}
            alt="Posted content"
            className="max-w-full border border-oled-border shadow-md max-h-96 object-contain cursor-zoom-in"
            loading="lazy"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setViewerImageUrl(gifUrl);
            }}
          />
          {isGif && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                toggleGifFavorite({ url: gifUrl, previewUrl: gifUrl, title: 'GIF from post' });
              }}
              className={`absolute top-2 right-2 p-1.5 rounded-full transition-all shadow-lg scale-90 opacity-0 group-hover/gif:opacity-100 group-hover/gif:scale-100 ${isGifFavorited(gifUrl) ? 'bg-danger text-white' : 'bg-black/60 text-white/80 hover:bg-black/80 hover:text-white'
                }`}
            >
              <svg className="w-4 h-4" fill={isGifFavorited(gifUrl) ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
              </svg>
            </button>
          )}
        </div>
      );
    }

    // Extract URLs for embeds
    const urls = extractUrls(content);
    const embedUrls = urls.filter(url => !isImageUrl(url));

    // Parse content for URLs and render them as links
    const urlRegex = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;
    const mentionRegex = new RegExp(MENTION_TOKEN_REGEX.source, 'g');
    const combinedRegex = new RegExp(`(${urlRegex.source}|${mentionRegex.source})`, 'gi');
    const parts = content.split(combinedRegex).filter(Boolean);
    const isUrlToken = (value: string) => /^https?:\/\/[^\s<>"{}|\\^`[\]]+$/i.test(value);

    return (
      <>
        <div className="text-text-primary whitespace-pre-wrap mb-3">
          {parts.map((part, i) => {
            if (part.startsWith('@')) {
              const username = part.slice(1);
              const mentionedUser = usersByUsernameLower.get(username.toLowerCase());
              if (!mentionedUser) return <ChatMarkdown key={i} content={part} />;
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
            if (isUrlToken(part)) {
              return isGifOrImageUrl(part) ? (
                <span key={i} className="block my-2 relative group/gif w-fit">
                  <a
                    href={part}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-accent hover:underline text-sm"
                  >
                    {part.length > 50 ? part.slice(0, 50) + '...' : part}
                  </a>
                  <img
                    src={part}
                    alt="Shared post image"
                    className="max-w-full border border-oled-border shadow-md max-h-80 object-contain mt-1 cursor-zoom-in"
                    loading="lazy"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setViewerImageUrl(part);
                    }}
                  />
                  {isGifOrImageUrl(part) && part.toLowerCase().includes('.gif') && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleGifFavorite({ url: part, previewUrl: part, title: 'GIF from post' });
                      }}
                      className={`absolute top-10 right-2 p-1.5 rounded-full transition-all shadow-lg scale-90 opacity-0 group-hover/gif:opacity-100 group-hover/gif:scale-100 ${isGifFavorited(part) ? 'bg-danger text-white' : 'bg-black/60 text-white/80 hover:bg-black/80 hover:text-white'
                        }`}
                    >
                      <svg className="w-4 h-4" fill={isGifFavorited(part) ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                      </svg>
                    </button>
                  )}
                </span>
              ) : (
                <a
                  key={i}
                  href={part}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-accent hover:underline"
                >
                  {part.length > 50 ? part.slice(0, 50) + '...' : part}
                </a>
              );
            }
            return <ChatMarkdown key={i} content={part} />;
          })}
        </div>

        {/* Link embeds for non-image URLs */}
        {embedUrls.length > 0 && (
          <div className="mb-3">
            <LinkEmbed url={embedUrls[0]} />
          </div>
        )}
      </>
    );
  };

  // Render LFG Card (Different Layout)
  if (post.postType === 'lfg') {
    if (isEditing) {
      return (
        <div className={`bg-oled-surface border border-oled-border rounded-none p-4 mb-2 ${getTypeColor(post.postType)}`}>
          <div className="flex gap-3 mb-3">
            <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center overflow-hidden">
              {author.avatarUrl ? (
                <img src={author.avatarUrl} alt={`${author.displayName || author.username} avatar`} className="w-full h-full object-cover" />
              ) : (
                (author.displayName || author.username).charAt(0).toUpperCase()
              )}
            </div>
            <div className="flex-1 space-y-3">
              <div className="flex items-center gap-2">
                <div className="flex-1">
                  <textarea
                    value={editContent}
                    onChange={e => setEditContent(e.target.value)}
                    className="w-full bg-oled-bg border border-oled-border rounded px-2 py-2 text-sm focus:outline-none focus:border-accent min-h-[84px] resize-y leading-relaxed"
                    placeholder="Description..."
                    rows={3}
                  />
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="w-40">
                  <GameSelector value={editActivity} onChange={setEditActivity} />
                </div>
                <div className="flex-1 flex items-center gap-2">
                  <span className="text-xs text-text-secondary">Slots: {editSlots}</span>
                  <SlotSlider value={editSlots} onChange={setEditSlots} min={2} max={32} />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button onClick={() => setIsEditing(false)} className="px-3 py-1 text-xs text-text-secondary hover:text-text-primary">Cancel</button>
                <button onClick={handleSaveEdit} className="px-3 py-1 text-xs bg-accent text-white rounded">Save</button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        onClick={handleOpenDetail}
        className={`bg-oled-surface border border-transparent hover:border-oled-border rounded-none p-4 hover:bg-oled-bg transition-colors mb-2 cursor-pointer ${getTypeColor(post.postType)}`}
      >
        <div className="flex items-start gap-3">
          {/* Avatar */}
          <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center overflow-hidden flex-shrink-0">
            {author.avatarUrl ? (
              <img src={author.avatarUrl} alt={`${author.displayName || author.username} avatar`} className="w-full h-full object-cover" />
            ) : (
              (author.displayName || author.username).charAt(0).toUpperCase()
            )}
          </div>

          {/* Content */}
          <div className="flex-1 min-w-0">
            {/* Header Line: Name · Time · Visibility */}
            <div className="flex items-center gap-2 mb-1 text-xs text-text-secondary">
              <span className="font-semibold text-text-primary text-sm">{author.displayName || author.username}</span>
              <span>@{author.username}</span>
              <span>·</span>
              <span>{createdAt.toLocaleDateString()}</span>
              {post.visibility === 'server' && <span>(Server)</span>}
            </div>

            {/* LFG Info Row */}
            <div className="flex items-center gap-3 mb-2">
              {/* Game Badge */}
              <div className="flex items-center gap-2 px-2 py-1 rounded bg-black/40 border border-white/10 text-accent">
                {/* Generic Game Icon if we don't have the specific one handy */}
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M21 6H3c-1.1 0-2 .9-2 2v8c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-10 7H8v3H6v-3H3v-2h3V8h2v3h3v2zm4.5 2c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm4 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z" /></svg>
                <span className="font-bold text-sm">{lfgData.activity || 'Any Game'}</span>
              </div>
            </div>

            {/* Content / Desc */}
            <div className="mb-2 border border-oled-border/60 bg-oled-bg/50 px-3 py-2">
              <div className="text-text-primary text-sm break-words leading-relaxed">
                <ChatMarkdown content={post.content} />
              </div>
            </div>
          </div>

          {/* Join / Slots Action */}
          <div className="flex flex-col items-end gap-1">
            <div className="text-xs font-mono text-text-secondary">
              {joinedCount} / {maxSlots}
            </div>
            <div className="flex items-center gap-1">
              {/* Slots Visual */}
              <div className="flex gap-0.5">
                {Array.from({ length: maxSlots }).map((_, i) => (
                  <div
                    key={i}
                    className={`w-1.5 h-4 rounded-sm ${i < joinedCount ? 'bg-accent' : 'bg-oled-border'}`}
                  />
                ))}
              </div>
            </div>
            {!isAuthor && (
              <button
                onClick={handleJoinToggle}
                disabled={joinedCount >= maxSlots && !isJoined}
                className={`mt-1 text-xs font-bold px-3 py-1 rounded transition-colors ${isJoined
                  ? 'bg-red-500/20 text-red-500 hover:bg-red-500/30'
                  : joinedCount >= maxSlots
                    ? 'bg-oled-border text-text-secondary cursor-not-allowed'
                    : 'bg-accent text-white hover:bg-accent-hover'
                  }`}
              >
                {isJoined ? 'Leave' : 'Join'}
              </button>
            )}
          </div>
        </div>

        {/* Participants View (For Author) */}
        {isAuthor && allParticipantIds.length > 1 && (
          <div className="mt-3 pt-3 border-t border-oled-border/50">
            <div className="text-xs font-semibold text-text-secondary mb-2 uppercase tracking-wide">Participants</div>
            <div className="space-y-2">
              {allParticipantIds.map(pId => {
                const pUser = usersById.get(pId);
                if (!pUser || pUser.id === author.id) return null; // Skip self (Host)

                return (
                  <div key={pId.toString()} className="flex items-center justify-between bg-oled-bg/30 p-2 rounded-none">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full bg-accent/20 flex items-center justify-center overflow-hidden">
                        {pUser.avatarUrl ? (
                          <img src={pUser.avatarUrl} alt={`${pUser.displayName || pUser.username} avatar`} className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-xs font-bold">{(pUser.displayName || pUser.username).charAt(0).toUpperCase()}</span>
                        )}
                      </div>
                      <span className="text-sm font-medium">{pUser.displayName || pUser.username}</span>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => {
                          if (reducers) {
                            reducers.sendFriendRequest({ requesteeId: pUser.id });
                          }
                        }}
                        className="text-xs text-accent hover:underline"
                      >
                        Add Friend
                      </button>
                      <button
                        // TODO: Implement direct DM nav
                        className="text-xs text-text-secondary hover:text-white"
                      >
                        Message
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Simple Edit for Author */}
        {isAuthor && !isEditing && (
          <div className="mt-2 pt-2 border-t border-oled-border/50 flex justify-end">
            <button onClick={() => setIsEditing(true)} className="text-xs text-text-secondary hover:text-accent">Edit</button>
            <span className="text-xs text-text-secondary mx-2">·</span>
            <button onClick={handleDelete} className="text-xs text-text-secondary hover:text-red-500">Delete</button>
          </div>
        )}
      </div>
    );
  }

  // STANDARD POST CARD (Previous Logic)
  return (
    <>
      <div
        onClick={handleOpenDetail}
        className={`bg-oled-surface rounded-none p-4 hover:bg-white/[0.03] transition-colors cursor-pointer ${getTypeColor(post.postType)}`}
      >
        {/* Header */}
        <div className="flex items-start gap-3 mb-3">
          <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center text-sm font-bold relative flex-shrink-0 overflow-hidden">
            {author.avatarUrl ? (
              <img src={author.avatarUrl} alt={`${author.displayName || author.username} avatar`} className="w-full h-full object-cover" />
            ) : (
              (author.displayName || author.username).charAt(0).toUpperCase()
            )}
            {author.status === 'online' && (
              <span className="absolute w-2.5 h-2.5 bg-success rounded-full border-2 border-oled-surface -bottom-0 -right-0" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="font-semibold">{author.displayName || author.username}</span>
              <span className="text-text-secondary text-sm">@{author.username}</span>
              <span className="text-text-muted text-xs">·</span>
              <span className="text-text-secondary text-xs">
                {createdAt.toLocaleDateString()} {createdAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
              {editedAt && (
                <>
                  <span className="text-text-muted text-xs">·</span>
                  <span className="text-text-muted text-xs italic">edited</span>
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className={`text-xs px-2 py-0.5 rounded ${post.postType === 'lfg' ? 'bg-[#00D1FF33] text-accent' :
                post.postType === 'news' ? 'bg-[#FFD00033] text-warning' :
                  post.postType === 'event' ? 'bg-[#A020F033] text-purple-400' :
                    'bg-oled-bg text-text-secondary'
                }`}>
                {post.postType.toUpperCase()}
              </span>
              <span className="text-text-muted text-xs">
                {post.visibility === 'public' ? '🌐 Public' :
                  post.visibility === 'server' ? '🏠 Server' :
                    '🔒 Private'}
              </span>
            </div>
          </div>
        </div>

        {/* Title */}
        {post.title && (
          <h3 className="text-lg font-semibold mb-2">{post.title}</h3>
        )}

        {/* Content */}
        {renderPostContent(post.content)}

        {/* Metadata */}
        {post.metadata && post.postType !== 'lfg' && (
          <div className="text-xs text-text-secondary mb-3 italic">
            {post.metadata}
          </div>
        )}

        {/* Action Bar */}
        <div className="flex items-center gap-6 pt-3 mt-2 border-t border-oled-border/50">
          {/* Reply */}
          <button
            onClick={() => {
              if (!isExpanded) {
                setIsExpanded(true);
                setShowReplyInput(true);
              } else {
                setShowReplyInput(!showReplyInput);
              }
            }}
            className="flex items-center gap-1.5 text-text-secondary hover:text-accent transition-colors group"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </svg>
            <span className="text-xs">{replyPosts.length || ''}</span>
          </button>

          {/* Repost */}
          <button
            onClick={() => {
              if (!reducers || !myUser) return;
              if (hasReposted) {
                reducers.unrepostPost({ postId: post.id });
              } else {
                reducers.repostPost({ postId: post.id });
              }
            }}
            className={`flex items-center gap-1.5 transition-colors ${hasReposted ? 'text-green-500' : 'text-text-secondary hover:text-green-500'}`}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            <span className="text-xs">{repostCount || ''}</span>
          </button>

          {/* Like */}
          <button
            onClick={() => {
              if (!reducers || !myUser) return;
              if (hasLiked) {
                reducers.unlikePost({ postId: post.id });
              } else {
                reducers.likePost({ postId: post.id });
              }
            }}
            className={`flex items-center gap-1.5 transition-colors ${hasLiked ? 'text-pink-500' : 'text-text-secondary hover:text-pink-500'}`}
          >
            <svg className="w-4 h-4" fill={hasLiked ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
            </svg>
            <span className="text-xs">{likeCount || ''}</span>
          </button>

          {/* Favourite (local) */}
          <button
            onClick={() => toggleFavourite(post.id)}
            className={`flex items-center gap-1.5 transition-colors ${isFavourited ? 'text-yellow-500' : 'text-text-secondary hover:text-yellow-500'}`}
          >
            <svg className="w-4 h-4" fill={isFavourited ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
            </svg>
          </button>

          {/* Author actions */}
          {isAuthor && (
            <div className="ml-auto flex gap-2">
              <button
                onClick={() => setShowEditModal(true)}
                className="text-xs text-text-secondary hover:text-accent transition-colors"
              >
                Edit
              </button>
              <button
                onClick={handleDelete}
                className="text-xs text-text-secondary hover:text-red-500 transition-colors"
              >
                Delete
              </button>
            </div>
          )}
        </div>

        {/* Reply Input */}
        {isExpanded && showReplyInput && (
          <div className="mt-3 pt-3 border-t border-oled-border/50">
            <div className="flex gap-2">
              <input
                type="text"
                value={replyContent}
                onChange={(e) => setReplyContent(e.target.value)}
                placeholder="Write a reply..."
                className="flex-1 bg-oled-bg border border-oled-border rounded-none px-3 py-2 text-sm focus:outline-none focus:border-accent"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && replyContent.trim()) {
                    if (reducers) {
                      reducers.createPost({
                        content: replyContent.trim(),
                        title: undefined,
                        postType: 'post',
                        visibility: post.visibility,
                        targetServerId: post.targetServerId,
                        parentPostId: post.id,
                        metadata: undefined,
                      });
                      setReplyContent('');
                      setShowReplyInput(false);
                    }
                  }
                }}
              />
              <button
                onClick={() => {
                  if (!replyContent.trim()) return;
                  if (reducers) {
                    reducers.createPost({
                      content: replyContent.trim(),
                      title: undefined,
                      postType: 'post',
                      visibility: post.visibility,
                      targetServerId: post.targetServerId,
                      parentPostId: post.id,
                      metadata: undefined,
                    });
                    setReplyContent('');
                    setShowReplyInput(false);
                  }
                }}
                disabled={!replyContent.trim()}
                className="px-4 py-2 bg-accent text-white rounded-none text-sm font-medium hover:bg-accent-hover transition-colors disabled:opacity-50"
              >
                Reply
              </button>
            </div>
          </div>
        )}

        {/* Replies Thread */}
        {isExpanded && replyPosts.length > 0 && (
          <div className="mt-3 pt-3 border-t border-oled-border/30 space-y-2">
            <div className="text-xs font-semibold text-text-secondary mb-2">Replies</div>
            {sortedReplyPosts
              .slice(0, 3)
              .map(reply => {
                const replyAuthor = usersById.get(reply.authorId);
                if (!replyAuthor) return null;
                return (
                  <div key={reply.id.toString()} className="flex gap-2 p-2 bg-oled-bg/50 rounded-none">
                    <div className="w-6 h-6 rounded-full bg-accent/20 flex items-center justify-center text-xs flex-shrink-0 overflow-hidden">
                      {replyAuthor.avatarUrl ? (
                        <img src={replyAuthor.avatarUrl} alt={`${replyAuthor.displayName || replyAuthor.username} avatar`} className="w-full h-full object-cover" />
                      ) : (
                        (replyAuthor.displayName || replyAuthor.username).charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold">{replyAuthor.displayName || replyAuthor.username}</span>
                        <span className="text-text-secondary">@{replyAuthor.username}</span>
                      </div>
                      <div className="text-sm text-text-primary mt-0.5">{reply.content}</div>
                    </div>
                  </div>
                );
              })}
            {replyPosts.length > 3 && (
              <div className="text-xs text-accent cursor-pointer hover:underline">
                View all {replyPosts.length} replies
              </div>
            )}
          </div>
        )}
      </div>

      {showEditModal && (
        <EditPostModal
          post={post}
          onClose={() => setShowEditModal(false)}
        />
      )}
      <ImageViewerModal imageUrl={viewerImageUrl} onClose={() => setViewerImageUrl(null)} />
    </>
  );
}

function EditPostModal({ post, onClose }: { post: any; onClose: () => void }) {
  const reducers = useReducers();
  const [title, setTitle] = useState(post.title || '');
  const [content, setContent] = useState(post.content);
  const [metadata, setMetadata] = useState(post.metadata || '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;

    if (reducers) {
      reducers.editPost({
        postId: post.id,
        title: title.trim() || undefined,
        content: content.trim(),
        metadata: metadata.trim() || undefined,
      });
    }

    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50" onClick={onClose}>
      <div
        className="bg-oled-surface border border-oled-border rounded-lg p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto scrollbar-thin"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-xl font-semibold mb-4">Edit Post</h2>
        <form onSubmit={handleSubmit}>
          <div className="mb-4">
            <label className="block text-sm font-medium mb-2">Title (optional)</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-oled-bg border border-oled-border rounded px-3 py-2 focus:outline-none focus:border-accent"
              placeholder="Post title..."
            />
          </div>
          <div className="mb-4">
            <label className="block text-sm font-medium mb-2">Content *</label>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="w-full bg-oled-bg border border-oled-border rounded px-3 py-2 focus:outline-none focus:border-accent min-h-[150px]"
              placeholder="What's on your mind?"
              required
            />
          </div>
          {(post.postType === 'event' || post.postType === 'lfg') && (
            <div className="mb-4">
              <label className="block text-sm font-medium mb-2">
                {post.postType === 'event' ? 'Event Details (JSON)' : 'LFG Details (JSON)'}
              </label>
              <textarea
                value={metadata}
                onChange={(e) => setMetadata(e.target.value)}
                className="w-full bg-oled-bg border border-oled-border rounded px-3 py-2 focus:outline-none focus:border-accent font-mono text-sm"
                rows={3}
              />
            </div>
          )}
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-oled-bg border border-oled-border rounded hover:bg-oled-surface transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!content.trim()}
              className="px-4 py-2 bg-accent text-white rounded hover:bg-accent-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
