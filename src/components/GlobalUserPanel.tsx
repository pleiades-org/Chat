import { useState, useRef, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useVoice } from '../contexts/VoiceContext';
import { useAudioActivity } from '../hooks/useAudioActivity';
import SettingsModal from './SettingsModal';

interface GlobalUserPanelProps {
    showOnMobile?: boolean;
}

/**
 * Global User Panel - Discord-style bottom-left user info with voice controls
 * This component is shown at the absolute bottom-left corner of the screen
 */
export default function GlobalUserPanel({ showOnMobile = true }: GlobalUserPanelProps) {
    const { currentUser, logout } = useAuth();
    const [showMenu, setShowMenu] = useState(false);
    const [showSettingsModal, setShowSettingsModal] = useState(false);
    const [settingsInitialTab, setSettingsInitialTab] = useState<'account' | 'profile' | 'connections' | 'appearance' | 'notifications' | 'voice'>('account');
    const menuRef = useRef<HTMLDivElement>(null);

    // Voice state
    const { localStream, toggleMute, toggleDeafen, isMuted, isDeafened, currentChannelId, leaveChannel } = useVoice();
    const isSpeaking = useAudioActivity(localStream);

    // Close menu when clicking outside
    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setShowMenu(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    useEffect(() => {
        if (!showOnMobile) {
            setShowMenu(false);
        }
    }, [showOnMobile]);

    if (!currentUser) return null;

    const initials = (currentUser.displayName || currentUser.username).charAt(0).toUpperCase();

    const handleMute = () => {
        void toggleMute();
    };

    const handleDeafen = () => {
        toggleDeafen();
    };

    return (
        <>
            <div
                ref={menuRef}
                className={`fixed bottom-0 left-16 w-60 h-[72px] bg-oled-surface border-t border-r border-oled-border z-40 flex-col justify-center ${showOnMobile ? 'flex' : 'hidden'} md:flex`}
            >
                <div className="px-2 flex items-center gap-2">
                    {/* User Avatar & Info */}
                    <button
                        onClick={() => setShowMenu(!showMenu)}
                        className="flex items-center gap-2 flex-1 min-w-0 hover:bg-oled-bg rounded p-1 transition-colors"
                    >
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 overflow-hidden transition-all duration-100 ${isSpeaking
                            ? 'ring-2 ring-success ring-offset-1 ring-offset-oled-surface'
                            : ''
                            } ${currentUser.avatarUrl ? '' : 'bg-accent/20'}`}>
                            {currentUser.avatarUrl ? (
                                <img
                                    src={currentUser.avatarUrl}
                                    alt={currentUser.username}
                                    className="w-full h-full object-cover rounded-full"
                                />
                            ) : (
                                initials
                            )}
                        </div>
                        <div className="flex-1 min-w-0 text-left">
                            <div className="text-sm font-medium truncate leading-tight">
                                {currentUser.displayName || currentUser.username}
                            </div>
                            <div className="text-[11px] text-text-secondary truncate leading-tight">
                                @{currentUser.username}
                            </div>
                        </div>
                    </button>

                    {/* Voice Controls */}
                    <div className="flex items-center gap-0.5">
                        <button
                            onClick={handleMute}
                            className={`p-1.5 rounded transition-colors ${isMuted
                                ? 'bg-danger/20 text-danger'
                                : 'hover:bg-oled-bg text-text-secondary hover:text-text-primary'
                                }`}
                            title={isMuted ? 'Unmute' : 'Mute'}
                        >
                            {isMuted ? (
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
                                </svg>
                            ) : (
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                                </svg>
                            )}
                        </button>

                        <button
                            onClick={handleDeafen}
                            className={`p-1.5 rounded transition-colors ${isDeafened
                                ? 'bg-danger/20 text-danger'
                                : 'hover:bg-oled-bg text-text-secondary hover:text-text-primary'
                                }`}
                            title={isDeafened ? 'Undeafen' : 'Deafen'}
                        >
                            {isDeafened ? (
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
                                </svg>
                            ) : (
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                                </svg>
                            )}
                        </button>

                        <button
                            onClick={() => {
                                setSettingsInitialTab('account');
                                setShowSettingsModal(true);
                                setShowMenu(false);
                            }}
                            className="p-1.5 rounded hover:bg-oled-bg text-text-secondary hover:text-text-primary transition-colors"
                            title="User Settings"
                        >
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                            </svg>
                        </button>
                    </div>
                </div>

                {/* Voice Connection Banner */}
                {currentChannelId !== null && currentChannelId !== undefined && (
                    <div className="px-2 pb-2">
                        <div className="bg-success/10 border border-success/30 rounded px-2 py-1.5 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <div className="w-2 h-2 bg-success rounded-full animate-pulse" />
                                <span className="text-xs text-success font-medium">Voice Connected</span>
                            </div>
                            <button
                                onClick={() => leaveChannel()}
                                className="text-xs text-danger hover:text-danger/80 font-medium"
                            >
                                Disconnect
                            </button>
                        </div>
                    </div>
                )}

                {/* Dropdown Menu */}
                {showMenu && (
                    <div className="absolute bottom-full left-0 mb-1 w-56 bg-oled-surface border border-oled-border rounded-lg shadow-xl overflow-hidden">
                        {/* Menu Items */}
                        <div className="p-1">
                            <button
                                onClick={() => {
                                    setSettingsInitialTab('profile');
                                    setShowSettingsModal(true);
                                    setShowMenu(false);
                                }}
                                className="w-full px-3 py-2 text-left text-sm hover:bg-oled-bg rounded flex items-center gap-2"
                            >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                                </svg>
                                Edit Profile
                            </button>

                            <button
                                onClick={() => {
                                    setShowSettingsModal(true);
                                    setShowMenu(false);
                                }}
                                className="w-full px-3 py-2 text-left text-sm hover:bg-oled-bg rounded flex items-center gap-2"
                            >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                </svg>
                                Settings
                            </button>

                            <div className="border-t border-oled-border my-1" />

                            <button
                                onClick={() => {
                                    logout();
                                    setShowMenu(false);
                                }}
                                className="w-full px-3 py-2 text-left text-sm hover:bg-oled-bg rounded flex items-center gap-2 text-danger"
                            >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                                </svg>
                                Log Out
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Settings Modal */}
            {showSettingsModal && (
                <SettingsModal
                    initialTab={settingsInitialTab}
                    onClose={() => {
                        setShowSettingsModal(false);
                        setSettingsInitialTab('account');
                    }}
                />
            )}
        </>
    );
}
