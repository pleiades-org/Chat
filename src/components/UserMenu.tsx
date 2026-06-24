import { useState, useRef, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useVoice } from '../contexts/VoiceContext';
import { useAudioActivity } from '../hooks/useAudioActivity';
import SettingsModal from './SettingsModal';

interface UserMenuProps {
    compact?: boolean;
}

export default function UserMenu({ compact = false }: UserMenuProps) {
    const { currentUser, logout } = useAuth();
    const [showMenu, setShowMenu] = useState(false);
    const [showSettingsModal, setShowSettingsModal] = useState(false);
    const [settingsInitialTab, setSettingsInitialTab] = useState<'account' | 'profile' | 'connections' | 'appearance' | 'notifications' | 'voice'>('account');
    const menuRef = useRef<HTMLDivElement>(null);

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

    if (!currentUser) return null;

    const initials = (currentUser.displayName || currentUser.username).charAt(0).toUpperCase();

    // Voice Activity
    const { localStream } = useVoice();
    const isSpeaking = useAudioActivity(localStream);

    return (
        <>
            <div className="relative" ref={menuRef}>
                <button
                    onClick={() => setShowMenu(!showMenu)}
                    className={`flex items-center gap-2 hover:bg-oled-surface rounded-lg transition-colors ${compact ? 'p-1' : 'p-2'
                        }`}
                >
                    <div className={`rounded-full flex items-center justify-center font-bold transition-all duration-100 ${compact ? 'w-8 h-8 text-xs' : 'w-10 h-10 text-sm'} ${isSpeaking
                        ? 'ring-2 ring-success ring-offset-2 ring-offset-oled-bg bg-accent/20'
                        : 'bg-accent/20'
                        }`}>
                        {currentUser.avatarUrl ? (
                            <img
                                src={currentUser.avatarUrl}
                                alt={currentUser.username}
                                className="w-full h-full rounded-full object-cover"
                            />
                        ) : (
                            initials
                        )}
                    </div>
                    {!compact && (
                        <div className="text-left">
                            <div className="text-sm font-medium truncate max-w-[120px]">
                                {currentUser.displayName || currentUser.username}
                            </div>
                            <div className="text-xs text-text-secondary truncate max-w-[120px]">
                                @{currentUser.username}
                            </div>
                        </div>
                    )}
                    <svg
                        className={`w-4 h-4 text-text-secondary transition-transform ${showMenu ? 'rotate-180' : ''}`}
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                    >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                </button>

                {/* Dropdown Menu */}
                {showMenu && (
                    <div className="absolute bottom-full left-0 mb-2 w-56 bg-oled-surface border border-oled-border rounded-lg shadow-xl z-50">
                        {/* User Info Header */}
                        <div className="p-3 border-b border-oled-border">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center font-bold text-sm">
                                    {currentUser.avatarUrl ? (
                                        <img
                                            src={currentUser.avatarUrl}
                                            alt={currentUser.username}
                                            className="w-full h-full rounded-full object-cover"
                                        />
                                    ) : (
                                        initials
                                    )}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="font-medium truncate">{currentUser.displayName || currentUser.username}</div>
                                    <div className="text-xs text-text-secondary truncate">@{currentUser.username}</div>
                                </div>
                            </div>
                        </div>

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
                                Profile
                            </button>

                            <button
                                onClick={() => {
                                    setSettingsInitialTab('account');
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
                                className="w-full px-3 py-2 text-left text-sm hover:bg-oled-bg rounded flex items-center gap-2 text-error"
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
