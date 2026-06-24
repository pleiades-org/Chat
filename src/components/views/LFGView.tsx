import { useEffect, useMemo, useState } from 'react';
import { useTable } from 'spacetimedb/react';
import { tables } from '../../module_bindings';
import LFGPostCreator from '../LFGPostCreator';
import PostCard from '../PostCard';
import { useAuth } from '../../contexts/AuthContext';
import { useUI } from '../../contexts/UIContext';
import { Virtuoso } from 'react-virtuoso';
import { useUsersMap } from '../../hooks/useLookupMaps';

interface LFGViewProps {
  serverId?: bigint | null;
}

export default function LFGView({ serverId }: LFGViewProps) {
  const [posts] = useTable(tables.post);
  const [users] = useTable(tables.user);
  const [postLikes] = useTable(tables.postLike);
  const [postReposts] = useTable(tables.postRepost);
  const [filter, setFilter] = useState<'posts' | 'my-posts'>('posts');
  const [searchQuery, setSearchQuery] = useState('');
  const { currentUser } = useAuth();
  const { setHeaderActions } = useUI();
  const usersById = useUsersMap(users);

  const lowerSearch = searchQuery.trim().toLowerCase();
  const feedTableData = useMemo(
    () => ({
      users: [...users],
      posts: [...posts],
      postLikes: [...postLikes],
      postReposts: [...postReposts],
    }),
    [postLikes, postReposts, posts, users]
  );

  const relevantLfgPosts = [...posts].filter(p => {
    if (p.postType !== 'lfg') return false;
    if (serverId) return p.targetServerId === serverId;
    return p.visibility === 'public';
  });

  const lfgPosts = [...relevantLfgPosts]
    .filter(p => {
      if (filter === 'my-posts' && (!currentUser || p.authorId !== currentUser.id)) return false;

      if (!lowerSearch) return true;
      let metadata: any = {};
      try {
        metadata = p.metadata ? JSON.parse(p.metadata) : {};
      } catch (e) {
        metadata = {};
      }

      const contentMatch = p.content.toLowerCase().includes(lowerSearch);
      const titleMatch = (p.title || '').toLowerCase().includes(lowerSearch);
      const activityMatch = (metadata.activity || '').toLowerCase().includes(lowerSearch);
      return contentMatch || titleMatch || activityMatch;
    })
    .sort((a, b) => Number(b.createdAt.microsSinceUnixEpoch - a.createdAt.microsSinceUnixEpoch));

  const myDashboardCards = useMemo(() => {
    if (!currentUser) return [];

    return relevantLfgPosts
      .filter(p => p.authorId === currentUser.id)
      .sort((a, b) => Number(b.createdAt.microsSinceUnixEpoch - a.createdAt.microsSinceUnixEpoch))
      .slice(0, 6)
      .map(post => {
        let metadata: any = {};
        try {
          metadata = post.metadata ? JSON.parse(post.metadata) : {};
        } catch (e) {
          metadata = {};
        }

        const activity = metadata.activity || 'Any Game';
        const slots = Number.parseInt(metadata.slots || '2', 10) || 2;
        const joinReplies = [...posts].filter(p => p.postType === 'lfg_join' && p.parentPostId === post.id);
        const participantIds = Array.from(new Set([post.authorId, ...joinReplies.map(r => r.authorId)]));
        const participantUsers = participantIds
          .map(uid => usersById.get(uid))
          .filter(Boolean)
          .slice(0, 4) as any[];

        const joinedCount = participantIds.length;
        const spotsLeft = Math.max(0, slots - joinedCount);

        return {
          post,
          activity,
          slots,
          joinedCount,
          spotsLeft,
          participantUsers,
          status: spotsLeft === 0 ? 'Full' : `${spotsLeft} open`,
        };
      });
  }, [currentUser, posts, relevantLfgPosts, usersById]);

  useEffect(() => {
    setHeaderActions(
      <div className="flex items-center gap-2">
        <div className="flex items-center bg-oled-surface border border-oled-border rounded-none p-0.5">
          <button
            onClick={() => setFilter('posts')}
            className={`px-2 py-1 text-xs rounded-none transition-colors ${filter === 'posts'
              ? 'bg-accent text-white'
              : 'text-text-secondary hover:text-text-primary'
              }`}
          >
            All Posts
          </button>
          <button
            onClick={() => setFilter('my-posts')}
            className={`px-2 py-1 text-xs rounded-none transition-colors ${filter === 'my-posts'
              ? 'bg-accent text-white'
              : 'text-text-secondary hover:text-text-primary'
              }`}
          >
            My Posts
          </button>
        </div>

        <div className="relative w-52">
          <input
            type="text"
            placeholder="Search LFG..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-8 bg-oled-surface border border-oled-border rounded-none pl-8 pr-3 text-sm focus:outline-none focus:border-accent transition-colors"
          />
          <svg className="w-3.5 h-3.5 text-text-secondary absolute left-2.5 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </div>
      </div>
    );

    return () => setHeaderActions(null);
  }, [filter, searchQuery, setHeaderActions]);

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="max-w-2xl mx-auto w-full">
        <LFGPostCreator serverId={serverId} />
      </div>

      <div className="flex-1 overflow-hidden">
        <div className="max-w-2xl mx-auto h-full flex flex-col">
          {myDashboardCards.length > 0 && (
            <div className="p-4 border-b border-oled-border">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold">My Sessions</h3>
                <span className="text-xs text-text-secondary">{myDashboardCards.length} recent</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {myDashboardCards.map(card => (
                  <div key={card.post.id.toString()} className="border border-oled-border bg-oled-surface/40 p-3">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="text-sm font-medium truncate">{card.activity}</div>
                      <span className={`text-xs px-1.5 py-0.5 border ${card.spotsLeft === 0 ? 'border-danger/40 text-danger' : 'border-success/40 text-success'}`}>
                        {card.status}
                      </span>
                    </div>
                    <div className="text-xs text-text-secondary mb-2">{card.joinedCount}/{card.slots} joined</div>
                    <div className="flex items-center gap-1.5">
                      {card.participantUsers.map((user: any) => (
                        <div key={user.id.toString()} className="w-6 h-6 rounded-full bg-accent/20 overflow-hidden flex items-center justify-center text-[10px] font-semibold">
                          {user.avatarUrl ? (
                            <img src={user.avatarUrl} alt={`${user.displayName || user.username} avatar`} className="w-full h-full object-cover" />
                          ) : (
                            (user.displayName || user.username).charAt(0).toUpperCase()
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex-1 min-h-0 divide-y divide-oled-border">
            {lfgPosts.length === 0 ? (
              <div className="text-center py-16">
                <div className="w-20 h-20 mx-auto mb-6 border border-oled-border flex items-center justify-center bg-oled-surface">
                  <svg className="w-10 h-10 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                </div>
                <h3 className="text-xl font-bold mb-2">
                  {searchQuery ? 'No matching posts' : 'No LFG posts yet'}
                </h3>
                <p className="text-text-secondary mb-6 max-w-sm mx-auto">
                  {searchQuery ? 'Try adjusting your search or create a new post above.' : 'Looking for teammates? Create the first LFG post above.'}
                </p>
              </div>
            ) : (
              <Virtuoso
                className="h-full"
                data={lfgPosts}
                computeItemKey={(_, post) => post.id.toString()}
                itemContent={(_, post) => (
                  <div className="hover:bg-oled-surface/30 transition-colors">
                    <PostCard post={post} tableData={feedTableData} />
                  </div>
                )}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
