import { useState } from 'react';
import { useTable } from 'spacetimedb/react';
import { tables } from '../module_bindings';
import { PERMISSIONS, PERMISSION_LABELS } from './ServerSettingsModal';
import { useModalBehavior } from '../hooks/useModalBehavior';
import { useReducers } from '../hooks/useDb';
import { CHANNEL_TYPE_LABELS } from '../constants/channelTypes';
import ChannelTypeIcon from './ChannelTypeIcon';

interface ChannelSettingsModalProps {
    channelId: bigint;
    serverId: bigint;
    onClose: () => void;
}

type Tab = 'overview' | 'permissions' | 'danger';

export default function ChannelSettingsModal({ channelId, serverId, onClose }: ChannelSettingsModalProps) {
    const [channels] = useTable(tables.channel);
    const [categories] = useTable(tables.category);
    const [roles] = useTable(tables.role);
    const [permissionOverrides] = useTable(tables.channelPermissionOverride);
    const [servers] = useTable(tables.server);

    const [activeTab, setActiveTab] = useState<Tab>('overview');
    useModalBehavior(onClose);

    const channel = [...channels].find(c => c.id === channelId);
    const server = [...servers].find(s => s.id === serverId);
    if (!channel || !server) return null;

    const serverCategories = [...categories].filter(c => c.serverId === serverId);
    const serverRoles = [...roles].filter(r => r.serverId === serverId);
    const channelOverrides = [...permissionOverrides].filter(o => o.channelId === channelId);

    return (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-end md:items-center justify-center z-[70] md:p-4" onClick={onClose}>
            <div
                className="bg-oled-bg border border-oled-border rounded-t-2xl md:rounded-lg w-full md:max-w-5xl h-[96dvh] md:h-[82vh] flex flex-col md:flex-row overflow-hidden shadow-2xl pb-[env(safe-area-inset-bottom)] md:pb-0 mobile-sheet-animate"
                onClick={e => e.stopPropagation()}
            >
                <div className="md:hidden py-2 flex justify-center border-b border-oled-border">
                    <div className="w-10 h-1 rounded-full bg-oled-border" />
                </div>
                {/* Sidebar */}
                <div className="w-full md:w-48 bg-oled-surface border-b md:border-b-0 md:border-r border-oled-border flex flex-col">
                    <div className="p-4 border-b border-oled-border">
                        <h2 className="font-semibold truncate">#{channel.name}</h2>
                        <p className="text-xs text-text-secondary">Channel Settings</p>
                    </div>
                    <nav className="flex-1 p-2 flex md:block gap-1 overflow-x-auto md:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                        <TabButton active={activeTab === 'overview'} onClick={() => setActiveTab('overview')}>
                            <SettingsIcon /> Overview
                        </TabButton>
                        <TabButton active={activeTab === 'permissions'} onClick={() => setActiveTab('permissions')}>
                            <ShieldIcon /> Permissions
                        </TabButton>
                        <div className="h-4" />
                        <TabButton active={activeTab === 'danger'} onClick={() => setActiveTab('danger')} variant="danger">
                            <TrashIcon /> Danger Zone
                        </TabButton>
                    </nav>
                </div>

                {/* Content */}
                <div className="flex-1 flex flex-col">
                    <div className="h-12 px-4 md:px-6 border-b border-oled-border flex items-center justify-between flex-shrink-0">
                        <h3 className="font-semibold capitalize">{activeTab === 'danger' ? 'Danger Zone' : activeTab}</h3>
                        <button onClick={onClose} className="text-text-secondary hover:text-text-primary p-1">
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>

                    <div className="flex-1 overflow-y-auto p-4 md:p-6 [&::-webkit-scrollbar]:hidden">
                        {activeTab === 'overview' && (
                            <OverviewTab channel={channel} categories={serverCategories} />
                        )}
                        {activeTab === 'permissions' && (
                            <PermissionsTab
                                channelId={channelId}
                                roles={serverRoles}
                                overrides={channelOverrides}
                            />
                        )}
                        {activeTab === 'danger' && (
                            <DangerTab channel={channel} onClose={onClose} />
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

function OverviewTab({ channel, categories }: { channel: any; categories: any[] }) {
    const reducers = useReducers();
    const [name, setName] = useState(channel.name);
    const [topic, setTopic] = useState(channel.topic || '');
    const [categoryId, setCategoryId] = useState<string>(channel.categoryId?.toString() || '');
    const [saving, setSaving] = useState(false);

    const handleSave = () => {
        if (!reducers) return;

        setSaving(true);
        reducers.updateChannel({
            channelId: channel.id,
            name: name !== channel.name ? name : undefined,
            topic: topic !== (channel.topic || '') ? topic || undefined : undefined,
            categoryId: categoryId ? BigInt(categoryId) : undefined,
            position: undefined,
        });
        setTimeout(() => setSaving(false), 500);
    };

    return (
        <div className="space-y-6 max-w-md">
            <div>
                <label className="block text-sm font-medium mb-2">Channel Name</label>
                <input
                    type="text"
                    value={name}
                    onChange={e => setName(e.target.value.toLowerCase().replace(/\s+/g, '-'))}
                    className="w-full bg-oled-bg border border-oled-border rounded-lg px-4 py-2.5 focus:outline-none focus:border-accent"
                />
            </div>

            <div>
                <label className="block text-sm font-medium mb-2">Topic</label>
                <textarea
                    value={topic}
                    onChange={e => setTopic(e.target.value)}
                    rows={2}
                    className="w-full bg-oled-bg border border-oled-border rounded-lg px-4 py-2.5 focus:outline-none focus:border-accent resize-none"
                    placeholder="Describe what this channel is for..."
                />
            </div>

            <div>
                <label className="block text-sm font-medium mb-2">Category</label>
                <select
                    value={categoryId}
                    onChange={e => setCategoryId(e.target.value)}
                    className="w-full bg-oled-bg border border-oled-border rounded-lg px-4 py-2.5 focus:outline-none focus:border-accent"
                >
                    <option value="">No Category</option>
                    {categories.map(cat => (
                        <option key={cat.id.toString()} value={cat.id.toString()}>
                            {cat.name}
                        </option>
                    ))}
                </select>
            </div>

            <div className="pt-2">
                <div className="text-sm text-text-secondary mb-2">Channel Type</div>
                <div className="flex items-center gap-2 text-sm">
                    <ChannelTypeIcon type={channel.channelType} className="w-4 h-4 text-accent" />
                    <span>{CHANNEL_TYPE_LABELS[channel.channelType] ?? channel.channelType} Channel</span>
                </div>
            </div>

            <button
                onClick={handleSave}
                disabled={saving || !name.trim()}
                className="px-6 py-2.5 bg-accent text-white rounded-lg hover:bg-accent-hover transition-colors font-medium disabled:opacity-50"
            >
                {saving ? 'Saving...' : 'Save Changes'}
            </button>
        </div>
    );
}

function PermissionsTab({
    channelId,
    roles,
    overrides
}: {
    channelId: bigint;
    roles: any[];
    overrides: any[];
}) {
    const reducers = useReducers();
    const [selectedRoleId, setSelectedRoleId] = useState<bigint | null>(null);
    const [allowPerms, setAllowPerms] = useState<bigint>(0n);
    const [denyPerms, setDenyPerms] = useState<bigint>(0n);

    // Load overrides when role is selected
    const loadRoleOverride = (roleId: bigint) => {
        setSelectedRoleId(roleId);
        const override = overrides.find(o => o.targetType === 'role' && o.targetId === roleId);
        if (override) {
            setAllowPerms(override.allow);
            setDenyPerms(override.deny);
        } else {
            setAllowPerms(0n);
            setDenyPerms(0n);
        }
    };

    const handleSaveOverride = () => {
        if (!selectedRoleId) return;
        if (!reducers) return;

        reducers.setChannelPermissionOverride({
            channelId,
            targetType: 'role',
            targetId: selectedRoleId,
            allow: allowPerms,
            deny: denyPerms,
        });
    };

    const handleRemoveOverride = () => {
        if (!selectedRoleId) return;
        if (!reducers) return;

        reducers.removeChannelPermissionOverride({
            channelId,
            targetType: 'role',
            targetId: selectedRoleId,
        });

        setAllowPerms(0n);
        setDenyPerms(0n);
    };

    const togglePerm = (perm: bigint, type: 'allow' | 'deny') => {
        if (type === 'allow') {
            if (allowPerms & perm) {
                setAllowPerms(allowPerms & ~perm);
            } else {
                setAllowPerms(allowPerms | perm);
                setDenyPerms(denyPerms & ~perm); // Remove from deny if adding to allow
            }
        } else {
            if (denyPerms & perm) {
                setDenyPerms(denyPerms & ~perm);
            } else {
                setDenyPerms(denyPerms | perm);
                setAllowPerms(allowPerms & ~perm); // Remove from allow if adding to deny
            }
        }
    };

    const getPermState = (perm: bigint): 'allow' | 'deny' | 'neutral' => {
        if (allowPerms & perm) return 'allow';
        if (denyPerms & perm) return 'deny';
        return 'neutral';
    };

    return (
        <div className="space-y-4">
            <p className="text-sm text-text-secondary">
                Override permissions for specific roles in this channel.
            </p>

            <div className="flex flex-col lg:flex-row gap-4">
                {/* Role List */}
                <div className="w-full lg:w-48 space-y-1">
                    {roles.map(role => {
                        const hasOverride = overrides.some(o => o.targetType === 'role' && o.targetId === role.id);
                        return (
                            <button
                                key={role.id.toString()}
                                onClick={() => loadRoleOverride(role.id)}
                                className={`w-full px-3 py-2 rounded text-sm text-left flex items-center gap-2 transition-colors ${selectedRoleId === role.id
                                        ? 'bg-accent text-white'
                                        : 'text-text-secondary hover:text-text-primary hover:bg-oled-surface'
                                    }`}
                            >
                                <div
                                    className="w-3 h-3 rounded-full flex-shrink-0"
                                    style={{ backgroundColor: role.color }}
                                />
                                <span className="truncate">{role.name}</span>
                                {hasOverride && (
                                    <span className="ml-auto w-2 h-2 bg-accent rounded-full flex-shrink-0" />
                                )}
                            </button>
                        );
                    })}
                </div>

                {/* Permission Editor */}
                {selectedRoleId ? (
                    <div className="flex-1 space-y-4">
                        <div className="text-sm font-medium">Permission Overrides</div>
                        <div className="space-y-2">
                            {(Object.entries(PERMISSIONS) as Array<[keyof typeof PERMISSIONS, bigint]>).map(([key, value]) => {
                                const state = getPermState(value);
                                return (
                                    <div
                                        key={key}
                                        className="flex items-center justify-between p-2 bg-oled-bg border border-oled-border rounded-lg"
                                    >
                                        <span className="text-sm">{PERMISSION_LABELS[key]}</span>
                                        <div className="flex gap-1">
                                            <button
                                                onClick={() => togglePerm(value, 'allow')}
                                                className={`px-2 py-1 text-xs rounded transition-colors ${state === 'allow'
                                                        ? 'bg-green-500 text-white'
                                                        : 'bg-oled-surface text-text-secondary hover:text-green-500'
                                                    }`}
                                            >
                                                ✓
                                            </button>
                                            <button
                                                onClick={() => {
                                                    setAllowPerms(allowPerms & ~value);
                                                    setDenyPerms(denyPerms & ~value);
                                                }}
                                                className={`px-2 py-1 text-xs rounded transition-colors ${state === 'neutral'
                                                        ? 'bg-oled-border text-white'
                                                        : 'bg-oled-surface text-text-secondary hover:text-white'
                                                    }`}
                                            >
                                                /
                                            </button>
                                            <button
                                                onClick={() => togglePerm(value, 'deny')}
                                                className={`px-2 py-1 text-xs rounded transition-colors ${state === 'deny'
                                                        ? 'bg-red-500 text-white'
                                                        : 'bg-oled-surface text-text-secondary hover:text-red-500'
                                                    }`}
                                            >
                                                ✕
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                        <div className="flex gap-2">
                            <button
                                onClick={handleSaveOverride}
                                className="px-4 py-2 bg-accent text-white rounded-lg hover:bg-accent-hover transition-colors text-sm font-medium"
                            >
                                Save Override
                            </button>
                            <button
                                onClick={handleRemoveOverride}
                                className="px-4 py-2 bg-oled-surface border border-oled-border text-text-secondary rounded-lg hover:text-text-primary transition-colors text-sm"
                            >
                                Remove Override
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="flex-1 flex items-center justify-center text-text-secondary">
                        Select a role to edit permissions
                    </div>
                )}
            </div>
        </div>
    );
}

function DangerTab({ channel, onClose }: { channel: any; onClose: () => void }) {
    const reducers = useReducers();
    const [confirmName, setConfirmName] = useState('');

    const handleDelete = () => {
        if (confirmName !== channel.name) return;

        if (!reducers) return;

        reducers.deleteChannel({ channelId: channel.id });
        onClose();
    };

    return (
        <div className="space-y-6 max-w-md">
            <div className="p-4 bg-danger/10 border border-danger/30 rounded-lg">
                <h4 className="font-semibold text-danger mb-2">Delete Channel</h4>
                <p className="text-sm text-text-secondary mb-4">
                    This will permanently delete #{channel.name} and all its messages. This action cannot be undone.
                </p>

                <div className="space-y-3">
                    <div>
                        <label className="block text-sm mb-2">
                            Type <span className="font-bold text-text-primary">{channel.name}</span> to confirm
                        </label>
                        <input
                            type="text"
                            value={confirmName}
                            onChange={e => setConfirmName(e.target.value)}
                            className="w-full bg-oled-bg border border-danger/30 rounded-lg px-4 py-2.5 focus:outline-none focus:border-danger"
                            placeholder={channel.name}
                        />
                    </div>
                    <button
                        onClick={handleDelete}
                        disabled={confirmName !== channel.name}
                        className="w-full px-4 py-2.5 bg-danger text-white rounded-lg hover:bg-danger-hover transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        Delete Channel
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

const TrashIcon = () => (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
    </svg>
);
