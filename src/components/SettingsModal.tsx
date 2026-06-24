import { useEffect, useMemo, useRef, useState } from 'react';
import { useTable } from 'spacetimedb/react';
import { tables } from '../module_bindings';
import { useAuth } from '../contexts/AuthContext';
import { useTheme, ThemeMode, ACCENT_COLORS } from '../contexts/ThemeContext';
import { useVoice } from '../contexts/VoiceContext';
import { useModalBehavior } from '../hooks/useModalBehavior';
import { useNotificationSettingsStore } from '../stores/notificationSettingsStore';
import { isDiscordOAuthConfigured, getDiscordAuthUrl } from '../config/discord';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useReducers } from '../hooks/useDb';

interface SettingsModalProps {
    onClose: () => void;
    initialTab?: 'account' | 'profile' | 'connections' | 'appearance' | 'notifications' | 'voice';
}

type ConnectionProvider = 'discord' | 'steam' | 'xbox' | 'playstation';

// Manual entry providers (Discord uses OAuth when configured)
const MANUAL_CONNECTION_PROVIDERS: Array<{ id: ConnectionProvider; label: string; color: string; placeholder: string }> = [
    { id: 'steam', label: 'Steam', color: '#171A21', placeholder: 'Steam profile name' },
    { id: 'xbox', label: 'Xbox', color: '#107C10', placeholder: 'Xbox gamertag' },
    { id: 'playstation', label: 'PlayStation', color: '#003791', placeholder: 'PSN username' },
];

// Discord config for display
const DISCORD_PROVIDER = { id: 'discord' as const, label: 'Discord', color: '#5865F2', placeholder: 'username' };

export default function SettingsModal({ onClose, initialTab = 'account' }: SettingsModalProps) {
    const { logout, identity } = useAuth();
    const { theme, setTheme, accentColor, setAccentColor } = useTheme();
    const accentColorOptions = ACCENT_COLORS;
    const voice = useVoice();
    const [activeTab, setActiveTab] = useState<'account' | 'profile' | 'connections' | 'appearance' | 'notifications' | 'voice'>(initialTab);

    const [micLevel, setMicLevel] = useState(0);
    const analyserRef = useRef<AnalyserNode | null>(null);
    const animFrameRef = useRef<number>(0);
    const micStreamRef = useRef<MediaStream | null>(null);
    const audioCtxRef = useRef<AudioContext | null>(null);

    // Get current user for profile editing
    const [users] = useTable(tables.user);
    const [userConnections] = useTable(tables.userConnection);
    const myUser = useCurrentUser(users);
    const reducers = useReducers();

    // Profile edit states
    const [displayName, setDisplayName] = useState(myUser?.displayName || '');
    const [bio, setBio] = useState(myUser?.bio || '');
    const [avatarUrl, setAvatarUrl] = useState(myUser?.avatarUrl || '');
    const [headerUrl, setHeaderUrl] = useState((myUser as any)?.headerUrl || '');
    const [customStatus, setCustomStatus] = useState((myUser as any)?.customStatus || '');
    const [status, setStatus] = useState(myUser?.status || 'online');

    const desktopEnabled = useNotificationSettingsStore((state) => state.desktopEnabled);
    const soundEnabled = useNotificationSettingsStore((state) => state.soundEnabled);
    const setDesktopEnabled = useNotificationSettingsStore((state) => state.setDesktopEnabled);
    const setSoundEnabled = useNotificationSettingsStore((state) => state.setSoundEnabled);

    const [editingConnectionProvider, setEditingConnectionProvider] = useState<ConnectionProvider | null>(null);
    const [connectionHandleInput, setConnectionHandleInput] = useState('');
    const [connectionUrlInput, setConnectionUrlInput] = useState('');
    const [profileBaseline, setProfileBaseline] = useState({
        displayName: '',
        bio: '',
        avatarUrl: '',
        headerUrl: '',
    });

    const myConnections = useMemo(
        () => (myUser ? [...userConnections].filter((connection) => connection.userId === myUser.id) : []),
        [myUser, userConnections]
    );

    const connectionsByProvider = useMemo(() => {
        const out = new Map<ConnectionProvider, (typeof myConnections)[number]>();
        for (const connection of myConnections) {
            out.set(connection.provider as ConnectionProvider, connection);
        }
        return out;
    }, [myConnections]);

    useEffect(() => {
        const nextBaseline = {
            displayName: myUser?.displayName || '',
            bio: myUser?.bio || '',
            avatarUrl: myUser?.avatarUrl || '',
            headerUrl: (myUser as any)?.headerUrl || '',
        };

        setDisplayName(nextBaseline.displayName);
        setBio(nextBaseline.bio);
        setAvatarUrl(nextBaseline.avatarUrl);
        setHeaderUrl(nextBaseline.headerUrl);
        setProfileBaseline(nextBaseline);
        setCustomStatus((myUser as any)?.customStatus || '');
        setStatus(myUser?.status || 'online');
    }, [myUser]);

    // Check for pending Discord connection from OAuth callback
    useEffect(() => {
        const pendingConnection = sessionStorage.getItem('pending_discord_connection');
        if (pendingConnection && myUser) {
            try {
                const discordData = JSON.parse(pendingConnection);
                if (reducers) {
                    reducers.upsertUserConnection({
                        provider: 'discord',
                        handle: discordData.username,
                        profileUrl: `https://discord.com/users/${discordData.discordId}`,
                    });
                    // Clear the pending connection
                    sessionStorage.removeItem('pending_discord_connection');
                    console.log('Saved pending Discord connection:', discordData.username);
                }
            } catch (err) {
                console.error('Failed to save pending Discord connection:', err);
                sessionStorage.removeItem('pending_discord_connection');
            }
        }
    }, [myUser]);

    useModalBehavior(onClose);

    useEffect(() => {
        setActiveTab(initialTab);
    }, [initialTab]);

    const handleLogout = () => {
        logout();
        onClose();
    };

    const handleClearData = () => {
        if (confirm('Are you sure you want to clear all local data? This will log you out.')) {
            localStorage.clear();
            window.location.reload();
        }
    };

    const handleSaveProfile = () => {
        if (reducers && myUser) {
            reducers.updateProfile({
                username: undefined, // Keep current username
                displayName: displayName.trim() || undefined,
                bio: bio.trim() || undefined,
                avatarUrl: avatarUrl.trim() || undefined,
                headerUrl: headerUrl.trim() || undefined,
            });
            setProfileBaseline({
                displayName,
                bio,
                avatarUrl,
                headerUrl,
            });
        }
    };

    const hasPendingProfileChanges =
        displayName !== profileBaseline.displayName ||
        bio !== profileBaseline.bio ||
        avatarUrl !== profileBaseline.avatarUrl ||
        headerUrl !== profileBaseline.headerUrl;

    const beginEditConnection = (provider: ConnectionProvider) => {
        const existing = connectionsByProvider.get(provider);
        setEditingConnectionProvider(provider);
        setConnectionHandleInput(existing?.handle || '');
        setConnectionUrlInput(existing?.profileUrl || '');
    };

    const handleSaveConnection = () => {
        if (!reducers || !editingConnectionProvider) return;
        if (!connectionHandleInput.trim()) return;

        reducers.upsertUserConnection({
            provider: editingConnectionProvider,
            handle: connectionHandleInput.trim(),
            profileUrl: connectionUrlInput.trim() || undefined,
        });

        setEditingConnectionProvider(null);
        setConnectionHandleInput('');
        setConnectionUrlInput('');
    };

    const handleDisconnectConnection = (provider: ConnectionProvider) => {
        if (!reducers) return;

        reducers.removeUserConnection({ provider });
        if (editingConnectionProvider === provider) {
            setEditingConnectionProvider(null);
            setConnectionHandleInput('');
            setConnectionUrlInput('');
        }
    };

    const handleToggleDesktopNotifications = async () => {
        const nextValue = !desktopEnabled;
        if (nextValue && typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
            const permission = await Notification.requestPermission();
            if (permission !== 'granted') {
                setDesktopEnabled(false);
                return;
            }
        }
        setDesktopEnabled(nextValue);
    };


    // Mic level meter: attach analyser to selected mic
    useEffect(() => {
        if (activeTab !== 'voice') {
            // Cleanup when leaving the tab
            if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
            if (micStreamRef.current) {
                micStreamRef.current.getTracks().forEach((t) => t.stop());
                micStreamRef.current = null;
            }
            if (audioCtxRef.current) {
                void audioCtxRef.current.close();
                audioCtxRef.current = null;
            }
            analyserRef.current = null;
            setMicLevel(0);
            return;
        }

        let cancelled = false;

        const setup = async () => {
            try {
                const constraints: MediaStreamConstraints = {
                    audio: voice.selectedAudioInputDeviceId
                        ? { deviceId: { exact: voice.selectedAudioInputDeviceId } }
                        : true,
                    video: false,
                };
                const stream = await navigator.mediaDevices.getUserMedia(constraints);
                if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }

                micStreamRef.current = stream;
                const ctx = new AudioContext();
                audioCtxRef.current = ctx;
                const source = ctx.createMediaStreamSource(stream);
                const analyser = ctx.createAnalyser();
                analyser.fftSize = 256;
                analyser.smoothingTimeConstant = 0.5;
                source.connect(analyser);
                analyserRef.current = analyser;

                const dataArray = new Uint8Array(analyser.frequencyBinCount);
                const tick = () => {
                    if (cancelled) return;
                    analyser.getByteFrequencyData(dataArray);
                    let sum = 0;
                    for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
                    const avg = sum / dataArray.length;
                    // Convert to dB (-100 to 0)
                    const amplitude = avg / 255;
                    const db = amplitude > 0 ? Math.max(-100, 20 * Math.log10(amplitude)) : -100;
                    // Map -100..0 dB to 0..100% for the visual bar
                    const percent = Math.round(((db + 100) / 100) * 100);
                    setMicLevel(percent);
                    animFrameRef.current = requestAnimationFrame(tick);
                };
                animFrameRef.current = requestAnimationFrame(tick);
            } catch {
                // Ignore – user may not have granted mic permission
            }
        };

        void setup();

        return () => {
            cancelled = true;
            if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
            if (micStreamRef.current) {
                micStreamRef.current.getTracks().forEach((t) => t.stop());
                micStreamRef.current = null;
            }
            if (audioCtxRef.current) {
                void audioCtxRef.current.close();
                audioCtxRef.current = null;
            }
            analyserRef.current = null;
        };
    }, [activeTab, voice.selectedAudioInputDeviceId]);

    // Theme options with background colors for the circles
    const themeOptions: { id: ThemeMode; name: string; bgColor: string; borderColor: string }[] = [
        { id: 'dark', name: 'Dark', bgColor: '#000000', borderColor: '#1C1C1C' },
        { id: 'medium', name: 'Medium', bgColor: '#1a1a2e', borderColor: '#2d3a5f' },
        { id: 'light', name: 'Light', bgColor: '#FFFFFF', borderColor: '#E5E5E7' },
        { id: 'offwhite', name: 'Offwhite', bgColor: '#FAF8F5', borderColor: '#E0DCD5' },
    ];

    return (
        <div className="backdrop-fade-in fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end md:items-center justify-center md:p-4" onClick={onClose}>
            <div
                className="modal-zoom-in bg-oled-bg border border-oled-border w-full h-[96dvh] md:h-[82vh] md:max-w-5xl md:rounded-lg rounded-t-2xl flex flex-col md:flex-row shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)] md:pb-0"
                onClick={e => e.stopPropagation()}
            >
                <div className="md:hidden py-2 flex justify-center border-b border-oled-border">
                    <div className="w-10 h-1 rounded-full bg-oled-border" />
                </div>
                {/* Sidebar */}
                <div className="w-full md:w-48 border-b md:border-b-0 md:border-r border-oled-border p-3 md:p-4">
                    <h2 className="text-lg font-semibold mb-3 md:mb-4">Settings</h2>
                    <nav className="flex md:block gap-1 overflow-x-auto md:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                        {(['account', 'profile', 'connections', 'appearance', 'notifications', 'voice'] as const).map((tab) => (
                            <button
                                key={tab}
                                onClick={() => setActiveTab(tab)}
                                className={`shrink-0 md:w-full text-left px-3 py-2 rounded text-sm transition-colors capitalize whitespace-nowrap ${activeTab === tab
                                    ? 'bg-accent text-white'
                                    : 'text-text-secondary hover:text-text-primary hover:bg-oled-surface'
                                    }`}
                            >
                                {tab === 'profile' ? 'Edit Profile' : tab === 'voice' ? 'Voice & Video' : tab}
                            </button>
                        ))}
                    </nav>
                </div>

                {/* Content */}
                <div className="flex-1 flex flex-col relative">
                    {/* Header */}
                    <div className="p-4 border-b border-oled-border flex justify-between items-center">
                        <h3 className="font-semibold capitalize">
                            {activeTab === 'profile' ? 'Edit Profile' : activeTab === 'voice' ? 'Voice & Video' : activeTab}
                        </h3>
                        <button
                            onClick={onClose}
                            className="text-text-secondary hover:text-text-primary p-1"
                        >
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>

                    {/* Tab Content */}
                    <div className={`flex-1 overflow-y-auto p-4 md:p-6 [&::-webkit-scrollbar]:hidden ${activeTab === 'profile' && hasPendingProfileChanges ? 'pb-28' : ''}`}>
                        {activeTab === 'account' && (
                            <div className="space-y-6">
                                <div>
                                    <h4 className="font-medium mb-2">Session Info</h4>
                                    <div className="bg-oled-surface p-4 rounded border border-oled-border">
                                        <div className="flex justify-between text-sm mb-2">
                                            <span className="text-text-secondary">Username</span>
                                            <span className="font-medium">{myUser?.username || 'Loading...'}</span>
                                        </div>
                                        <div className="flex justify-between text-sm mb-2">
                                            <span className="text-text-secondary">Identity</span>
                                            <code className="text-xs text-accent">
                                                {identity?.toHexString().slice(0, 16)}...
                                            </code>
                                        </div>
                                        <div className="flex justify-between text-sm">
                                            <span className="text-text-secondary">Status</span>
                                            <span className="text-success">Connected</span>
                                        </div>
                                    </div>
                                </div>

                                <div>
                                    <h4 className="font-medium mb-2">Danger Zone</h4>
                                    <div className="space-y-2">
                                        <button
                                            onClick={handleLogout}
                                            className="w-full px-4 py-3 bg-red-600/10 border border-red-600/30 text-red-400 rounded hover:bg-red-600/20 transition-colors text-left"
                                        >
                                            <div className="font-medium">Log Out</div>
                                            <div className="text-sm opacity-80">Sign out of your account</div>
                                        </button>
                                        <button
                                            onClick={handleClearData}
                                            className="w-full px-4 py-3 bg-oled-surface border border-oled-border rounded hover:border-red-600/30 transition-colors text-left"
                                        >
                                            <div className="font-medium">Clear Local Data</div>
                                            <div className="text-sm text-text-secondary">Remove all cached data and preferences</div>
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}

                        {activeTab === 'profile' && (
                            <div className="space-y-6">
                                {/* Header Banner Preview */}
                                <div>
                                    <label className="block text-sm text-text-secondary mb-2">Profile Header</label>
                                    <div className="h-24 rounded-lg bg-gradient-to-r from-accent to-purple-600 overflow-hidden border border-oled-border mb-2">
                                        {headerUrl && (
                                            <img src={headerUrl} alt="Profile header preview" className="w-full h-full object-cover" />
                                        )}
                                    </div>
                                    <input
                                        type="url"
                                        value={headerUrl}
                                        onChange={e => setHeaderUrl(e.target.value)}
                                        placeholder="Header image URL (optional)"
                                        className="w-full bg-oled-surface border border-oled-border rounded px-3 py-2 text-sm focus:outline-none focus:border-accent"
                                    />
                                </div>

                                <div className="flex items-center gap-4">
                                    <div className="w-20 h-20 rounded-full bg-accent/20 flex items-center justify-center text-2xl overflow-hidden border-2 border-oled-border">
                                        {avatarUrl ? (
                                            <img src={avatarUrl} alt="Profile avatar preview" className="w-full h-full object-cover" />
                                        ) : (
                                            (displayName || myUser?.username || '?').charAt(0).toUpperCase()
                                        )}
                                    </div>
                                    <div className="flex-1">
                                        <label className="block text-sm text-text-secondary mb-1">Avatar URL</label>
                                        <input
                                            type="url"
                                            value={avatarUrl}
                                            onChange={e => setAvatarUrl(e.target.value)}
                                            placeholder="https://..."
                                            className="w-full bg-oled-surface border border-oled-border rounded px-3 py-2 text-sm focus:outline-none focus:border-accent"
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-sm text-text-secondary mb-1">Display Name</label>
                                    <input
                                        type="text"
                                        value={displayName}
                                        onChange={e => setDisplayName(e.target.value)}
                                        placeholder={myUser?.username || 'Enter display name'}
                                        className="w-full bg-oled-surface border border-oled-border rounded px-3 py-2 focus:outline-none focus:border-accent"
                                    />
                                </div>

                                {/* Status Settings */}
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm text-text-secondary mb-1">Status</label>
                                        <select
                                            value={status}
                                            onChange={e => {
                                                setStatus(e.target.value);
                                                if (reducers) {
                                                    reducers.setStatus({ status: e.target.value });
                                                }
                                            }}
                                            className="w-full bg-oled-surface border border-oled-border rounded px-3 py-2 focus:outline-none focus:border-accent"
                                        >
                                            <option value="online">🟢 Online</option>
                                            <option value="idle">🌙 Idle</option>
                                            <option value="dnd">⛔ Do Not Disturb</option>
                                            <option value="invisible">👻 Invisible</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-sm text-text-secondary mb-1">Custom Status</label>
                                        <div className="flex gap-2">
                                            <input
                                                type="text"
                                                value={customStatus}
                                                onChange={e => setCustomStatus(e.target.value)}
                                                placeholder="Playing a game..."
                                                maxLength={50}
                                                className="flex-1 bg-oled-surface border border-oled-border rounded px-3 py-2 focus:outline-none focus:border-accent"
                                            />
                                            <button
                                                onClick={() => {
                                                    if (reducers) {
                                                        reducers.setCustomStatus({ customStatus: customStatus.trim() || undefined });
                                                    }
                                                }}
                                                className="px-3 py-2 bg-accent hover:bg-accent-hover text-white rounded transition-colors text-sm"
                                            >
                                                Set
                                            </button>
                                        </div>
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-sm text-text-secondary mb-1">Bio</label>
                                    <textarea
                                        value={bio}
                                        onChange={e => setBio(e.target.value)}
                                        placeholder="Tell us about yourself..."
                                        rows={3}
                                        className="w-full bg-oled-surface border border-oled-border rounded px-3 py-2 focus:outline-none focus:border-accent resize-none"
                                    />
                                </div>

                            </div>
                        )}

                        {activeTab === 'connections' && (
                            <div className="space-y-6">
                                <div>
                                    <h4 className="font-medium mb-2">Connected Accounts</h4>
                                    <p className="text-sm text-text-secondary mb-4">
                                        Link your accounts to show them on your profile and make it easier for friends to find you.
                                    </p>
                                </div>

                                <div className="space-y-3">
                                    {/* Discord Connection - OAuth or Manual */}
                                    {(() => {
                                        const discordConnection = connectionsByProvider.get('discord');
                                        const isEditingDiscord = editingConnectionProvider === 'discord';
                                        const useOAuth = isDiscordOAuthConfigured();

                                        return (
                                            <div className="p-4 bg-oled-surface border border-oled-border rounded-lg">
                                                <div className="flex items-center justify-between gap-3">
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        <div
                                                            className="w-10 h-10 rounded flex items-center justify-center"
                                                            style={{ backgroundColor: DISCORD_PROVIDER.color }}
                                                        >
                                                            {/* Discord icon SVG */}
                                                            <svg className="w-6 h-6 text-white" viewBox="0 0 24 24" fill="currentColor">
                                                                <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
                                                            </svg>
                                                        </div>
                                                        <div className="min-w-0">
                                                            <div className="font-medium">Discord</div>
                                                            <div className="text-xs text-text-secondary truncate">
                                                                {discordConnection ? discordConnection.handle : 'Not connected'}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        {discordConnection && (
                                                            <button
                                                                onClick={() => handleDisconnectConnection('discord')}
                                                                className="px-3 py-1.5 border border-danger/40 text-danger rounded text-xs hover:bg-danger/10 transition-colors"
                                                            >
                                                                Disconnect
                                                            </button>
                                                        )}
                                                        {useOAuth && !discordConnection ? (
                                                            <button
                                                                onClick={() => {
                                                                    // Generate a state token for CSRF protection
                                                                    const state = crypto.randomUUID();
                                                                    sessionStorage.setItem('discord_oauth_state', state);
                                                                    window.location.href = getDiscordAuthUrl(state);
                                                                }}
                                                                className="px-3 py-1.5 text-white rounded text-xs transition-colors flex items-center gap-1.5"
                                                                style={{ backgroundColor: DISCORD_PROVIDER.color }}
                                                            >
                                                                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                                                                    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
                                                                </svg>
                                                                Connect with Discord
                                                            </button>
                                                        ) : (
                                                            <button
                                                                onClick={() => beginEditConnection('discord')}
                                                                className="px-3 py-1.5 bg-accent text-white rounded text-xs hover:bg-accent-hover transition-colors"
                                                            >
                                                                {discordConnection ? 'Edit' : 'Connect'}
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>

                                                {isEditingDiscord && (
                                                    <div className="mt-3 grid gap-2">
                                                        <input
                                                            type="text"
                                                            value={connectionHandleInput}
                                                            onChange={(event) => setConnectionHandleInput(event.target.value)}
                                                            placeholder={DISCORD_PROVIDER.placeholder}
                                                            className="w-full bg-oled-bg border border-oled-border rounded px-3 py-2 text-sm focus:outline-none focus:border-accent"
                                                        />
                                                        <input
                                                            type="url"
                                                            value={connectionUrlInput}
                                                            onChange={(event) => setConnectionUrlInput(event.target.value)}
                                                            placeholder="Profile URL (optional)"
                                                            className="w-full bg-oled-bg border border-oled-border rounded px-3 py-2 text-sm focus:outline-none focus:border-accent"
                                                        />
                                                        <div className="flex justify-end gap-2">
                                                            <button
                                                                onClick={() => setEditingConnectionProvider(null)}
                                                                className="px-3 py-1.5 text-xs text-text-secondary hover:text-text-primary"
                                                            >
                                                                Cancel
                                                            </button>
                                                            <button
                                                                onClick={handleSaveConnection}
                                                                disabled={!connectionHandleInput.trim()}
                                                                className="px-3 py-1.5 text-xs bg-accent text-white rounded hover:bg-accent-hover disabled:opacity-50 transition-colors"
                                                            >
                                                                Save
                                                            </button>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })()}

                                    {/* Other Manual Connection Providers */}
                                    {MANUAL_CONNECTION_PROVIDERS.map((provider) => {
                                        const connection = connectionsByProvider.get(provider.id);
                                        const isEditing = editingConnectionProvider === provider.id;

                                        return (
                                            <div key={provider.id} className="p-4 bg-oled-surface border border-oled-border rounded-lg">
                                                <div className="flex items-center justify-between gap-3">
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        <div
                                                            className="w-10 h-10 rounded text-white font-semibold flex items-center justify-center uppercase"
                                                            style={{ backgroundColor: provider.color }}
                                                        >
                                                            {provider.label.slice(0, 2)}
                                                        </div>
                                                        <div className="min-w-0">
                                                            <div className="font-medium">{provider.label}</div>
                                                            <div className="text-xs text-text-secondary truncate">
                                                                {connection ? connection.handle : 'Not connected'}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        {connection && (
                                                            <button
                                                                onClick={() => handleDisconnectConnection(provider.id)}
                                                                className="px-3 py-1.5 border border-danger/40 text-danger rounded text-xs hover:bg-danger/10 transition-colors"
                                                            >
                                                                Disconnect
                                                            </button>
                                                        )}
                                                        <button
                                                            onClick={() => beginEditConnection(provider.id)}
                                                            className="px-3 py-1.5 bg-accent text-white rounded text-xs hover:bg-accent-hover transition-colors"
                                                        >
                                                            {connection ? 'Edit' : 'Connect'}
                                                        </button>
                                                    </div>
                                                </div>

                                                {isEditing && (
                                                    <div className="mt-3 grid gap-2">
                                                        <input
                                                            type="text"
                                                            value={connectionHandleInput}
                                                            onChange={(event) => setConnectionHandleInput(event.target.value)}
                                                            placeholder={provider.placeholder}
                                                            className="w-full bg-oled-bg border border-oled-border rounded px-3 py-2 text-sm focus:outline-none focus:border-accent"
                                                        />
                                                        <input
                                                            type="url"
                                                            value={connectionUrlInput}
                                                            onChange={(event) => setConnectionUrlInput(event.target.value)}
                                                            placeholder="Profile URL (optional)"
                                                            className="w-full bg-oled-bg border border-oled-border rounded px-3 py-2 text-sm focus:outline-none focus:border-accent"
                                                        />
                                                        <div className="flex justify-end gap-2">
                                                            <button
                                                                onClick={() => setEditingConnectionProvider(null)}
                                                                className="px-3 py-1.5 text-xs text-text-secondary hover:text-text-primary"
                                                            >
                                                                Cancel
                                                            </button>
                                                            <button
                                                                onClick={handleSaveConnection}
                                                                disabled={!connectionHandleInput.trim()}
                                                                className="px-3 py-1.5 text-xs bg-accent text-white rounded hover:bg-accent-hover disabled:opacity-50 transition-colors"
                                                            >
                                                                Save
                                                            </button>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {activeTab === 'appearance' && (
                            <div className="space-y-6">
                                <div>
                                    <h4 className="font-medium mb-4">Theme</h4>
                                    <div className="flex items-center gap-4">
                                        {themeOptions.map((opt) => (
                                            <button
                                                key={opt.id}
                                                onClick={() => setTheme(opt.id)}
                                                className="flex flex-col items-center gap-2 group"
                                                title={opt.name}
                                            >
                                                <div
                                                    className={`w-12 h-12 rounded-full transition-all ${theme === opt.id
                                                        ? 'ring-2 ring-accent ring-offset-2 ring-offset-oled-bg scale-110'
                                                        : 'hover:scale-105'
                                                        }`}
                                                    style={{
                                                        backgroundColor: opt.bgColor,
                                                        border: `2px solid ${opt.borderColor}`,
                                                    }}
                                                />
                                                <span className={`text-xs ${theme === opt.id ? 'text-accent font-medium' : 'text-text-secondary'}`}>
                                                    {opt.name}
                                                </span>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div>
                                    <h4 className="font-medium mb-4">Accent Color</h4>
                                    <div className="grid grid-cols-4 gap-3">
                                        {accentColorOptions.map((opt) => (
                                            <button
                                                key={opt.id}
                                                onClick={() => setAccentColor(opt.id)}
                                                className="flex flex-col items-center gap-2 group"
                                                title={opt.name}
                                            >
                                                <div
                                                    className={`w-10 h-10 rounded-full transition-all ${accentColor === opt.id
                                                        ? 'ring-2 ring-offset-2 ring-offset-oled-bg scale-110'
                                                        : 'hover:scale-105 opacity-80 hover:opacity-100'
                                                        }`}
                                                    style={{
                                                        backgroundColor: opt.color,
                                                        boxShadow: accentColor === opt.id ? `0 0 12px ${opt.color}50` : 'none',
                                                    }}
                                                />
                                                <span className={`text-xs ${accentColor === opt.id ? 'font-medium' : 'text-text-secondary'}`}
                                                    style={{ color: accentColor === opt.id ? opt.color : undefined }}
                                                >
                                                    {opt.name}
                                                </span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        )}

                        {activeTab === 'notifications' && (
                            <div className="space-y-6">
                                <div>
                                    <h4 className="font-medium mb-4">Notification Settings</h4>
                                    <div className="space-y-3">
                                        <label className="flex items-center justify-between p-3 bg-oled-surface border border-oled-border rounded">
                                            <div>
                                                <div className="font-medium">Desktop Notifications</div>
                                                <div className="text-sm text-text-secondary">Receive notifications on desktop</div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => void handleToggleDesktopNotifications()}
                                                className={`w-12 h-6 rounded-full relative transition-colors ${desktopEnabled ? 'bg-accent' : 'bg-oled-border'
                                                    }`}
                                            >
                                                <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${desktopEnabled ? 'left-7' : 'left-1'}`} />
                                            </button>
                                        </label>
                                        <label className="flex items-center justify-between p-3 bg-oled-surface border border-oled-border rounded">
                                            <div>
                                                <div className="font-medium">Message Sounds</div>
                                                <div className="text-sm text-text-secondary">Play sounds for new messages</div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => setSoundEnabled(!soundEnabled)}
                                                className={`w-12 h-6 rounded-full relative transition-colors ${soundEnabled ? 'bg-accent' : 'bg-oled-border'
                                                    }`}
                                            >
                                                <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${soundEnabled ? 'left-7' : 'left-1'}`} />
                                            </button>
                                        </label>
                                    </div>
                                    <p className="text-xs text-text-secondary mt-4">
                                        Desktop permission: {typeof Notification === 'undefined' ? 'unsupported' : Notification.permission}
                                    </p>
                                </div>
                            </div>
                        )}

                        {activeTab === 'voice' && (
                            <div className="space-y-6">
                                {/* Microphone */}
                                <div>
                                    <h4 className="font-medium mb-3 flex items-center gap-2">
                                        <svg className="w-4 h-4 text-text-secondary" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4M12 15a3 3 0 003-3V5a3 3 0 00-6 0v7a3 3 0 003 3z" /></svg>
                                        Input Device
                                    </h4>
                                    <select
                                        value={voice.selectedAudioInputDeviceId || ''}
                                        onChange={(e) => void voice.setAudioInputDevice(e.target.value)}
                                        className="w-full bg-oled-surface border border-oled-border rounded px-3 py-2.5 text-sm focus:outline-none focus:border-accent transition-colors"
                                    >
                                        <option value="">Default Microphone</option>
                                        {voice.audioInputDevices.map((d) => (
                                            <option key={d.deviceId} value={d.deviceId}>
                                                {d.label || `Microphone ${d.deviceId.slice(0, 8)}`}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                {/* Speaker */}
                                <div>
                                    <h4 className="font-medium mb-3 flex items-center gap-2">
                                        <svg className="w-4 h-4 text-text-secondary" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072M17.95 6.05a8 8 0 010 11.9M6.343 8.464L4.93 9.88a2 2 0 000 2.83l1.414 1.414M9 5l-5 4h-1a1 1 0 00-1 1v4a1 1 0 001 1h1l5 4V5z" /></svg>
                                        Output Device
                                    </h4>
                                    <select
                                        value={voice.selectedAudioOutputDeviceId || ''}
                                        onChange={(e) => void voice.setAudioOutputDevice(e.target.value)}
                                        className="w-full bg-oled-surface border border-oled-border rounded px-3 py-2.5 text-sm focus:outline-none focus:border-accent transition-colors"
                                    >
                                        <option value="">Default Speaker</option>
                                        {voice.audioOutputDevices.map((d) => (
                                            <option key={d.deviceId} value={d.deviceId}>
                                                {d.label || `Speaker ${d.deviceId.slice(0, 8)}`}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                {/* Mic Sensitivity */}
                                <div>
                                    <h4 className="font-medium mb-3 flex items-center gap-2">
                                        <svg className="w-4 h-4 text-text-secondary" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" /></svg>
                                        Input Sensitivity
                                    </h4>
                                    <div className="space-y-3">
                                        {/* Level meter */}
                                        {(() => {
                                            // Map dB threshold (-100..0) to visual % (0..100)
                                            const thresholdPercent = ((voice.micSensitivity + 100) / 100) * 100;
                                            return (
                                                <div className="h-2 rounded-full bg-oled-surface border border-oled-border overflow-hidden relative">
                                                    <div
                                                        className="h-full rounded-full transition-all duration-75"
                                                        style={{
                                                            width: `${micLevel}%`,
                                                            background: micLevel > thresholdPercent
                                                                ? 'linear-gradient(90deg, var(--color-success), #4ade80)'
                                                                : 'linear-gradient(90deg, #6b7280, #9ca3af)',
                                                        }}
                                                    />
                                                    {/* Sensitivity threshold marker */}
                                                    <div
                                                        className="absolute top-0 bottom-0 w-0.5 bg-white/60"
                                                        style={{ left: `${thresholdPercent}%` }}
                                                    />
                                                </div>
                                            );
                                        })()}
                                        {/* Slider */}
                                        <div className="flex items-center gap-3">
                                            <span className="text-xs text-text-secondary w-12 shrink-0">-100dB</span>
                                            <input
                                                type="range"
                                                min={-100}
                                                max={0}
                                                value={voice.micSensitivity}
                                                onChange={(e) => voice.setMicSensitivity(parseInt(e.target.value, 10))}
                                                className="flex-1 accent-[var(--color-accent)]"
                                            />
                                            <span className="text-xs text-text-secondary w-10 text-right tabular-nums shrink-0">{voice.micSensitivity}dB</span>
                                        </div>
                                        <p className="text-xs text-text-secondary">
                                            Sound below the threshold will be suppressed. The green bar shows your current mic level.
                                        </p>
                                    </div>
                                </div>

                                {/* Divider */}
                                <div className="border-t border-oled-border" />

                                {/* Camera */}
                                <div>
                                    <h4 className="font-medium mb-3 flex items-center gap-2">
                                        <svg className="w-4 h-4 text-text-secondary" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                                        Camera
                                    </h4>
                                    <select
                                        value={voice.selectedVideoInputDeviceId || ''}
                                        onChange={(e) => void voice.setVideoInputDevice(e.target.value)}
                                        className="w-full bg-oled-surface border border-oled-border rounded px-3 py-2.5 text-sm focus:outline-none focus:border-accent transition-colors"
                                    >
                                        <option value="">Default Camera</option>
                                        {voice.videoInputDevices.map((d) => (
                                            <option key={d.deviceId} value={d.deviceId}>
                                                {d.label || `Camera ${d.deviceId.slice(0, 8)}`}
                                            </option>
                                        ))}
                                    </select>
                                    {voice.videoInputDevices.length === 0 && (
                                        <p className="text-xs text-text-secondary mt-2">
                                            No cameras detected. Connect a camera and refresh.
                                        </p>
                                    )}
                                </div>

                                {/* Divider */}
                                <div className="border-t border-oled-border" />

                                {/* Voice Quality */}
                                <div>
                                    <h4 className="font-medium mb-3 flex items-center gap-2">
                                        <svg className="w-4 h-4 text-text-secondary" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                                        Voice Quality
                                    </h4>
                                    <div className="flex gap-2">
                                        {(['low', 'balanced', 'high'] as const).map((q) => (
                                            <button
                                                key={q}
                                                onClick={() => void voice.setVoiceQuality(q)}
                                                className={`flex-1 px-3 py-2.5 rounded text-sm capitalize transition-colors border ${voice.voiceQuality === q
                                                    ? 'bg-accent text-white border-accent'
                                                    : 'bg-oled-surface border-oled-border text-text-secondary hover:text-text-primary hover:border-text-secondary'
                                                    }`}
                                            >
                                                {q}
                                            </button>
                                        ))}
                                    </div>
                                    <p className="text-xs text-text-secondary mt-2">
                                        {voice.voiceQuality === 'low' && 'Lower bandwidth usage. Good for slow connections.'}
                                        {voice.voiceQuality === 'balanced' && 'Balanced quality and bandwidth. Recommended for most users.'}
                                        {voice.voiceQuality === 'high' && 'Best audio & video quality. Requires stable connection.'}
                                    </p>
                                </div>

                                {/* Input Mode */}
                                <div>
                                    <h4 className="font-medium mb-3 flex items-center gap-2">
                                        <svg className="w-4 h-4 text-text-secondary" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg>
                                        Input Mode
                                    </h4>
                                    <div className="flex gap-2">
                                        {(['voice_activity', 'push_to_talk'] as const).map((mode) => (
                                            <button
                                                key={mode}
                                                onClick={() => voice.setInputMode(mode)}
                                                className={`flex-1 px-3 py-2.5 rounded text-sm transition-colors border ${voice.inputMode === mode
                                                    ? 'bg-accent text-white border-accent'
                                                    : 'bg-oled-surface border-oled-border text-text-secondary hover:text-text-primary hover:border-text-secondary'
                                                    }`}
                                            >
                                                {mode === 'voice_activity' ? 'Voice Activity' : 'Push to Talk'}
                                            </button>
                                        ))}
                                    </div>
                                    {voice.inputMode === 'push_to_talk' && (
                                        <div className="mt-3 p-3 bg-oled-surface border border-oled-border rounded">
                                            <label className="block text-xs text-text-secondary mb-1">Push to Talk Key</label>
                                            <div className="text-sm font-mono bg-oled-bg border border-oled-border rounded px-3 py-2 text-center">
                                                {voice.pushToTalkKey}
                                            </div>
                                            <p className="text-xs text-text-secondary mt-1">Press a key in a voice channel to change</p>
                                        </div>
                                    )}
                                </div>

                                {voice.mediaError && (
                                    <div className="p-3 bg-red-600/10 border border-red-600/30 rounded text-sm text-red-400">
                                        <strong>Error:</strong> {voice.mediaError}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {activeTab === 'profile' && (
                        <div
                            className={`absolute left-0 right-0 bottom-0 p-4 md:p-5 transition-all duration-200 ease-out ${hasPendingProfileChanges ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none'
                                }`}
                        >
                            <div className="mx-auto w-full max-w-xl rounded-xl border border-oled-border bg-oled-surface/95 backdrop-blur-sm shadow-2xl px-4 py-3 flex items-center justify-between gap-3">
                                <p className="text-sm text-text-secondary">Unsaved profile changes</p>
                                <div className="flex items-center gap-2">
                                    <button
                                        onClick={() => {
                                            setDisplayName(profileBaseline.displayName);
                                            setBio(profileBaseline.bio);
                                            setAvatarUrl(profileBaseline.avatarUrl);
                                            setHeaderUrl(profileBaseline.headerUrl);
                                        }}
                                        className="px-3 py-2 border border-oled-border rounded-md text-sm text-text-secondary hover:text-text-primary hover:bg-oled-bg transition-colors"
                                    >
                                        Reset
                                    </button>
                                    <button
                                        onClick={handleSaveProfile}
                                        className="px-4 py-2 bg-accent hover:bg-accent-hover text-white font-medium rounded-md text-sm transition-colors"
                                    >
                                        Save Changes
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
