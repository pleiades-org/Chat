import { useMemo, useState } from 'react';
import { useTable } from 'spacetimedb/react';
import { tables } from '../../module_bindings';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useReducers } from '../../hooks/useDb';

interface DiscoveryViewProps {
  onOpenServer: (serverId: bigint) => void;
}

export default function DiscoveryView({ onOpenServer }: DiscoveryViewProps) {
  const [servers] = useTable(tables.server);
  const [serverMembers] = useTable(tables.serverMember);
  const [users] = useTable(tables.user);
  const [searchQuery, setSearchQuery] = useState('');
  const reducers = useReducers();
  const myUser = useCurrentUser(users);

  const myServerIds = useMemo(() => {
    if (!myUser) return new Set<bigint>();
    return new Set([...serverMembers].filter(m => m.userId === myUser.id).map(m => m.serverId));
  }, [myUser, serverMembers]);

  const memberCountByServerId = useMemo(() => {
    const counts = new Map<bigint, number>();
    for (const member of [...serverMembers]) {
      counts.set(member.serverId, (counts.get(member.serverId) || 0) + 1);
    }
    return counts;
  }, [serverMembers]);

  const publicServers = useMemo(() => {
    const loweredSearch = searchQuery.trim().toLowerCase();
    return [...servers]
      .filter(server => server.isPublic)
      .filter(server => {
        if (!loweredSearch) return true;
        const name = server.name.toLowerCase();
        const description = (server.description || '').toLowerCase();
        return name.includes(loweredSearch) || description.includes(loweredSearch);
      })
      .sort((a, b) => {
        const aMembers = memberCountByServerId.get(a.id) || 0;
        const bMembers = memberCountByServerId.get(b.id) || 0;
        if (aMembers !== bMembers) return bMembers - aMembers;
        return a.name.localeCompare(b.name);
      });
  }, [memberCountByServerId, searchQuery, servers]);

  const handleJoin = (serverId: bigint) => {
    if (!reducers) return;
    reducers.joinServer({ serverId });
    onOpenServer(serverId);
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <section className="relative px-6 md:px-8 py-12 md:py-16 overflow-hidden">
        <div
          className="absolute inset-0 opacity-55"
          style={{ background: 'linear-gradient(180deg, var(--accent) 0%, transparent 100%)' }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-black/25 to-oled-bg" />
        <div className="relative">
          <h2 className="text-2xl md:text-4xl font-bold leading-tight text-white">
            Find your community
          </h2>
          <p className="text-sm md:text-base text-white/70 mt-2 max-w-xl">
            Explore public servers, find active communities, and join with one click.
          </p>
        </div>
      </section>

      <div className="w-full p-6 md:p-8 space-y-5">
        <section className="border border-oled-border bg-oled-surface/40 p-4 md:p-5">
          <div className="flex flex-col md:flex-row md:items-center gap-3 md:gap-4 justify-between">
            <div className="flex items-center gap-2 text-sm text-text-secondary">
              <span className="text-text-primary font-medium">Featured Servers</span>
              <span className="text-text-muted">|</span>
              <span>{publicServers.length} result{publicServers.length === 1 ? '' : 's'}</span>
            </div>
            <div className="relative w-full md:w-80">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by server name or description..."
                className="w-full h-10 bg-oled-bg border border-oled-border pl-10 pr-3 text-sm focus:outline-none focus:border-accent transition-colors"
              />
              <svg className="w-4 h-4 text-text-secondary absolute left-3 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M11 18a7 7 0 100-14 7 7 0 000 14z" />
              </svg>
            </div>
          </div>
        </section>

        {publicServers.length === 0 ? (
          <div className="border border-oled-border bg-oled-surface/40 p-8 text-sm text-text-secondary">
            No public servers match your search right now.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {publicServers.map(server => {
              const isMember = myServerIds.has(server.id);
              const memberCount = memberCountByServerId.get(server.id) || 0;

              return (
                <div
                  key={server.id.toString()}
                  className="border border-oled-border bg-oled-surface/40 hover:bg-oled-surface/70 transition-colors"
                >
                  <div className="h-28 border-b border-oled-border bg-gradient-to-r from-accent/25 via-accent/10 to-transparent px-4 py-3 flex items-end">
                    <div className="w-11 h-11 bg-oled-bg border border-oled-border text-accent flex items-center justify-center font-semibold text-base">
                      {server.iconUrl ? (
                        <img src={server.iconUrl} alt={`${server.name} icon`} className="w-full h-full object-cover bg-oled-bg" />
                      ) : (
                        server.name.charAt(0).toUpperCase()
                      )}
                    </div>
                  </div>

                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-semibold text-text-primary truncate">{server.name}</h3>
                      {isMember && (
                        <span className="text-[10px] uppercase tracking-wide px-2 py-1 bg-success/15 text-success border border-success/30">
                          Joined
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-text-secondary mt-1">
                      {memberCount} member{memberCount === 1 ? '' : 's'}
                    </p>

                    <p className="text-sm text-text-secondary mt-3 min-h-[2.5rem]">
                      {server.description || 'No description yet.'}
                    </p>

                    <div className="mt-4">
                      {isMember ? (
                        <button
                          onClick={() => onOpenServer(server.id)}
                          className="px-3 py-2 rounded-lg bg-oled-bg border border-oled-border text-text-primary text-sm hover:bg-oled-surface transition-colors"
                        >
                          Open Server
                        </button>
                      ) : (
                        <button
                          onClick={() => handleJoin(server.id)}
                          className="px-3 py-2 rounded-lg bg-accent text-white text-sm hover:bg-accent-hover transition-colors"
                        >
                          Join Server
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
