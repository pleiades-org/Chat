import { useEffect, useMemo, useState } from 'react';
import { useTable } from 'spacetimedb/react';
import { tables } from '../../module_bindings';
import PostCard from '../PostCard';
import FeedPostCreator from '../FeedPostCreator';
import { useUI } from '../../contexts/UIContext';
import { Virtuoso } from 'react-virtuoso';
import { useUsersMap } from '../../hooks/useLookupMaps';
import { useCurrentUser } from '../../hooks/useCurrentUser';

export default function GlobalFeed() {
  const [posts] = useTable(tables.post);
  const [users] = useTable(tables.user);
  const [friendships] = useTable(tables.friendship);
  const [postLikes] = useTable(tables.postLike);
  const [postReposts] = useTable(tables.postRepost);
  const [activeTab, setActiveTab] = useState<'foryou' | 'friends'>('foryou');
  const [searchQuery, setSearchQuery] = useState('');
  const { setHeaderActions } = useUI();
  const usersById = useUsersMap(users);
  const myUser = useCurrentUser(users);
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

  // Get friend IDs
  const friendIds = new Set<bigint>();
  if (myUser) {
    [...friendships].forEach(f => {
      if (f.status === 'accepted') {
        if (f.requesterId === myUser.id) friendIds.add(f.requesteeId);
        if (f.requesteeId === myUser.id) friendIds.add(f.requesterId);
      }
    });
  }

  // Filter posts based on tab
  const filteredPosts = [...posts]
    .filter(p => {
      // Must be public and type 'post' (not event/lfg), and NOT a reply
      if (p.visibility !== 'public' || (p.postType !== 'post' && p.postType !== 'news')) return false;
      // Filter out replies - they should only appear in the reply thread
      if (p.parentPostId) return false;

      if (activeTab === 'friends') {
        // Show posts from friends AND from the user themselves
        if (!(friendIds.has(p.authorId) || (myUser && p.authorId === myUser.id))) return false;
      }

      if (!lowerSearch) return true;
      const author = usersById.get(p.authorId);
      const content = p.content.toLowerCase();
      const title = (p.title || '').toLowerCase();
      const authorName = (author?.displayName || author?.username || '').toLowerCase();
      return content.includes(lowerSearch) || title.includes(lowerSearch) || authorName.includes(lowerSearch);
    })
    .sort((a, b) => {
      const aTime = Number(a.createdAt.microsSinceUnixEpoch);
      const bTime = Number(b.createdAt.microsSinceUnixEpoch);
      return bTime - aTime;
    });

  useEffect(() => {
    setHeaderActions(
      <div className="flex items-center gap-2">
        <div className="flex items-center bg-oled-surface border border-oled-border rounded-none p-0.5">
          <button
            onClick={() => setActiveTab('foryou')}
            className={`px-2 py-1 text-xs rounded-none transition-colors ${activeTab === 'foryou'
              ? 'bg-accent text-white'
              : 'text-text-secondary hover:text-text-primary'
              }`}
          >
            For You
          </button>
          <button
            onClick={() => setActiveTab('friends')}
            className={`px-2 py-1 text-xs rounded-none transition-colors ${activeTab === 'friends'
              ? 'bg-accent text-white'
              : 'text-text-secondary hover:text-text-primary'
              }`}
          >
            Friends
          </button>
        </div>

        <div className="relative w-52">
          <input
            type="text"
            placeholder="Search feed..."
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
  }, [activeTab, searchQuery, setHeaderActions]);

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Feed */}
      <div className="flex-1 overflow-hidden">
        <div className="max-w-2xl mx-auto h-full flex flex-col">
          {/* Compose Box - Inline */}
          <FeedPostCreator />

          {/* Posts */}
          <div className="flex-1 min-h-0">
            {filteredPosts.length === 0 ? (
              <div className="text-center py-16">
                <div className="text-4xl mb-4"></div>
                <h3 className="text-xl font-bold mb-2">
                  {activeTab === 'friends'
                    ? 'No posts from friends yet'
                    : 'Welcome to Pleiades'}
                </h3>
                <p className="text-text-secondary mb-6">
                  {activeTab === 'friends'
                    ? 'Add some friends to see their posts here!'
                    : 'This is the global feed. Be the first to share something!'}
                </p>
              </div>
            ) : (
              <Virtuoso
                className="h-full"
                data={filteredPosts}
                computeItemKey={(_, post) => post.id.toString()}
                itemContent={(_, post) => (
                  <div className="hover:bg-oled-surface/30 transition-colors border-b border-oled-border">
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
