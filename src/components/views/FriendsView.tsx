import { useState } from 'react';
import { useTable } from 'spacetimedb/react';
import { tables } from '../../module_bindings';
import DMsView from './DMsView';
import ProfileView from './ProfileView';
import { useUsersMap } from '../../hooks/useLookupMaps';
import { useCurrentUser } from '../../hooks/useCurrentUser';

interface FriendsViewProps {
  selectedConversationId: bigint | null;
  onConversationSelect: (id: bigint) => void;
}

export default function FriendsView({
  selectedConversationId,
  onConversationSelect,
}: FriendsViewProps) {
  const [users] = useTable(tables.user);
  const [friendships] = useTable(tables.friendship);
  const [conversations] = useTable(tables.directConversation);
  const [showProfile, setShowProfile] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<bigint | null>(null);
  const usersById = useUsersMap(users);
  const myUser = useCurrentUser(users);
  if (!myUser) return null;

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

  // If a conversation is selected, show DM view
  if (selectedConversationId) {
    return <DMsView conversationId={selectedConversationId} />;
  }

  // If profile is selected, show profile
  if (showProfile && selectedUserId) {
    return <ProfileView userId={selectedUserId} onClose={() => setShowProfile(false)} />;
  }

  return (
    <div className="flex h-full">
      {/* Friends List Sidebar */}
      <div className="w-60 border-r border-oled-border bg-oled-bg flex flex-col">
        {/* Tabs */}
        <div className="flex border-b border-oled-border">
          <button className="flex-1 px-4 py-3 text-sm font-semibold border-b-2 border-accent">
            Online
          </button>
          <button className="flex-1 px-4 py-3 text-sm text-text-secondary hover:text-text-primary">
            All
          </button>
          <button className="flex-1 px-4 py-3 text-sm text-text-secondary hover:text-text-primary">
            Pending
          </button>
        </div>

        {/* Friends List */}
        <div className="flex-1 overflow-y-auto scrollbar-thin p-2">
          <div className="px-2 py-1 mb-2">
            <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
              Friends — {friends.length}
            </h3>
          </div>
          <div className="space-y-1">
            {friends.map(friend => {
              const conversation = myConversations.find(
                c => (c.user1Id === myUser.id && c.user2Id === friend.id) ||
                     (c.user2Id === myUser.id && c.user1Id === friend.id)
              );

              return (
                <button
                  key={friend.id.toString()}
                  onClick={() => {
                    if (conversation) {
                      onConversationSelect(conversation.id);
                    } else {
                      setSelectedUserId(friend.id);
                      setShowProfile(true);
                    }
                  }}
                  className="w-full px-2 py-2 rounded hover:bg-oled-surface flex items-center gap-2 group"
                >
                  <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center text-sm relative flex-shrink-0">
                    {(friend.displayName || friend.username).charAt(0).toUpperCase()}
                    {friend.status === 'online' && (
                      <span className="absolute w-3 h-3 bg-success rounded-full border-2 border-oled-bg -bottom-0 -right-0" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0 text-left">
                    <div className="font-medium text-sm truncate">
                      {friend.displayName || friend.username}
                    </div>
                    <div className="text-xs text-text-secondary truncate">
                      {friend.status === 'online' ? 'Online' : friend.status}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Pending Requests */}
          {pendingRequests.length > 0 && (
            <>
              <div className="px-2 py-1 mt-4 mb-2">
                <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
                  Pending — {pendingRequests.length}
                </h3>
              </div>
              <div className="space-y-1">
                {pendingRequests.map(request => {
                  const requester = usersById.get(request.requesterId);
                  if (!requester) return null;

                  return (
                    <div
                      key={request.requesterId.toString()}
                      className="w-full px-2 py-2 rounded hover:bg-oled-surface flex items-center gap-2"
                    >
                      <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center text-sm flex-shrink-0">
                        {(requester.displayName || requester.username).charAt(0).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-sm truncate">
                          {requester.displayName || requester.username}
                        </div>
                        <div className="text-xs text-text-secondary">Incoming Friend Request</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex items-center justify-center text-text-secondary">
        <div className="text-center">
          <p className="text-lg mb-2">No conversation selected</p>
          <p className="text-sm">Select a friend to start messaging</p>
        </div>
      </div>
    </div>
  );
}
