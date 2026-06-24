import { useState } from 'react';
import { useTable } from 'spacetimedb/react';
import { tables } from '../../module_bindings';
import { useUsersMap } from '../../hooks/useLookupMaps';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useReducers } from '../../hooks/useDb';
import SettingsModal from '../SettingsModal';

interface ProfileViewProps {
  userId?: bigint | null;
  onClose?: () => void;
}

export default function ProfileView({ userId, onClose }: ProfileViewProps = {}) {
  const [users] = useTable(tables.user);
  const [friendships] = useTable(tables.friendship);
  const [servers] = useTable(tables.server);
  const [serverMembers] = useTable(tables.serverMember);
  const [posts] = useTable(tables.post);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const usersById = useUsersMap(users);
  const myUser = useCurrentUser(users);
  const reducers = useReducers();
  if (!myUser) return null;

  // If userId is provided, show that user's profile, otherwise show own profile
  const profileUser = userId ? usersById.get(userId) : myUser;
  if (!profileUser) return null;

  const isOwnProfile = profileUser.id === myUser.id;

  // Get friends (of the profile user)
  const friendIds = new Set<bigint>();
  [...friendships].forEach(f => {
    if (f.status === 'accepted') {
      if (f.requesterId === profileUser.id) friendIds.add(f.requesteeId);
      if (f.requesteeId === profileUser.id) friendIds.add(f.requesterId);
    }
  });
  const friends = [...users].filter(u => friendIds.has(u.id));

  // Get pending requests (only show if own profile)
  const pendingRequests = isOwnProfile
    ? [...friendships].filter(f => f.requesteeId === myUser.id && f.status === 'pending')
    : [];

  // Get servers (of the profile user)
  const userServerIds = new Set(
    [...serverMembers]
      .filter(m => m.userId === profileUser.id)
      .map(m => m.serverId)
  );
  const userServers = [...servers].filter(s => userServerIds.has(s.id));

  // Get posts (of the profile user)
  const userPosts = [...posts].filter(p => p.authorId === profileUser.id);

  const handleAcceptFriend = (requesterId: bigint) => {
    if (reducers) {
      reducers.acceptFriendRequest({ requesterId });
    }
  };

  const handleDeclineFriend = (requesterId: bigint) => {
    if (reducers) {
      reducers.declineFriendRequest({ requesterId });
    }
  };

  return (
    <div className="flex-1 overflow-y-auto scrollbar-thin">
      <div className="max-w-4xl mx-auto p-6">
        {/* Profile Header with Banner */}
        <div className="bg-oled-surface border border-oled-border rounded-lg overflow-hidden mb-6">
          {/* Header Banner */}
          <div className="h-32 bg-gradient-to-r from-accent via-purple-600 to-pink-500 relative">
            {(profileUser as any).headerUrl && (
              <img
                src={(profileUser as any).headerUrl}
                alt={`${profileUser.displayName || profileUser.username} profile header`}
                className="w-full h-full object-cover"
              />
            )}
          </div>

          {/* Profile Info */}
          <div className="px-6 pb-6">
            {/* Avatar - positioned to overlap banner */}
            <div className="flex items-end justify-between -mt-12 mb-4 relative z-10">
              <div className="w-24 h-24 rounded-full bg-oled-surface border-4 border-oled-surface flex items-center justify-center text-3xl font-bold overflow-hidden shadow-lg">
                {profileUser.avatarUrl ? (
                  <img
                    src={profileUser.avatarUrl}
                    alt={profileUser.displayName || profileUser.username}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-accent/20 flex items-center justify-center">
                    {(profileUser.displayName || profileUser.username).charAt(0).toUpperCase()}
                  </div>
                )}
              </div>
              {isOwnProfile ? (
                <button
                  onClick={() => setShowSettingsModal(true)}
                  className="px-4 py-2 bg-oled-bg border border-oled-border rounded hover:bg-oled-surface transition-colors mt-14"
                >
                  Edit Profile
                </button>
              ) : onClose && (
                <button
                  onClick={onClose}
                  className="px-4 py-2 bg-oled-bg border border-oled-border rounded hover:bg-oled-surface transition-colors mt-14"
                >
                  Close
                </button>
              )}
            </div>

            {/* Name and Status */}
            <div className="mb-4">
              <h1 className="text-2xl font-bold">{profileUser.displayName || profileUser.username}</h1>
              <p className="text-text-secondary">@{profileUser.username}</p>
              <div className="flex items-center gap-2 mt-2">
                <span className={`w-2 h-2 rounded-full ${profileUser.status === 'online' ? 'bg-success' :
                  profileUser.status === 'idle' ? 'bg-warning' :
                    profileUser.status === 'dnd' ? 'bg-error' :
                      'bg-text-muted'
                  }`} />
                <span className="text-sm text-text-secondary capitalize">{profileUser.status}</span>
              </div>
            </div>

            {/* Bio */}
            {profileUser.bio && (
              <p className="text-text-primary">{profileUser.bio}</p>
            )}
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-4 mb-6">
          <div className="bg-oled-surface border border-oled-border rounded-lg p-4 text-center">
            <div className="text-2xl font-bold">{friends.length}</div>
            <div className="text-sm text-text-secondary">Friends</div>
          </div>
          <div className="bg-oled-surface border border-oled-border rounded-lg p-4 text-center">
            <div className="text-2xl font-bold">{userServers.length}</div>
            <div className="text-sm text-text-secondary">Servers</div>
          </div>
          <div className="bg-oled-surface border border-oled-border rounded-lg p-4 text-center">
            <div className="text-2xl font-bold">{userPosts.length}</div>
            <div className="text-sm text-text-secondary">Posts</div>
          </div>
        </div>

        {/* Pending Friend Requests */}
        {pendingRequests.length > 0 && (
          <div className="bg-oled-surface border border-oled-border rounded-lg p-4 mb-6">
            <h2 className="font-semibold mb-3">Pending Friend Requests ({pendingRequests.length})</h2>
            <div className="space-y-2">
              {pendingRequests.map(request => {
                const requester = usersById.get(request.requesterId);
                if (!requester) return null;

                return (
                  <div key={request.requesterId.toString()} className="flex items-center justify-between p-2 bg-oled-bg rounded">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-xs">
                        {(requester.displayName || requester.username).charAt(0).toUpperCase()}
                      </div>
                      <span>{requester.displayName || requester.username}</span>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleAcceptFriend(request.requesterId)}
                        className="px-3 py-1 bg-success text-white rounded text-sm hover:opacity-90"
                      >
                        Accept
                      </button>
                      <button
                        onClick={() => handleDeclineFriend(request.requesterId)}
                        className="px-3 py-1 bg-oled-bg border border-oled-border rounded text-sm hover:bg-oled-surface"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Servers */}
        <div className="bg-oled-surface border border-oled-border rounded-lg p-6 mb-6">
          <h2 className="font-semibold mb-4">{isOwnProfile ? 'My Servers' : 'Servers'}</h2>
          <div className="grid grid-cols-2 gap-4">
            {userServers.map(server => (
              <div key={server.id.toString()} className="bg-oled-bg border border-oled-border rounded p-4">
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center text-sm font-bold">
                    {server.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold truncate">{server.name}</h3>
                    {server.description && (
                      <p className="text-xs text-text-secondary truncate">{server.description}</p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Add Friend */}
        <div className="bg-oled-surface border border-oled-border rounded-lg p-6">
          <h2 className="font-semibold mb-4">Add Friend</h2>
          <AddFriendForm />
        </div>
      </div>

      {showSettingsModal && isOwnProfile && (
        <SettingsModal
          initialTab="profile"
          onClose={() => setShowSettingsModal(false)}
        />
      )}
    </div>
  );
}

function AddFriendForm() {
  const [users] = useTable(tables.user);
  const [friendships] = useTable(tables.friendship);
  const [searchQuery, setSearchQuery] = useState('');
  const myUser = useCurrentUser(users);
  const reducers = useReducers();
  if (!myUser) return null;

  // Get existing friendships
  const existingFriendships = new Set<string>();
  [...friendships].forEach(f => {
    if (f.requesterId === myUser.id) {
      existingFriendships.add(`${f.requesterId}-${f.requesteeId}`);
    }
    if (f.requesteeId === myUser.id) {
      existingFriendships.add(`${f.requesterId}-${f.requesteeId}`);
    }
  });

  // Search users
  const searchResults = searchQuery.trim()
    ? [...users]
      .filter(u => u.id !== myUser.id)
      .filter(u => {
        const query = searchQuery.toLowerCase();
        return (
          u.username.toLowerCase().includes(query) ||
          (u.displayName && u.displayName.toLowerCase().includes(query))
        );
      })
      .slice(0, 5)
    : [];

  const handleSendRequest = (userId: bigint) => {
    if (reducers) {
      reducers.sendFriendRequest({ requesteeId: userId });
    }
    setSearchQuery('');
  };

  const hasRequest = (userId: bigint) => {
    return existingFriendships.has(`${myUser.id}-${userId}`) ||
      existingFriendships.has(`${userId}-${myUser.id}`);
  };

  return (
    <div>
      <input
        type="text"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        className="w-full bg-oled-bg border border-oled-border rounded px-3 py-2 focus:outline-none focus:border-accent mb-4"
        placeholder="Search by username or display name..."
      />
      {searchResults.length > 0 && (
        <div className="space-y-2">
          {searchResults.map(user => (
            <div
              key={user.id.toString()}
              className="flex items-center justify-between p-2 bg-oled-bg rounded"
            >
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-xs">
                  {(user.displayName || user.username).charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="font-medium">{user.displayName || user.username}</div>
                  <div className="text-xs text-text-secondary">@{user.username}</div>
                </div>
              </div>
              {hasRequest(user.id) ? (
                <span className="text-xs text-text-secondary">Request sent</span>
              ) : (
                <button
                  onClick={() => handleSendRequest(user.id)}
                  className="px-3 py-1 bg-accent text-white rounded text-sm hover:bg-accent-hover"
                >
                  Add Friend
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
