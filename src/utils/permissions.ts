export const PERMISSIONS = {
  ADMINISTRATOR: 1n << 0n,
  MANAGE_CHANNELS: 1n << 1n,
  MANAGE_ROLES: 1n << 2n,
  KICK_MEMBERS: 1n << 3n,
  BAN_MEMBERS: 1n << 4n,
  MANAGE_MESSAGES: 1n << 5n,
  SEND_MESSAGES: 1n << 6n,
  VIEW_CHANNELS: 1n << 7n,
  CONNECT: 1n << 9n,
  SPEAK: 1n << 10n,
} as const;

export const PERMISSION_LABELS: Record<keyof typeof PERMISSIONS, string> = {
  ADMINISTRATOR: 'Administrator',
  MANAGE_CHANNELS: 'Manage Channels',
  MANAGE_ROLES: 'Manage Roles',
  KICK_MEMBERS: 'Kick Members',
  BAN_MEMBERS: 'Ban Members',
  MANAGE_MESSAGES: 'Manage Messages',
  SEND_MESSAGES: 'Send Messages',
  VIEW_CHANNELS: 'View Channels',
  CONNECT: 'Connect',
  SPEAK: 'Speak',
};

const LEGACY_DEFAULT_ROLE_PERMISSIONS =
  PERMISSIONS.ADMINISTRATOR |
  PERMISSIONS.MANAGE_CHANNELS |
  PERMISSIONS.CONNECT |
  PERMISSIONS.SPEAK;

const DEFAULT_EVERYONE_PERMISSIONS =
  PERMISSIONS.VIEW_CHANNELS |
  PERMISSIONS.SEND_MESSAGES |
  PERMISSIONS.CONNECT |
  PERMISSIONS.SPEAK;

export const PERMISSION_ALL = (1n << 63n) - 1n;

type RoleLike = {
  id: bigint;
  serverId: bigint;
  position: number;
  permissions: bigint;
  isDefault: boolean;
};

type MemberRoleLike = {
  serverId: bigint;
  userId: bigint;
  roleId: bigint;
};

type ServerMemberLike = {
  serverId: bigint;
  userId: bigint;
  role: string;
};

type ChannelOverrideLike = {
  channelId: bigint;
  targetType: string;
  targetId: bigint;
  allow: bigint;
  deny: bigint;
};

interface PermissionInput {
  serverId: bigint;
  userId: bigint;
  ownerId: bigint;
  roles: RoleLike[];
  memberRoles: MemberRoleLike[];
  serverMembers: ServerMemberLike[];
}

function isLegacyElevatedRole(role: string): boolean {
  return role === 'owner' || role === 'admin';
}

function normalizedRolePermissions(role: RoleLike): bigint {
  if (role.isDefault && role.permissions === LEGACY_DEFAULT_ROLE_PERMISSIONS) {
    return DEFAULT_EVERYONE_PERMISSIONS;
  }
  return role.permissions;
}

export function getServerPermissions({
  serverId,
  userId,
  ownerId,
  roles,
  memberRoles,
  serverMembers,
}: PermissionInput): bigint {
  if (ownerId === userId) return PERMISSION_ALL;

  const member = serverMembers.find((entry) => entry.serverId === serverId && entry.userId === userId);
  if (!member) return 0n;
  if (isLegacyElevatedRole(member.role)) return PERMISSION_ALL;

  const assignedRoleIds = new Set(
    memberRoles
      .filter((entry) => entry.serverId === serverId && entry.userId === userId)
      .map((entry) => entry.roleId)
  );

  let permissions = 0n;
  for (const role of roles) {
    if (role.serverId !== serverId) continue;

    if (role.isDefault) {
      permissions |= normalizedRolePermissions(role);
      continue;
    }

    if (assignedRoleIds.has(role.id)) {
      permissions |= role.permissions;
    }
  }

  if ((permissions & PERMISSIONS.ADMINISTRATOR) !== 0n) {
    return PERMISSION_ALL;
  }

  return permissions;
}

export function hasServerPermission(
  input: PermissionInput,
  permission: bigint,
): boolean {
  const permissions = getServerPermissions(input);
  return (permissions & PERMISSIONS.ADMINISTRATOR) !== 0n || (permissions & permission) !== 0n;
}

interface ChannelPermissionInput extends PermissionInput {
  channelId: bigint;
  overrides: ChannelOverrideLike[];
}

export function getChannelPermissions({
  serverId,
  channelId,
  userId,
  ownerId,
  roles,
  memberRoles,
  serverMembers,
  overrides,
}: ChannelPermissionInput): bigint {
  const basePermissions = getServerPermissions({
    serverId,
    userId,
    ownerId,
    roles,
    memberRoles,
    serverMembers,
  });

  if ((basePermissions & PERMISSIONS.ADMINISTRATOR) !== 0n || basePermissions === PERMISSION_ALL) {
    return PERMISSION_ALL;
  }

  const everyoneRoleIds = new Set(
    roles
      .filter((role) => role.serverId === serverId && role.isDefault)
      .map((role) => role.id)
  );

  const assignedRoleIds = new Set(
    memberRoles
      .filter((entry) => entry.serverId === serverId && entry.userId === userId)
      .map((entry) => entry.roleId)
  );

  let permissions = basePermissions;
  let everyoneAllow = 0n;
  let everyoneDeny = 0n;
  let rolesAllow = 0n;
  let rolesDeny = 0n;
  let memberAllow = 0n;
  let memberDeny = 0n;

  for (const override of overrides) {
    if (override.channelId !== channelId) continue;

    if (override.targetType === 'role') {
      if (everyoneRoleIds.has(override.targetId)) {
        everyoneAllow |= override.allow;
        everyoneDeny |= override.deny;
      } else if (assignedRoleIds.has(override.targetId)) {
        rolesAllow |= override.allow;
        rolesDeny |= override.deny;
      }
      continue;
    }

    if (override.targetType === 'member' && override.targetId === userId) {
      memberAllow |= override.allow;
      memberDeny |= override.deny;
    }
  }

  permissions = (permissions & ~everyoneDeny) | everyoneAllow;
  permissions = (permissions & ~rolesDeny) | rolesAllow;
  permissions = (permissions & ~memberDeny) | memberAllow;

  return permissions;
}

export function hasChannelPermission(
  input: ChannelPermissionInput,
  permission: bigint,
): boolean {
  const permissions = getChannelPermissions(input);
  return (permissions & PERMISSIONS.ADMINISTRATOR) !== 0n || permissions === PERMISSION_ALL || (permissions & permission) !== 0n;
}

export function getHighestRolePosition(
  serverId: bigint,
  userId: bigint,
  ownerId: bigint,
  roles: RoleLike[],
  memberRoles: MemberRoleLike[],
  serverMembers: ServerMemberLike[],
): number {
  if (userId === ownerId) return Number.MAX_SAFE_INTEGER;

  const member = serverMembers.find((entry) => entry.serverId === serverId && entry.userId === userId);
  if (!member) return -1;
  if (member.role === 'admin') return Number.MAX_SAFE_INTEGER - 1;

  const roleIds = new Set(
    memberRoles
      .filter((entry) => entry.serverId === serverId && entry.userId === userId)
      .map((entry) => entry.roleId)
  );

  let highest = -1;
  for (const role of roles) {
    if (role.serverId !== serverId || role.isDefault) continue;
    if (!roleIds.has(role.id)) continue;
    highest = Math.max(highest, Number(role.position));
  }

  return highest;
}

export function canModerateTarget(
  serverId: bigint,
  actorUserId: bigint,
  targetUserId: bigint,
  ownerId: bigint,
  roles: RoleLike[],
  memberRoles: MemberRoleLike[],
  serverMembers: ServerMemberLike[],
): boolean {
  if (targetUserId === ownerId) return false;
  if (targetUserId === actorUserId) return false;

  const actorHighest = getHighestRolePosition(serverId, actorUserId, ownerId, roles, memberRoles, serverMembers);
  const targetHighest = getHighestRolePosition(serverId, targetUserId, ownerId, roles, memberRoles, serverMembers);

  return actorHighest > targetHighest;
}
