import { useEffect, useMemo, useState } from 'react';
import { useTable } from 'spacetimedb/react';
import { tables } from '../../module_bindings';
import PostCard from '../PostCard';
import PostComposer from '../PostComposer';
import { useUI } from '../../contexts/UIContext';
import { useCurrentUser } from '../../hooks/useCurrentUser';

interface CalendarViewProps {
  serverId?: bigint | null;
}

type ViewMode = 'month' | 'week' | 'list';

export default function CalendarView({ serverId }: CalendarViewProps) {
  const [posts] = useTable(tables.post);
  const [users] = useTable(tables.user);
  const [postLikes] = useTable(tables.postLike);
  const [postReposts] = useTable(tables.postRepost);
  const [showComposer, setShowComposer] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [search, setSearch] = useState('');
  const { setHeaderActions } = useUI();

  const myUser = useCurrentUser(users);
  const normalizedSearch = search.trim().toLowerCase();
  const feedTableData = useMemo(
    () => ({
      users: [...users],
      posts: [...posts],
      postLikes: [...postLikes],
      postReposts: [...postReposts],
    }),
    [postLikes, postReposts, posts, users]
  );

  const navigateMonth = (direction: number) => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + direction, 1));
  };

  const goToToday = () => {
    setCurrentDate(new Date());
    setSelectedDate(null);
  };

  // For global calendar (no serverId), show user's own events (private calendar)
  // For server calendar, show server events
  const eventPosts = [...posts]
    .filter(p => {
      if (p.postType !== 'event') return false;
      if (serverId) {
        if (p.targetServerId !== serverId) return false;
      } else {
        // Global = personal calendar - only show user's own events
        if (!(myUser && p.authorId === myUser.id)) return false;
      }
      if (!normalizedSearch) return true;
      const title = p.title?.toLowerCase() || '';
      const content = p.content?.toLowerCase() || '';
      const metadata = p.metadata?.toLowerCase() || '';
      return title.includes(normalizedSearch) || content.includes(normalizedSearch) || metadata.includes(normalizedSearch);
    })
    .sort((a, b) => {
      const aTime = Number(a.createdAt.microsSinceUnixEpoch);
      const bTime = Number(b.createdAt.microsSinceUnixEpoch);
      return aTime - bTime;
    });

  useEffect(() => {
    setHeaderActions(
      <div className="flex items-center gap-2">
        <div className="relative w-44">
          <input
            type="text"
            placeholder="Search events..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-8 bg-oled-surface border border-oled-border rounded-none pl-8 pr-3 text-sm focus:outline-none focus:border-accent transition-colors"
          />
          <svg className="w-3.5 h-3.5 text-text-secondary absolute left-2.5 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </div>

        <div className="hidden md:flex items-center gap-1 border border-oled-border rounded-none p-0.5 bg-oled-surface">
          <button
            onClick={() => navigateMonth(-1)}
            className="p-1.5 hover:bg-oled-bg rounded-none transition-colors"
            title="Previous Month"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <span className="text-xs text-text-secondary min-w-[130px] text-center">
            {currentDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          </span>
          <button
            onClick={() => navigateMonth(1)}
            className="p-1.5 hover:bg-oled-bg rounded-none transition-colors"
            title="Next Month"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>

        <div className="hidden lg:flex items-center bg-oled-surface border border-oled-border rounded-none p-0.5">
          {(['month', 'week', 'list'] as const).map(mode => (
            <button
              key={mode}
              onClick={() => setViewMode(mode)}
              className={`px-2 py-1 text-xs rounded-none transition-colors ${viewMode === mode
                ? 'bg-accent text-white'
                : 'text-text-secondary hover:text-text-primary'
                }`}
            >
              {mode.charAt(0).toUpperCase() + mode.slice(1)}
            </button>
          ))}
        </div>

        <button
          onClick={goToToday}
          className="hidden sm:inline-flex px-2.5 py-1.5 text-xs border border-oled-border rounded-none hover:bg-oled-surface transition-colors"
        >
          Today
        </button>

        <button
          onClick={() => setShowComposer(true)}
          className="px-3 py-1.5 bg-accent text-white rounded-none font-medium hover:bg-accent-hover transition-colors text-xs"
        >
          New Event
        </button>
      </div>
    );

    return () => setHeaderActions(null);
  }, [currentDate, search, setHeaderActions, viewMode]);

  // Parse event metadata to get dates
  const eventsWithDates = useMemo(() => {
    return eventPosts.map(post => {
      let eventDate: Date | null = null;
      if (post.metadata) {
        try {
          const metadata = JSON.parse(post.metadata);
          if (metadata.date) {
            eventDate = new Date(metadata.date);
          }
        } catch {
          // Invalid JSON, ignore
        }
      }
      return { post, eventDate };
    }).filter(e => e.eventDate !== null);
  }, [eventPosts]);

  // Get days in current month
  const getDaysInMonth = (date: Date) => {
    const year = date.getFullYear();
    const month = date.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();
    const startDayOfWeek = firstDay.getDay();

    const days: (Date | null)[] = [];

    // Add empty slots for days before the first day
    for (let i = 0; i < startDayOfWeek; i++) {
      days.push(null);
    }

    // Add all days in the month
    for (let day = 1; day <= daysInMonth; day++) {
      days.push(new Date(year, month, day));
    }

    return days;
  };

  const daysInMonth = getDaysInMonth(currentDate);

  const hasEventsOnDate = (date: Date) => {
    return eventsWithDates.some(e => {
      if (!e.eventDate) return false;
      return e.eventDate.toDateString() === date.toDateString();
    });
  };

  const getEventsForDate = (date: Date) => {
    return eventsWithDates.filter(e => {
      if (!e.eventDate) return false;
      return e.eventDate.toDateString() === date.toDateString();
    });
  };

  const today = new Date();
  const isToday = (date: Date) => date.toDateString() === today.toDateString();

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Calendar Content */}
      <div className="flex-1 overflow-y-auto scrollbar-thin">
        <div className="max-w-4xl mx-auto">
          {viewMode === 'month' && (
            <div className="bg-oled-bg border-x border-b border-oled-border overflow-hidden">
              {/* Day Headers */}
              <div className="grid grid-cols-7 border-b border-oled-border">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                  <div key={day} className="text-center text-xs font-semibold text-text-secondary py-3 border-r border-oled-border last:border-r-0">
                    {day}
                  </div>
                ))}
              </div>

              {/* Calendar Grid */}
              <div className="grid grid-cols-7">
                {daysInMonth.map((date, index) => (
                  <div
                    key={index}
                    onClick={() => date && setSelectedDate(date)}
                    className={`group relative min-h-[100px] p-2 border-r border-b border-oled-border last:border-r-0 transition-colors ${date ? 'cursor-pointer hover:bg-oled-bg/50' : ''
                      } ${selectedDate && date && selectedDate.toDateString() === date.toDateString()
                        ? 'bg-accent/10'
                        : ''
                      }`}
                  >
                    {date && (
                      <>
                        <div className={`flex items-center justify-center w-7 h-7 rounded-full text-sm font-medium mb-1 ${isToday(date)
                          ? 'bg-accent text-white'
                          : 'text-text-primary'
                          }`}>
                          {date.getDate()}
                        </div>
                        {hasEventsOnDate(date) && (
                          <div className="space-y-1">
                            {getEventsForDate(date).slice(0, 2).map(({ post }) => (
                              <div
                                key={post.id.toString()}
                                className="text-xs p-1 rounded-none bg-accent/20 text-accent truncate"
                              >
                                {post.content.slice(0, 20)}
                              </div>
                            ))}
                            {getEventsForDate(date).length > 2 && (
                              <div className="text-xs text-text-secondary text-center">
                                +{getEventsForDate(date).length - 2} more
                              </div>
                            )}
                          </div>
                        )}
                        {/* Plus icon on hover */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDate(date);
                            setShowComposer(true);
                          }}
                          className="absolute top-1 right-1 w-5 h-5 bg-accent text-white rounded-full opacity-0 group-hover:opacity-100 flex items-center justify-center text-xs transition-opacity"
                        >
                          +
                        </button>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {viewMode === 'list' && (
            <div className="space-y-2 p-4">
              <h2 className="text-lg font-semibold mb-4">All Events</h2>
              {eventsWithDates.length === 0 ? (
                <div className="text-center py-12 text-text-secondary">
                  <div className="text-4xl mb-4">📅</div>
                  <p className="mb-2">No events yet</p>
                  <p className="text-sm">Create an event to get started!</p>
                </div>
              ) : (
                eventsWithDates.map(({ post, eventDate }) => (
                  <div key={post.id.toString()} className="border border-oled-border rounded-none overflow-hidden hover:bg-oled-surface/30 transition-colors">
                    <div className="flex items-center gap-4 p-4">
                      <div className="text-center bg-oled-bg border border-oled-border rounded-none p-2 min-w-[60px]">
                        <div className="text-xs text-text-secondary uppercase">
                          {eventDate?.toLocaleDateString('en-US', { month: 'short' })}
                        </div>
                        <div className="text-2xl font-bold">{eventDate?.getDate()}</div>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium truncate">{post.content}</p>
                        <p className="text-sm text-text-secondary">
                          {eventDate?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {viewMode === 'week' && (
            <div className="text-center py-12 text-text-secondary">
              <p className="text-lg mb-2">Week view</p>
              <p className="text-sm">Coming soon!</p>
            </div>
          )}
        </div>
      </div>

      {/* Selected Date Events Panel */}
      {selectedDate && (
        <div className="border-t border-oled-border bg-oled-surface p-4">
          <div className="max-w-4xl mx-auto">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold">
                Events on {selectedDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
              </h3>
              <button onClick={() => setSelectedDate(null)} className="text-text-secondary hover:text-text-primary">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            {getEventsForDate(selectedDate).length === 0 ? (
              <p className="text-text-secondary text-sm">No events scheduled. Click "New Event" to create one.</p>
            ) : (
              <div className="space-y-2">
                {getEventsForDate(selectedDate).map(({ post }) => (
                  <PostCard key={post.id.toString()} post={post} tableData={feedTableData} />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {showComposer && (
        <PostComposer
          onClose={() => setShowComposer(false)}
          defaultVisibility={serverId ? 'server' : 'private'}
          targetServerId={serverId || undefined}
          postType="event"
        />
      )}
    </div>
  );
}
