import { useState, useRef, useEffect, useMemo } from 'react';
import { useTable } from 'spacetimedb/react';
import { tables } from '../module_bindings';
import { useVoice } from '../contexts/VoiceContext';
import { useAudioActivity } from '../hooks/useAudioActivity';
import { useModalBehavior } from '../hooks/useModalBehavior';
import { useContextMenu } from './ContextMenu';
import InviteModal from './InviteModal';
import ServerSettingsModal, { PERMISSIONS } from './ServerSettingsModal';
import ChannelSettingsModal from './ChannelSettingsModal';
import { getChannelPermissions, hasServerPermission, PERMISSION_ALL } from '../utils/permissions';
import { useUsersMap } from '../hooks/useLookupMaps';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useReducers } from '../hooks/useDb';
import ChannelTypeIcon from './ChannelTypeIcon';
import { type ChannelType, CHANNEL_TYPES, CHANNEL_TYPE_LABELS, CHANNEL_TYPE_DESCRIPTIONS, isVoiceChannel } from '../constants/channelTypes';

type View = 'home' | 'feed' | 'lfg' | 'calendar' | 'discovery' | 'server' | 'server-events' | 'server-members' | 'server-lfg';

interface ChannelSidebarProps {
  serverId: bigint | null;
  selectedChannel: bigint | null;
  currentView: View;
  onViewChange: (view: View) => void;
  onChannelSelect: (channelId: bigint) => void;
  onConversationSelect?: (id: bigint) => void;
}

export default function ChannelSidebar({
  serverId,
  selectedChannel,
  currentView,
  onViewChange,
  onChannelSelect,
  onConversationSelect,
}: ChannelSidebarProps) {
  const [servers] = useTable(tables.server);
  const [channels] = useTable(tables.channel);
  const [categories] = useTable(tables.category);
  const [conversations] = useTable(tables.directConversation);
  const [users] = useTable(tables.user);
  const [friendships] = useTable(tables.friendship);
  const [voiceStates] = useTable(tables.voiceState);
  const [serverMembers] = useTable(tables.serverMember);
  const [roles] = useTable(tables.role);
  const [memberRoles] = useTable(tables.memberRole);
  const [permissionOverrides] = useTable(tables.channelPermissionOverride);
  const [showCreateChannel, setShowCreateChannel] = useState(false);
  const [showCreateCategory, setShowCreateCategory] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showServerSettings, setShowServerSettings] = useState(false);
  const [channelSettingsChannelId, setChannelSettingsChannelId] = useState<bigint | null>(null);
  const [showServerDropdown, setShowServerDropdown] = useState(false);
  const [draggedChannelId, setDraggedChannelId] = useState<bigint | null>(null);
  const [draggedCategoryId, setDraggedCategoryId] = useState<bigint | null>(null);
  const [dragOverChannelId, setDragOverChannelId] = useState<bigint | null>(null);
  const [dragOverCategoryId, setDragOverCategoryId] = useState<bigint | null>(null);
  const [isDragOverUncategorized, setIsDragOverUncategorized] = useState(false);
  const { openContextMenu, ContextMenuComponent } = useContextMenu();
  const dropdownRef = useRef<HTMLDivElement>(null);
  const usersById = useUsersMap(users);
  const myUser = useCurrentUser(users);
  const reducers = useReducers();
  const channelsById = useMemo(() => new Map([...channels].map(channel => [channel.id, channel])), [channels]);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowServerDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  if (!myUser) return null;



  // If no server selected, show DMs
  if (!serverId) {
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
      <div className="w-60 bg-oled-surface flex flex-col h-full border-r border-oled-border" onContextMenu={event => handleSidebarContextMenu(event)}>
        {/* Header */}
        <div className="h-12 px-4 border-b border-oled-border flex items-center shadow-sm">
          <input
            type="text"
            placeholder="Find or start a conversation"
            className="w-full bg-oled-surface border border-oled-border rounded px-3 py-1.5 text-sm focus:outline-none focus:border-accent"
          />
        </div>

        {/* DM List */}
        <div className="flex-1 overflow-y-auto [&::-webkit-scrollbar]:hidden p-2">
          <div className="px-2 py-1 mb-2">
            <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wider">DIRECT MESSAGES</h3>
          </div>
          {myConversations.map(conv => {
            const otherUserId = conv.user1Id === myUser.id ? conv.user2Id : conv.user1Id;
            const otherUser = usersById.get(otherUserId);
            if (!otherUser) return null;

            const isFriend = friendIds.has(otherUserId);
            if (!isFriend) return null;

            return (
              <button
                key={conv.id.toString()}
                onClick={() => onConversationSelect?.(conv.id)}
                className="w-full px-2 py-1.5 rounded hover:bg-oled-surface flex items-center gap-2 group"
              >
                <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-xs relative flex-shrink-0">
                  {(otherUser.displayName || otherUser.username).charAt(0).toUpperCase()}
                  {otherUser.status === 'online' && (
                    <span className="absolute w-2 h-2 bg-success rounded-full border-2 border-oled-bg -bottom-0 -right-0" />
                  )}
                </div>
                <span className="text-sm truncate">{otherUser.displayName || otherUser.username}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Server channels view
  const server = [...servers].find(s => s.id === serverId);
  if (!server) return null;

  // Check if user is a member
  const serverMember = [...serverMembers].find(m => m.serverId === serverId && m.userId === myUser.id);
  const isMember = !!serverMember;
  const isOwner = server.ownerId === myUser.id;

  const serverRoles = [...roles].filter(role => role.serverId === serverId);
  const serverMemberRoles = [...memberRoles].filter(entry => entry.serverId === serverId);
  const serverMemberRows = [...serverMembers].filter(entry => entry.serverId === serverId);
  const serverOverrides = [...permissionOverrides].filter(entry => {
    const channel = channelsById.get(entry.channelId);
    return channel?.serverId === serverId;
  });

  const canManageChannels = hasServerPermission(
    {
      serverId,
      userId: myUser.id,
      ownerId: server.ownerId,
      roles: serverRoles,
      memberRoles: serverMemberRoles,
      serverMembers: serverMemberRows,
    },
    PERMISSIONS.MANAGE_CHANNELS
  );
  const canManageRoles = hasServerPermission(
    {
      serverId,
      userId: myUser.id,
      ownerId: server.ownerId,
      roles: serverRoles,
      memberRoles: serverMemberRoles,
      serverMembers: serverMemberRows,
    },
    PERMISSIONS.MANAGE_ROLES
  );
  const canKickMembers = hasServerPermission(
    {
      serverId,
      userId: myUser.id,
      ownerId: server.ownerId,
      roles: serverRoles,
      memberRoles: serverMemberRoles,
      serverMembers: serverMemberRows,
    },
    PERMISSIONS.KICK_MEMBERS
  );
  const canBanMembers = hasServerPermission(
    {
      serverId,
      userId: myUser.id,
      ownerId: server.ownerId,
      roles: serverRoles,
      memberRoles: serverMemberRoles,
      serverMembers: serverMemberRows,
    },
    PERMISSIONS.BAN_MEMBERS
  );
  const canOpenServerSettings = isOwner || canManageChannels || canManageRoles || canKickMembers || canBanMembers;

  // Get channels for this server
  const serverChannels = [...channels]
    .filter(c => c.serverId === serverId)
    .filter(c => {
      const channelPermissions = getChannelPermissions({
        serverId,
        channelId: c.id,
        userId: myUser.id,
        ownerId: server.ownerId,
        roles: serverRoles,
        memberRoles: serverMemberRoles,
        serverMembers: serverMemberRows,
        overrides: serverOverrides,
      });

      if (channelPermissions === PERMISSION_ALL || (channelPermissions & PERMISSIONS.ADMINISTRATOR) !== 0n) {
        return true;
      }

      return (channelPermissions & PERMISSIONS.VIEW_CHANNELS) !== 0n;
    })
    .sort((a, b) => a.position - b.position);

  // Get categories for this server
  const serverCategories = [...categories]
    .filter(c => c.serverId === serverId)
    .sort((a, b) => a.position - b.position);

  // Group channels by category
  const knownCategoryIds = new Set(serverCategories.map(category => category.id));
  const uncategorizedChannels = serverChannels.filter(c => !c.categoryId || !knownCategoryIds.has(c.categoryId));
  const channelsByCategory = new Map<bigint, typeof serverChannels>();
  serverCategories.forEach(cat => {
    channelsByCategory.set(cat.id, serverChannels.filter(c => c.categoryId === cat.id));
  });

  const resetDragState = () => {
    setDraggedChannelId(null);
    setDraggedCategoryId(null);
    setDragOverChannelId(null);
    setDragOverCategoryId(null);
    setIsDragOverUncategorized(false);
  };

  const persistChannelLayout = (layout: { uncategorized: bigint[]; byCategory: Map<bigint, bigint[]> }) => {
    if (!reducers) return;

    const channelById = new Map(serverChannels.map(channel => [channel.id, channel]));
    const nextState = new Map<bigint, { categoryId: bigint | null; position: number }>();
    let nextPosition = 1;

    layout.uncategorized.forEach(channelId => {
      nextState.set(channelId, { categoryId: null, position: nextPosition });
      nextPosition += 1;
    });

    serverCategories.forEach(category => {
      const channelIds = layout.byCategory.get(category.id) || [];
      channelIds.forEach(channelId => {
        nextState.set(channelId, { categoryId: category.id, position: nextPosition });
        nextPosition += 1;
      });
    });

    nextState.forEach((desired, channelId) => {
      const existing = channelById.get(channelId);
      if (!existing) return;

      const existingCategoryId = existing.categoryId ?? null;
      if (existing.position === desired.position && existingCategoryId === desired.categoryId) {
        return;
      }

      reducers.updateChannel({
        channelId,
        name: undefined,
        topic: undefined,
        categoryId: desired.categoryId ?? undefined,
        position: desired.position,
      });
    });
  };

  const moveChannelBeforeChannel = (channelId: bigint, targetChannelId: bigint) => {
    if (!canManageChannels) return;

    const dragged = serverChannels.find(channel => channel.id === channelId);
    const target = serverChannels.find(channel => channel.id === targetChannelId);
    if (!dragged || !target) return;

    const layout = {
      uncategorized: uncategorizedChannels.map(channel => channel.id),
      byCategory: new Map<bigint, bigint[]>(
        serverCategories.map(category => [
          category.id,
          (channelsByCategory.get(category.id) || []).map(channel => channel.id),
        ])
      ),
    };

    const sourceCategoryId = dragged.categoryId ?? null;
    const sourceList =
      sourceCategoryId === null
        ? layout.uncategorized
        : layout.byCategory.get(sourceCategoryId);
    if (!sourceList) return;

    const sourceIndex = sourceList.findIndex(id => id === channelId);
    if (sourceIndex === -1) return;
    sourceList.splice(sourceIndex, 1);

    const targetCategoryId = target.categoryId ?? null;
    const targetList =
      targetCategoryId === null
        ? layout.uncategorized
        : layout.byCategory.get(targetCategoryId);
    if (!targetList) return;

    const targetIndex = targetList.findIndex(id => id === targetChannelId);
    if (targetIndex === -1) return;
    targetList.splice(targetIndex, 0, channelId);

    persistChannelLayout(layout);
  };

  const moveChannelToCategoryEnd = (channelId: bigint, targetCategoryId: bigint | null) => {
    if (!canManageChannels) return;

    const dragged = serverChannels.find(channel => channel.id === channelId);
    if (!dragged) return;

    const layout = {
      uncategorized: uncategorizedChannels.map(channel => channel.id),
      byCategory: new Map<bigint, bigint[]>(
        serverCategories.map(category => [
          category.id,
          (channelsByCategory.get(category.id) || []).map(channel => channel.id),
        ])
      ),
    };

    const sourceCategoryId = dragged.categoryId ?? null;
    const sourceList =
      sourceCategoryId === null
        ? layout.uncategorized
        : layout.byCategory.get(sourceCategoryId);
    if (!sourceList) return;

    const sourceIndex = sourceList.findIndex(id => id === channelId);
    if (sourceIndex === -1) return;
    sourceList.splice(sourceIndex, 1);

    const targetList =
      targetCategoryId === null
        ? layout.uncategorized
        : layout.byCategory.get(targetCategoryId);
    if (!targetList) return;

    targetList.push(channelId);
    persistChannelLayout(layout);
  };

  const reorderCategories = (categoryId: bigint, targetCategoryId: bigint) => {
    if (!canManageChannels || categoryId === targetCategoryId) return;

    if (!reducers) return;

    const orderedIds = serverCategories.map(category => category.id);
    const sourceIndex = orderedIds.findIndex(id => id === categoryId);
    const targetIndex = orderedIds.findIndex(id => id === targetCategoryId);
    if (sourceIndex === -1 || targetIndex === -1) return;

    const nextIds = [...orderedIds];
    const [movedCategoryId] = nextIds.splice(sourceIndex, 1);
    if (movedCategoryId === undefined) return;
    nextIds.splice(targetIndex, 0, movedCategoryId);

    nextIds.forEach((id, index) => {
      const category = serverCategories.find(existingCategory => existingCategory.id === id);
      if (!category) return;

      const nextPosition = index + 1;
      if (category.position === nextPosition) return;

      reducers.updateCategory({
        categoryId: category.id,
        name: undefined,
        position: nextPosition,
      });
    });
  };

  const handleChannelDragStart = (event: React.DragEvent, channelId: bigint) => {
    if (!canManageChannels) return;
    setDraggedChannelId(channelId);
    setDraggedCategoryId(null);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', channelId.toString());
  };

  const handleCategoryDragStart = (event: React.DragEvent, categoryId: bigint) => {
    if (!canManageChannels) return;
    setDraggedCategoryId(categoryId);
    setDraggedChannelId(null);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', categoryId.toString());
  };

  const handleChannelDragOver = (event: React.DragEvent, channelId: bigint) => {
    if (!draggedChannelId || draggedChannelId === channelId) return;
    event.preventDefault();
    event.stopPropagation();
    setDragOverChannelId(channelId);
    setDragOverCategoryId(null);
    setIsDragOverUncategorized(false);
  };

  const handleChannelDrop = (event: React.DragEvent, targetChannelId: bigint) => {
    if (!draggedChannelId) return;
    event.preventDefault();
    event.stopPropagation();
    if (draggedChannelId !== targetChannelId) {
      moveChannelBeforeChannel(draggedChannelId, targetChannelId);
    }
    resetDragState();
  };

  const handleCategoryDragOver = (event: React.DragEvent, categoryId: bigint) => {
    if (!draggedCategoryId && !draggedChannelId) return;
    event.preventDefault();
    setDragOverCategoryId(categoryId);
    setDragOverChannelId(null);
    setIsDragOverUncategorized(false);
  };

  const handleCategoryDrop = (event: React.DragEvent, targetCategoryId: bigint) => {
    if (!draggedCategoryId && !draggedChannelId) return;
    event.preventDefault();
    event.stopPropagation();

    if (draggedCategoryId) {
      reorderCategories(draggedCategoryId, targetCategoryId);
    } else if (draggedChannelId) {
      moveChannelToCategoryEnd(draggedChannelId, targetCategoryId);
    }

    resetDragState();
  };

  const handleUncategorizedDragOver = (event: React.DragEvent) => {
    if (!draggedChannelId) return;
    event.preventDefault();
    setIsDragOverUncategorized(true);
    setDragOverChannelId(null);
    setDragOverCategoryId(null);
  };

  const handleUncategorizedDrop = (event: React.DragEvent) => {
    if (!draggedChannelId) return;
    event.preventDefault();
    moveChannelToCategoryEnd(draggedChannelId, null);
    resetDragState();
  };

  const handleDragEnd = () => {
    resetDragState();
  };

  const handleSidebarContextMenu = (event: React.MouseEvent, channelId?: bigint) => {
    if (!canManageChannels) return;

    const items: Array<{ label: string; icon?: React.ReactNode; onClick: () => void; disabled?: boolean } | { type: 'separator' }> = [
      {
        label: 'Create Channel',
        icon: (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
        ),
        onClick: () => setShowCreateChannel(true),
      },
      {
        label: 'Create Category',
        icon: (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
          </svg>
        ),
        onClick: () => setShowCreateCategory(true),
      },
    ];

    if (channelId !== undefined) {
      items.push({ type: 'separator' });
      items.push({
        label: 'Channel Settings',
        icon: (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        ),
        onClick: () => setChannelSettingsChannelId(channelId),
      });
    }

    openContextMenu(event, items);
  };

  // Get users in voice channels
  type UserInfo = { id: bigint; displayName: string; username: string };
  const voiceUsers = new Map<bigint, UserInfo[]>();
  [...voiceStates].forEach(vs => {
    const channel = serverChannels.find(c => c.id === vs.channelId);
    if (channel) {
      const existing = voiceUsers.get(vs.channelId) || [];
      const user = usersById.get(vs.userId);
      if (user) {
        voiceUsers.set(vs.channelId, [...existing, { id: user.id, displayName: user.displayName, username: user.username }]);
      }
    }
  });

  const SpecialItem = ({ icon, label, view, active }: { icon: React.ReactNode, label: string, view: View, active?: boolean }) => (
    <button
      onClick={() => onViewChange(view)}
      className={`w-full px-2 py-1.5 rounded flex items-center gap-2 text-sm transition-colors mb-0.5 ${active || currentView === view
        ? 'bg-oled-surface text-text-primary'
        : 'text-text-secondary hover:bg-oled-surface hover:text-text-primary'
        }`}
    >
      <span className="text-base flex items-center justify-center w-5">{icon}</span>
      <span className="truncate flex-1 text-left font-medium">{label}</span>
    </button>
  );

  return (
    <>
      {/* Server Settings Modal - rendered outside sidebar for proper overlay */}
      {showServerSettings && (
        <ServerSettingsModal
          serverId={serverId}
          onClose={() => setShowServerSettings(false)}
        />
      )}
      <div className="w-60 bg-oled-surface flex flex-col h-full border-r border-oled-border">
        {/* Server Header with Dropdown */}
        <div ref={dropdownRef} className="relative z-20">
          <button
            onClick={() => setShowServerDropdown(!showServerDropdown)}
            className={`w-full h-12 px-4 border-b border-oled-border flex items-center justify-between hover:bg-oled-surface transition-colors ${showServerDropdown ? 'bg-oled-surface' : ''}`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-6 h-6 rounded-full bg-accent/20 flex items-center justify-center text-xs font-bold flex-shrink-0">
                {server.name.charAt(0).toUpperCase()}
              </div>
              <span className="font-semibold truncate">{server.name}</span>
            </div>

            <div className="flex items-center gap-2">
              {!isMember && !isOwner && (
                <span className="text-[10px] bg-warning/10 text-warning px-1.5 py-0.5 rounded border border-warning/20 hidden sm:inline-block">Not Member</span>
              )}
              {isOwner && (
                <span className="text-[10px] bg-accent/10 text-accent px-1.5 py-0.5 rounded border border-accent/20 hidden sm:inline-block">Owner</span>
              )}
              <svg
                className={`w-4 h-4 text-text-secondary transition-transform duration-200 ${showServerDropdown ? 'rotate-180' : ''}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </div>
          </button>

          {/* Dropdown Menu */}
          {showServerDropdown && (
            <div className="absolute top-full left-2 right-2 mt-1 bg-oled-surface border border-oled-border rounded-lg shadow-xl overflow-hidden py-1 flex flex-col animate-in fade-in zoom-in-95 duration-100 origin-top">

              {(isMember || isOwner) && (
                <button
                  onClick={() => { setShowInviteModal(true); setShowServerDropdown(false); }}
                  className="px-3 py-2 text-sm text-left hover:bg-oled-bg text-accent flex items-center gap-2 mx-1"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                  </svg>
                  Invite People
                </button>
              )}

              {canOpenServerSettings && (
                <>
                  <div className="h-px bg-oled-border my-1 mx-2" />

                  <button
                    onClick={() => { setShowServerSettings(true); setShowServerDropdown(false); }}
                    className="px-3 py-2 text-sm text-left hover:bg-oled-bg text-text-secondary hover:text-text-primary flex items-center gap-2 mx-1 rounded"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                    Server Settings
                  </button>

                  {(isOwner || canManageChannels) && (
                    <>
                    <button
                      onClick={() => { setShowCreateChannel(true); setShowServerDropdown(false); }}
                      className="px-3 py-2 text-sm text-left hover:bg-oled-bg text-text-secondary hover:text-text-primary flex items-center gap-2 mx-1 rounded"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                      </svg>
                      Create Channel
                    </button>

                    <button
                      onClick={() => { setShowCreateCategory(true); setShowServerDropdown(false); }}
                      className="px-3 py-2 text-sm text-left hover:bg-oled-bg text-text-secondary hover:text-text-primary flex items-center gap-2 mx-1 rounded"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
                      </svg>
                      Create Category
                    </button>
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* Join Button (if not a member) */}
        {!isMember && !isOwner && server.isPublic && (
          <div className="px-4 py-3 border-b border-oled-border">
            <JoinServerButton serverId={serverId} />
          </div>
        )}

        {/* Channels List */}
        <div className="flex-1 overflow-y-auto [&::-webkit-scrollbar]:hidden" onContextMenu={event => handleSidebarContextMenu(event)}>
          <div className="px-2 py-2" onContextMenu={event => handleSidebarContextMenu(event)}>
            {/* Special Items */}
            <div className="mb-4">
              <SpecialItem
                icon={
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                }
                label="Events"
                view="server-events"
              />
              <SpecialItem
                icon={
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
                  </svg>
                }
                label="Members"
                view="server-members"
              />
              <div className="h-2" />
              <SpecialItem
                icon={
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 6a3 3 0 11-6 0 3 3 0 016 0zM18 8a2 2 0 11-4 0 2 2 0 014 0zM14 15a4 4 0 00-8 0v3h8v-3zM6 8a2 2 0 11-4 0 2 2 0 014 0zM16 18v-3a5.972 5.972 0 00-.75-2.906A3.005 3.005 0 0119 15v3h-3zM4.75 12.094A5.973 5.973 0 004 15v3H1v-3a3 3 0 013.75-2.906z" />
                  </svg>
                }
                label="Looking For Group"
                view="server-lfg"
              />
            </div>

            <div className="mb-2 border-b border-oled-border opacity-50" />

            {isMember || isOwner ? (
              <>
                {/* Uncategorized channels */}
                {(uncategorizedChannels.length > 0 || canManageChannels) && (
                  <div
                    className={`mb-2 rounded ${isDragOverUncategorized ? 'bg-accent/10 border border-accent/40 p-1' : ''}`}
                    onDragOver={handleUncategorizedDragOver}
                    onDrop={handleUncategorizedDrop}
                  >
                    {uncategorizedChannels.map(channel => (
                      <div
                        key={channel.id.toString()}
                        draggable={canManageChannels}
                        onDragStart={event => handleChannelDragStart(event, channel.id)}
                        onDragOver={event => handleChannelDragOver(event, channel.id)}
                        onDrop={event => handleChannelDrop(event, channel.id)}
                        onDragEnd={handleDragEnd}
                        onContextMenu={event => handleSidebarContextMenu(event, channel.id)}
                        className={canManageChannels ? 'cursor-grab active:cursor-grabbing' : undefined}
                      >
                        <ChannelItem
                          channel={channel}
                          isSelected={selectedChannel === channel.id}
                          onSelect={() => onChannelSelect(channel.id)}
                          voiceUsers={voiceUsers.get(channel.id) || []}
                          canManageChannels={canManageChannels}
                          isDragging={draggedChannelId === channel.id}
                          isDropTarget={dragOverChannelId === channel.id}
                          onOpenSettings={() => setChannelSettingsChannelId(channel.id)}
                        />
                      </div>
                    ))}
                  </div>
                )}

                {/* Categorized channels */}
                {serverCategories.map(category => (
                  <CategorySection
                    key={category.id.toString()}
                    category={category}
                    channels={channelsByCategory.get(category.id) || []}
                    selectedChannel={selectedChannel}
                    onChannelSelect={onChannelSelect}
                    voiceUsers={voiceUsers}
                    canManageChannels={canManageChannels}
                    draggedChannelId={draggedChannelId}
                    draggedCategoryId={draggedCategoryId}
                    dragOverChannelId={dragOverChannelId}
                    dragOverCategoryId={dragOverCategoryId}
                    onCategoryDragStart={handleCategoryDragStart}
                    onCategoryDragOver={handleCategoryDragOver}
                    onCategoryDrop={handleCategoryDrop}
                    onChannelDragStart={handleChannelDragStart}
                    onChannelDragOver={handleChannelDragOver}
                    onChannelDrop={handleChannelDrop}
                    onDragEnd={handleDragEnd}
                    onChannelContextMenu={handleSidebarContextMenu}
                    onCategoryContextMenu={(event) => handleSidebarContextMenu(event)}
                    onOpenChannelSettings={(channelId) => setChannelSettingsChannelId(channelId)}
                  />
                ))}
              </>
            ) : (
              <div className="px-2 py-4 text-center text-text-secondary text-sm">
                <p>Join this server to access channels</p>
              </div>
            )}
          </div>
        </div>

        {/* Create Channel Modal */}
        {showCreateChannel && (
          <CreateChannelModal
            serverId={serverId}
            categories={serverCategories}
            onClose={() => setShowCreateChannel(false)}
          />
        )}

        {/* Create Category Modal */}
        {showCreateCategory && (
          <CreateCategoryModal
            serverId={serverId}
            onClose={() => setShowCreateCategory(false)}
          />
        )}

        {/* Invite Modal */}
        {showInviteModal && (
          <InviteModal
            serverId={serverId}
            onClose={() => setShowInviteModal(false)}
          />
        )}

        {/* Channel Settings Modal */}
        {channelSettingsChannelId !== null && (
          <ChannelSettingsModal
            channelId={channelSettingsChannelId}
            serverId={serverId}
            onClose={() => setChannelSettingsChannelId(null)}
          />
        )}

        {/* Spacer for GlobalUserPanel */}
        <div className="h-14" />
      </div>
      {ContextMenuComponent}
    </>
  );
}

interface VoiceUserIconProps {
  user: { displayName: string; username: string };
  stream?: MediaStream;
}

function VoiceUserIcon({ user, stream }: VoiceUserIconProps) {
  const isSpeaking = useAudioActivity(stream);

  return (
    <div className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] transition-all duration-100 ${isSpeaking
      ? 'ring-1 ring-success ring-offset-1 ring-offset-oled-bg bg-accent/20'
      : 'bg-accent/20'
      }`}>
      {(user.displayName || user.username).charAt(0).toUpperCase()}
    </div>
  );
}


interface ChannelItemProps {
  channel: { id: bigint; serverId: bigint; name: string; channelType: string; topic?: string };
  isSelected: boolean;
  onSelect: () => void;
  voiceUsers: { id: bigint; displayName: string; username: string }[];
  canManageChannels?: boolean;
  isDragging?: boolean;
  isDropTarget?: boolean;
  onOpenSettings?: () => void;
}

function ChannelItem({
  channel,
  isSelected,
  onSelect,
  voiceUsers,
  canManageChannels,
  isDragging,
  isDropTarget,
  onOpenSettings,
}: ChannelItemProps) {
  const isVoice = isVoiceChannel(channel.channelType);
  const { peers, localStream, currentChannelId } = useVoice();

  const [allUsers] = useTable(tables.user);
  const myUser = useCurrentUser(allUsers);

  return (
    <div className="mb-0.5">
      <div
        className={`w-full flex items-center gap-1.5 px-2 py-1.5 rounded transition-colors group cursor-pointer border ${isSelected
          ? 'bg-oled-surface text-text-primary'
          : 'text-text-secondary hover:bg-oled-surface hover:text-text-primary'
          } ${isDragging ? 'opacity-50 border-accent/60' : isDropTarget ? 'border-accent bg-accent/10' : 'border-transparent'}`}
      >
        <div
          onClick={onSelect}
          className="flex items-center gap-1.5 flex-1 min-w-0"
        >
          <span className="text-text-secondary group-hover:text-text-primary flex-shrink-0">
            <ChannelTypeIcon type={channel.channelType} className="w-4 h-4" />
          </span>
          <span className="truncate flex-1 text-left">{channel.name}</span>
        </div>
        {canManageChannels && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onOpenSettings?.();
            }}
            className="opacity-0 group-hover:opacity-100 p-1 text-text-secondary hover:text-text-primary transition-all flex-shrink-0"
            title="Channel Settings"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </button>
        )}
        {isVoice && voiceUsers.length > 0 && (
          <span className="text-xs text-text-secondary flex-shrink-0">{voiceUsers.length}</span>
        )}
      </div>

      {/* Show users in voice channel */}
      {isVoice && voiceUsers.length > 0 && (
        <div className="ml-6 space-y-0.5">
          {voiceUsers.map(user => {
            let stream: MediaStream | undefined;
            if (currentChannelId === channel.id) {
              if (myUser && user.id === myUser.id) {
                stream = localStream || undefined;
              } else {
                const peer = peers.find(p => p.peerId === user.id);
                if (peer) stream = peer.stream;
              }
            }

            return (
              <div key={user.id.toString()} className="flex items-center gap-2 px-2 py-1 text-xs text-text-secondary">
                <VoiceUserIcon user={user} stream={stream} />
                <span className="truncate">{user.displayName || user.username}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface CategorySectionProps {
  category: { id: bigint; name: string };
  channels: { id: bigint; serverId: bigint; name: string; channelType: string; topic?: string }[];
  selectedChannel: bigint | null;
  onChannelSelect: (id: bigint) => void;
  voiceUsers: Map<bigint, { id: bigint; displayName: string; username: string }[]>;
  canManageChannels: boolean;
  draggedChannelId: bigint | null;
  draggedCategoryId: bigint | null;
  dragOverChannelId: bigint | null;
  dragOverCategoryId: bigint | null;
  onCategoryDragStart: (event: React.DragEvent, categoryId: bigint) => void;
  onCategoryDragOver: (event: React.DragEvent, categoryId: bigint) => void;
  onCategoryDrop: (event: React.DragEvent, categoryId: bigint) => void;
  onChannelDragStart: (event: React.DragEvent, channelId: bigint) => void;
  onChannelDragOver: (event: React.DragEvent, channelId: bigint) => void;
  onChannelDrop: (event: React.DragEvent, channelId: bigint) => void;
  onDragEnd: () => void;
  onChannelContextMenu: (event: React.MouseEvent, channelId?: bigint) => void;
  onCategoryContextMenu: (event: React.MouseEvent) => void;
  onOpenChannelSettings: (channelId: bigint) => void;
}

function CategorySection({
  category,
  channels,
  selectedChannel,
  onChannelSelect,
  voiceUsers,
  canManageChannels,
  draggedChannelId,
  draggedCategoryId,
  dragOverChannelId,
  dragOverCategoryId,
  onCategoryDragStart,
  onCategoryDragOver,
  onCategoryDrop,
  onChannelDragStart,
  onChannelDragOver,
  onChannelDrop,
  onDragEnd,
  onChannelContextMenu,
  onCategoryContextMenu,
  onOpenChannelSettings,
}: CategorySectionProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const isCategoryDragging = draggedCategoryId === category.id;
  const isCategoryDropTarget = dragOverCategoryId === category.id && dragOverChannelId === null;

  return (
    <div
      className={`mb-2 rounded border ${isCategoryDragging
        ? 'opacity-60 border-accent/60'
        : isCategoryDropTarget
          ? 'border-accent bg-accent/10'
          : 'border-transparent'
        }`}
      onDragOver={event => onCategoryDragOver(event, category.id)}
      onDrop={event => onCategoryDrop(event, category.id)}
      onContextMenu={onCategoryContextMenu}
    >
      <div
        draggable={canManageChannels}
        onDragStart={event => onCategoryDragStart(event, category.id)}
        onDragEnd={onDragEnd}
        className={canManageChannels ? 'cursor-grab active:cursor-grabbing' : undefined}
      >
        <button
          onClick={() => setIsCollapsed(!isCollapsed)}
          className="w-full px-2 py-1 flex items-center gap-1 text-xs font-semibold text-text-secondary uppercase tracking-wider hover:text-text-primary"
        >
          <svg
            className={`w-3 h-3 transition-transform ${isCollapsed ? '-rotate-90' : ''}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
          <span>{category.name}</span>
        </button>
      </div>

      {!isCollapsed && (
        <div
          className={`space-y-0.5 ${isCategoryDropTarget ? 'rounded pb-1' : ''}`}
          onDragOver={event => onCategoryDragOver(event, category.id)}
          onDrop={event => onCategoryDrop(event, category.id)}
        >
          {channels.map(channel => (
            <div
              key={channel.id.toString()}
              draggable={canManageChannels}
              onDragStart={event => onChannelDragStart(event, channel.id)}
              onDragOver={event => onChannelDragOver(event, channel.id)}
              onDrop={event => onChannelDrop(event, channel.id)}
              onDragEnd={onDragEnd}
              onContextMenu={event => onChannelContextMenu(event, channel.id)}
              className={canManageChannels ? 'cursor-grab active:cursor-grabbing' : undefined}
            >
              <ChannelItem
                channel={channel}
                isSelected={selectedChannel === channel.id}
                onSelect={() => onChannelSelect(channel.id)}
                voiceUsers={voiceUsers.get(channel.id) || []}
                canManageChannels={canManageChannels}
                isDragging={draggedChannelId === channel.id}
                isDropTarget={dragOverChannelId === channel.id}
                onOpenSettings={() => onOpenChannelSettings(channel.id)}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function JoinServerButton({ serverId }: { serverId: bigint }) {
  const reducers = useReducers();
  const handleJoin = () => {
    if (!reducers) {
      alert('Not connected to database');
      return;
    }
    reducers.joinServer({ serverId });
  };

  return (
    <button
      onClick={handleJoin}
      className="w-full px-4 py-2 bg-accent text-white rounded hover:bg-accent-hover transition-colors text-sm font-medium"
    >
      Join Server
    </button>
  );
}

interface CreateChannelModalProps {
  serverId: bigint;
  categories: { id: bigint; name: string }[];
  onClose: () => void;
}

function CreateChannelModal({ serverId, categories, onClose }: CreateChannelModalProps) {
  const reducers = useReducers();
  const [name, setName] = useState('');
  const [channelType, setChannelType] = useState<ChannelType>('text');
  const [categoryId, setCategoryId] = useState<string>('');
  const [isPrivate, setIsPrivate] = useState(false);
  useModalBehavior(onClose);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    if (!reducers) {
      alert('Not connected to database');
      return;
    }

    reducers.createChannel({
      serverId,
      name: name.trim(),
      channelType,
      categoryId: categoryId ? BigInt(categoryId) : undefined,
      isPrivate,
      topic: undefined,
    });

    onClose();
  };

  const isVoiceType = channelType === 'voice';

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
          <h2 className="text-xl font-semibold">Create Channel</h2>
          <button onClick={onClose} className="text-text-secondary hover:text-text-primary p-1" aria-label="Close create channel modal">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="space-y-5">
            {/* Channel Type */}
            <div>
              <label className="block text-sm font-medium mb-2">Channel Type</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {CHANNEL_TYPES.map((type) => (
                  <label
                    key={type}
                    className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 cursor-pointer transition-colors ${channelType === type
                      ? 'border-accent bg-accent/10 text-text-primary'
                      : 'border-oled-border bg-oled-bg text-text-secondary hover:text-text-primary hover:border-text-secondary/40'
                      }`}
                  >
                    <input
                      type="radio"
                      name="channelType"
                      value={type}
                      checked={channelType === type}
                      onChange={() => setChannelType(type)}
                      className="sr-only"
                    />
                    <span className={`mt-0.5 rounded-md p-1.5 ${channelType === type ? 'bg-accent/15 text-accent' : 'bg-oled-surface text-text-secondary'}`}>
                      <ChannelTypeIcon type={type} className="w-4 h-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{CHANNEL_TYPE_LABELS[type] ?? type}</span>
                      <span className="block text-[11px] leading-4 text-text-secondary">
                        {CHANNEL_TYPE_DESCRIPTIONS[type]}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            {/* Channel Name */}
            <div>
              <label className="block text-sm font-medium mb-1">Channel Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  const next = e.target.value;
                  setName(isVoiceType ? next : next.toLowerCase().replace(/\s+/g, '-'));
                }}
                placeholder={isVoiceType ? 'New Channel' : 'new-channel'}
                className="w-full bg-oled-bg border border-oled-border rounded-lg px-3 py-2.5 focus:outline-none focus:border-accent"
                autoFocus
              />
              <p className="text-xs text-text-secondary mt-1">
                {isVoiceType ? 'Voice channel names can include spaces.' : 'Message channel names use lowercase with hyphens.'}
              </p>
            </div>

            {/* Category */}
            {categories.length > 0 && (
              <div>
                <label className="block text-sm font-medium mb-1">Category</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full bg-oled-bg border border-oled-border rounded-lg px-3 py-2.5 focus:outline-none focus:border-accent"
                >
                  <option value="">No Category</option>
                  {categories.map(cat => (
                    <option key={cat.id.toString()} value={cat.id.toString()}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Private Toggle */}
            <div className="rounded-lg border border-oled-border bg-oled-bg px-3 py-2.5">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPrivate}
                  onChange={(e) => setIsPrivate(e.target.checked)}
                  className="accent-accent"
                />
                <span className="text-sm">Private Channel</span>
              </label>
              <p className="text-xs text-text-secondary mt-1">
                Only selected members will be able to view this channel
              </p>
            </div>
          </div>

          <div className="flex justify-end gap-3 mt-6">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm rounded-md border border-oled-border hover:bg-oled-bg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="px-4 py-2 bg-accent text-white rounded-md hover:bg-accent-hover transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Create Channel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface CreateCategoryModalProps {
  serverId: bigint;
  onClose: () => void;
}

function CreateCategoryModal({ serverId, onClose }: CreateCategoryModalProps) {
  const reducers = useReducers();
  const [name, setName] = useState('');
  useModalBehavior(onClose);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    if (!reducers) {
      alert('Not connected to database');
      return;
    }

    reducers.createCategory({
      serverId,
      name: name.trim(),
    });

    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-end md:items-center justify-center z-50 md:p-4" onClick={onClose}>
      <div
        className="bg-oled-surface border border-oled-border rounded-t-2xl md:rounded-lg p-4 md:p-6 w-full md:max-w-sm max-h-[92dvh] overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-6 mobile-sheet-animate"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="md:hidden pb-2 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-oled-border" />
        </div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-semibold">Create Category</h2>
          <button onClick={onClose} className="text-text-secondary hover:text-text-primary p-1" aria-label="Close create category modal">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="mb-4">
            <label className="block text-sm font-medium mb-1">Category Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="CATEGORY NAME"
              className="w-full bg-oled-bg border border-oled-border rounded px-3 py-2 focus:outline-none focus:border-accent uppercase"
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm hover:underline"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="px-4 py-2 bg-accent text-white rounded hover:bg-accent-hover transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Create Category
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
