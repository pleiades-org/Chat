import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTable } from 'spacetimedb/react';
import { tables } from '../../module_bindings';
import { useAuth } from '../../contexts/AuthContext';
import { useUI } from '../../contexts/UIContext';
import { useContextMenu } from '../ContextMenu';
import { PERMISSIONS } from '../ServerSettingsModal';
import { useUsersMap } from '../../hooks/useLookupMaps';
import { useReducers } from '../../hooks/useDb';

export default function MembersView({ serverId }: { serverId: bigint }) {
    const [members] = useTable(tables.serverMember);
    const [users] = useTable(tables.user);
    const [roles] = useTable(tables.role);
    const [roleDisplaySettings] = useTable(tables.roleDisplaySetting);
    const [memberRoles] = useTable(tables.memberRole);
    const [servers] = useTable(tables.server);

    const { currentUser } = useAuth();
    const { openProfile, setHeaderActions } = useUI();
    const { openContextMenu, ContextMenuComponent } = useContextMenu();
    const [search, setSearch] = useState('');
    const [sort, setSort] = useState<'name' | 'joined'>('name');
    const [roleMenuForUser, setRoleMenuForUser] = useState<string | null>(null);
    const [addRoleMenuPosition, setAddRoleMenuPosition] = useState<{ top: number; left: number } | null>(null);
    const reducers = useReducers();

    const usersById = useUsersMap(users);
    const serversById = useMemo(() => new Map([...servers].map(s => [s.id, s])), [servers]);
    const rolesById = useMemo(() => new Map([...roles].map(role => [role.id, role])), [roles]);
    const displayByRoleId = useMemo(
        () =>
            new Map(
                [...roleDisplaySettings]
                    .filter(setting => setting.serverId === serverId)
                    .map(setting => [setting.roleId, setting])
            ),
        [roleDisplaySettings, serverId]
    );
    const roleRowsByUserId = useMemo(() => {
        const byUser = new Map<bigint, any[]>();
        for (const mr of [...memberRoles]) {
            if (mr.serverId !== serverId) continue;
            const role = rolesById.get(mr.roleId);
            if (!role) continue;
            const existing = byUser.get(mr.userId);
            if (existing) {
                existing.push(role);
            } else {
                byUser.set(mr.userId, [role]);
            }
        }
        return byUser;
    }, [memberRoles, rolesById, serverId]);
    const highestRolePositionByUserId = useMemo(() => {
        const out = new Map<bigint, number>();
        for (const [userId, roleRows] of roleRowsByUserId) {
            out.set(userId, roleRows.length ? Math.max(...roleRows.map(r => Number(r.position))) : 0);
        }
        return out;
    }, [roleRowsByUserId]);
    const memberRoleKeySet = useMemo(
        () => new Set([...memberRoles].filter(mr => mr.serverId === serverId).map(mr => `${mr.userId}-${mr.roleId}`)),
        [memberRoles, serverId]
    );

    const server = serversById.get(serverId);
    if (!server) return null;

    const serverMemberData = useMemo(() => {
        const loweredSearch = search.toLowerCase();
        const result = [...members]
            .filter(m => m.serverId === serverId)
            .map(member => {
                const user = usersById.get(member.userId);
                return {
                    member,
                    user,
                    roles: roleRowsByUserId.get(member.userId) || []
                };
            })
            .filter(data => data.user && (
                data.user.username.toLowerCase().includes(loweredSearch) ||
                (data.user.displayName && data.user.displayName.toLowerCase().includes(loweredSearch))
            ));

        result.sort((a, b) => {
            if (sort === 'name') {
                const nameA = a.user!.displayName || a.user!.username;
                const nameB = b.user!.displayName || b.user!.username;
                return nameA.localeCompare(nameB);
            }
            return 0;
        });
        return result;
    }, [members, roleRowsByUserId, search, serverId, sort, usersById]);

    const isOwner = server.ownerId === currentUser?.id;
    const myUserId = currentUser?.id;
    const serverRolesDesc = useMemo(
        () => [...roles].filter(r => r.serverId === serverId).sort((a, b) => b.position - a.position),
        [roles, serverId]
    );

    const getMemberRoles = (userId: bigint) => roleRowsByUserId.get(userId) || [];

    const getHighestRolePosition = (userId: bigint) => {
        return highestRolePositionByUserId.get(userId) || 0;
    };

    const myRoles = myUserId !== undefined ? getMemberRoles(myUserId) : [];
    const myHighestRolePosition = myUserId !== undefined ? getHighestRolePosition(myUserId) : 0;
    const canManageRoles = isOwner || myRoles.some(r =>
        (r.permissions & PERMISSIONS.ADMINISTRATOR) !== 0n ||
        (r.permissions & PERMISSIONS.MANAGE_ROLES) !== 0n
    );
    const canKickMembers = isOwner || myRoles.some(r =>
        (r.permissions & PERMISSIONS.ADMINISTRATOR) !== 0n ||
        (r.permissions & PERMISSIONS.KICK_MEMBERS) !== 0n
    );
    const canBanMembers = isOwner || myRoles.some(r =>
        (r.permissions & PERMISSIONS.ADMINISTRATOR) !== 0n ||
        (r.permissions & PERMISSIONS.BAN_MEMBERS) !== 0n
    );

    const handleAssignRole = (targetUserId: bigint, roleId: bigint) => {
        if (!myUserId || !canManageRoles) return;
        if (targetUserId === myUserId || targetUserId === server.ownerId) return;

        const targetHighest = getHighestRolePosition(targetUserId);
        const role = serverRolesDesc.find(r => r.id === roleId);
        if (!role) return;

        if (!isOwner) {
            if (targetHighest >= myHighestRolePosition) return;
            if (Number(role.position) >= myHighestRolePosition) return;
        }

        const alreadyHasRole = memberRoleKeySet.has(`${targetUserId}-${roleId}`);
        if (alreadyHasRole) return;

        if (!reducers) return;
        reducers.assignRole({ serverId, userId: targetUserId, roleId });
        setRoleMenuForUser(null);
    };

    const handleRemoveRole = (targetUserId: bigint, roleId: bigint) => {
        if (!myUserId || !canManageRoles) return;
        if (targetUserId === myUserId || targetUserId === server.ownerId) return;

        const role = serverRolesDesc.find(r => r.id === roleId);
        if (!role || role.isDefault) return;

        const targetHighest = getHighestRolePosition(targetUserId);
        if (!isOwner) {
            if (targetHighest >= myHighestRolePosition) return;
            if (Number(role.position) >= myHighestRolePosition) return;
        }

        if (!reducers) return;
        reducers.removeRole({ serverId, userId: targetUserId, roleId });
    };

    useEffect(() => {
        setHeaderActions(
            <div className="flex items-center gap-2">
                <span className="text-xs text-text-secondary hidden sm:inline">
                    {serverMemberData.length} member{serverMemberData.length !== 1 ? 's' : ''}
                </span>
                <div className="relative w-56">
                    <input
                        type="text"
                        placeholder="Search members..."
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        className="w-full h-8 bg-oled-surface border border-oled-border rounded-md pl-8 pr-3 text-sm focus:outline-none focus:border-accent transition-colors"
                    />
                    <svg className="w-3.5 h-3.5 text-text-secondary absolute left-2.5 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                </div>
            </div>
        );

        return () => setHeaderActions(null);
    }, [search, serverMemberData.length, setHeaderActions]);

    const canModerateTarget = (targetUserId: bigint) => {
        if (!myUserId) return false;
        if (targetUserId === myUserId) return false;
        if (targetUserId === server.ownerId) return false;
        const targetHighest = getHighestRolePosition(targetUserId);
        return isOwner || targetHighest < myHighestRolePosition;
    };

    const handleKickMember = (targetUserId: bigint, displayName: string) => {
        if (!reducers || !canKickMembers || !canModerateTarget(targetUserId)) return;
        const confirmed = window.confirm(`Kick ${displayName}? They will be able to rejoin with an invite.`);
        if (!confirmed) return;
        reducers.kickMember({ serverId, userId: targetUserId });
    };

    const handleBanMember = (targetUserId: bigint, displayName: string) => {
        if (!reducers || !canBanMembers || !canModerateTarget(targetUserId)) return;
        const reason = window.prompt(`Ban ${displayName}? Enter a reason (optional).`, '');
        if (reason === null) return;
        reducers.banMember({
            serverId,
            userId: targetUserId,
            reason: reason.trim() || undefined,
        });
    };

    const handleMemberContextMenu = (e: React.MouseEvent, user: { id: bigint; displayName?: string; username: string }, userRoles: any[]) => {
        e.preventDefault();
        const userId = user.id;
        const displayName = user.displayName || user.username || 'member';
        const canModerate = canModerateTarget(userId);
        const canManageTarget = canManageRoles &&
            userId !== myUserId &&
            userId !== server.ownerId &&
            (isOwner || getHighestRolePosition(userId) < myHighestRolePosition);
        const removableRoles = canManageTarget
            ? userRoles.filter(r => !r.isDefault && (isOwner || Number(r.position) < myHighestRolePosition))
            : [];

        const items: any[] = [
            {
                label: 'Profile',
                icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>,
                onClick: () => openProfile(userId, { x: e.clientX, y: e.clientY }, 'default')
            },
            {
                label: 'Message',
                icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>,
                onClick: () => openProfile(userId, { x: e.clientX, y: e.clientY }, 'default')
            },
            {
                label: 'Copy ID',
                icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>,
                onClick: () => navigator.clipboard.writeText(userId.toString())
            },
        ];
        if (removableRoles.length > 0) {
            items.push({ type: 'separator' as const });
            for (const role of removableRoles) {
                items.push({
                    label: `Remove ${role.name}`,
                    icon: <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: role.color || '#6366f1' }} />,
                    onClick: () => handleRemoveRole(userId, role.id)
                });
            }
        }
        items.push(
            { type: 'separator' as const },
            {
                label: 'Kick Member',
                icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>,
                onClick: () => handleKickMember(userId, displayName),
                variant: 'danger' as const,
                disabled: !(canKickMembers && canModerate)
            },
            {
                label: 'Ban Member',
                icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 5.636l-1.414 1.414m-9.9 9.9L5.636 18.364m12.728 0l-1.414-1.414m-9.9-9.9L5.636 5.636" /><circle cx="12" cy="12" r="3" strokeWidth={2} /></svg>,
                onClick: () => handleBanMember(userId, displayName),
                variant: 'danger' as const,
                disabled: !(canBanMembers && canModerate)
            }
        );
        openContextMenu(e, items);
    };

    return (
        <div className="flex-1 flex flex-col bg-oled-bg h-full overflow-hidden">
            <div className="flex-1 overflow-y-auto">
                <div className="bg-oled-bg border-b border-oled-border overflow-hidden">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="border-b border-oled-border bg-oled-surface/50 text-xs font-semibold text-text-secondary uppercase tracking-wider">
                                <th className="px-6 py-3 cursor-pointer hover:bg-oled-surface transition-colors" onClick={() => setSort('name')}>User</th>
                                <th className="px-6 py-3">Roles</th>
                                <th className="px-6 py-3 cursor-pointer hover:bg-oled-surface transition-colors" onClick={() => setSort('joined')}>Joined</th>
                                <th className="px-6 py-3 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-oled-border">
                            {serverMemberData.map(({ member, user, roles }) => {
                                const userRoleIds = new Set(roles.map(r => r.id));
                                const targetHighest = getHighestRolePosition(user!.id);
                                const canManageTarget = canManageRoles &&
                                    user!.id !== myUserId &&
                                    user!.id !== server.ownerId &&
                                    (isOwner || targetHighest < myHighestRolePosition);
                                const assignableRoles = serverRolesDesc.filter(r =>
                                    !r.isDefault &&
                                    !userRoleIds.has(r.id) &&
                                    (isOwner || Number(r.position) < myHighestRolePosition)
                                );
                                const showRoleMenu = roleMenuForUser === user!.id.toString();
                                const nameColorRole = roles
                                    .filter((r: any) => displayByRoleId.get(r.id)?.colorizeName ?? false)
                                    .sort((a: any, b: any) => b.position - a.position)[0];
                                const nameColor = nameColorRole?.color;

                                return (
                                <tr
                                    key={member.id.toString()}
                                    className="group hover:bg-oled-bg/50 transition-colors"
                                    onContextMenu={(e) => handleMemberContextMenu(e, user!, roles)}
                                >
                                    <td className="px-6 py-4">
                                        <div
                                            className="flex items-center gap-3 cursor-pointer"
                                            onClick={(e) => openProfile(user!.id, e, 'default')}
                                        >
                                            <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center overflow-hidden">
                                                {user!.avatarUrl ? (
                                                    <img src={user!.avatarUrl} alt={`${user!.displayName || user!.username} avatar`} className="w-full h-full object-cover" />
                                                ) : (
                                                    <span className="font-semibold">{(user!.displayName || user!.username).charAt(0).toUpperCase()}</span>
                                                )}
                                            </div>
                                            <div>
                                                <div className="font-medium text-text-primary group-hover:underline" style={nameColor ? { color: nameColor } : undefined}>
                                                    {user!.displayName || user!.username}
                                                </div>
                                                <div className="text-xs text-text-secondary">@{user!.username}</div>
                                            </div>
                                            {server.ownerId === user!.id && (
                                                <span className="px-2 py-0.5 bg-accent/10 text-accent text-xs rounded-full font-medium ml-2 border border-accent/20">
                                                    Owner
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="px-6 py-4">
                                        <div className="flex flex-wrap gap-1">
                                            {roles.length > 0 ? roles.map(role => (
                                                <span
                                                    key={role.id.toString()}
                                                    className="px-2 py-0.5 rounded-full text-xs font-medium border border-transparent"
                                                    style={{
                                                        backgroundColor: `${role.color}15`,
                                                        color: role.color,
                                                        borderColor: `${role.color}30`
                                                    }}
                                                >
                                                    {role.name}
                                                </span>
                                            )) : (
                                                <span className="text-text-secondary text-sm italic">No roles</span>
                                            )}
                                            {canManageTarget && (
                                                <div className="relative">
                                                    <button
                                                        onClick={(e) => {
                                                            if (showRoleMenu) {
                                                                setRoleMenuForUser(null);
                                                                setAddRoleMenuPosition(null);
                                                            } else {
                                                                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                                                                setAddRoleMenuPosition({ top: rect.bottom + 8, left: rect.left });
                                                                setRoleMenuForUser(user!.id.toString());
                                                            }
                                                        }}
                                                        className="w-5 h-5 rounded-full bg-oled-border hover:bg-accent hover:text-white flex items-center justify-center text-xs transition-colors opacity-0 group-hover:opacity-100"
                                                        title="Add role"
                                                    >
                                                        +
                                                    </button>
                                                    {showRoleMenu && addRoleMenuPosition && createPortal(
                                                        <>
                                                            <div className="fixed inset-0 z-[9999]" onClick={() => { setRoleMenuForUser(null); setAddRoleMenuPosition(null); }} />
                                                            <div
                                                                className="fixed w-52 bg-oled-surface border border-oled-border rounded-lg shadow-xl z-[10000] p-1.5 space-y-1"
                                                                style={{ top: addRoleMenuPosition.top, left: addRoleMenuPosition.left }}
                                                            >
                                                                {assignableRoles.length > 0 ? assignableRoles.map(role => (
                                                                    <button
                                                                        key={role.id.toString()}
                                                                        onClick={() => { handleAssignRole(user!.id, role.id); setRoleMenuForUser(null); setAddRoleMenuPosition(null); }}
                                                                        className="w-full flex items-center gap-2 px-2 py-1.5 text-left text-sm rounded hover:bg-oled-bg transition-colors"
                                                                    >
                                                                        <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: role.color || '#6366f1' }} />
                                                                        <span className="truncate">{role.name}</span>
                                                                    </button>
                                                                )) : (
                                                                    <div className="px-2 py-1.5 text-xs text-text-secondary">No assignable roles</div>
                                                                )}
                                                            </div>
                                                        </>,
                                                        document.body
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 text-sm text-text-secondary">
                                        Unknown
                                    </td>
                                    <td className="px-6 py-4 text-right">
                                        <button
                                            onClick={(e) => handleMemberContextMenu(e, user!, roles)}
                                            className="text-text-secondary hover:text-text-primary p-1 rounded hover:bg-oled-bg transition-colors"
                                            title="Member actions"
                                        >
                                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
                                            </svg>
                                        </button>
                                    </td>
                                </tr>
                            )})}
                        </tbody>
                    </table>
                </div>
            </div>
            {ContextMenuComponent}
        </div>
    );
}
