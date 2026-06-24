// Vercel Edge Function for Discord OAuth Token Exchange
// This runs server-side so we can safely use the client secret

export const config = {
    runtime: 'edge',
};

interface DiscordTokenResponse {
    access_token: string;
    token_type: string;
    expires_in: number;
    refresh_token: string;
    scope: string;
}

interface DiscordUser {
    id: string;
    username: string;
    discriminator: string;
    global_name?: string;
    avatar?: string;
}

interface SuccessResponse {
    success: true;
    user: DiscordUser;
    access_token: string;
}

interface ErrorResponse {
    success: false;
    error: string;
}

export default async function handler(request: Request): Promise<Response> {
    // Handle CORS preflight
    if (request.method === 'OPTIONS') {
        return new Response(null, {
            status: 200,
            headers: {
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Methods': 'POST, OPTIONS',
                'Access-Control-Allow-Headers': 'Content-Type',
            },
        });
    }

    if (request.method !== 'POST') {
        return Response.json(
            { success: false, error: 'Method not allowed' } as ErrorResponse,
            { status: 405, headers: { 'Access-Control-Allow-Origin': '*' } }
        );
    }

    try {
        const body = await request.json();
        const { code, redirect_uri } = body as { code?: string; redirect_uri?: string };

        if (!code) {
            return Response.json(
                { success: false, error: 'Missing authorization code' } as ErrorResponse,
                { status: 400, headers: { 'Access-Control-Allow-Origin': '*' } }
            );
        }

        const clientId = process.env.DISCORD_CLIENT_ID;
        const clientSecret = process.env.DISCORD_CLIENT_SECRET;

        if (!clientId || !clientSecret) {
            console.error('Missing Discord credentials in environment');
            return Response.json(
                { success: false, error: 'Server configuration error' } as ErrorResponse,
                { status: 500, headers: { 'Access-Control-Allow-Origin': '*' } }
            );
        }

        // Exchange authorization code for access token
        const tokenResponse = await fetch('https://discord.com/api/oauth2/token', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams({
                client_id: clientId,
                client_secret: clientSecret,
                grant_type: 'authorization_code',
                code,
                redirect_uri: redirect_uri || '',
            }),
        });

        if (!tokenResponse.ok) {
            const errorData = await tokenResponse.json().catch(() => ({}));
            console.error('Discord token exchange failed:', errorData);
            return Response.json(
                {
                    success: false,
                    error: (errorData as { error_description?: string }).error_description || 'Failed to exchange code for token'
                } as ErrorResponse,
                { status: 400, headers: { 'Access-Control-Allow-Origin': '*' } }
            );
        }

        const tokenData: DiscordTokenResponse = await tokenResponse.json();

        // Fetch user info from Discord
        const userResponse = await fetch('https://discord.com/api/users/@me', {
            headers: {
                Authorization: `Bearer ${tokenData.access_token}`,
            },
        });

        if (!userResponse.ok) {
            console.error('Discord user fetch failed');
            return Response.json(
                { success: false, error: 'Failed to fetch Discord user info' } as ErrorResponse,
                { status: 400, headers: { 'Access-Control-Allow-Origin': '*' } }
            );
        }

        const discordUser: DiscordUser = await userResponse.json();

        // Return success with user data
        return Response.json(
            {
                success: true,
                user: discordUser,
                access_token: tokenData.access_token,
            } as SuccessResponse,
            {
                status: 200,
                headers: { 'Access-Control-Allow-Origin': '*' }
            }
        );
    } catch (error) {
        console.error('Discord OAuth error:', error);
        return Response.json(
            { success: false, error: 'Internal server error' } as ErrorResponse,
            { status: 500, headers: { 'Access-Control-Allow-Origin': '*' } }
        );
    }
}
