import { useState } from 'react';
import GameSelector from './GameSelector';
import { useReducers } from '../hooks/useDb';

interface PostComposerProps {
  onClose: () => void;
  defaultVisibility?: 'private' | 'server' | 'public';
  targetServerId?: bigint;
  postType?: 'post' | 'lfg' | 'news' | 'event';
}

export default function PostComposer({
  onClose,
  defaultVisibility = 'public',
  targetServerId,
  postType = 'post',
}: PostComposerProps) {
  const reducers = useReducers();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [visibility, setVisibility] = useState<'private' | 'server' | 'public'>(
    targetServerId ? 'server' : defaultVisibility
  );

  // Event-specific fields
  const [eventDate, setEventDate] = useState('');
  const [eventTime, setEventTime] = useState('');
  const [eventLocation, setEventLocation] = useState('');

  // LFG-specific fields  
  const [gameActivity, setGameActivity] = useState('');
  const [slots, setSlots] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;

    if (!reducers) {
      alert('Not connected to database');
      return;
    }

    // Build metadata based on post type
    let metadata: string | undefined;
    if (postType === 'event' && (eventDate || eventTime || eventLocation)) {
      metadata = JSON.stringify({
        date: eventDate,
        time: eventTime,
        location: eventLocation,
      });
    } else if (postType === 'lfg' && (gameActivity || slots)) {
      metadata = JSON.stringify({
        activity: gameActivity,
        slots: slots,
      });
    }

    reducers.createPost({
      content: content.trim(),
      title: title.trim() || undefined,
      postType: postType,
      visibility: visibility,
      targetServerId: visibility === 'server' ? targetServerId : undefined,
      parentPostId: undefined,
      metadata,
    });

    onClose();
  };

  const getTitle = () => {
    switch (postType) {
      case 'event': return 'Create Event';
      case 'lfg': return 'Looking For Group';
      case 'news': return 'Post News';
      default: return 'Create Post';
    }
  };

  const getPlaceholder = () => {
    switch (postType) {
      case 'event': return 'Describe your event...';
      case 'lfg': return "What activity are you looking for players for?";
      case 'news': return 'Share the news...';
      default: return "What's on your mind?";
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="bg-oled-surface border border-oled-border rounded-none w-full max-w-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-oled-border flex items-center justify-between">
          <h2 className="text-lg font-semibold">{getTitle()}</h2>
          <button
            onClick={onClose}
            className="p-1 hover:bg-oled-bg rounded-none transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          {/* Title (optional for posts, required for events) */}
          <div>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-transparent text-lg font-medium placeholder-text-secondary focus:outline-none"
              placeholder={postType === 'event' ? 'Event name *' : 'Title (optional)'}
              required={postType === 'event'}
            />
          </div>

          {/* Content */}
          <div>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="w-full bg-transparent resize-none placeholder-text-secondary focus:outline-none min-h-[120px]"
              placeholder={getPlaceholder()}
              required
            />
          </div>

          {/* Event-specific fields */}
          {postType === 'event' && (
            <div className="space-y-3 p-3 bg-oled-bg rounded-none border border-oled-border">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-text-secondary mb-1">Date *</label>
                  <input
                    type="date"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full bg-oled-surface border border-oled-border rounded-none px-3 py-2 text-sm focus:outline-none focus:border-accent"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs text-text-secondary mb-1">Time *</label>
                  <input
                    type="time"
                    value={eventTime}
                    onChange={(e) => setEventTime(e.target.value)}
                    className="w-full bg-oled-surface border border-oled-border rounded-none px-3 py-2 text-sm focus:outline-none focus:border-accent"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-text-secondary mb-1">Location (optional)</label>
                <input
                  type="text"
                  value={eventLocation}
                  onChange={(e) => setEventLocation(e.target.value)}
                  className="w-full bg-oled-surface border border-oled-border rounded-none px-3 py-2 text-sm focus:outline-none focus:border-accent"
                  placeholder="Online / Room 101 / etc."
                />
              </div>
            </div>
          )}

          {/* LFG-specific fields */}
          {postType === 'lfg' && (
            <div className="space-y-3 p-3 bg-oled-bg rounded-lg border border-oled-border">
              <div>
                <label className="block text-xs text-text-secondary mb-1">Activity / Game</label>
                <GameSelector
                  value={gameActivity}
                  onChange={setGameActivity}
                />
              </div>
              <div>
                <label className="block text-xs text-text-secondary mb-1">Slots needed</label>
                <input
                  type="text"
                  value={slots}
                  onChange={(e) => setSlots(e.target.value)}
                  className="w-full bg-oled-surface border border-oled-border rounded px-3 py-2 text-sm focus:outline-none focus:border-accent"
                  placeholder="2/5, Need 3 more, etc."
                />
              </div>
            </div>
          )}

          {/* Visibility (only for non-server contexts) */}
          {!targetServerId && (
            <div className="flex items-center gap-2">
              <span className="text-sm text-text-secondary">Visibility:</span>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as typeof visibility)}
                className="bg-oled-bg border border-oled-border rounded-none px-3 py-1.5 text-sm focus:outline-none focus:border-accent"
              >
                <option value="public">Public</option>
                <option value="private">Private</option>
              </select>
            </div>
          )}

          {/* Actions */}
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={!content.trim() || (postType === 'event' && (!eventDate || !eventTime))}
              className="px-6 py-2.5 bg-accent text-white rounded-none font-semibold hover:bg-accent-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {postType === 'event' ? 'Create Event' : postType === 'lfg' ? 'Post LFG' : 'Post'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
