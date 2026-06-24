import { useTable } from 'spacetimedb/react';
import { tables } from '../module_bindings';
import GlobalFeed from './views/GlobalFeed';
import LFGView from './views/LFGView';
import CalendarView from './views/CalendarView';
import DiscoveryView from './views/DiscoveryView';
import DMsView from './views/DMsView';
import ChannelView from './views/ChannelView';
import MembersView from './views/MembersView';
import ProfileView from './views/ProfileView';
import NotificationsBell from './NotificationsBell';
import GlobalSearch from './GlobalSearch';

type View = 'home' | 'feed' | 'lfg' | 'calendar' | 'discovery' | 'server' | 'server-events' | 'server-members' | 'server-lfg';

interface MainContentProps {
  currentView: View;
  selectedServerId: bigint | null;
  selectedChannelId: bigint | null;
  selectedConversationId: bigint | null;
  onViewChange: (view: View) => void;
  onConversationSelect: (id: bigint) => void;
  onNavigateToChannel: (serverId: bigint, channelId: bigint) => void;
  onNavigateToGlobalFeed: () => void;
  onNavigateToLfg: (serverId?: bigint) => void;
  onOpenServer: (serverId: bigint) => void;
  rightSidebarCollapsed?: boolean;
  onToggleRightSidebar?: () => void;
  isMobile?: boolean;
  onOpenMobileNavigation?: () => void;
  onOpenMobileMembers?: () => void;
}

import { useUI } from '../contexts/UIContext';

export default function MainContent({
  currentView,
  selectedServerId,
  selectedChannelId,
  selectedConversationId,
  onConversationSelect,
  onNavigateToChannel,
  onNavigateToGlobalFeed,
  onNavigateToLfg,
  onOpenServer,
  rightSidebarCollapsed,
  onToggleRightSidebar,
  isMobile = false,
  onOpenMobileNavigation,
  onOpenMobileMembers,
}: MainContentProps) {
  const [channels] = useTable(tables.channel);
  const { headerActions } = useUI();
  // Get channel for header display
  const channel = selectedChannelId !== null ? [...channels].find(c => c.id === selectedChannelId) : null;

  const getChannelIcon = () => {
    if (!channel) return null;
    return channel.channelType === 'voice' ? '🔊' : '#';
  };

  const isServerView = currentView === 'server';
  const hasServer = selectedServerId !== null;
  const hasChannel = selectedChannelId !== null && channel !== null;
  const canOpenMembers = isMobile && isServerView && hasServer;

  const notificationsControl = (
    <NotificationsBell
      onOpenConversation={onConversationSelect}
      onOpenChannel={onNavigateToChannel}
      onOpenGlobalFeed={onNavigateToGlobalFeed}
      onOpenLfg={onNavigateToLfg}
    />
  );

  const searchControl = (
    <GlobalSearch
      selectedServerId={selectedServerId}
      onOpenConversation={onConversationSelect}
      onOpenChannel={onNavigateToChannel}
      onOpenGlobalFeed={onNavigateToGlobalFeed}
      onOpenLfg={onNavigateToLfg}
    />
  );

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-oled-bg min-h-0">
      {/* Discord-style Header Bar */}
      {isServerView && hasServer && hasChannel && (
        <div className="h-12 border-b border-oled-border bg-oled-bg px-4 flex items-center shadow-sm">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            {isMobile && (
              <button
                onClick={onOpenMobileNavigation}
                className="md:hidden p-2 -ml-2 text-text-secondary hover:text-text-primary hover:bg-oled-surface rounded transition-colors"
                title="Open navigation"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            )}
            <span className="text-lg">{getChannelIcon()}</span>
            <span className="font-semibold">{channel?.name}</span>
            {channel?.topic && (
              <>
                <span className="text-text-secondary mx-2">|</span>
                <span className="text-text-secondary text-sm truncate">{channel.topic}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            {searchControl}
            {headerActions}
            {notificationsControl}
          </div>
        </div>
      )}

      {isServerView && hasServer && !hasChannel && (
        <div className="h-12 border-b border-oled-border bg-oled-bg px-4 flex items-center shadow-sm">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            {isMobile && (
              <button
                onClick={onOpenMobileNavigation}
                className="md:hidden p-2 -ml-2 text-text-secondary hover:text-text-primary hover:bg-oled-surface rounded transition-colors"
                title="Open navigation"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            )}
            <span className="font-semibold text-text-secondary flex-1 truncate">Select a channel</span>
          </div>
          <div className="flex items-center gap-2">
            {searchControl}
            {headerActions}
            {notificationsControl}
            {canOpenMembers && (
              <button
                onClick={onOpenMobileMembers}
                className="md:hidden p-2 text-text-secondary hover:text-text-primary hover:bg-oled-surface rounded transition-colors"
                title="Show members"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
              </button>
            )}
          </div>
        </div>
      )}

      {currentView === 'home' && (
        <div className="h-12 border-b border-oled-border bg-oled-bg px-4 flex items-center shadow-sm justify-between">
          <div className="flex items-center gap-2 min-w-0">
            {isMobile && (
              <button
                onClick={onOpenMobileNavigation}
                className="md:hidden p-2 -ml-2 text-text-secondary hover:text-text-primary hover:bg-oled-surface rounded transition-colors"
                title="Open navigation"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            )}
            <span className="font-semibold truncate">{selectedConversationId !== null ? 'Direct Message' : 'My Profile'}</span>
          </div>
          <div className="flex items-center gap-2">
            {searchControl}
            {headerActions}
            {notificationsControl}
          </div>
        </div>
      )}

      {currentView === 'feed' && (
        <div className="h-12 border-b border-oled-border bg-oled-bg px-4 flex items-center shadow-sm justify-between">
          <div className="flex items-center gap-2 min-w-0">
            {isMobile && (
              <button
                onClick={onOpenMobileNavigation}
                className="md:hidden p-2 -ml-2 text-text-secondary hover:text-text-primary hover:bg-oled-surface rounded transition-colors"
                title="Open navigation"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            )}
            <span className="font-semibold truncate">Global Feed</span>
          </div>
          <div className="flex items-center gap-2">
            {searchControl}
            {headerActions}
            {notificationsControl}
          </div>
        </div>
      )}

      {currentView === 'lfg' && (
        <div className="h-12 border-b border-oled-border bg-oled-bg px-4 flex items-center shadow-sm justify-between">
          <div className="flex items-center gap-2 min-w-0">
            {isMobile && (
              <button
                onClick={onOpenMobileNavigation}
                className="md:hidden p-2 -ml-2 text-text-secondary hover:text-text-primary hover:bg-oled-surface rounded transition-colors"
                title="Open navigation"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            )}
            <span className="font-semibold truncate">Looking For Group</span>
          </div>
          <div className="flex items-center gap-2">
            {searchControl}
            {headerActions}
            {notificationsControl}
          </div>
        </div>
      )}

      {currentView === 'calendar' && (
        <div className="h-12 border-b border-oled-border bg-oled-bg px-4 flex items-center shadow-sm justify-between">
          <div className="flex items-center gap-2 min-w-0">
            {isMobile && (
              <button
                onClick={onOpenMobileNavigation}
                className="md:hidden p-2 -ml-2 text-text-secondary hover:text-text-primary hover:bg-oled-surface rounded transition-colors"
                title="Open navigation"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            )}
            <span className="font-semibold truncate">Calendar</span>
          </div>
          <div className="flex items-center gap-2">
            {searchControl}
            {headerActions}
            {notificationsControl}
          </div>
        </div>
      )}

      {currentView === 'discovery' && (
        <div className="h-12 border-b border-oled-border bg-oled-bg px-4 flex items-center shadow-sm justify-between">
          <div className="flex items-center gap-2 min-w-0">
            {isMobile && (
              <button
                onClick={onOpenMobileNavigation}
                className="md:hidden p-2 -ml-2 text-text-secondary hover:text-text-primary hover:bg-oled-surface rounded transition-colors"
                title="Open navigation"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            )}
            <span className="font-semibold truncate">Discovery</span>
          </div>
          <div className="flex items-center gap-2">
            {searchControl}
            {headerActions}
            {notificationsControl}
          </div>
        </div>
      )}

      {/* Server Special Views Headers */}
      {currentView === 'server-events' && (
        <div className="h-12 border-b border-oled-border bg-oled-bg px-4 flex items-center shadow-sm justify-between">
          <div className="flex items-center gap-2 min-w-0">
            {isMobile && (
              <button
                onClick={onOpenMobileNavigation}
                className="md:hidden p-2 -ml-2 text-text-secondary hover:text-text-primary hover:bg-oled-surface rounded transition-colors"
                title="Open navigation"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            )}
            <span className="font-semibold truncate">Events</span>
          </div>
          <div className="flex items-center gap-2">
            {searchControl}
            {headerActions}
            {notificationsControl}
          </div>
        </div>
      )}
      {currentView === 'server-members' && (
        <div className="h-12 border-b border-oled-border bg-oled-bg px-4 flex items-center shadow-sm justify-between">
          <div className="flex items-center gap-2 min-w-0">
            {isMobile && (
              <button
                onClick={onOpenMobileNavigation}
                className="md:hidden p-2 -ml-2 text-text-secondary hover:text-text-primary hover:bg-oled-surface rounded transition-colors"
                title="Open navigation"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            )}
            <span className="font-semibold truncate">Members</span>
          </div>
          <div className="flex items-center gap-2">
            {searchControl}
            {headerActions}
            {notificationsControl}
          </div>
        </div>
      )}
      {currentView === 'server-lfg' && (
        <div className="h-12 border-b border-oled-border bg-oled-bg px-4 flex items-center shadow-sm justify-between">
          <div className="flex items-center gap-2 min-w-0">
            {isMobile && (
              <button
                onClick={onOpenMobileNavigation}
                className="md:hidden p-2 -ml-2 text-text-secondary hover:text-text-primary hover:bg-oled-surface rounded transition-colors"
                title="Open navigation"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            )}
            <span className="font-semibold truncate">Looking For Group</span>
          </div>
          <div className="flex items-center gap-2">
            {searchControl}
            {headerActions}
            {notificationsControl}
          </div>
        </div>
      )}

      {/* Content Area */}
      <div className="flex-1 overflow-hidden flex flex-col min-h-0">
        {currentView === 'home' && (
          selectedConversationId !== null ? (
            <DMsView conversationId={selectedConversationId} />
          ) : (
            <ProfileView />
          )
        )}
        {currentView === 'feed' && <GlobalFeed />}
        {isServerView && hasServer && hasChannel && selectedChannelId !== null && (
          <ChannelView channelId={selectedChannelId} />
        )}
        {isServerView && hasServer && !hasChannel && (
          <div className="flex-1 flex items-center justify-center text-text-secondary">
            <div className="text-center">
              <p>Select a channel or menu item to get started</p>
            </div>
          </div>
        )}
        {currentView === 'lfg' && <LFGView />}
        {currentView === 'calendar' && <CalendarView />}
        {currentView === 'discovery' && <DiscoveryView onOpenServer={onOpenServer} />}

        {/* Server Special Views Content */}
        {currentView === 'server-events' && <CalendarView serverId={selectedServerId} />}
        {currentView === 'server-lfg' && <LFGView serverId={selectedServerId} />}
        {currentView === 'server-members' && selectedServerId !== null && (
          <MembersView serverId={selectedServerId} />
        )}
      </div>
    </div>
  );
}
