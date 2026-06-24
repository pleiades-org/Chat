import { useEffect, useMemo, useRef, useState } from 'react';
import { useTable } from 'spacetimedb/react';
import { tables } from '../module_bindings';
import { useUI } from '../contexts/UIContext';

type SearchScope = 'global' | 'server';

interface GlobalSearchProps {
  selectedServerId: bigint | null;
  onOpenConversation: (conversationId: bigint) => void;
  onOpenChannel: (serverId: bigint, channelId: bigint) => void;
  onOpenGlobalFeed: () => void;
  onOpenLfg: (serverId?: bigint) => void;
}

function matchQuery(value: string, query: string): boolean {
  return value.toLowerCase().includes(query);
}

function clip(value: string, max = 90): string {
  const text = value.replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}...`;
}

export default function GlobalSearch({
  selectedServerId,
  onOpenConversation,
  onOpenChannel,
  onOpenGlobalFeed,
  onOpenLfg,
}: GlobalSearchProps) {
  const [users] = useTable(tables.user);
  const [servers] = useTable(tables.server);
  const [serverMembers] = useTable(tables.serverMember);
  const [channels] = useTable(tables.channel);
  const [channelMessages] = useTable(tables.channelMessage);
  const [directMessages] = useTable(tables.directMessage);
  const [directConversations] = useTable(tables.directConversation);
  const [posts] = useTable(tables.post);

  const { openProfile } = useUI();

  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [scope, setScope] = useState<SearchScope>(selectedServerId ? 'server' : 'global');
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!selectedServerId && scope === 'server') {
      setScope('global');
    }
  }, [scope, selectedServerId]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setIsOpen(true);
        inputRef.current?.focus();
      }

      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    const handlePointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, []);

  const normalizedQuery = query.trim().toLowerCase();

  const channelById = useMemo(() => new Map([...channels].map((channel) => [channel.id, channel])), [channels]);
  const userById = useMemo(() => new Map([...users].map((user) => [user.id, user])), [users]);
  const serverById = useMemo(() => new Map([...servers].map((server) => [server.id, server])), [servers]);
  const conversationById = useMemo(
    () => new Map([...directConversations].map((conversation) => [conversation.id, conversation])),
    [directConversations]
  );

  const visibleServerUserIds = useMemo(() => {
    if (!selectedServerId) return new Set<bigint>();
    return new Set(
      [...serverMembers]
        .filter((member) => member.serverId === selectedServerId)
        .map((member) => member.userId)
    );
  }, [selectedServerId, serverMembers]);

  const messageResults = useMemo(() => {
    if (!normalizedQuery) return [] as Array<{
      id: string;
      label: string;
      content: string;
      subtitle: string;
      action: () => void;
    }>;

    const out: Array<{ id: string; label: string; content: string; subtitle: string; action: () => void }> = [];

    for (const message of [...channelMessages]) {
      if (!matchQuery(message.content, normalizedQuery)) continue;
      const channel = channelById.get(message.channelId);
      if (!channel) continue;
      if (scope === 'server' && selectedServerId && channel.serverId !== selectedServerId) continue;

      const server = serverById.get(channel.serverId);
      const author = userById.get(message.authorId);
      const authorLabel = author ? (author.displayName || author.username) : 'Unknown user';

      out.push({
        id: `channel:${message.id.toString()}`,
        label: `#${channel.name}`,
        content: clip(message.content),
        subtitle: `${authorLabel}${server ? ` in ${server.name}` : ''}`,
        action: () => onOpenChannel(channel.serverId, channel.id),
      });
    }

    for (const message of [...directMessages]) {
      if (!matchQuery(message.content, normalizedQuery)) continue;
      const conversation = conversationById.get(message.conversationId);
      if (!conversation) continue;
      if (scope === 'server') continue;

      const author = userById.get(message.senderId);
      const authorLabel = author ? (author.displayName || author.username) : 'Unknown user';

      out.push({
        id: `dm:${message.id.toString()}`,
        label: 'Direct Message',
        content: clip(message.content),
        subtitle: authorLabel,
        action: () => onOpenConversation(message.conversationId),
      });
    }

    return out.slice(0, 10);
  }, [
    channelById,
    channelMessages,
    conversationById,
    directMessages,
    normalizedQuery,
    onOpenChannel,
    onOpenConversation,
    scope,
    selectedServerId,
    serverById,
    userById,
  ]);

  const postResults = useMemo(() => {
    if (!normalizedQuery) return [] as Array<{
      id: string;
      label: string;
      content: string;
      subtitle: string;
      action: () => void;
    }>;

    return [...posts]
      .filter((post) => post.postType !== 'lfg_join')
      .filter((post) => {
        if (scope === 'server' && selectedServerId) {
          return post.targetServerId === selectedServerId;
        }
        return true;
      })
      .filter((post) => {
        return matchQuery(post.content, normalizedQuery) || matchQuery(post.title || '', normalizedQuery);
      })
      .sort((a, b) => Number(b.createdAt.microsSinceUnixEpoch - a.createdAt.microsSinceUnixEpoch))
      .slice(0, 8)
      .map((post) => ({
        id: post.id.toString(),
        label: post.title || post.postType.toUpperCase(),
        content: clip(post.content),
        subtitle: post.targetServerId ? 'Server post' : 'Global post',
        action: () => {
          if (post.postType === 'lfg') {
            onOpenLfg(post.targetServerId || undefined);
            return;
          }
          onOpenGlobalFeed();
        },
      }));
  }, [normalizedQuery, onOpenGlobalFeed, onOpenLfg, posts, scope, selectedServerId]);

  const userResults = useMemo(() => {
    if (!normalizedQuery) return [] as Array<{
      id: string;
      label: string;
      subtitle: string;
      action: () => void;
    }>;

    return [...users]
      .filter((user) => {
        if (scope === 'server' && selectedServerId) {
          return visibleServerUserIds.has(user.id);
        }
        return true;
      })
      .filter((user) => {
        return matchQuery(user.username, normalizedQuery) || matchQuery(user.displayName || '', normalizedQuery);
      })
      .slice(0, 8)
      .map((user) => ({
        id: user.id.toString(),
        label: user.displayName || user.username,
        subtitle: `@${user.username}`,
        action: () => openProfile(user.id),
      }));
  }, [normalizedQuery, openProfile, scope, selectedServerId, users, visibleServerUserIds]);

  const hasAnyResults = messageResults.length > 0 || postResults.length > 0 || userResults.length > 0;

  const handleResultClick = (action: () => void) => {
    action();
    setIsOpen(false);
    setQuery('');
  };

  return (
    <div ref={rootRef} className="relative w-[340px] max-w-[42vw] min-w-[220px]">
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setIsOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setIsOpen(true);
          }}
          placeholder="Search messages, posts, users..."
          className="w-full h-8 bg-oled-surface border border-oled-border rounded-none pl-8 pr-3 text-sm focus:outline-none focus:border-accent transition-colors"
        />
        <svg className="w-3.5 h-3.5 text-text-secondary absolute left-2.5 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
      </div>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-[560px] max-w-[90vw] bg-oled-surface border border-oled-border shadow-xl z-50">
          <div className="px-3 py-2 border-b border-oled-border flex items-center justify-between gap-3">
            <div className="text-xs text-text-secondary">Ctrl/Cmd + K</div>
            <div className="flex items-center gap-1 border border-oled-border rounded-none p-0.5">
              <button
                onClick={() => setScope('global')}
                className={`px-2 py-1 text-xs rounded-none transition-colors ${scope === 'global' ? 'bg-accent text-white' : 'text-text-secondary hover:text-text-primary'}`}
              >
                Global
              </button>
              <button
                onClick={() => selectedServerId && setScope('server')}
                disabled={!selectedServerId}
                className={`px-2 py-1 text-xs rounded-none transition-colors ${scope === 'server' ? 'bg-accent text-white' : 'text-text-secondary hover:text-text-primary'} disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                This Server
              </button>
            </div>
          </div>

          <div className="max-h-[60vh] overflow-y-auto divide-y divide-oled-border">
            {!normalizedQuery ? (
              <div className="p-6 text-sm text-text-secondary text-center">Type to search messages, posts, and users.</div>
            ) : !hasAnyResults ? (
              <div className="p-6 text-sm text-text-secondary text-center">No results for "{query}".</div>
            ) : (
              <>
                {messageResults.length > 0 && (
                  <section>
                    <div className="px-3 py-2 text-[11px] uppercase tracking-wide text-text-secondary">Messages</div>
                    {messageResults.map((result) => (
                      <button
                        key={result.id}
                        onClick={() => handleResultClick(result.action)}
                        className="w-full text-left px-3 py-2 hover:bg-oled-bg/40 transition-colors"
                      >
                        <div className="text-sm font-medium">{result.label}</div>
                        <div className="text-xs text-text-secondary mt-0.5">{result.content}</div>
                        <div className="text-[11px] text-text-secondary/80 mt-1">{result.subtitle}</div>
                      </button>
                    ))}
                  </section>
                )}

                {postResults.length > 0 && (
                  <section>
                    <div className="px-3 py-2 text-[11px] uppercase tracking-wide text-text-secondary">Posts</div>
                    {postResults.map((result) => (
                      <button
                        key={result.id}
                        onClick={() => handleResultClick(result.action)}
                        className="w-full text-left px-3 py-2 hover:bg-oled-bg/40 transition-colors"
                      >
                        <div className="text-sm font-medium">{result.label}</div>
                        <div className="text-xs text-text-secondary mt-0.5">{result.content}</div>
                        <div className="text-[11px] text-text-secondary/80 mt-1">{result.subtitle}</div>
                      </button>
                    ))}
                  </section>
                )}

                {userResults.length > 0 && (
                  <section>
                    <div className="px-3 py-2 text-[11px] uppercase tracking-wide text-text-secondary">Users</div>
                    {userResults.map((result) => (
                      <button
                        key={result.id}
                        onClick={() => handleResultClick(result.action)}
                        className="w-full text-left px-3 py-2 hover:bg-oled-bg/40 transition-colors"
                      >
                        <div className="text-sm font-medium">{result.label}</div>
                        <div className="text-xs text-text-secondary mt-0.5">{result.subtitle}</div>
                      </button>
                    ))}
                  </section>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
