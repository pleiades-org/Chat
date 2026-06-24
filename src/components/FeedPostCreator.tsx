import { useState, useRef, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import EmojiPicker, { Theme as EmojiTheme, EmojiClickData } from 'emoji-picker-react';
import { useTheme } from '../contexts/ThemeContext';
import GifPicker from './GifPicker';
import { useReducers } from '../hooks/useDb';

interface FeedPostCreatorProps {
    onPostCreated?: () => void;
}

export default function FeedPostCreator({ onPostCreated }: FeedPostCreatorProps) {
    const { currentUser } = useAuth();
    const { theme } = useTheme();
    const reducers = useReducers();
    const [content, setContent] = useState('');
    const [isFocused, setIsFocused] = useState(false);
    const [showEmojiPicker, setShowEmojiPicker] = useState(false);
    const [showGifPicker, setShowGifPicker] = useState(false);
    const [visibility, setVisibility] = useState<'public' | 'friends' | 'private'>('public');
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    const emojiTheme = theme === 'light' || theme === 'offwhite' ? EmojiTheme.LIGHT : EmojiTheme.DARK;

    // Auto-resize textarea
    useEffect(() => {
        if (textareaRef.current) {
            textareaRef.current.style.height = 'auto';
            textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
        }
    }, [content]);

    const handleSubmit = (e?: React.FormEvent) => {
        e?.preventDefault();
        if (!reducers || !content.trim()) return;

        reducers.createPost({
            content: content.trim(),
            title: undefined,
            postType: 'post',
            visibility: visibility,
            targetServerId: undefined,
            parentPostId: undefined,
            metadata: undefined,
        });

        setContent('');
        setIsFocused(false);
        setShowEmojiPicker(false);
        setShowGifPicker(false);
        onPostCreated?.();

        if (textareaRef.current) {
            textareaRef.current.style.height = 'auto';
        }
    };

    const handleEmojiSelect = (emojiData: EmojiClickData) => {
        setContent(prev => prev + emojiData.emoji);
        setShowEmojiPicker(false);
        textareaRef.current?.focus();
    };

    const handleGifSelect = (gifUrl: string) => {
        if (!reducers) return;

        reducers.createPost({
            content: gifUrl,
            title: undefined,
            postType: 'post',
            visibility: visibility,
            targetServerId: undefined,
            parentPostId: undefined,
            metadata: undefined,
        });

        setShowGifPicker(false);
        onPostCreated?.();
    };

    if (!currentUser) return null;

    const initials = (currentUser.displayName || currentUser.username).charAt(0).toUpperCase();

    return (
        <div className={`border-b border-oled-border p-4 transition-colors ${isFocused || content ? 'bg-oled-surface/30' : ''}`}>
            <div className="flex gap-3">
                {/* Avatar */}
                <div className="flex-shrink-0">
                    <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center overflow-hidden border border-oled-border">
                        {currentUser.avatarUrl ? (
                            <img src={currentUser.avatarUrl} alt={`${currentUser.displayName || currentUser.username} avatar`} className="w-full h-full object-cover" />
                        ) : (
                            <span className="font-semibold text-sm">{initials}</span>
                        )}
                    </div>
                </div>

                {/* Input Area */}
                <div className="flex-1 min-w-0">
                    <textarea
                        ref={textareaRef}
                        value={content}
                        onChange={e => setContent(e.target.value)}
                        onFocus={() => setIsFocused(true)}
                        placeholder="What's happening?"
                        className="w-full bg-transparent text-lg placeholder-text-secondary focus:outline-none resize-none py-2 min-h-[50px] leading-relaxed"
                        rows={1}
                    />

                    {(isFocused || content) && (
                        <div className="flex items-center justify-between mt-3 pt-3 border-t border-oled-border/30">
                            {/* Left side - Visibility Toggle as a distinct action */}
                            <div className="flex items-center">
                                <button
                                    type="button"
                                    onClick={() => setVisibility(v => v === 'public' ? 'friends' : 'public')}
                                    className={`p-1.5 rounded-lg transition-colors flex items-center gap-2 text-xs font-bold uppercase tracking-wider ${visibility === 'public'
                                            ? 'text-accent hover:bg-accent/10'
                                            : 'text-success hover:bg-success/10'
                                        }`}
                                    title={visibility === 'public' ? 'Visible to Everyone' : 'Visible to Friends Only'}
                                >
                                    {visibility === 'public' ? (
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                        </svg>
                                    ) : (
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                                        </svg>
                                    )}
                                    <span className="hidden sm:inline">{visibility === 'public' ? 'Everyone' : 'Friends'}</span>
                                </button>
                            </div>

                            {/* Right side - (emoji | gif | send) */}
                            <div className="flex items-center gap-1">
                                {/* Emoji Button */}
                                <div className="relative">
                                    <button
                                        type="button"
                                        onClick={() => { setShowEmojiPicker(!showEmojiPicker); setShowGifPicker(false); }}
                                        className="p-2 text-text-secondary hover:text-text-primary hover:bg-oled-surface rounded-full transition-colors"
                                        title="Emoji"
                                    >
                                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                        </svg>
                                    </button>
                                    {showEmojiPicker && (
                                        <div className="absolute top-full right-0 mt-2 z-50">
                                            <EmojiPicker
                                                onEmojiClick={handleEmojiSelect}
                                                theme={emojiTheme}
                                                width={350}
                                                height={400}
                                            />
                                            <div className="fixed inset-0 -z-10" onClick={() => setShowEmojiPicker(false)} />
                                        </div>
                                    )}
                                </div>

                                {/* GIF Button */}
                                <div className="relative">
                                    <button
                                        type="button"
                                        onClick={() => { setShowGifPicker(!showGifPicker); setShowEmojiPicker(false); }}
                                        className="p-2 text-text-secondary hover:text-text-primary hover:bg-oled-surface rounded-full transition-colors font-bold text-xs"
                                        title="GIF"
                                    >
                                        GIF
                                    </button>
                                    {showGifPicker && (
                                        <div className="absolute top-full right-0 mt-2 z-50">
                                            <GifPicker onSelect={handleGifSelect} onClose={() => setShowGifPicker(false)} position="below" />
                                        </div>
                                    )}
                                </div>

                                {/* Post/Send Button */}
                                <button
                                    onClick={handleSubmit}
                                    disabled={!content.trim()}
                                    className="ml-2 px-6 py-2 bg-accent text-white rounded-full font-bold hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-lg active:scale-95"
                                >
                                    Post
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
