import { useState } from 'react';
import { tables } from '../module_bindings';
import { useTable } from 'spacetimedb/react';
import { useModalBehavior } from '../hooks/useModalBehavior';
import { useUsersMap } from '../hooks/useLookupMaps';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useReducers } from '../hooks/useDb';

type View = 'global' | 'server' | 'dms' | 'profile';

interface SidebarProps {
  currentView: View;
  selectedServerId: bigint | null;
  selectedConversationId: bigint | null;
  onViewChange: (view: View) => void;
  onServerSelect: (id: bigint) => void;
  onConversationSelect: (id: bigint) => void;
}

export default function Sidebar({
  currentView,
  selectedServerId,
  selectedConversationId,
  onViewChange,
  onServerSelect,
  onConversationSelect,
}: SidebarProps) {
  const [servers] = useTable(tables.server);
  const [serverMembers] = useTable(tables.serverMember);
  const [conversations] = useTable(tables.directConversation);
  const [users] = useTable(tables.user);
  const [friendships] = useTable(tables.friendship);
  const [showCreateServer, setShowCreateServer] = useState(false);
  const usersById = useUsersMap(users);
  const myUser = useCurrentUser(users);
  if (!myUser) return null;

  // Get servers I'm a member of
  const myServerIds = new Set(
    [...serverMembers]
      .filter(m => m.userId === myUser.id)
      .map(m => m.serverId)
  );
  const myServers = [...servers].filter(s => myServerIds.has(s.id));

  // Get conversations I'm part of
  const myConversations = [...conversations].filter(
    c => c.user1Id === myUser.id || c.user2Id === myUser.id
  );

  // Get friends
  const friendIds = new Set<bigint>();
  [...friendships].forEach(f => {
    if (f.status === 'accepted') {
      if (f.requesterId === myUser.id) friendIds.add(f.requesteeId);
      if (f.requesteeId === myUser.id) friendIds.add(f.requesterId);
    }
  });

  return (
    <div className="w-60 bg-oled-bg border-r border-oled-border flex flex-col h-full">
      {/* Global Feed Button */}
      <button
        onClick={() => onViewChange('global')}
        className={`w-full px-4 py-3 text-left hover:bg-oled-surface transition-colors ${currentView === 'global' ? 'bg-oled-surface border-l-2 border-accent' : ''
          }`}
      >
        <div className="flex items-center gap-2">
          <span className="text-xl">🌐</span>
          <span className="font-medium">Global Feed</span>
        </div>
      </button>

      {/* Servers Section */}
      <div className="border-t border-oled-border">
        <div className="px-4 py-2 flex items-center justify-between">
          <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Servers</h3>
          <button
            onClick={() => setShowCreateServer(true)}
            className="text-accent hover:text-accent-hover text-lg"
            title="Create Server"
          >
            +
          </button>
        </div>
        <div className="overflow-y-auto scrollbar-thin flex-1">
          {myServers.map(server => (
            <button
              key={server.id.toString()}
              onClick={() => onServerSelect(server.id)}
              className={`w-full px-4 py-2 text-left hover:bg-oled-surface transition-colors ${currentView === 'server' && selectedServerId === server.id
                ? 'bg-oled-surface border-l-2 border-accent'
                : ''
                }`}
            >
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-xs font-bold">
                  {server.name.charAt(0).toUpperCase()}
                </div>
                <span className="truncate">{server.name}</span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* DMs Section */}
      <div className="border-t border-oled-border flex-1 overflow-hidden flex flex-col">
        <div className="px-4 py-2">
          <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Direct Messages</h3>
        </div>
        <div className="overflow-y-auto scrollbar-thin flex-1">
          {myConversations.map(conv => {
            const otherUserId = conv.user1Id === myUser.id ? conv.user2Id : conv.user1Id;
            const otherUser = usersById.get(otherUserId);
            if (!otherUser) return null;

            const isFriend = friendIds.has(otherUserId);
            if (!isFriend) return null;

            return (
              <button
                key={conv.id.toString()}
                onClick={() => onConversationSelect(conv.id)}
                className={`w-full px-4 py-2 text-left hover:bg-oled-surface transition-colors ${currentView === 'dms' && selectedConversationId === conv.id
                  ? 'bg-oled-surface border-l-2 border-accent'
                  : ''
                  }`}
              >
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-xs relative flex-shrink-0">
                    {(otherUser.displayName || otherUser.username).charAt(0).toUpperCase()}
                    {otherUser.status === 'online' && (
                      <span className="absolute w-2 h-2 bg-success rounded-full border-2 border-oled-bg -bottom-0 -right-0" />
                    )}
                  </div>
                  <span className="truncate">{otherUser.displayName || otherUser.username}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Profile Button */}
      <div className="border-t border-oled-border">
        <button
          onClick={() => onViewChange('profile')}
          className={`w-full px-4 py-3 text-left hover:bg-oled-surface transition-colors ${currentView === 'profile' ? 'bg-oled-surface border-l-2 border-accent' : ''
            }`}
        >
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-xs">
              {myUser.displayName || myUser.username}
            </div>
            <span className="truncate">{myUser.displayName || myUser.username}</span>
          </div>
        </button>
      </div>

      {/* Create Server Modal */}
      {showCreateServer && (
        <CreateServerModal
          onClose={() => setShowCreateServer(false)}
        />
      )}
    </div>
  );
}

function CreateServerModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const reducers = useReducers();
  useModalBehavior(onClose);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    if (!reducers) {
      alert('Not connected to database');
      return;
    }

    reducers.createServer({
      name: name.trim(),
      description: description.trim() || undefined,
      iconUrl: undefined,
      isPublic: isPublic,
    });

    // Note: In a real app, we'd wait for the server to be created
    // For now, we'll just close and let the subscription handle it
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-end md:items-center justify-center z-50 md:p-4" onClick={onClose}>
      <div
        className="bg-oled-surface border border-oled-border rounded-t-2xl md:rounded-lg p-4 md:p-6 w-full md:max-w-md max-h-[92dvh] overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-6 mobile-sheet-animate"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="md:hidden pb-2 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-oled-border" />
        </div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-semibold">Create Server</h2>
          <button onClick={onClose} className="text-text-secondary hover:text-text-primary p-1" aria-label="Close create server modal">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="mb-4">
            <label className="block text-sm font-medium mb-2">Server Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-oled-bg border border-oled-border rounded px-3 py-2 focus:outline-none focus:border-accent"
              placeholder="My Awesome Server"
              autoFocus
            />
          </div>
          <div className="mb-4">
            <label className="block text-sm font-medium mb-2">Description (optional)</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full bg-oled-bg border border-oled-border rounded px-3 py-2 focus:outline-none focus:border-accent"
              rows={3}
              placeholder="What's this server about?"
            />
          </div>
          <div className="mb-4">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
                className="rounded"
              />
              <span className="text-sm">Public server (anyone can join)</span>
            </label>
          </div>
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
              className="px-4 py-2 bg-accent text-white rounded hover:bg-accent-hover transition-colors"
            >
              Create
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
