import { useMemo } from 'react';
import { useTable } from 'spacetimedb/react';
import { tables } from '../module_bindings';
import { useUI } from '../contexts/UIContext';
import { useContextMenu } from './ContextMenu';

type View = 'home' | 'feed' | 'lfg' | 'calendar' | 'discovery' | 'server' | 'server-events' | 'server-members' | 'server-lfg';

interface RightSidebarProps {
  currentView: View;
  selectedServerId: bigint | null;
  isCollapsed?: boolean;
  onToggle?: () => void;
}

export default function RightSidebar({
  currentView,
  selectedServerId,
  isCollapsed = false,
  onToggle
}: RightSidebarProps) {
  const [users] = useTable(tables.user);
  const [serverMembers] = useTable(tables.serverMember);
  const [servers] = useTable(tables.server);
  const [roles] = useTable(tables.role);
  const [roleDisplaySettings] = useTable(tables.roleDisplaySetting);
  const [memberRoles] = useTable(tables.memberRole);
  const { ContextMenuComponent, openContextMenu } = useContextMenu();
  const { openProfile } = useUI();

  const server = selectedServerId
    ? ([...servers].find(s => s.id === selectedServerId) ?? null)
    : null;
  const members = server
    ? [...users].filter(u =>
        [...serverMembers].some(m => m.serverId === selectedServerId && m.userId === u.id)
      )
    : [];

  const { memberNameColors, sidebarSections } = useMemo(() => {
    if (!selectedServerId || !server) {
      return { memberNameColors: new Map<string, string>(), sidebarSections: [] as { key: string; label: string; members: typeof members }[] };
    }
    const serverRolesList = [...roles].filter(r => r.serverId === selectedServerId);
    const rolesById = new Map(serverRolesList.map(r => [r.id, r]));
    const displayByRoleId = new Map(
      [...roleDisplaySettings]
        .filter(setting => setting.serverId === selectedServerId)
        .map(setting => [setting.roleId, setting])
    );
    const separateRoles = serverRolesList
      .filter(r => (displayByRoleId.get(r.id)?.separateInSidebar ?? false))
      .sort((a, b) => b.position - a.position);

    const userIdToRoleIds = new Map<bigint, bigint[]>();
    for (const mr of memberRoles) {
      if (mr.serverId !== selectedServerId) continue;
      const list = userIdToRoleIds.get(mr.userId) || [];
      list.push(mr.roleId);
      userIdToRoleIds.set(mr.userId, list);
    }

    const nameColors = new Map<string, string>();
    const memberToSection = new Map<string, { key: string; label: string }>();

    for (const user of members) {
      const roleIds = userIdToRoleIds.get(user.id) || [];
      const userRoleRows = roleIds.map(rid => rolesById.get(rid)).filter(Boolean) as typeof serverRolesList;
      const colorizeRole = userRoleRows
        .filter(r => displayByRoleId.get(r.id)?.colorizeName ?? false)
        .sort((a, b) => b.position - a.position)[0];
      if (colorizeRole) nameColors.set(user.id.toString(), colorizeRole.color);

      const separateRole = userRoleRows
        .filter(r => displayByRoleId.get(r.id)?.separateInSidebar ?? false)
        .sort((a, b) => b.position - a.position)[0];
      if (separateRole && user.status === 'online') {
        memberToSection.set(user.id.toString(), { key: separateRole.id.toString(), label: separateRole.name });
      } else {
        memberToSection.set(user.id.toString(), { key: user.status === 'online' ? 'online' : 'offline', label: user.status === 'online' ? 'Online' : 'Offline' });
      }
    }

    const sections: { key: string; label: string; members: typeof members }[] = [];
    for (const role of separateRoles) {
      sections.push({
        key: role.id.toString(),
        label: role.name,
        members: members.filter(m => memberToSection.get(m.id.toString())?.key === role.id.toString()),
      });
    }
    const onlineDefault = members.filter(m => memberToSection.get(m.id.toString())?.key === 'online');
    const offlineDefault = members.filter(m => memberToSection.get(m.id.toString())?.key === 'offline');
    if (onlineDefault.length > 0) sections.push({ key: 'online', label: `Online — ${onlineDefault.length}`, members: onlineDefault });
    if (offlineDefault.length > 0) sections.push({ key: 'offline', label: `Offline — ${offlineDefault.length}`, members: offlineDefault });

    return { memberNameColors: nameColors, sidebarSections: sections };
  }, [selectedServerId, server, members, roles, roleDisplaySettings, memberRoles]);

  if (currentView !== 'server' || !selectedServerId) {
    return null;
  }
  if (!server) return null;

  const handleMemberContextMenu = (e: React.MouseEvent, userId: bigint) => {
    e.preventDefault();
    const items = [
      {
        label: 'Profile',
        icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>,
        onClick: () => openProfile(userId, { x: e.clientX, y: e.clientY }, 'sidebar')
      },
      {
        label: 'Message',
        icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>,
        onClick: () => {
          // Logic to start DM would go here, for now just open profile
          openProfile(userId, { x: e.clientX, y: e.clientY }, 'sidebar');
        }
      },
      {
        label: 'Copy ID',
        icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>,
        onClick: () => navigator.clipboard.writeText(userId.toString())
      }
    ];
    openContextMenu(e, items);
  };

  // Collapsed state - show only toggle button
  if (isCollapsed) {
    return (
      <div className="w-12 bg-oled-bg border-l border-oled-border flex flex-col items-center py-4">
        <button
          onClick={onToggle}
          className="p-2 text-text-secondary hover:text-text-primary hover:bg-oled-surface rounded transition-colors"
          title="Show Members"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
          </svg>
        </button>
        <div className="mt-2 text-xs text-text-secondary">{members.length}</div>
      </div>
    );
  }

  return (
    <div className="w-60 bg-oled-surface border-l border-oled-border flex flex-col h-full transition-all duration-200">
      {/* Header with collapse button */}
      <div className="h-12 px-4 border-b border-oled-border flex items-center justify-between">
        <h2 className="text-sm font-semibold">Members</h2>
        <button
          onClick={onToggle}
          className="p-1 text-text-secondary hover:text-text-primary hover:bg-oled-surface rounded transition-colors"
          title="Hide Members"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
          </svg>
        </button>
      </div>

      {/* Members List */}
      <div className="flex-1 overflow-y-auto scrollbar-thin p-2">
        {sidebarSections.filter(s => s.members.length > 0).map(section => (
          <div key={section.key} className="mb-4">
            <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wider px-2 py-1 mb-1">
              {section.label}
            </h3>
            <div className="space-y-0.5">
              {section.members.map(member => (
                <MemberItem
                  key={member.id.toString()}
                  member={member}
                  isOwner={server.ownerId === member.id}
                  isOffline={member.status !== 'online'}
                  nameColor={memberNameColors.get(member.id.toString())}
                  onContextMenu={handleMemberContextMenu}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      {ContextMenuComponent}
    </div>
  );
}

interface MemberItemProps {
  member: {
    id: bigint;
    username: string;
    displayName: string;
    status: string;
  };
  isOwner?: boolean;
  isOffline?: boolean;
  nameColor?: string;
  onContextMenu: (e: React.MouseEvent, userId: bigint) => void;
}

function MemberItem({ member, isOwner, isOffline, nameColor, onContextMenu }: MemberItemProps) {
  const { openProfile } = useUI();

  return (
    <div
      onClick={(e) => openProfile(member.id, e, 'sidebar')}
      onContextMenu={(e) => onContextMenu(e, member.id)}
      className={`flex items-center gap-2 px-2 py-1.5 rounded hover:bg-oled-surface transition-colors cursor-pointer ${isOffline ? 'opacity-50' : ''}`}
    >
      <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-xs relative flex-shrink-0">
        <div className="w-full h-full rounded-full overflow-hidden flex items-center justify-center">
          {(member as any).avatarUrl ? (
            <img src={(member as any).avatarUrl} alt={`${member.displayName || member.username} avatar`} className="w-full h-full object-cover" />
          ) : (
            (member.displayName || member.username).charAt(0).toUpperCase()
          )}
        </div>
        {!isOffline && (
          <span className="absolute w-2.5 h-2.5 bg-success rounded-full border-2 border-oled-surface -bottom-0.5 -right-0.5 z-10" />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1">
          <span className="text-sm font-medium truncate" style={nameColor ? { color: nameColor } : undefined}>
            {member.displayName || member.username}
          </span>
          {isOwner && (
            <span className="text-accent" title="Server Owner">
              <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 2a1 1 0 011 1v1.323l3.954-1.582 1.633 1.739A5.95 5.95 0 0115 9v1h-1.93c-.901-.99-1.396-2.45-2.071-3.69-.379-.696-1.921-.696-2.298 0-.675 1.24-1.17 2.7-2.071 3.69H4.7V9a5.95 5.95 0 01-1.587-4.52l1.633-1.739L8.9 4.323V3a1 1 0 011-1zM3.484 12c.07.13.155.257.252.379l1.192 1.49A2.997 2.997 0 007.28 15h5.44a2.997 2.997 0 002.352-1.13l1.192-1.49c.097-.122.182-.25.252-.38h-13.03z" clipRule="evenodd" />
              </svg>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
