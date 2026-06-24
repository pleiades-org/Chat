import { useState } from 'react';
import { useTable, useSpacetimeDB } from 'spacetimedb/react';
import { tables } from '../module_bindings';
import { useModalBehavior } from '../hooks/useModalBehavior';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useReducers } from '../hooks/useDb';

type View = 'home' | 'feed' | 'lfg' | 'calendar' | 'discovery' | 'server' | 'server-events' | 'server-members' | 'server-lfg';

interface ServerSidebarProps {
  currentView: View;
  selectedServerId: bigint | null;
  onViewChange: (view: View) => void;
  onServerSelect: (id: bigint) => void;
}

export default function ServerSidebar({
  currentView,
  selectedServerId,
  onViewChange,
  onServerSelect,
}: ServerSidebarProps) {
  const [servers] = useTable(tables.server);
  const [serverMembers] = useTable(tables.serverMember);
  const [users] = useTable(tables.user);
  const [showCreateServer, setShowCreateServer] = useState(false);
  const myUser = useCurrentUser(users);

  // Get servers I'm a member of
  const myServerIds = new Set<bigint>();
  if (myUser) {
    [...serverMembers]
      .filter(m => m.userId === myUser.id)
      .forEach(m => myServerIds.add(m.serverId));
  }

  // Only show servers the user is a member of in the sidebar.
  const myServers = myUser ? [...servers].filter(s => myServerIds.has(s.id)) : [];

  return (
    <>
      <div className="w-16 bg-oled-surface flex flex-col items-center py-2 gap-2 overflow-y-auto overflow-x-hidden [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden border-r border-oled-border">
        {/* Home Button */}
        <TooltipButton
          onClick={() => {
            onViewChange('home');
            // Don't call onServerSelect with null, just change view
          }}
          isActive={currentView === 'home' && !selectedServerId}
          tooltip="Home"
        >
          <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
            <path d="M10.707 2.293a1 1 0 00-1.414 0l-7 7a1 1 0 001.414 1.414L4 10.414V17a1 1 0 001 1h2a1 1 0 001-1v-2a1 1 0 011-1h2a1 1 0 011 1v2a1 1 0 001 1h2a1 1 0 001-1v-6.586l.293.293a1 1 0 001.414-1.414l-7-7z" />
          </svg>
        </TooltipButton>

        {/* Feed Button */}
        <TooltipButton
          onClick={() => onViewChange('feed')}
          isActive={currentView === 'feed'}
          tooltip="Global Feed"
        >
          <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
            <path d="M2 5a2 2 0 012-2h7a2 2 0 012 2v4a2 2 0 01-2 2H9l-3 3v-3H4a2 2 0 01-2-2V5z" />
            <path d="M15 7v2a4 4 0 01-4 4H9.828l-1.766 1.767c.28.149.599.233.938.233h2l3 3v-3h2a2 2 0 002-2V9a2 2 0 00-2-2h-1z" />
          </svg>
        </TooltipButton>

        {/* Global LFG Button */}
        <TooltipButton
          onClick={() => onViewChange('lfg')}
          isActive={currentView === 'lfg'}
          tooltip="Global Looking For Group"
        >
          <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M13 6a3 3 0 11-6 0 3 3 0 016 0zM18 8a2 2 0 11-4 0 2 2 0 014 0zM14 15a4 4 0 00-8 0v3h8v-3zM6 8a2 2 0 11-4 0 2 2 0 014 0zM16 18v-3a5.972 5.972 0 00-.75-2.906A3.005 3.005 0 0119 15v3h-3zM4.75 12.094A5.973 5.973 0 004 15v3H1v-3a3 3 0 013.75-2.906z" clipRule="evenodd" />
          </svg>
        </TooltipButton>

        {/* Global Calendar Button */}
        <TooltipButton
          onClick={() => onViewChange('calendar')}
          isActive={currentView === 'calendar'}
          tooltip="Global Calendar"
        >
          <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M6 2a1 1 0 00-1 1v1H4a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V6a2 2 0 00-2-2h-1V3a1 1 0 10-2 0v1H7V3a1 1 0 00-1-1zm0 5a1 1 0 000 2h8a1 1 0 100-2H6z" clipRule="evenodd" />
          </svg>
        </TooltipButton>

        {/* Divider */}
        <div className="w-8 h-0.5 bg-oled-border rounded-full my-1" />

        {/* My Servers */}
        <div className="flex flex-col gap-2 w-full items-center">
          {myServers.map(server => (
            <TooltipButton
              key={server.id.toString()}
              onClick={() => {
                onServerSelect(server.id);
                onViewChange('server');
              }}
              isActive={selectedServerId === server.id}
              tooltip={server.name}
              showIndicator={true}
            >
              {server.iconUrl ? (
                <img src={server.iconUrl} alt={server.name} className="w-full h-full object-cover rounded-md bg-oled-bg" />
              ) : (
                <span className="font-bold">{server.name.charAt(0).toUpperCase()}</span>
              )}
            </TooltipButton>
          ))}
        </div>

        <div className="mt-auto flex flex-col items-center gap-2">
          {/* Divider */}
          <div className="w-8 h-0.5 bg-oled-border rounded-full my-1" />

          {/* Discovery Button */}
          <TooltipButton
            onClick={() => onViewChange('discovery')}
            isActive={currentView === 'discovery'}
            tooltip="Discover Public Servers"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 2l2.7 5.47L20 10.2l-4 3.9.95 5.55L12 16.9 7.05 19.65 8 14.1l-4-3.9 5.3-.73L12 2z" />
            </svg>
          </TooltipButton>

          {/* Create Server Button */}
          <TooltipButton
            onClick={() => setShowCreateServer(true)}
            tooltip="Create Server"
            variant="success"
          >
            <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z" clipRule="evenodd" />
            </svg>
          </TooltipButton>
        </div>
      </div>

      {showCreateServer && (
        <CreateServerModal
          onClose={() => setShowCreateServer(false)}
        />
      )}
    </>
  );
}

// Tooltip Button Component
function TooltipButton({
  children,
  onClick,
  isActive,
  tooltip,
  showIndicator = false,
  isNotMember = false,
  variant = 'default',
}: {
  children: React.ReactNode;
  onClick: () => void;
  isActive?: boolean;
  tooltip: string;
  showIndicator?: boolean;
  isNotMember?: boolean;
  variant?: 'default' | 'success';
}) {
  return (
    <div className="relative group">
      <button
        onClick={onClick}
        className={`w-12 h-12 rounded-lg flex items-center justify-center transition-all relative ${isActive
          ? 'bg-accent text-white rounded-lg'
          : variant === 'success'
            ? 'bg-oled-bg hover:bg-success/20 text-success hover:rounded-lg'
            : isNotMember
              ? 'bg-oled-bg hover:bg-warning/20 text-text-secondary hover:text-warning hover:rounded-lg opacity-60'
              : 'bg-oled-bg hover:bg-accent/20 text-text-secondary hover:text-accent hover:rounded-lg'
          }`}
      >
        {children}
        {isActive && showIndicator && (
          <div className="absolute -left-2 w-1 h-8 bg-white rounded-lg" />
        )}
        {isNotMember && (
          <div className="absolute -top-0.5 -right-0.5 w-3 h-3 bg-warning rounded-full border-2 border-oled-surface" />
        )}
      </button>
      {/* Tooltip */}
      <div className="absolute left-full ml-2 top-1/2 -translate-y-1/2 px-2 py-1 bg-oled-surface border border-oled-border rounded text-xs whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity z-50">
        {tooltip}
        <div className="absolute right-full top-1/2 -translate-y-1/2 w-0 h-0 border-t-4 border-t-transparent border-r-4 border-r-oled-border border-b-4 border-b-transparent" />
      </div>
    </div>
  );
}

function CreateServerModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const conn = useSpacetimeDB();
  const reducers = useReducers();
  useModalBehavior(onClose);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    if (!conn.isActive) {
      alert('Not connected to database. Please wait for connection.');
      return;
    }

    if (!reducers) {
      alert('Database connection not available. Please refresh the page.');
      return;
    }

    try {
      // SpacetimeDB option types use undefined for "no value"
      const params = {
        name: name.trim(),
        description: description.trim() || undefined,
        iconUrl: undefined,
        isPublic: isPublic,
      };

      console.log('Calling createServer reducer with params:', params);

      reducers.createServer(params);

      console.log('Server creation request sent successfully');
      onClose();
    } catch (error) {
      console.error('Error creating server:', error);
      alert(`Failed to create server: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-end md:items-center justify-center z-50 md:p-4" onClick={onClose}>
      <div
        className="bg-oled-surface border border-oled-border rounded-t-2xl md:rounded-lg p-4 md:p-6 w-full md:max-w-2xl max-h-[96dvh] overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-6 mobile-sheet-animate"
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
