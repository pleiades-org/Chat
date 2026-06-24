import { useCallback, useEffect, useState } from 'react';
import { useSpacetimeDB, useTable } from 'spacetimedb/react';
import { tables } from '../module_bindings';
import ServerSidebar from './ServerSidebar';
import ChannelSidebar from './ChannelSidebar';
import FriendsSidebar from './FriendsSidebar';
import MainContent from './MainContent';
import RightSidebar from './RightSidebar';
import GlobalUserPanel from './GlobalUserPanel';
import { useServerChannelMemory } from '../stores/uiStores';
import { useUI } from '../contexts/UIContext';

type View = 'home' | 'feed' | 'lfg' | 'calendar' | 'discovery' | 'server' | 'server-events' | 'server-members' | 'server-lfg';

export default function Layout() {
  const [currentView, setCurrentView] = useState<View>('home');
  const [selectedServerId, setSelectedServerId] = useState<bigint | null>(null);
  const [selectedChannelId, setSelectedChannelId] = useState<bigint | null>(null);
  const [selectedConversationId, setSelectedConversationId] = useState<bigint | null>(null);
  const [rightSidebarCollapsed, setRightSidebarCollapsed] = useState(false);
  const [isMobile, setIsMobile] = useState<boolean>(() => window.innerWidth < 768);
  const [showMobileNavigation, setShowMobileNavigation] = useState(false);
  const [showMobileMembers, setShowMobileMembers] = useState(false);
  const conn = useSpacetimeDB();
  const { isActive: connected } = conn;
  const { setProfileConversationStarter } = useUI();

  // Channel memory for servers
  const { setLastChannel, getLastChannel } = useServerChannelMemory();
  const [channels] = useTable(tables.channel);

  // When server changes, try to restore the last channel
  useEffect(() => {
    if (selectedServerId && !selectedChannelId) {
      const lastChannel = getLastChannel(selectedServerId);
      if (lastChannel) {
        // Verify the channel still exists
        const channelExists = [...channels].some(c => c.id === lastChannel && c.serverId === selectedServerId);
        if (channelExists) {
          setSelectedChannelId(lastChannel);
        }
      }
    }
  }, [selectedServerId, channels]);

  // Save channel selection to memory
  useEffect(() => {
    if (selectedServerId && selectedChannelId) {
      setLastChannel(selectedServerId, selectedChannelId);
    }
  }, [selectedServerId, selectedChannelId]);

  // Keep layout mode in sync with viewport width.
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Ensure mobile drawers close when returning to desktop layout.
  useEffect(() => {
    if (!isMobile) {
      setShowMobileNavigation(false);
      setShowMobileMembers(false);
    }
  }, [isMobile]);

  useEffect(() => {
    if (showMobileMembers && (currentView !== 'server' || !selectedServerId)) {
      setShowMobileMembers(false);
    }
  }, [showMobileMembers, currentView, selectedServerId]);

  const handleServerSelect = (id: bigint) => {
    setSelectedServerId(id);
    setCurrentView('server');
    // Don't reset channel - let the effect above restore it
    setSelectedChannelId(null);
    if (isMobile) {
      setShowMobileNavigation(false);
    }
  };

  const handleViewChange = (view: View) => {
    setCurrentView(view);
  };
  const handleProfileConversationStart = useCallback((conversationId: bigint) => {
    setSelectedConversationId(conversationId);
    setCurrentView('home');
    if (isMobile) {
      setShowMobileNavigation(false);
      setShowMobileMembers(false);
    }
  }, [isMobile]);

  useEffect(() => {
    setProfileConversationStarter(() => handleProfileConversationStart);
    return () => setProfileConversationStarter(null);
  }, [handleProfileConversationStart, setProfileConversationStarter]);

  const mobileHasSidebarColumn = currentView !== 'feed' && currentView !== 'lfg' && currentView !== 'discovery';

  if (!connected) {
    return (
      <div className="flex items-center justify-center h-screen bg-oled-bg text-text-primary">
        <div className="text-center">
          <div className="animate-pulse text-accent text-xl mb-2">Connecting to SpacetimeDB...</div>
          <div className="text-text-secondary text-sm">Please wait</div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-dvh md:h-screen bg-oled-bg text-text-primary overflow-hidden">
      {!isMobile && (
        <>
          {/* Left Server Sidebar (Discord-style) */}
          <ServerSidebar
            currentView={currentView}
            selectedServerId={selectedServerId}
            onViewChange={handleViewChange}
            onServerSelect={handleServerSelect}
          />

          {/* Channel/DM Sidebar or Friends Sidebar */}
          {currentView === 'home' ? (
            <FriendsSidebar
              selectedConversationId={selectedConversationId}
              onConversationSelect={(id) => {
                setSelectedConversationId(id);
              }}
            />
          ) : (currentView === 'feed' || currentView === 'lfg' || currentView === 'discovery') ? null : (
            <ChannelSidebar
              serverId={selectedServerId}
              selectedChannel={selectedChannelId}
              currentView={currentView}
              onViewChange={handleViewChange}
              onChannelSelect={(channelId) => {
                setSelectedChannelId(channelId);
                setCurrentView('server');
              }}
              onConversationSelect={(id) => {
                setSelectedConversationId(id);
                setCurrentView('home');
              }}
            />
          )}
        </>
      )}

      {/* Main Content Area */}
      <MainContent
        currentView={currentView}
        selectedServerId={selectedServerId}
        selectedChannelId={selectedChannelId}
        selectedConversationId={selectedConversationId}
        onViewChange={handleViewChange}
        onConversationSelect={(id) => {
          setSelectedConversationId(id);
          setCurrentView('home');
        }}
        onNavigateToChannel={(serverId, channelId) => {
          setSelectedServerId(serverId);
          setSelectedChannelId(channelId);
          setCurrentView('server');
        }}
        onNavigateToGlobalFeed={() => {
          setCurrentView('feed');
          setSelectedServerId(null);
          setSelectedChannelId(null);
        }}
        onNavigateToLfg={(serverId) => {
          if (serverId) {
            setSelectedServerId(serverId);
            setCurrentView('server-lfg');
            return;
          }

          setSelectedServerId(null);
          setCurrentView('lfg');
        }}
        onOpenServer={(serverId) => {
          setSelectedServerId(serverId);
          setSelectedChannelId(null);
          setCurrentView('server');
        }}
        rightSidebarCollapsed={rightSidebarCollapsed}
        onToggleRightSidebar={() => setRightSidebarCollapsed(!rightSidebarCollapsed)}
        isMobile={isMobile}
        onOpenMobileNavigation={() => setShowMobileNavigation(true)}
        onOpenMobileMembers={() => setShowMobileMembers(true)}
      />

      {!isMobile && (
        <RightSidebar
          currentView={currentView}
          selectedServerId={selectedServerId}
          isCollapsed={rightSidebarCollapsed}
          onToggle={() => setRightSidebarCollapsed(!rightSidebarCollapsed)}
        />
      )}

      {isMobile && showMobileNavigation && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setShowMobileNavigation(false)}
            aria-label="Close navigation"
          />
          <div className="absolute inset-y-0 left-0 flex max-w-[calc(100%-1rem)] mobile-drawer-left-animate">
            <ServerSidebar
              currentView={currentView}
              selectedServerId={selectedServerId}
              onViewChange={(view) => {
                setCurrentView(view);
                if (view !== 'server') {
                  setShowMobileNavigation(false);
                }
              }}
              onServerSelect={handleServerSelect}
            />

            {currentView === 'home' ? (
              <FriendsSidebar
                selectedConversationId={selectedConversationId}
                onConversationSelect={(id) => {
                  setSelectedConversationId(id);
                  setShowMobileNavigation(false);
                }}
              />
            ) : (currentView === 'feed' || currentView === 'lfg' || currentView === 'discovery') ? null : (
              <ChannelSidebar
                serverId={selectedServerId}
                selectedChannel={selectedChannelId}
                currentView={currentView}
                onViewChange={(view) => {
                  setCurrentView(view);
                  setShowMobileNavigation(false);
                }}
                onChannelSelect={(channelId) => {
                  setSelectedChannelId(channelId);
                  setCurrentView('server');
                  setShowMobileNavigation(false);
                }}
                onConversationSelect={(id) => {
                  setSelectedConversationId(id);
                  setCurrentView('home');
                  setShowMobileNavigation(false);
                }}
              />
            )}
          </div>
        </div>
      )}

      {isMobile && showMobileMembers && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setShowMobileMembers(false)}
            aria-label="Close members list"
          />
          <div className="absolute inset-y-0 right-0 mobile-drawer-right-animate">
            <RightSidebar
              currentView={currentView}
              selectedServerId={selectedServerId}
              isCollapsed={false}
              onToggle={() => setShowMobileMembers(false)}
            />
          </div>
        </div>
      )}

      {/* Global User Panel - Discord-style bottom left */}
      <GlobalUserPanel showOnMobile={showMobileNavigation && mobileHasSidebarColumn} />
    </div>
  );
}
