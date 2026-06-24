import { useState, useRef, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import GameSelector from './GameSelector';
import { useReducers } from '../hooks/useDb';

interface LFGPostCreatorProps {
    onPostCreated?: () => void;
    serverId?: bigint | null;
    onSearchChange?: (term: string) => void;
    onGameChange?: (game: string) => void;
}

export default function LFGPostCreator({ onPostCreated, serverId, onSearchChange, onGameChange }: LFGPostCreatorProps) {
    const [title, setTitle] = useState('');
    const [content, setContent] = useState('');
    const [gameActivity, setGameActivity] = useState('');
    const [slots, setSlots] = useState(2); // Default to 2 players
    const [isFocused, setIsFocused] = useState(false);

    const { currentUser } = useAuth();
    const reducers = useReducers();
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    // Auto-resize description
    useEffect(() => {
        if (textareaRef.current) {
            textareaRef.current.style.height = 'auto';
            textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
        }
    }, [content]);

    // Handle Search / Filter (Search checks TITLE now mostly)
    const handleTitleChange = (val: string) => {
        setTitle(val);
        onSearchChange?.(val);
    };

    const handleGameChange = (val: string) => {
        setGameActivity(val);
        onGameChange?.(val);
    };

    const handleSubmit = (e?: React.FormEvent) => {
        e?.preventDefault();

        if (!reducers) return;

        const normalizedTitle = title.trim();
        const normalizedContent = content.trim();
        // Require at least a game, title, or description
        if (!gameActivity && !normalizedTitle && !normalizedContent) return;

        // Some reducers reject empty content, so keep a non-empty fallback.
        const fallbackContent = [normalizedTitle, gameActivity].filter(Boolean).join(' - ') || 'Looking for group';

        const metadata = JSON.stringify({
            activity: gameActivity,
            slots: slots.toString(),
            participants: [currentUser?.id.toString(16)] // Auto-join creator? Yes.
        });

        reducers.createPost({
            title: normalizedTitle || undefined,
            content: normalizedContent || fallbackContent,
            postType: 'lfg',
            visibility: serverId ? 'server' : 'public',
            targetServerId: serverId || undefined,
            parentPostId: undefined,
            metadata,
        });

        setTitle('');
        setContent('');
        onSearchChange?.(''); // Reset search
        setGameActivity('');
        onGameChange?.('');
        setSlots(2);
        setIsFocused(false);
        onPostCreated?.();
    };

    if (!currentUser) return null;

    const initials = (currentUser.displayName || currentUser.username).charAt(0).toUpperCase();

    return (
        <div className={`border-b border-oled-border p-4 transition-colors ${isFocused || title || gameActivity ? 'bg-oled-surface/30' : ''}`}>
            <form onSubmit={handleSubmit}>
                <div className="flex items-center gap-3">
                    {/* Avatar */}
                    <div className="flex-shrink-0">
                        <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center overflow-hidden">
                            {currentUser.avatarUrl ? (
                                <img src={currentUser.avatarUrl} alt={`${currentUser.displayName || currentUser.username} avatar`} className="w-full h-full object-cover" />
                            ) : (
                                <span className="font-semibold text-sm">{initials}</span>
                            )}
                        </div>
                    </div>

                    {/* Main Input (Search & Title) */}
                    <div className="flex-1 min-w-0">
                        <input
                            type="text"
                            value={title}
                            onChange={e => handleTitleChange(e.target.value)}
                            onFocus={() => setIsFocused(true)}
                            // Don't blur on outside click immediately to check for description focus
                            placeholder="Search LFG or enter title..."
                            className="w-full bg-transparent text-base placeholder-text-secondary focus:outline-none py-2 font-medium"
                        />
                    </div>

                    {/* Game Selector Icon */}
                    <div className="flex-shrink-0">
                        <GameSelector
                            value={gameActivity}
                            onChange={handleGameChange}
                        />
                    </div>

                    {/* Slot Slider (0-32) */}
                    <div className="flex-shrink-0 w-48">
                        <SlotSlider
                            value={slots}
                            onChange={setSlots}
                            min={2}
                            max={32}
                        />
                    </div>
                </div>

                {/* Expanded Description Area */}
                {(isFocused || title || content || gameActivity) && (
                    <div className="ml-[52px] mt-3 animate-in fade-in slide-in-from-top-1 duration-200">
                        <textarea
                            ref={textareaRef}
                            value={content}
                            onChange={e => setContent(e.target.value)}
                            onFocus={() => setIsFocused(true)}
                            placeholder="Add a description (optional)..."
                            className="w-full bg-oled-bg/50 border border-oled-border rounded-lg px-3 py-2 text-sm placeholder-text-secondary focus:outline-none focus:border-accent resize-none min-h-[60px]"
                            rows={1}
                        />
                        <div className="mt-2 text-xs text-text-secondary flex justify-between items-center opacity-75">
                            <span>Author: @{currentUser.username}</span>
                            <div className="flex items-center gap-2">
                                <span>Typing filters list below</span>
                                <button
                                    type="submit"
                                    disabled={!title && !gameActivity}
                                    className="bg-accent hover:bg-accent-hover text-white px-4 py-1 rounded font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    Post
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </form>
        </div>
    );
}

// Internal Slot Slider Component
interface SlotSliderProps {
    value: number;
    onChange: (val: number) => void;
    min: number;
    max: number;
}

function SlotSlider({ value, onChange, min, max }: SlotSliderProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const [isDragging, setIsDragging] = useState(false);

    const handleInteraction = (clientX: number) => {
        if (!containerRef.current) return;
        const rect = containerRef.current.getBoundingClientRect();
        const percentage = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        const rawValue = min + percentage * (max - min);
        const snappedValue = Math.round(rawValue);
        onChange(snappedValue);
    };

    const handleMouseDown = (e: React.MouseEvent) => {
        setIsDragging(true);
        handleInteraction(e.clientX);
    };

    const handleTouchStart = (e: React.TouchEvent) => {
        setIsDragging(true);
        handleInteraction(e.touches[0].clientX);
    };

    useEffect(() => {
        const handleMove = (e: MouseEvent) => {
            if (isDragging) handleInteraction(e.clientX);
        };
        const handleUp = () => setIsDragging(false);
        const handleTouchMove = (e: TouchEvent) => {
            if (isDragging) handleInteraction(e.touches[0].clientX);
        };

        if (isDragging) {
            window.addEventListener('mousemove', handleMove);
            window.addEventListener('mouseup', handleUp);
            window.addEventListener('touchmove', handleTouchMove);
            window.addEventListener('touchend', handleUp);
        }

        return () => {
            window.removeEventListener('mousemove', handleMove);
            window.removeEventListener('mouseup', handleUp);
            window.removeEventListener('touchmove', handleTouchMove);
            window.removeEventListener('touchend', handleUp);
        };
    }, [isDragging]);

    const percentage = ((value - min) / (max - min)) * 100;

    return (
        <div
            ref={containerRef}
            className="h-10 relative cursor-pointer group flex items-center select-none"
            onMouseDown={handleMouseDown}
            onTouchStart={handleTouchStart}
            title={`${value} Slots`}
        >
            {/* Track Background */}
            <div className="absolute left-0 right-0 h-2 bg-oled-bg border border-oled-border rounded-full overflow-hidden">
                {/* Active Track */}
                <div
                    className="h-full bg-accent/50 transition-all duration-75 ease-out"
                    style={{ width: `${percentage}%` }}
                />
            </div>

            {/* Ticks (Visual Stops - Every 4 for density) */}
            <div className="absolute left-0 right-0 h-full flex justify-between items-center pointer-events-none px-1">
                {Array.from({ length: Math.floor((max - min) / 2) + 1 }).map((_, i) => (
                    <div
                        key={i}
                        className="w-px h-1 bg-oled-border/50"
                    />
                ))}
            </div>

            {/* Value Indicator (Floating) */}
            <div
                className="absolute top-0 -mt-2 bg-accent text-white text-[10px] font-bold px-1.5 py-0.5 rounded transform -translate-x-1/2 transition-all duration-75 ease-out"
                style={{ left: `${percentage}%` }}
            >
                {value}
            </div>

            {/* Thumb */}
            <div
                className="absolute w-4 h-4 bg-text-primary rounded-full shadow-lg border-2 border-oled-bg transform -translate-x-1/2 transition-all duration-75 ease-out flex items-center justify-center"
                style={{ left: `${percentage}%` }}
            >
            </div>
        </div>
    );
}
