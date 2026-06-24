import { useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useUsersByIdentityMap, useUsersMap } from './useLookupMaps';

export function useCurrentUser<T extends { id: bigint; identity: { toHexString: () => string } }>(
  users: Iterable<T>
): T | null {
  const { currentUser, identity } = useAuth();
  const usersById = useUsersMap(users);
  const usersByIdentity = useUsersByIdentityMap(users);

  return useMemo(() => {
    if (currentUser) {
      const byId = usersById.get(currentUser.id);
      if (byId) return byId;
    }

    if (!identity) return null;
    return usersByIdentity.get(identity.toHexString()) ?? null;
  }, [currentUser, identity, usersById, usersByIdentity]);
}
