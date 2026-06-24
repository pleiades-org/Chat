import { useMemo, useState } from 'react';
import { useTable } from 'spacetimedb/react';
import { tables } from '../../module_bindings';
import PostCard from '../PostCard';
import PostComposer from '../PostComposer';
import { Virtuoso } from 'react-virtuoso';
import { useCurrentUser } from '../../hooks/useCurrentUser';

interface ServerFeedProps {
  serverId: bigint;
  channelType: 'posts' | 'lfg' | 'news' | 'events';
}

export default function ServerFeed({ serverId, channelType }: ServerFeedProps) {
  const [posts] = useTable(tables.post);
  const [servers] = useTable(tables.server);
  const [serverMembers] = useTable(tables.serverMember);
  const [users] = useTable(tables.user);
  const [postLikes] = useTable(tables.postLike);
  const [postReposts] = useTable(tables.postRepost);
  const [showComposer, setShowComposer] = useState(false);

  // Map channel type to post type
  const postTypeMap: Record<string, 'post' | 'lfg' | 'news' | 'event'> = {
    posts: 'post',
    lfg: 'lfg',
    news: 'news',
    events: 'event',
  };
  const postType = postTypeMap[channelType];

  const server = [...servers].find(s => s.id === serverId);
  if (!server) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-text-secondary">Server not found</p>
      </div>
    );
  }

  // Check if user is a member
  const myUser = useCurrentUser(users);
  const isMember = myUser ? [...serverMembers].some(m => m.serverId === serverId && m.userId === myUser.id) : false;
  const isOwner = myUser ? server.ownerId === myUser.id : false;
  const feedTableData = useMemo(
    () => ({
      users: [...users],
      posts: [...posts],
      postLikes: [...postLikes],
      postReposts: [...postReposts],
    }),
    [postLikes, postReposts, posts, users]
  );

  // Filter: only server posts for this server by channel type
  const serverPosts = [...posts]
    .filter(p => p.visibility === 'server' && p.targetServerId === serverId)
    .filter(p => p.postType === postType)
    .sort((a, b) => {
      const aTime = Number(a.createdAt.microsSinceUnixEpoch);
      const bTime = Number(b.createdAt.microsSinceUnixEpoch);
      return bTime - aTime; // Newest first
    });

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Content Area */}
      <div className="flex-1 overflow-hidden p-4">
        <div className="max-w-4xl mx-auto h-full flex flex-col">
          {server.description && (
            <div className="mb-4 p-3 bg-oled-surface rounded border border-oled-border">
              <p className="text-text-secondary text-sm">{server.description}</p>
            </div>
          )}

          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-xl font-semibold mb-1">
                {channelType === 'posts' && '💬 Posts'}
                {channelType === 'lfg' && '🎮 Looking For Group'}
                {channelType === 'news' && '📰 News'}
                {channelType === 'events' && '📅 Events'}
              </h2>
              {!isMember && !isOwner && (
                <p className="text-warning text-sm">⚠️ You must join this server to view posts</p>
              )}
              {(isMember || isOwner) && (
                <p className="text-text-secondary text-sm">
                  {serverPosts.length} {serverPosts.length === 1 ? 'post' : 'posts'}
                </p>
              )}
            </div>
            {(isMember || isOwner) && (
              <button
                onClick={() => setShowComposer(true)}
                className="px-4 py-2 bg-accent text-white rounded hover:bg-accent-hover transition-colors"
              >
                + New Post
              </button>
            )}
          </div>

          {!isMember && !isOwner ? (
            <div className="text-center text-text-secondary py-12">
              <p className="text-lg mb-2">Join this server to view posts</p>
              <p className="text-sm">Click "Join Server" in the channel sidebar</p>
            </div>
          ) : serverPosts.length === 0 ? (
            <div className="text-center text-text-secondary py-12">
              <p className="text-lg mb-2">No posts in this channel yet</p>
              <p className="text-sm">Start the conversation!</p>
            </div>
          ) : (
            <div className="flex-1 min-h-0">
              <Virtuoso
                className="h-full"
                data={serverPosts}
                computeItemKey={(_, post) => post.id.toString()}
                itemContent={(_, post) => (
                  <div className="pb-4">
                    <PostCard post={post} tableData={feedTableData} />
                  </div>
                )}
              />
            </div>
          )}
        </div>
      </div>

      {showComposer && (
        <PostComposer
          onClose={() => setShowComposer(false)}
          defaultVisibility="server"
          targetServerId={serverId}
          postType={postType}
        />
      )}
    </div>
  );
}
