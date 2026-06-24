import { useMemo } from 'react';

export function useUsersMap<T extends { id: bigint }>(users: Iterable<T>) {
  return useMemo(() => new Map<bigint, T>([...users].map((user) => [user.id, user])), [users]);
}

export function useUsersByIdentityMap<T extends { identity: { toHexString: () => string } }>(users: Iterable<T>) {
  return useMemo(
    () => new Map<string, T>([...users].map((user) => [user.identity.toHexString(), user])),
    [users]
  );
}

export function useUsersByUsernameMap<T extends { username: string }>(users: Iterable<T>) {
  return useMemo(
    () => new Map<string, T>([...users].map((user) => [user.username.toLowerCase(), user])),
    [users]
  );
}
