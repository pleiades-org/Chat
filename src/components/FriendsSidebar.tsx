import { useTable } from 'spacetimedb/react';
import { tables } from '../module_bindings';
import { useUsersMap } from '../hooks/useLookupMaps';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useReducers } from '../hooks/useDb';

interface FriendsSidebarProps {
  selectedConversationId: bigint | null;
  onConversationSelect: (id: bigint) => void;
}

export default function FriendsSidebar({
  selectedConversationId,
  onConversationSelect,
}: FriendsSidebarProps) {
  const [users] = useTable(tables.user);
  const [friendships] = useTable(tables.friendship);
  const [conversations] = useTable(tables.directConversation);
  const usersById = useUsersMap(users);
  const myUser = useCurrentUser(users);
  const reducers = useReducers();

  if (!myUser) {
    return (
      <div className="w-60 bg-oled-bg flex flex-col h-full">
        <div className="h-12 px-4 border-b border-oled-border flex items-center shadow-sm">
          <span className="text-text-secondary text-sm">Loading...</span>
        </div>
      </div>
    );
  }

  // Get friends
  const friendIds = new Set<bigint>();
  [...friendships].forEach(f => {
    if (f.status === 'accepted') {
      if (f.requesterId === myUser.id) friendIds.add(f.requesteeId);
      if (f.requesteeId === myUser.id) friendIds.add(f.requesterId);
    }
  });
  const friends = [...users].filter(u => friendIds.has(u.id));

  // Get pending requests
  const pendingRequests = [...friendships].filter(
    f => f.requesteeId === myUser.id && f.status === 'pending'
  );

  // Get conversations
  const myConversations = [...conversations].filter(
    c => c.user1Id === myUser.id || c.user2Id === myUser.id
  );

  // Separate friends into online and offline
  const onlineFriends = friends.filter(f => f.status === 'online');
  const offlineFriends = friends.filter(f => f.status !== 'online');

  return (
    <div className="w-60 bg-oled-surface flex flex-col h-full border-r border-oled-border">
      {/* Header */}
      <div className="h-12 px-4 border-b border-oled-border flex items-center shadow-sm">
        <input
          type="text"
          placeholder="Find or start a conversation"
          className="w-full bg-oled-surface border border-oled-border rounded px-3 py-1.5 text-sm focus:outline-none focus:border-accent"
        />
      </div>

      {/* Friends List */}
      <div className="flex-1 overflow-y-auto [&::-webkit-scrollbar]:hidden">
        {/* Online Friends */}
        {onlineFriends.length > 0 && (
          <div className="p-2">
            <div className="px-2 py-1 mb-2">
              <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
                ONLINE — {onlineFriends.length}
              </h3>
            </div>
            <div className="space-y-1">
              {onlineFriends.map(friend => {
                const conversation = myConversations.find(
                  c => (c.user1Id === myUser.id && c.user2Id === friend.id) ||
                    (c.user2Id === myUser.id && c.user1Id === friend.id)
                );

                const handleClick = () => {
                  if (conversation) {
                    onConversationSelect(conversation.id);
                  } else {
                    // Create a new DM by sending an initial message
                    if (reducers) {
                      reducers.sendDirectMessage({
                        toUserId: friend.id,
                        content: '👋',
                        replyToMessageId: undefined,
                      });
                      // The conversation will be created, we'll select it when it appears
                    }
                  }
                };

                return (
                  <button
                    key={friend.id.toString()}
                    onClick={handleClick}
                    className={`w-full px-2 py-1.5 rounded flex items-center gap-2 text-sm transition-colors ${selectedConversationId === conversation?.id
                      ? 'bg-oled-surface text-text-primary'
                      : 'text-text-secondary hover:bg-oled-surface hover:text-text-primary'
                      }`}
                  >
                    <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-xs relative flex-shrink-0">
                      <div className="w-full h-full rounded-full overflow-hidden flex items-center justify-center">
                        {(friend as any).avatarUrl ? (
                          <img src={(friend as any).avatarUrl} alt={`${friend.displayName || friend.username} avatar`} className="w-full h-full object-cover" />
                        ) : (
                          (friend.displayName || friend.username).charAt(0).toUpperCase()
                        )}
                      </div>
                      <span className="absolute w-3 h-3 bg-success rounded-full border-2 border-oled-surface -bottom-0.5 -right-0.5 z-10" />
                    </div>
                    <span className="truncate">{friend.displayName || friend.username}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Offline Friends */}
        {offlineFriends.length > 0 && (
          <div className="p-2">
            <div className="px-2 py-1 mb-2">
              <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
                OFFLINE — {offlineFriends.length}
              </h3>
            </div>
            <div className="space-y-1">
              {offlineFriends.map(friend => {
                const conversation = myConversations.find(
                  c => (c.user1Id === myUser.id && c.user2Id === friend.id) ||
                    (c.user2Id === myUser.id && c.user1Id === friend.id)
                );

                const handleClick = () => {
                  if (conversation) {
                    onConversationSelect(conversation.id);
                  } else {
                    // Create a new DM by sending an initial message
                    if (reducers) {
                      reducers.sendDirectMessage({
                        toUserId: friend.id,
                        content: '👋',
                        replyToMessageId: undefined,
                      });
                    }
                  }
                };

                return (
                  <button
                    key={friend.id.toString()}
                    onClick={handleClick}
                    className={`w-full px-2 py-1.5 rounded flex items-center gap-2 text-sm transition-colors opacity-60 ${selectedConversationId === conversation?.id
                      ? 'bg-oled-surface text-text-primary opacity-100'
                      : 'text-text-secondary hover:bg-oled-surface hover:text-text-primary hover:opacity-100'
                      }`}
                  >
                    <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-xs relative flex-shrink-0">
                      <div className="w-full h-full rounded-full overflow-hidden flex items-center justify-center">
                        {(friend as any).avatarUrl ? (
                          <img src={(friend as any).avatarUrl} alt={`${friend.displayName || friend.username} avatar`} className="w-full h-full object-cover" />
                        ) : (
                          (friend.displayName || friend.username).charAt(0).toUpperCase()
                        )}
                      </div>
                    </div>
                    <span className="truncate">{friend.displayName || friend.username}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Pending Requests */}
        {pendingRequests.length > 0 && (
          <div className="p-2 border-t border-oled-border">
            <div className="px-2 py-1 mb-2">
              <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
                PENDING — {pendingRequests.length}
              </h3>
            </div>
            <div className="space-y-1">
              {pendingRequests.map(request => {
                const requester = usersById.get(request.requesterId);
                if (!requester) return null;

                const handleAccept = () => {
                  if (reducers) {
                    reducers.acceptFriendRequest({ requesterId: request.requesterId });
                  }
                };

                const handleDecline = () => {
                  if (reducers) {
                    reducers.declineFriendRequest({ requesterId: request.requesterId });
                  }
                };

                return (
                  <div
                    key={request.requesterId.toString()}
                    className="w-full px-2 py-2 rounded bg-oled-surface flex items-center gap-2 text-sm"
                  >
                    <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-xs flex-shrink-0 overflow-hidden">
                      {(requester as any).avatarUrl ? (
                        <img src={(requester as any).avatarUrl} alt={`${requester.displayName || requester.username} avatar`} className="w-full h-full object-cover" />
                      ) : (
                        (requester.displayName || requester.username).charAt(0).toUpperCase()
                      )}
                    </div>
                    <span className="truncate flex-1">{requester.displayName || requester.username}</span>
                    <div className="flex gap-1">
                      <button
                        onClick={handleAccept}
                        aria-label={`Accept friend request from ${requester.displayName || requester.username}`}
                        className="p-1.5 rounded bg-success/20 text-success hover:bg-success/30 transition-colors"
                        title="Accept"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                      </button>
                      <button
                        onClick={handleDecline}
                        aria-label={`Decline friend request from ${requester.displayName || requester.username}`}
                        className="p-1.5 rounded bg-danger/20 text-danger hover:bg-danger/30 transition-colors"
                        title="Decline"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Empty State */}
        {friends.length === 0 && pendingRequests.length === 0 && (
          <div className="p-4 text-center text-text-secondary text-sm">
            <p>No friends yet</p>
            <p className="text-xs mt-1">Add friends to start conversations</p>
          </div>
        )}
      </div>

      {/* Spacer for GlobalUserPanel */}
      <div className="h-14" />
    </div>
  );
}
