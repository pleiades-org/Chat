import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useTable } from 'spacetimedb/react';
import { tables } from '../module_bindings';
import { useModalBehavior } from '../hooks/useModalBehavior';
import { PERMISSIONS, PERMISSION_LABELS, hasServerPermission } from '../utils/permissions';
import { useUsersMap } from '../hooks/useLookupMaps';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useReducers } from '../hooks/useDb';
import { useUI } from '../contexts/UIContext';
import { useContextMenu } from './ContextMenu';

export { PERMISSIONS, PERMISSION_LABELS };

interface ServerSettingsModalProps {
    serverId: bigint;
    onClose: () => void;
}

type Tab = 'overview' | 'roles' | 'members' | 'danger';

export default function ServerSettingsModal({ serverId, onClose }: ServerSettingsModalProps) {
    const [servers] = useTable(tables.server);
    const [roles] = useTable(tables.role);
    const [roleDisplaySettings] = useTable(tables.roleDisplaySetting);
    const [serverMembers] = useTable(tables.serverMember);
    const [users] = useTable(tables.user);
    const [memberRoles] = useTable(tables.memberRole);

    const [activeTab, setActiveTab] = useState<Tab>('overview');
    const [editingRole, setEditingRole] = useState<bigint | null>(null);
    const [memberSearch, setMemberSearch] = useState('');
    useModalBehavior(onClose);

    const usersById = useUsersMap(users);
    const myUser = useCurrentUser(users);
    const serversById = useMemo(() => new Map([...servers].map(s => [s.id, s])), [servers]);
    const server = serversById.get(serverId);
    if (!server) return null;

    const serverRoles = useMemo(() => {
        const displayByRoleId = new Map(
            [...roleDisplaySettings]
                .filter(setting => setting.serverId === serverId)
                .map(setting => [setting.roleId, setting])
        );
        return [...roles]
            .filter(r => r.serverId === serverId)
            .map(r => ({
                ...r,
                colorizeName: displayByRoleId.get(r.id)?.colorizeName ?? false,
                separateInSidebar: displayByRoleId.get(r.id)?.separateInSidebar ?? false,
            }))
            .sort((a, b) => a.position - b.position);
    }, [roles, roleDisplaySettings, serverId]);
    const serverMemberRows = useMemo(
        () => [...serverMembers].filter(m => m.serverId === serverId),
        [serverId, serverMembers]
    );
    const serverMemberRoleRows = useMemo(
        () => [...memberRoles].filter(mr => mr.serverId === serverId),
        [memberRoles, serverId]
    );

    const canManageOverview = myUser
        ? hasServerPermission(
            {
                serverId,
                userId: myUser.id,
                ownerId: server.ownerId,
                roles: serverRoles,
                memberRoles: serverMemberRoleRows,
                serverMembers: serverMemberRows,
            },
            PERMISSIONS.MANAGE_CHANNELS
        )
        : false;
    const canManageRoles = myUser
        ? hasServerPermission(
            {
                serverId,
                userId: myUser.id,
                ownerId: server.ownerId,
                roles: serverRoles,
                memberRoles: serverMemberRoleRows,
                serverMembers: serverMemberRows,
            },
            PERMISSIONS.MANAGE_ROLES
        )
        : false;
    const canKickMembers = myUser
        ? hasServerPermission(
            {
                serverId,
                userId: myUser.id,
                ownerId: server.ownerId,
                roles: serverRoles,
                memberRoles: serverMemberRoleRows,
                serverMembers: serverMemberRows,
            },
            PERMISSIONS.KICK_MEMBERS
        )
        : false;
    const canBanMembers = myUser
        ? hasServerPermission(
            {
                serverId,
                userId: myUser.id,
                ownerId: server.ownerId,
                roles: serverRoles,
                memberRoles: serverMemberRoleRows,
                serverMembers: serverMemberRows,
            },
            PERMISSIONS.BAN_MEMBERS
        )
        : false;
    const canDeleteServer = myUser?.id === server.ownerId;

    const enrichedRolesById = useMemo(() => new Map(serverRoles.map(r => [r.id, r])), [serverRoles]);
    const memberRolesByUserId = useMemo(() => {
        const out = new Map<bigint, any[]>();
        for (const mr of serverMemberRoleRows) {
            const role = enrichedRolesById.get(mr.roleId);
            if (!role) continue;
            const existing = out.get(mr.userId);
            if (existing) {
                existing.push(role);
            } else {
                out.set(mr.userId, [role]);
            }
        }
        return out;
    }, [enrichedRolesById, serverMemberRoleRows]);

    const members = useMemo(
        () => serverMemberRows
            .map(m => {
                const user = usersById.get(m.userId);
                const userRoles = memberRolesByUserId.get(m.userId) || [];
                return { member: m, user, roles: userRoles };
            })
            .filter(m => m.user),
        [memberRolesByUserId, serverMemberRows, usersById]
    );

    const availableTabs: Tab[] = ['overview'];
    if (canManageRoles) {
        availableTabs.push('roles');
    }
    if (canManageRoles || canKickMembers || canBanMembers || canDeleteServer) {
        availableTabs.push('members');
    }
    if (canDeleteServer) {
        availableTabs.push('danger');
    }

    useEffect(() => {
        if (!availableTabs.includes(activeTab)) {
            setActiveTab(availableTabs[0] || 'overview');
        }
    }, [activeTab, availableTabs]);

    return (
        <div className="backdrop-fade-in fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[70] p-2 md:p-4" onClick={onClose}>
            <div
                className="modal-zoom-in bg-oled-bg border border-oled-border w-full md:max-w-6xl h-[96dvh] md:h-[82vh] rounded-xl flex flex-col md:flex-row overflow-hidden shadow-2xl pb-[env(safe-area-inset-bottom)] md:pb-0"
                onClick={e => e.stopPropagation()}
            >
                {/* Sidebar */}
                <div className="w-full md:w-56 bg-oled-surface border-b md:border-b-0 md:border-r border-oled-border flex flex-col">
                    <div className="p-4 border-b border-oled-border">
                        <h2 className="font-semibold truncate">{server.name}</h2>
                        <p className="text-xs text-text-secondary">Server Settings</p>
                    </div>
                    <nav className="flex-1 p-2 flex md:block gap-1 overflow-x-auto md:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                        <TabButton active={activeTab === 'overview'} onClick={() => setActiveTab('overview')}>
                            <SettingsIcon /> Overview
                        </TabButton>
                        {canManageRoles && (
                            <TabButton active={activeTab === 'roles'} onClick={() => setActiveTab('roles')}>
                                <ShieldIcon /> Roles
                            </TabButton>
                        )}
                        {(canManageRoles || canKickMembers || canBanMembers || canDeleteServer) && (
                            <TabButton active={activeTab === 'members'} onClick={() => setActiveTab('members')}>
                                <UsersIcon /> Members
                            </TabButton>
                        )}
                        {canDeleteServer && (
                            <>
                                <div className="h-4" />
                                <TabButton active={activeTab === 'danger'} onClick={() => setActiveTab('danger')} variant="danger">
                                    <TrashIcon /> Danger Zone
                                </TabButton>
                            </>
                        )}
                    </nav>
                </div>

                {/* Content */}
                <div className="flex-1 flex flex-col">
                    <div className="min-h-12 px-4 md:px-6 py-2 md:py-0 border-b border-oled-border flex items-center gap-3 flex-shrink-0">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                            <h3 className="font-semibold capitalize whitespace-nowrap">
                                {activeTab === 'danger' ? 'Danger Zone' : activeTab}
                            </h3>
                            {activeTab === 'members' && (
                                <input
                                    type="text"
                                    value={memberSearch}
                                    onChange={e => setMemberSearch(e.target.value)}
                                    placeholder="Search members..."
                                    className="w-full max-w-sm h-8 bg-oled-surface border border-oled-border rounded-md px-3 text-sm focus:outline-none focus:border-accent"
                                />
                            )}
                        </div>
                        <button onClick={onClose} className="text-text-secondary hover:text-text-primary p-1">
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>

                    <div className={`flex-1 overflow-y-auto [&::-webkit-scrollbar]:hidden ${activeTab === 'members' ? '' : 'p-4 md:p-6'}`}>
                        {activeTab === 'overview' && (
                            <OverviewTab server={server} canEdit={canManageOverview} />
                        )}
                        {activeTab === 'roles' && canManageRoles && (
                            <RolesTab
                                serverId={serverId}
                                roles={serverRoles}
                                members={members}
                                memberRoles={serverMemberRoleRows}
                                ownerId={server.ownerId}
                                myUser={myUser}
                                editingRole={editingRole}
                                setEditingRole={setEditingRole}
                                canManageRoles={canManageRoles}
                            />
                        )}
                        {activeTab === 'members' && (
                            <MembersTab
                                members={members}
                                roles={serverRoles}
                                memberRoles={serverMemberRoleRows}
                                serverId={serverId}
                                ownerId={server.ownerId}
                                searchQuery={memberSearch}
                                canManageRoles={canManageRoles}
                                canKickMembers={canKickMembers}
                                canBanMembers={canBanMembers}
                                myUser={myUser}
                            />
                        )}
                        {activeTab === 'danger' && canDeleteServer && (
                            <DangerTab server={server} onClose={onClose} />
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

function TabButton({
    children,
    active,
    onClick,
    variant = 'default'
}: {
    children: React.ReactNode;
    active: boolean;
    onClick: () => void;
    variant?: 'default' | 'danger';
}) {
    return (
        <button
            onClick={onClick}
            className={`shrink-0 md:w-full px-3 py-2 rounded text-sm text-left flex items-center gap-2 transition-colors whitespace-nowrap ${active
                ? variant === 'danger'
                    ? 'bg-danger/20 text-danger'
                    : 'bg-accent text-white'
                : variant === 'danger'
                    ? 'text-danger/70 hover:text-danger hover:bg-danger/10'
                    : 'text-text-secondary hover:text-text-primary hover:bg-oled-surface'
                }`}
        >
            {children}
        </button>
    );
}

// Overview Tab
function OverviewTab({ server, canEdit }: { server: any; canEdit: boolean }) {
    const reducers = useReducers();
    const [name, setName] = useState(server.name);
    const [description, setDescription] = useState(server.description || '');
    const [iconUrl, setIconUrl] = useState(server.iconUrl || '');
    const [isPublic, setIsPublic] = useState(server.isPublic);
    const [saving, setSaving] = useState(false);
    const [baseline, setBaseline] = useState({
        name: server.name,
        description: server.description || '',
        iconUrl: server.iconUrl || '',
        isPublic: server.isPublic,
    });

    useEffect(() => {
        const nextBaseline = {
            name: server.name,
            description: server.description || '',
            iconUrl: server.iconUrl || '',
            isPublic: server.isPublic,
        };
        setName(nextBaseline.name);
        setDescription(nextBaseline.description);
        setIconUrl(nextBaseline.iconUrl);
        setIsPublic(nextBaseline.isPublic);
        setBaseline(nextBaseline);
    }, [server]);

    const hasPendingOverviewChanges =
        name !== baseline.name ||
        description !== baseline.description ||
        iconUrl !== baseline.iconUrl ||
        isPublic !== baseline.isPublic;

    const handleSave = () => {
        if (!canEdit) return;
        if (!reducers) return;
        if (!hasPendingOverviewChanges) return;

        setSaving(true);
        reducers.updateServerSettings({
            serverId: server.id,
            name: name !== server.name ? name : undefined,
            description: description !== (server.description || '') ? description || undefined : undefined,
            iconUrl: iconUrl !== (server.iconUrl || '') ? iconUrl || undefined : undefined,
            isPublic: isPublic !== server.isPublic ? isPublic : undefined,
        });
        setBaseline({ name, description, iconUrl, isPublic });
        setTimeout(() => setSaving(false), 500);
    };

    return (
        <div className="relative min-h-full">
            <div className={`max-w-lg space-y-6 ${canEdit && hasPendingOverviewChanges ? 'pb-24' : ''}`}>
                {!canEdit && (
                    <div className="p-3 text-sm text-warning bg-warning/10 border border-warning/20 rounded-lg">
                        You can view these settings, but you need Manage Channels permission to edit them.
                    </div>
                )}
                <div>
                    <label className="block text-sm font-medium mb-2">Server Name</label>
                    <input
                        type="text"
                        value={name}
                        onChange={e => setName(e.target.value)}
                        className="w-full bg-oled-bg border border-oled-border rounded-lg px-4 py-2.5 focus:outline-none focus:border-accent"
                        disabled={!canEdit}
                    />
                </div>

                <div>
                    <label className="block text-sm font-medium mb-2">Description</label>
                    <textarea
                        value={description}
                        onChange={e => setDescription(e.target.value)}
                        rows={3}
                        className="w-full bg-oled-bg border border-oled-border rounded-lg px-4 py-2.5 focus:outline-none focus:border-accent resize-none"
                        placeholder="What's this server about?"
                        disabled={!canEdit}
                    />
                </div>

                <div>
                    <label className="block text-sm font-medium mb-2">Icon URL</label>
                    <div className="flex gap-3 items-start">
                        <div className="w-16 h-16 rounded-xl bg-oled-bg border border-oled-border flex items-center justify-center overflow-hidden flex-shrink-0">
                            {iconUrl ? (
                                <img src={iconUrl} alt="Server icon preview" className="w-full h-full object-cover" />
                            ) : (
                                <span className="text-2xl font-bold text-text-secondary">
                                    {server.name.charAt(0).toUpperCase()}
                                </span>
                            )}
                        </div>
                        <input
                            type="text"
                            value={iconUrl}
                            onChange={e => setIconUrl(e.target.value)}
                            className="flex-1 bg-oled-bg border border-oled-border rounded-lg px-4 py-2.5 focus:outline-none focus:border-accent"
                            placeholder="https://example.com/icon.png"
                            disabled={!canEdit}
                        />
                    </div>
                </div>

                <div>
                    <label className="flex items-center gap-3 cursor-pointer">
                        <div
                            onClick={() => {
                                if (!canEdit) return;
                                setIsPublic(!isPublic);
                            }}
                            className={`w-11 h-6 rounded-full transition-colors relative ${isPublic ? 'bg-accent' : 'bg-oled-border'}`}
                        >
                            <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-transform ${isPublic ? 'left-6' : 'left-1'}`} />
                        </div>
                        <div>
                            <div className="font-medium">Public Server</div>
                            <div className="text-xs text-text-secondary">Anyone can discover and join this server</div>
                        </div>
                    </label>
                </div>
            </div>

            {canEdit && (
                <div
                    className={`absolute left-0 right-0 bottom-0 p-4 md:p-5 transition-all duration-200 ease-out ${hasPendingOverviewChanges ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none'
                        }`}
                >
                    <div className="mx-auto w-full max-w-xl rounded-xl border border-oled-border bg-oled-surface/95 backdrop-blur-sm shadow-2xl px-4 py-3 flex items-center justify-between gap-3">
                        <p className="text-sm text-text-secondary">Unsaved server changes</p>
                        <div className="flex items-center gap-2">
                            <button
                                onClick={() => {
                                    setName(baseline.name);
                                    setDescription(baseline.description);
                                    setIconUrl(baseline.iconUrl);
                                    setIsPublic(baseline.isPublic);
                                }}
                                className="px-3 py-2 border border-oled-border rounded-md text-sm text-text-secondary hover:text-text-primary hover:bg-oled-bg transition-colors"
                            >
                                Reset
                            </button>
                            <button
                                onClick={handleSave}
                                disabled={saving || !name.trim()}
                                className="px-4 py-2 bg-accent text-white rounded-md hover:bg-accent-hover transition-colors text-sm font-medium disabled:opacity-50"
                            >
                                {saving ? 'Saving...' : 'Save Changes'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

// Roles Tab
function RolesTab({
    serverId,
    roles,
    members,
    memberRoles,
    ownerId,
    myUser,
    editingRole,
    setEditingRole,
    canManageRoles,
}: {
    serverId: bigint;
    roles: any[];
    members: any[];
    memberRoles: any[];
    ownerId: bigint;
    myUser: any;
    editingRole: bigint | null;
    setEditingRole: (id: bigint | null) => void;
    canManageRoles: boolean;
}) {
    const reducers = useReducers();
    const [showCreateRole, setShowCreateRole] = useState(false);
    const [draggedRoleId, setDraggedRoleId] = useState<bigint | null>(null);
    const [dragOverRoleId, setDragOverRoleId] = useState<bigint | null>(null);

    if (editingRole) {
        const role = roles.find(r => r.id === editingRole);
        if (role) {
            return (
                <RoleEditor
                    role={role}
                    roles={roles}
                    members={members}
                    memberRoles={memberRoles}
                    serverId={serverId}
                    ownerId={ownerId}
                    myUser={myUser}
                    onClose={() => setEditingRole(null)}
                    canManageRoles={canManageRoles}
                />
            );
        }
    }

    if (showCreateRole && canManageRoles) {
        return <CreateRoleForm serverId={serverId} onClose={() => setShowCreateRole(false)} />;
    }

    const handleDragStart = (e: React.DragEvent, roleId: bigint, isDefault: boolean) => {
        if (!canManageRoles || isDefault) {
            e.preventDefault();
            return;
        }
        setDraggedRoleId(roleId);
        e.dataTransfer.effectAllowed = 'move';
    };

    const handleDragOver = (e: React.DragEvent, roleId: bigint) => {
        if (!canManageRoles) return;
        e.preventDefault();
        if (draggedRoleId && draggedRoleId !== roleId) {
            setDragOverRoleId(roleId);
        }
    };

    const handleDragLeave = () => {
        setDragOverRoleId(null);
    };

    const handleDrop = (e: React.DragEvent, targetRoleId: bigint) => {
        if (!canManageRoles) return;
        e.preventDefault();
        if (!draggedRoleId || draggedRoleId === targetRoleId) {
            setDraggedRoleId(null);
            setDragOverRoleId(null);
            return;
        }

        if (!reducers) return;

        // Work against the same order used for rendering.
        const orderedRoles = [...roles].sort((a, b) => b.position - a.position);
        const draggedIndex = orderedRoles.findIndex(r => r.id === draggedRoleId);
        const targetIndex = orderedRoles.findIndex(r => r.id === targetRoleId);

        if (draggedIndex === -1 || targetIndex === -1) return;

        // Create new order
        const newRoles = [...orderedRoles];
        const [removed] = newRoles.splice(draggedIndex, 1);
        newRoles.splice(targetIndex, 0, removed);

        // Keep top role highest and preserve default role at position 0.
        const orderedNonDefaultRoles = newRoles.filter(role => !role.isDefault);
        orderedNonDefaultRoles.forEach((role, index) => {
            const newPosition = orderedNonDefaultRoles.length - index;
            if (role.position !== newPosition) {
                reducers.updateRole({
                    roleId: role.id,
                    name: undefined,
                    color: undefined,
                    permissions: undefined,
                    position: newPosition,
                    colorizeName: undefined,
                    separateInSidebar: undefined,
                });
            }
        });

        setDraggedRoleId(null);
        setDragOverRoleId(null);
    };

    const handleDragEnd = () => {
        setDraggedRoleId(null);
        setDragOverRoleId(null);
    };

    // Sort roles by position descending (highest position at top = most power)
    const sortedRoles = [...roles].sort((a, b) => b.position - a.position);

    return (
        <div className="space-y-4">
            {!canManageRoles && (
                <div className="p-3 text-sm text-warning bg-warning/10 border border-warning/20 rounded-lg">
                    You can view roles, but you need Manage Roles permission to modify them.
                </div>
            )}
            <div className="flex justify-between items-center">
                <p className="text-sm text-text-secondary">
                    Roles define permissions for members. Drag to reorder hierarchy.
                </p>
                <button
                    onClick={() => setShowCreateRole(true)}
                    disabled={!canManageRoles}
                    className="px-4 py-2 bg-accent text-white rounded-lg hover:bg-accent-hover transition-colors text-sm font-medium"
                >
                    Create Role
                </button>
            </div>

            <div className="space-y-1">
                {sortedRoles.map((role) => (
                    <div
                        key={role.id.toString()}
                        draggable={canManageRoles && !role.isDefault}
                        onDragStart={(e) => handleDragStart(e, role.id, role.isDefault)}
                        onDragOver={(e) => handleDragOver(e, role.id)}
                        onDragLeave={handleDragLeave}
                        onDrop={(e) => handleDrop(e, role.id)}
                        onDragEnd={handleDragEnd}
                        className={`flex items-center gap-3 p-3 bg-oled-bg border rounded-lg transition-all group ${draggedRoleId === role.id
                            ? 'opacity-50 border-accent'
                            : dragOverRoleId === role.id
                                ? 'border-accent bg-accent/10'
                                : 'border-oled-border hover:border-oled-border/80'
                            } ${role.isDefault || !canManageRoles ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'}`}
                    >
                        <div className={`text-text-secondary ${role.isDefault ? 'opacity-30' : ''}`}>
                            <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                                <path d="M7 2a2 2 0 1 0 .001 4.001A2 2 0 0 0 7 2zm0 6a2 2 0 1 0 .001 4.001A2 2 0 0 0 7 8zm0 6a2 2 0 1 0 .001 4.001A2 2 0 0 0 7 14zm6-8a2 2 0 1 0-.001-4.001A2 2 0 0 0 13 6zm0 2a2 2 0 1 0 .001 4.001A2 2 0 0 0 13 8zm0 6a2 2 0 1 0 .001 4.001A2 2 0 0 0 13 14z" />
                            </svg>
                        </div>
                        <div
                            className="w-4 h-4 rounded-full flex-shrink-0"
                            style={{ backgroundColor: role.color || '#6366f1' }}
                        />
                        <div className="flex-1 min-w-0">
                            <div className="font-medium truncate">{role.name}</div>
                            <div className="text-xs text-text-secondary">
                                {role.isDefault ? 'Default role (cannot be moved)' : `Position: ${role.position}`}
                            </div>
                        </div>
                        <button
                            onClick={() => setEditingRole(role.id)}
                            disabled={!canManageRoles}
                            className="px-3 py-1.5 text-sm text-text-secondary hover:text-text-primary hover:bg-oled-surface rounded transition-colors opacity-0 group-hover:opacity-100 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                            Edit
                        </button>
                    </div>
                ))}

                {roles.length === 0 && (
                    <div className="text-center py-8 text-text-secondary">
                        <p>No roles yet. Create one to get started!</p>
                    </div>
                )}
            </div>
        </div>
    );
}

// Create Role Form
function CreateRoleForm({ serverId, onClose }: { serverId: bigint; onClose: () => void }) {
    const reducers = useReducers();
    const [activeSection, setActiveSection] = useState<'display' | 'permissions'>('display');
    const [name, setName] = useState('');
    const [color, setColor] = useState('#6366f1');
    const [permissions, setPermissions] = useState<bigint>(PERMISSIONS.SEND_MESSAGES | PERMISSIONS.VIEW_CHANNELS);
    const [saving, setSaving] = useState(false);

    const baseline = useMemo(
        () => ({
            name: '',
            color: '#6366f1',
            permissions: PERMISSIONS.SEND_MESSAGES | PERMISSIONS.VIEW_CHANNELS,
        }),
        []
    );
    const hasPendingCreateChanges =
        name !== baseline.name ||
        color !== baseline.color ||
        permissions !== baseline.permissions;

    const togglePermission = (perm: bigint) => {
        if (permissions & perm) {
            setPermissions(permissions & ~perm);
        } else {
            setPermissions(permissions | perm);
        }
    };

    const handleCreate = () => {
        if (!name.trim()) return;
        if (!reducers) return;

        setSaving(true);
        reducers.createRole({
            serverId,
            name: name.trim(),
            color,
            permissions,
            colorizeName: false,
            separateInSidebar: false,
        });
        setTimeout(() => setSaving(false), 400);
        onClose();
    };

    return (
        <div className="relative min-h-full">
            <div className="flex flex-wrap items-center gap-2 border-b border-oled-border pb-3">
                <button onClick={onClose} className="text-text-secondary hover:text-text-primary">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                    </svg>
                </button>
                <div className="flex items-center gap-2 min-w-0">
                    <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: color || '#6366f1' }} />
                    <h3 className="font-semibold truncate">{name.trim() || 'Create Role'}</h3>
                </div>
                <div className="ml-auto flex items-center gap-2">
                    <button
                        onClick={() => setActiveSection('display')}
                        className={`px-3 py-1.5 text-sm rounded-md transition-colors ${activeSection === 'display' ? 'bg-accent text-white' : 'bg-oled-bg text-text-secondary hover:text-text-primary'}`}
                    >
                        Display
                    </button>
                    <button
                        onClick={() => setActiveSection('permissions')}
                        className={`px-3 py-1.5 text-sm rounded-md transition-colors ${activeSection === 'permissions' ? 'bg-accent text-white' : 'bg-oled-bg text-text-secondary hover:text-text-primary'}`}
                    >
                        Permissions
                    </button>
                </div>
            </div>

            <div className={`space-y-4 pt-4 ${hasPendingCreateChanges ? 'pb-24' : ''}`}>
                {activeSection === 'display' && (
                    <>
                        <div>
                            <label className="block text-sm font-medium mb-2">Role Name</label>
                            <input
                                type="text"
                                value={name}
                                onChange={e => setName(e.target.value)}
                                className="w-full bg-oled-bg border border-oled-border rounded-lg px-4 py-2.5 focus:outline-none focus:border-accent"
                                placeholder="New Role"
                                autoFocus
                            />
                        </div>

                        <div>
                            <label className="block text-sm font-medium mb-2">Role Color</label>
                            <div className="flex gap-2 items-center">
                                <input
                                    type="color"
                                    value={color}
                                    onChange={e => setColor(e.target.value)}
                                    className="w-10 h-10 rounded cursor-pointer bg-transparent border-0"
                                />
                                <input
                                    type="text"
                                    value={color}
                                    onChange={e => setColor(e.target.value)}
                                    className="w-28 bg-oled-bg border border-oled-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-accent uppercase"
                                />
                            </div>
                        </div>
                    </>
                )}

                {activeSection === 'permissions' && (
                    <div>
                        <label className="block text-sm font-medium mb-3">Permissions</label>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {(Object.entries(PERMISSIONS) as Array<[keyof typeof PERMISSIONS, bigint]>).map(([key, value]) => (
                                <label key={key} className="flex items-center gap-3 p-3 bg-oled-bg border border-oled-border rounded-lg cursor-pointer hover:border-accent/50 transition-colors">
                                    <input
                                        type="checkbox"
                                        checked={(permissions & value) !== 0n}
                                        onChange={() => togglePermission(value)}
                                        className="w-4 h-4 accent-accent"
                                    />
                                    <div className="font-medium text-sm">{PERMISSION_LABELS[key]}</div>
                                </label>
                            ))}
                        </div>
                    </div>
                )}
            </div>

            <div
                className={`absolute left-0 right-0 bottom-0 p-4 md:p-5 transition-all duration-200 ease-out ${hasPendingCreateChanges ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none'
                    }`}
            >
                <div className="mx-auto w-full max-w-xl rounded-xl border border-oled-border bg-oled-surface/95 backdrop-blur-sm shadow-2xl px-4 py-3 flex items-center justify-between gap-3">
                    <p className="text-sm text-text-secondary">Ready to create this role</p>
                    <div className="flex items-center gap-2">
                        <input
                            type="button"
                            value="Reset"
                            onClick={() => {
                                setName(baseline.name);
                                setColor(baseline.color);
                                setPermissions(baseline.permissions);
                            }}
                            className="px-3 py-2 border border-oled-border rounded-md text-sm text-text-secondary hover:text-text-primary hover:bg-oled-bg transition-colors cursor-pointer"
                        />
                        <button
                            onClick={handleCreate}
                            disabled={saving || !name.trim()}
                            className="px-4 py-2 bg-accent text-white rounded-md hover:bg-accent-hover transition-colors text-sm font-medium disabled:opacity-50"
                        >
                            {saving ? 'Creating...' : 'Create Role'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

// Role Editor
function RoleEditor({
    role,
    roles,
    members,
    memberRoles,
    serverId,
    ownerId,
    myUser,
    onClose,
    canManageRoles,
}: {
    role: any;
    roles: any[];
    members: any[];
    memberRoles: any[];
    serverId: bigint;
    ownerId: bigint;
    myUser: any;
    onClose: () => void;
    canManageRoles: boolean;
}) {
    const reducers = useReducers();
    const [activeSection, setActiveSection] = useState<'display' | 'permissions' | 'members'>('display');
    const [name, setName] = useState(role.name);
    const [color, setColor] = useState(role.color || '#6366f1');
    const [permissions, setPermissions] = useState<bigint>(role.permissions);
    const [colorizeName, setColorizeName] = useState(role.colorizeName ?? false);
    const [separateInSidebar, setSeparateInSidebar] = useState(role.separateInSidebar ?? false);
    const [saving, setSaving] = useState(false);
    const [baseline, setBaseline] = useState({
        name: role.name,
        color: role.color || '#6366f1',
        permissions: role.permissions,
        colorizeName: role.colorizeName ?? false,
        separateInSidebar: role.separateInSidebar ?? false,
    });
    const [memberSearch, setMemberSearch] = useState('');
    const [memberToAdd, setMemberToAdd] = useState('');

    useEffect(() => {
        const next = {
            name: role.name,
            color: role.color || '#6366f1',
            permissions: role.permissions,
            colorizeName: role.colorizeName ?? false,
            separateInSidebar: role.separateInSidebar ?? false,
        };
        setName(next.name);
        setColor(next.color);
        setPermissions(next.permissions);
        setColorizeName(next.colorizeName);
        setSeparateInSidebar(next.separateInSidebar);
        setBaseline(next);
    }, [role]);

    const amOwner = myUser?.id === ownerId;
    const rolesById = useMemo(() => new Map([...roles].map((r: any) => [r.id, r])), [roles]);
    const roleIdsByUserId = useMemo(() => {
        const out = new Map<bigint, bigint[]>();
        for (const mr of memberRoles) {
            const existing = out.get(mr.userId);
            if (existing) {
                existing.push(mr.roleId);
            } else {
                out.set(mr.userId, [mr.roleId]);
            }
        }
        return out;
    }, [memberRoles]);

    const getUserRoleRows = (userId: bigint) =>
        (roleIdsByUserId.get(userId) || [])
            .map((roleId: bigint) => rolesById.get(roleId))
            .filter(Boolean) as any[];

    const getHighestPosition = (userId: bigint) => {
        const userRoles = getUserRoleRows(userId);
        if (userRoles.length === 0) return 0;
        return Math.max(...userRoles.map((r: any) => Number(r.position)));
    };

    const myHighestPosition = myUser ? getHighestPosition(myUser.id) : 0;
    const roleMemberIdSet = useMemo(
        () => new Set(memberRoles.filter((mr: any) => mr.roleId === role.id).map((mr: any) => mr.userId.toString())),
        [memberRoles, role.id]
    );
    const roleMembers = useMemo(
        () => members
            .filter((m: any) => roleMemberIdSet.has(m.user.id.toString()))
            .filter((m: any) => {
                const q = memberSearch.trim().toLowerCase();
                if (!q) return true;
                const display = (m.user.displayName || m.user.username || '').toLowerCase();
                const username = (m.user.username || '').toLowerCase();
                return display.includes(q) || username.includes(q);
            }),
        [memberSearch, members, roleMemberIdSet]
    );

    const canManageTargetForRole = (targetUserId: bigint) => {
        if (!myUser || !canManageRoles || role.isDefault) return false;
        if (amOwner) return true;
        if (targetUserId === ownerId || targetUserId === myUser.id) return false;
        const targetHighestPosition = getHighestPosition(targetUserId);
        return targetHighestPosition < myHighestPosition && Number(role.position) < myHighestPosition;
    };

    const addableMembers = members.filter((m: any) =>
        !roleMemberIdSet.has(m.user.id.toString()) &&
        canManageTargetForRole(m.user.id)
    );

    const togglePermission = (perm: bigint) => {
        if (permissions & perm) {
            setPermissions(permissions & ~perm);
        } else {
            setPermissions(permissions | perm);
        }
    };

    const hasPendingRoleChanges =
        name !== baseline.name ||
        color !== baseline.color ||
        permissions !== baseline.permissions ||
        colorizeName !== baseline.colorizeName ||
        separateInSidebar !== baseline.separateInSidebar;

    const handleSave = () => {
        if (!canManageRoles) return;
        if (!reducers) return;
        if (!hasPendingRoleChanges) return;

        setSaving(true);
        reducers.updateRole({
            roleId: role.id,
            name: name !== role.name ? name : undefined,
            color: color !== role.color ? color : undefined,
            permissions: permissions !== role.permissions ? permissions : undefined,
            position: undefined,
            colorizeName: colorizeName !== (role.colorizeName ?? false) ? colorizeName : undefined,
            separateInSidebar: separateInSidebar !== (role.separateInSidebar ?? false) ? separateInSidebar : undefined,
        });
        setBaseline({ name, color, permissions, colorizeName, separateInSidebar });
        setTimeout(() => setSaving(false), 500);
    };

    const handleDelete = () => {
        if (!canManageRoles) return;
        if (!confirm(`Are you sure you want to delete the "${role.name}" role?`)) return;
        if (!reducers) return;
        reducers.deleteRole({ roleId: role.id });
        onClose();
    };

    const handleAddMember = () => {
        if (!memberToAdd || !reducers) return;
        const targetUserId = BigInt(memberToAdd);
        if (!canManageTargetForRole(targetUserId)) return;
        reducers.assignRole({ serverId, userId: targetUserId, roleId: role.id });
        setMemberToAdd('');
    };

    const handleRemoveMember = (targetUserId: bigint) => {
        if (!reducers) return;
        if (!canManageTargetForRole(targetUserId)) return;
        reducers.removeRole({ serverId, userId: targetUserId, roleId: role.id });
    };

    return (
        <div className="relative min-h-full">
            {!canManageRoles && (
                <div className="mb-3 p-3 text-sm text-warning bg-warning/10 border border-warning/20 rounded-lg">
                    You need Manage Roles permission to edit role settings.
                </div>
            )}

            <div className="flex flex-wrap items-center gap-2 border-b border-oled-border pb-3">
                <button onClick={onClose} className="text-text-secondary hover:text-text-primary">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                    </svg>
                </button>

                <div className="flex items-center gap-2 min-w-0">
                    <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: color || '#6366f1' }} />
                    <h3 className="font-semibold truncate" style={colorizeName && color ? { color } : undefined}>
                        {name || role.name}
                    </h3>
                </div>

                <div className="flex items-center gap-2 ml-auto flex-wrap">
                    <button
                        onClick={() => setActiveSection('display')}
                        className={`px-3 py-1.5 text-sm rounded-md transition-colors ${activeSection === 'display' ? 'bg-accent text-white' : 'bg-oled-bg text-text-secondary hover:text-text-primary'}`}
                    >
                        Display
                    </button>
                    <button
                        onClick={() => setActiveSection('permissions')}
                        className={`px-3 py-1.5 text-sm rounded-md transition-colors ${activeSection === 'permissions' ? 'bg-accent text-white' : 'bg-oled-bg text-text-secondary hover:text-text-primary'}`}
                    >
                        Permissions
                    </button>
                    <button
                        onClick={() => setActiveSection('members')}
                        className={`px-3 py-1.5 text-sm rounded-md transition-colors ${activeSection === 'members' ? 'bg-accent text-white' : 'bg-oled-bg text-text-secondary hover:text-text-primary'}`}
                    >
                        Members
                    </button>
                    <button
                        onClick={handleDelete}
                        disabled={role.isDefault || !canManageRoles}
                        className="px-3 py-1.5 text-xs bg-danger/10 text-danger border border-danger/30 rounded-md hover:bg-danger/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        Delete
                    </button>
                </div>
            </div>

            <div className={`space-y-4 pt-4 ${canManageRoles && hasPendingRoleChanges ? 'pb-24' : ''}`}>
                {activeSection === 'display' && (
                    <>
                        <div>
                            <label className="block text-sm font-medium mb-2">Role Name</label>
                            <input
                                type="text"
                                value={name}
                                onChange={e => setName(e.target.value)}
                                className="w-full bg-oled-bg border border-oled-border rounded-lg px-4 py-2.5 focus:outline-none focus:border-accent"
                                disabled={role.isDefault || !canManageRoles}
                            />
                            {role.isDefault && (
                                <p className="text-xs text-text-secondary mt-1">Default role cannot be renamed.</p>
                            )}
                        </div>

                        <div>
                            <label className="block text-sm font-medium mb-2">Role Color</label>
                            <div className="flex gap-2 items-center">
                                <input
                                    type="color"
                                    value={color}
                                    onChange={e => setColor(e.target.value)}
                                    className="w-10 h-10 rounded cursor-pointer bg-transparent border-0"
                                    disabled={!canManageRoles}
                                />
                                <input
                                    type="text"
                                    value={color}
                                    onChange={e => setColor(e.target.value)}
                                    className="w-28 bg-oled-bg border border-oled-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-accent uppercase"
                                    disabled={!canManageRoles}
                                />
                            </div>
                        </div>

                        {!role.isDefault && (
                            <div className="space-y-3">
                                <label className="flex items-center gap-3 p-3 bg-oled-bg border border-oled-border rounded-lg cursor-pointer hover:border-accent/50 transition-colors">
                                    <input
                                        type="checkbox"
                                        checked={colorizeName}
                                        onChange={e => setColorizeName(e.target.checked)}
                                        className="w-4 h-4 accent-accent"
                                        disabled={!canManageRoles}
                                    />
                                    <div>
                                        <div className="font-medium text-sm">Display role color on names</div>
                                        <div className="text-xs text-text-secondary">Apply this role color to member names across server views.</div>
                                    </div>
                                </label>
                                <label className="flex items-center gap-3 p-3 bg-oled-bg border border-oled-border rounded-lg cursor-pointer hover:border-accent/50 transition-colors">
                                    <input
                                        type="checkbox"
                                        checked={separateInSidebar}
                                        onChange={e => setSeparateInSidebar(e.target.checked)}
                                        className="w-4 h-4 accent-accent"
                                        disabled={!canManageRoles}
                                    />
                                    <div>
                                        <div className="font-medium text-sm">Separate in members sidebar</div>
                                        <div className="text-xs text-text-secondary">Show members with this role under a dedicated category in the right sidebar.</div>
                                    </div>
                                </label>
                            </div>
                        )}
                    </>
                )}

                {activeSection === 'permissions' && (
                    <div>
                        <label className="block text-sm font-medium mb-3">Permissions</label>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {(Object.entries(PERMISSIONS) as Array<[keyof typeof PERMISSIONS, bigint]>).map(([key, value]) => (
                                <label key={key} className="flex items-center gap-3 p-3 bg-oled-bg border border-oled-border rounded-lg cursor-pointer hover:border-accent/50 transition-colors">
                                    <input
                                        type="checkbox"
                                        checked={(permissions & value) !== 0n}
                                        onChange={() => togglePermission(value)}
                                        className="w-4 h-4 accent-accent"
                                        disabled={!canManageRoles}
                                    />
                                    <div className="font-medium text-sm">{PERMISSION_LABELS[key]}</div>
                                </label>
                            ))}
                        </div>
                    </div>
                )}

                {activeSection === 'members' && (
                    <div className="space-y-4">
                        {role.isDefault && (
                            <div className="p-3 text-sm text-text-secondary bg-oled-bg border border-oled-border rounded-lg">
                                Default role is assigned automatically to all members and cannot be managed manually.
                            </div>
                        )}

                        <div className="flex flex-col md:flex-row gap-2">
                            <input
                                type="text"
                                value={memberSearch}
                                onChange={e => setMemberSearch(e.target.value)}
                                placeholder="Search members..."
                                className="flex-1 bg-oled-bg border border-oled-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-accent"
                            />
                            <div className="flex gap-2">
                                <select
                                    value={memberToAdd}
                                    onChange={e => setMemberToAdd(e.target.value)}
                                    disabled={!canManageRoles || role.isDefault || addableMembers.length === 0}
                                    className="min-w-56 bg-oled-bg border border-oled-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-accent"
                                >
                                    <option value="">Select member...</option>
                                    {addableMembers.map((m: any) => (
                                        <option key={m.user.id.toString()} value={m.user.id.toString()}>
                                            {m.user.displayName || m.user.username}
                                        </option>
                                    ))}
                                </select>
                                <button
                                    onClick={handleAddMember}
                                    disabled={!memberToAdd || !canManageRoles || role.isDefault}
                                    className="px-3 py-2 bg-accent text-white rounded-lg hover:bg-accent-hover transition-colors text-sm font-medium disabled:opacity-50"
                                >
                                    Add
                                </button>
                            </div>
                        </div>

                        <div className="border border-oled-border rounded-lg overflow-hidden">
                            <div className="px-3 py-2 border-b border-oled-border bg-oled-bg/50 text-xs uppercase tracking-wide text-text-secondary">
                                Members with this role
                            </div>
                            <div className="max-h-[360px] overflow-y-auto divide-y divide-oled-border">
                                {roleMembers.length === 0 ? (
                                    <div className="px-3 py-6 text-center text-sm text-text-secondary">No members have this role.</div>
                                ) : roleMembers.map(({ user }: any) => {
                                    const removable = canManageTargetForRole(user.id);
                                    const isOwner = user.id === ownerId;
                                    return (
                                        <div key={user.id.toString()} className="px-3 py-2.5 flex items-center justify-between gap-3">
                                            <div className="min-w-0 flex items-center gap-2">
                                                <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center overflow-hidden">
                                                    {user.avatarUrl ? (
                                                        <img src={user.avatarUrl} alt={`${user.displayName || user.username} avatar`} className="w-full h-full object-cover" />
                                                    ) : (
                                                        <span className="font-semibold text-xs">{(user.displayName || user.username).charAt(0).toUpperCase()}</span>
                                                    )}
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="text-sm font-medium truncate">{user.displayName || user.username}</div>
                                                    <div className="text-xs text-text-secondary truncate">@{user.username}</div>
                                                </div>
                                                {isOwner && (
                                                    <span className="px-2 py-0.5 bg-accent/10 text-accent text-xs rounded-full border border-accent/20">Owner</span>
                                                )}
                                            </div>
                                            <button
                                                onClick={() => handleRemoveMember(user.id)}
                                                disabled={!removable}
                                                className="px-2.5 py-1.5 text-xs bg-danger/10 text-danger border border-danger/30 rounded hover:bg-danger/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                            >
                                                Remove
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {canManageRoles && (
                <div
                    className={`absolute left-0 right-0 bottom-0 p-4 md:p-5 transition-all duration-200 ease-out ${hasPendingRoleChanges ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none'
                        }`}
                >
                    <div className="mx-auto w-full max-w-xl rounded-xl border border-oled-border bg-oled-surface/95 backdrop-blur-sm shadow-2xl px-4 py-3 flex items-center justify-between gap-3">
                        <p className="text-sm text-text-secondary">Unsaved role changes</p>
                        <div className="flex items-center gap-2">
                            <button
                                onClick={() => {
                                    setName(baseline.name);
                                    setColor(baseline.color);
                                    setPermissions(baseline.permissions);
                                    setColorizeName(baseline.colorizeName);
                                    setSeparateInSidebar(baseline.separateInSidebar);
                                }}
                                className="px-3 py-2 border border-oled-border rounded-md text-sm text-text-secondary hover:text-text-primary hover:bg-oled-bg transition-colors"
                            >
                                Reset
                            </button>
                            <button
                                onClick={handleSave}
                                disabled={saving || !name.trim()}
                                className="px-4 py-2 bg-accent text-white rounded-md hover:bg-accent-hover transition-colors text-sm font-medium disabled:opacity-50"
                            >
                                {saving ? 'Saving...' : 'Save Changes'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

// Members Tab — table layout identical to MembersView (members special channel)
function MembersTab({
    members,
    roles,
    memberRoles,
    serverId,
    ownerId,
    searchQuery,
    canManageRoles,
    canKickMembers,
    canBanMembers,
    myUser,
}: {
    members: any[];
    roles: any[];
    memberRoles: any[];
    serverId: bigint;
    ownerId: bigint;
    searchQuery: string;
    canManageRoles: boolean;
    canKickMembers: boolean;
    canBanMembers: boolean;
    myUser: any;
}) {
    const reducers = useReducers();
    const { openProfile } = useUI();
    const { openContextMenu, ContextMenuComponent } = useContextMenu();
    const [roleMenuForUser, setRoleMenuForUser] = useState<string | null>(null);
    const [addRoleMenuPosition, setAddRoleMenuPosition] = useState<{ top: number; left: number } | null>(null);
    const [showBanReason, setShowBanReason] = useState<bigint | null>(null);
    const [banReason, setBanReason] = useState('');
    const [sort, setSort] = useState<'name' | 'joined'>('name');

    const amOwner = myUser?.id === ownerId;
    const rolesDesc = useMemo(() => [...roles].sort((a, b) => b.position - a.position), [roles]);
    const rolesById = useMemo(() => new Map([...roles].map((r: any) => [r.id, r])), [roles]);
    const roleIdsByUserId = useMemo(() => {
        const out = new Map<bigint, bigint[]>();
        for (const mr of memberRoles) {
            const existing = out.get(mr.userId);
            if (existing) {
                existing.push(mr.roleId);
            } else {
                out.set(mr.userId, [mr.roleId]);
            }
        }
        return out;
    }, [memberRoles]);

    const getUserRoleRows = (userId: bigint) =>
        (roleIdsByUserId.get(userId) || [])
            .map((roleId: bigint) => rolesById.get(roleId))
            .filter(Boolean) as any[];

    const getHighestPosition = (userId: bigint) => {
        const userRoles = getUserRoleRows(userId);
        if (userRoles.length === 0) return 0;
        return Math.max(...userRoles.map((r: any) => Number(r.position)));
    };

    const myHighestPosition = myUser ? getHighestPosition(myUser.id) : 0;
    const hasManageRolesPerm = canManageRoles;
    const hasKickMembersPerm = canKickMembers;
    const hasBanMembersPerm = canBanMembers;
    const manageableRoles = amOwner
        ? rolesDesc.filter((r: any) => !r.isDefault)
        : rolesDesc.filter((r: any) => !r.isDefault && Number(r.position) < myHighestPosition);

    const filteredMembers = useMemo(() => {
        const list = members.filter(m =>
            m.user.displayName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
            m.user.username.toLowerCase().includes(searchQuery.toLowerCase())
        );
        if (sort === 'name') {
            list.sort((a, b) => {
                const nameA = a.user.displayName || a.user.username;
                const nameB = b.user.displayName || b.user.username;
                return nameA.localeCompare(nameB);
            });
        }
        return list;
    }, [members, searchQuery, sort]);

    const handleKick = (userId: bigint, displayName: string) => {
        if (!myUser || !hasKickMembersPerm) return;
        if (userId === myUser.id || userId === ownerId) return;
        const targetHighestPosition = getHighestPosition(userId);
        if (!amOwner && targetHighestPosition >= myHighestPosition) return;

        if (!confirm(`Are you sure you want to kick ${displayName}? They will be able to rejoin with an invite.`)) return;

        if (!reducers) return;
        reducers.kickMember({ serverId, userId });
    };

    const handleBan = (userId: bigint) => {
        if (!myUser || !hasBanMembersPerm) return;
        if (userId === myUser.id || userId === ownerId) return;
        const targetHighestPosition = getHighestPosition(userId);
        if (!amOwner && targetHighestPosition >= myHighestPosition) return;

        if (!reducers) return;
        reducers.banMember({
            serverId,
            userId,
            reason: banReason.trim() || undefined
        });
        setShowBanReason(null);
        setBanReason('');
    };

    const handleAssignRole = (targetUserId: bigint, roleId: bigint) => {
        if (!myUser || !hasManageRolesPerm) return;
        if (!amOwner && targetUserId === myUser.id) return;
        if (!amOwner && targetUserId === ownerId) return;

        const role = rolesById.get(roleId);
        if (!role) return;

        const targetHighestPosition = getHighestPosition(targetUserId);
        const myPosition = amOwner ? Number.MAX_SAFE_INTEGER : myHighestPosition;
        const rolePos = Number(role.position);
        if (!amOwner && (targetHighestPosition >= myPosition || rolePos >= myPosition)) return;

        const alreadyHasRole = (roleIdsByUserId.get(targetUserId) || []).includes(roleId);
        if (alreadyHasRole) return;

        if (!reducers) return;
        reducers.assignRole({ serverId, userId: targetUserId, roleId });
        setRoleMenuForUser(null);
    };

    const handleRemoveRole = (targetUserId: bigint, roleId: bigint) => {
        if (!myUser || !hasManageRolesPerm) return;
        if (!amOwner && targetUserId === myUser.id) return;
        if (!amOwner && targetUserId === ownerId) return;

        const role = rolesById.get(roleId);
        if (!role) return;

        const targetHighestPosition = getHighestPosition(targetUserId);
        const myPosition = amOwner ? Number.MAX_SAFE_INTEGER : myHighestPosition;
        const rolePos = Number(role.position);
        if (!amOwner && (targetHighestPosition >= myPosition || rolePos >= myPosition)) return;

        if (!reducers) return;
        reducers.removeRole({ serverId, userId: targetUserId, roleId });
    };

    const canModerateTarget = (targetUserId: bigint) => {
        if (!myUser) return false;
        if (targetUserId === myUser.id || targetUserId === ownerId) return false;
        const targetHighest = getHighestPosition(targetUserId);
        return amOwner || targetHighest < myHighestPosition;
    };

    const handleMemberContextMenu = (e: React.MouseEvent, user: any, userRoles: any[]) => {
        e.preventDefault();
        const displayName = user.displayName || user.username || 'member';
        const canKick = canKickMembers && canModerateTarget(user.id);
        const canBan = canBanMembers && canModerateTarget(user.id);
        const canManageTarget = hasManageRolesPerm && (amOwner || (user.id !== myUser?.id && user.id !== ownerId && getHighestPosition(user.id) < myHighestPosition));
        const removableRoles = canManageTarget ? userRoles.filter((r: any) => !r.isDefault && (amOwner || Number(r.position) < myHighestPosition)) : [];

        const items: any[] = [
            {
                label: 'Profile',
                icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>,
                onClick: () => openProfile(user.id, { x: e.clientX, y: e.clientY }, 'default')
            },
            {
                label: 'Message',
                icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>,
                onClick: () => openProfile(user.id, { x: e.clientX, y: e.clientY }, 'default')
            },
            {
                label: 'Copy ID',
                icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>,
                onClick: () => navigator.clipboard.writeText(user.id.toString())
            },
        ];
        if (removableRoles.length > 0) {
            items.push({ type: 'separator' as const });
            for (const role of removableRoles) {
                items.push({
                    label: `Remove ${role.name}`,
                    icon: <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: role.color || '#6366f1' }} />,
                    onClick: () => handleRemoveRole(user.id, role.id)
                });
            }
        }
        items.push(
            { type: 'separator' as const },
            {
                label: 'Kick Member',
                icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>,
                onClick: () => handleKick(user.id, displayName),
                variant: 'danger' as const,
                disabled: !canKick
            },
            {
                label: 'Ban Member',
                icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 5.636l-1.414 1.414m-9.9 9.9L5.636 18.364m12.728 0l-1.414-1.414m-9.9-9.9L5.636 5.636" /><circle cx="12" cy="12" r="3" strokeWidth={2} /></svg>,
                onClick: () => setShowBanReason(user.id),
                variant: 'danger' as const,
                disabled: !canBan
            }
        );
        openContextMenu(e, items);
    };

    const banTargetUser = showBanReason !== null ? filteredMembers.find(m => m.user.id === showBanReason)?.user : null;

    return (
        <div className="flex-1 flex flex-col bg-oled-bg min-h-0 overflow-hidden">
            <div className="flex-1 overflow-y-auto min-h-0">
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
                            {filteredMembers.map(({ member, user, roles: userRoles }) => {
                                const isOwnerRow = user.id === ownerId;
                                const canManageTarget = hasManageRolesPerm && (amOwner || (!isOwnerRow && user.id !== myUser?.id && getHighestPosition(user.id) < myHighestPosition));
                                const userRoleIds = new Set(userRoles.map((r: any) => r.id));
                                const assignableRoles = manageableRoles.filter((r: any) => !userRoleIds.has(r.id));
                                const showRoleMenu = roleMenuForUser === user.id.toString();
                                const nameColorRole = userRoles.filter((r: any) => r.colorizeName).sort((a: any, b: any) => b.position - a.position)[0];
                                const nameColor = nameColorRole?.color;

                                return (
                                    <tr
                                        key={member.id.toString()}
                                        className="group hover:bg-oled-bg/50 transition-colors"
                                        onContextMenu={(e) => handleMemberContextMenu(e, user, userRoles)}
                                    >
                                        <td className="px-6 py-4">
                                            <div
                                                className="flex items-center gap-3 cursor-pointer"
                                                onClick={(e) => openProfile(user.id, e, 'default')}
                                            >
                                                <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center overflow-hidden">
                                                    {user.avatarUrl ? (
                                                        <img src={user.avatarUrl} alt={`${user.displayName || user.username} avatar`} className="w-full h-full object-cover" />
                                                    ) : (
                                                        <span className="font-semibold">{(user.displayName || user.username).charAt(0).toUpperCase()}</span>
                                                    )}
                                                </div>
                                                <div>
                                                    <div className="font-medium text-text-primary group-hover:underline" style={nameColor ? { color: nameColor } : undefined}>
                                                        {user.displayName || user.username}
                                                    </div>
                                                    <div className="text-xs text-text-secondary">@{user.username}</div>
                                                </div>
                                                {isOwnerRow && (
                                                    <span className="px-2 py-0.5 bg-accent/10 text-accent text-xs rounded-full font-medium ml-2 border border-accent/20">
                                                        Owner
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-6 py-4">
                                            <div className="flex flex-wrap gap-1 items-center">
                                                {userRoles.length > 0 ? userRoles.map((role: any) => (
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
                                                                    setRoleMenuForUser(user.id.toString());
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
                                                                    {assignableRoles.length > 0 ? assignableRoles.map((role: any) => (
                                                                        <button
                                                                            key={role.id.toString()}
                                                                            onClick={() => { handleAssignRole(user.id, role.id); setRoleMenuForUser(null); setAddRoleMenuPosition(null); }}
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
                                                onClick={(e) => handleMemberContextMenu(e, user, userRoles)}
                                                className="text-text-secondary hover:text-text-primary p-1 rounded hover:bg-oled-bg transition-colors"
                                                title="Member actions"
                                            >
                                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
                                                </svg>
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Ban reason modal (single instance for current target) */}
            {banTargetUser && (
                <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[80]" onClick={() => setShowBanReason(null)}>
                    <div className="bg-oled-bg border border-oled-border rounded-lg p-4 w-full max-w-md shadow-2xl mx-4" onClick={e => e.stopPropagation()}>
                        <h4 className="font-semibold mb-2">Ban {banTargetUser.displayName || banTargetUser.username}</h4>
                        <p className="text-sm text-text-secondary mb-3">
                            This will permanently ban them from the server. They cannot rejoin.
                        </p>
                        <input
                            type="text"
                            value={banReason}
                            onChange={e => setBanReason(e.target.value)}
                            placeholder="Reason (optional)"
                            className="w-full bg-oled-surface border border-oled-border rounded px-3 py-2 text-sm mb-3 focus:outline-none focus:border-accent"
                            autoFocus
                        />
                        <div className="flex gap-2 justify-end">
                            <button
                                onClick={() => setShowBanReason(null)}
                                className="px-3 py-1.5 text-sm bg-oled-surface border border-oled-border rounded hover:bg-oled-bg transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={() => { handleBan(banTargetUser.id); setShowBanReason(null); setBanReason(''); }}
                                className="px-3 py-1.5 text-sm bg-danger text-white rounded hover:bg-danger/90 transition-colors font-medium"
                            >
                                Ban Member
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {ContextMenuComponent}
        </div>
    );
}

// Danger Zone Tab
function DangerTab({ server, onClose }: { server: any; onClose: () => void }) {
    const reducers = useReducers();
    const [confirmName, setConfirmName] = useState('');

    const handleDelete = () => {
        if (confirmName !== server.name) return;

        if (!reducers) return;
        reducers.deleteServer({ serverId: server.id });
        onClose();
    };

    return (
        <div className="space-y-6 max-w-lg">
            <div className="p-4 bg-danger/10 border border-danger/30 rounded-lg">
                <h4 className="font-semibold text-danger mb-2">Delete Server</h4>
                <p className="text-sm text-text-secondary mb-4">
                    Once you delete a server, there is no going back. This will permanently delete all channels, messages, and member data.
                </p>

                <div className="space-y-3">
                    <div>
                        <label className="block text-sm mb-2">
                            Type <span className="font-bold text-text-primary">{server.name}</span> to confirm
                        </label>
                        <input
                            type="text"
                            value={confirmName}
                            onChange={e => setConfirmName(e.target.value)}
                            className="w-full bg-oled-bg border border-danger/30 rounded-lg px-4 py-2.5 focus:outline-none focus:border-danger"
                            placeholder={server.name}
                        />
                    </div>
                    <button
                        onClick={handleDelete}
                        disabled={confirmName !== server.name}
                        className="w-full px-4 py-2.5 bg-danger text-white rounded-lg hover:bg-danger-hover transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        Delete Server
                    </button>
                </div>
            </div>
        </div>
    );
}

// Icons
const SettingsIcon = () => (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
);

const ShieldIcon = () => (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
    </svg>
);

const UsersIcon = () => (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
    </svg>
);

const TrashIcon = () => (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
    </svg>
);
