import { useState } from 'react';
import { useTable } from 'spacetimedb/react';
import { tables } from '../module_bindings';
import { useModalBehavior } from '../hooks/useModalBehavior';
import { useUsersMap } from '../hooks/useLookupMaps';
import { useReducers } from '../hooks/useDb';

interface InviteModalProps {
    serverId: bigint;
    onClose: () => void;
}

export default function InviteModal({ serverId, onClose }: InviteModalProps) {
    const [invites] = useTable(tables.serverInvite);
    const [servers] = useTable(tables.server);
    const [users] = useTable(tables.user);
    const [showCreateNew, setShowCreateNew] = useState(false);
    const [maxUses, setMaxUses] = useState<string>('');
    const [expiresIn, setExpiresIn] = useState<string>('24');
    const [copied, setCopied] = useState(false);
    const [joinCode, setJoinCode] = useState('');
    const [activeTab, setActiveTab] = useState<'share' | 'join'>('share');
    useModalBehavior(onClose);
    const usersById = useUsersMap(users);
    const reducers = useReducers();

    const server = [...servers].find(s => s.id === serverId);
    const serverInvites = [...invites].filter(i => i.serverId === serverId);

    const handleCreateInvite = () => {
        if (!reducers) return;

        reducers.createInvite({
            serverId,
            maxUses: maxUses ? parseInt(maxUses) : undefined,
            expiresInHours: expiresIn ? parseInt(expiresIn) : undefined,
        });
        setShowCreateNew(false);
        setMaxUses('');
        setExpiresIn('24');
    };

    const handleDeleteInvite = (inviteId: bigint) => {
        if (!reducers) return;
        reducers.deleteInvite({ inviteId });
    };

    const handleJoinByCode = () => {
        if (!joinCode.trim()) return;
        if (!reducers) return;
        reducers.joinServerByInvite({ inviteCode: joinCode.trim() });
        setJoinCode('');
        onClose();
    };

    const copyToClipboard = (code: string) => {
        const inviteLink = `${window.location.origin}/invite/${code}`;
        navigator.clipboard.writeText(inviteLink);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const copyCodeToClipboard = (code: string) => {
        navigator.clipboard.writeText(code);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const getCreatorName = (creatorId: bigint) => {
        const user = usersById.get(creatorId);
        return user?.displayName || user?.username || 'Unknown';
    };

    return (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-end md:items-center justify-center z-50 md:p-4" onClick={onClose}>
            <div
                className="bg-oled-bg border border-oled-border rounded-t-2xl md:rounded-lg w-full md:max-w-2xl shadow-2xl max-h-[96dvh] flex flex-col pb-[env(safe-area-inset-bottom)] md:pb-0 mobile-sheet-animate"
                onClick={e => e.stopPropagation()}
            >
                <div className="md:hidden py-2 flex justify-center border-b border-oled-border">
                    <div className="w-10 h-1 rounded-full bg-oled-border" />
                </div>
                {/* Header */}
                <div className="p-4 border-b border-oled-border flex items-center justify-between">
                    <h2 className="text-lg font-semibold">
                        Invite to {server?.name || 'Server'}
                    </h2>
                    <button
                        onClick={onClose}
                        className="text-text-secondary hover:text-text-primary p-1"
                        aria-label="Close invite modal"
                    >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                </div>

                {/* Tabs */}
                <div className="flex border-b border-oled-border">
                    <button
                        onClick={() => setActiveTab('share')}
                        className={`flex-1 px-4 py-3 text-sm font-medium transition-colors ${activeTab === 'share'
                            ? 'text-accent border-b-2 border-accent'
                            : 'text-text-secondary hover:text-text-primary'
                            }`}
                    >
                        Share Invite
                    </button>
                    <button
                        onClick={() => setActiveTab('join')}
                        className={`flex-1 px-4 py-3 text-sm font-medium transition-colors ${activeTab === 'join'
                            ? 'text-accent border-b-2 border-accent'
                            : 'text-text-secondary hover:text-text-primary'
                            }`}
                    >
                        Join Server
                    </button>
                </div>

                {/* Content */}
                <div className="p-4 flex-1 overflow-y-auto [&::-webkit-scrollbar]:hidden">
                    {activeTab === 'share' ? (
                        <>
                            {/* Existing Invites */}
                            {serverInvites.length > 0 && (
                                <div className="space-y-2 mb-4">
                                    {serverInvites.map(invite => (
                                        <div key={invite.id.toString()} className="bg-oled-bg p-3 rounded-lg">
                                            <div className="flex items-center justify-between mb-2">
                                                <code className="text-accent font-mono text-sm">{invite.code}</code>
                                                <div className="flex gap-2">
                                                    <button
                                                        onClick={() => copyCodeToClipboard(invite.code)}
                                                        className="text-xs px-2 py-1 bg-accent/20 text-accent rounded hover:bg-accent/30"
                                                    >
                                                        Copy Code
                                                    </button>
                                                    <button
                                                        onClick={() => copyToClipboard(invite.code)}
                                                        className="text-xs px-2 py-1 bg-accent text-white rounded hover:bg-accent-hover"
                                                    >
                                                        {copied ? 'Copied!' : 'Copy Link'}
                                                    </button>
                                                    <button
                                                        onClick={() => handleDeleteInvite(invite.id)}
                                                        className="text-xs px-2 py-1 bg-red-600/20 text-red-400 rounded hover:bg-red-600/30"
                                                    >
                                                        ✕
                                                    </button>
                                                </div>
                                            </div>
                                            <div className="flex gap-4 text-xs text-text-secondary">
                                                <span>Created by {getCreatorName(invite.creatorId)}</span>
                                                <span>{invite.uses}{invite.maxUses ? `/${invite.maxUses}` : ''} uses</span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* Create New Invite */}
                            {showCreateNew ? (
                                <div className="bg-oled-bg p-4 rounded-lg space-y-3">
                                    <div>
                                        <label className="block text-sm text-text-secondary mb-1">Max Uses (optional)</label>
                                        <input
                                            type="number"
                                            value={maxUses}
                                            onChange={e => setMaxUses(e.target.value)}
                                            placeholder="Unlimited"
                                            className="w-full bg-oled-surface border border-oled-border rounded px-3 py-2 text-sm focus:outline-none focus:border-accent"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm text-text-secondary mb-1">Expires In (hours)</label>
                                        <select
                                            value={expiresIn}
                                            onChange={e => setExpiresIn(e.target.value)}
                                            className="w-full bg-oled-surface border border-oled-border rounded px-3 py-2 text-sm focus:outline-none focus:border-accent"
                                        >
                                            <option value="">Never</option>
                                            <option value="1">1 hour</option>
                                            <option value="6">6 hours</option>
                                            <option value="12">12 hours</option>
                                            <option value="24">24 hours</option>
                                            <option value="168">7 days</option>
                                        </select>
                                    </div>
                                    <div className="flex gap-2">
                                        <button
                                            onClick={() => setShowCreateNew(false)}
                                            className="flex-1 px-4 py-2 border border-oled-border rounded hover:bg-oled-surface transition-colors"
                                        >
                                            Cancel
                                        </button>
                                        <button
                                            onClick={handleCreateInvite}
                                            className="flex-1 px-4 py-2 bg-accent text-white rounded hover:bg-accent-hover transition-colors"
                                        >
                                            Create
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <button
                                    onClick={() => setShowCreateNew(true)}
                                    className="w-full px-4 py-3 border border-dashed border-oled-border rounded-lg text-text-secondary hover:text-text-primary hover:border-accent transition-colors"
                                >
                                    + Create New Invite
                                </button>
                            )}
                        </>
                    ) : (
                        /* Join Tab */
                        <div className="space-y-4">
                            <p className="text-sm text-text-secondary">
                                Enter an invite code to join a server
                            </p>
                            <input
                                type="text"
                                value={joinCode}
                                onChange={e => setJoinCode(e.target.value)}
                                placeholder="Enter invite code"
                                className="w-full bg-oled-bg border border-oled-border rounded px-3 py-2 focus:outline-none focus:border-accent font-mono"
                            />
                            <button
                                onClick={handleJoinByCode}
                                disabled={!joinCode.trim()}
                                className="w-full px-4 py-2 bg-accent text-white rounded hover:bg-accent-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Join Server
                            </button>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="p-4 border-t border-oled-border">
                    <button
                        onClick={onClose}
                        className="w-full px-4 py-2 border border-oled-border rounded hover:bg-oled-bg transition-colors"
                    >
                        Close
                    </button>
                </div>
            </div>
        </div>
    );
}
