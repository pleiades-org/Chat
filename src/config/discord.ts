// Discord OAuth2 Configuration
// You need to create a Discord application at https://discord.com/developers/applications

export const DISCORD_CONFIG = {
    clientId: import.meta.env.VITE_DISCORD_CLIENT_ID || '',
    // Redirect URI should match what's configured in Discord Developer Portal
    redirectUri: `${window.location.origin}/auth/discord/callback`,
    // Scopes we need:
    // - identify: Get user's Discord ID, username, avatar
    // - guilds: (optional) See what servers they're in
    scopes: ['identify'],
};

export const isDiscordOAuthConfigured = (): boolean => {
    return DISCORD_CONFIG.clientId !== '' && DISCORD_CONFIG.clientId !== undefined;
};

// Build the Discord OAuth2 authorization URL
export const getDiscordAuthUrl = (state?: string): string => {
    const params = new URLSearchParams({
        client_id: DISCORD_CONFIG.clientId,
        redirect_uri: DISCORD_CONFIG.redirectUri,
        response_type: 'code',
        scope: DISCORD_CONFIG.scopes.join(' '),
    });

    if (state) {
        params.set('state', state);
    }

    return `https://discord.com/api/oauth2/authorize?${params.toString()}`;
};

// Discord user data structure
export interface DiscordUser {
    id: string;
    username: string;
    discriminator: string;
    global_name?: string;
    avatar?: string;
}

// Get Discord avatar URL
export const getDiscordAvatarUrl = (userId: string, avatarHash?: string, size = 128): string => {
    if (!avatarHash) {
        // Default Discord avatar
        const defaultAvatarIndex = parseInt(userId) % 5;
        return `https://cdn.discordapp.com/embed/avatars/${defaultAvatarIndex}.png`;
    }
    const extension = avatarHash.startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/avatars/${userId}/${avatarHash}.${extension}?size=${size}`;
};
