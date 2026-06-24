import { useEffect, useState } from 'react';
import { DISCORD_CONFIG, type DiscordUser } from '../config/discord';

interface DiscordCallbackHandlerProps {
    onSuccess: (user: DiscordUser, accessToken: string) => void;
    onError: (error: string) => void;
    onClose: () => void;
}

/**
 * This component handles the Discord OAuth callback.
 * It should be rendered when the URL matches /auth/discord/callback
 * 
 * Flow:
 * 1. User clicks "Connect Discord" -> redirected to Discord
 * 2. User authorizes -> Discord redirects back with ?code=xxx
 * 3. This component exchanges the code for an access token
 * 4. Uses the access token to fetch user info
 * 5. Calls onSuccess with the Discord user data
 * 
 * NOTE: For security, the token exchange should ideally happen on a backend.
 * Since SpacetimeDB doesn't support HTTP endpoints, we have two options:
 * A) Use a serverless function (Cloudflare Workers, Vercel Edge, etc.)
 * B) Use the implicit grant flow (less secure but works client-side)
 * 
 * This implementation uses approach B for simplicity.
 */
export default function DiscordCallbackHandler({
    onSuccess,
    onError,
    onClose
}: DiscordCallbackHandlerProps) {
    const [status, setStatus] = useState<'processing' | 'success' | 'error'>('processing');
    const [errorMessage, setErrorMessage] = useState('');

    useEffect(() => {
        const handleCallback = async () => {
            const params = new URLSearchParams(window.location.search);
            const code = params.get('code');
            const error = params.get('error');
            const errorDescription = params.get('error_description');

            // Clean up URL
            window.history.replaceState({}, document.title, window.location.pathname);

            if (error) {
                setStatus('error');
                setErrorMessage(errorDescription || error);
                onError(errorDescription || error);
                return;
            }

            if (!code) {
                setStatus('error');
                setErrorMessage('No authorization code received');
                onError('No authorization code received');
                return;
            }

            try {
                // Exchange code for access token
                // NOTE: This requires CORS to be enabled on Discord's token endpoint,
                // which it isn't. You'll need a backend proxy for this.
                // For now, we'll show what the flow would look like.

                const tokenResponse = await fetch('https://discord.com/api/oauth2/token', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/x-www-form-urlencoded',
                    },
                    body: new URLSearchParams({
                        client_id: DISCORD_CONFIG.clientId,
                        client_secret: import.meta.env.VITE_DISCORD_CLIENT_SECRET || '',
                        grant_type: 'authorization_code',
                        code,
                        redirect_uri: DISCORD_CONFIG.redirectUri,
                    }),
                });

                if (!tokenResponse.ok) {
                    throw new Error('Failed to exchange code for token');
                }

                const tokenData = await tokenResponse.json();
                const accessToken = tokenData.access_token;

                // Fetch user info
                const userResponse = await fetch('https://discord.com/api/users/@me', {
                    headers: {
                        Authorization: `Bearer ${accessToken}`,
                    },
                });

                if (!userResponse.ok) {
                    throw new Error('Failed to fetch Discord user info');
                }

                const user: DiscordUser = await userResponse.json();

                setStatus('success');
                onSuccess(user, accessToken);
            } catch (err) {
                setStatus('error');
                const message = err instanceof Error ? err.message : 'Unknown error';
                setErrorMessage(message);
                onError(message);
            }
        };

        handleCallback();
    }, [onSuccess, onError]);

    return (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center">
            <div className="bg-oled-surface border border-oled-border rounded-lg p-6 max-w-sm w-full mx-4 text-center">
                {status === 'processing' && (
                    <>
                        <div className="w-12 h-12 border-4 border-accent border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                        <h3 className="font-semibold mb-2">Connecting Discord...</h3>
                        <p className="text-sm text-text-secondary">Please wait while we verify your account.</p>
                    </>
                )}

                {status === 'success' && (
                    <>
                        <div className="w-12 h-12 bg-success/20 rounded-full flex items-center justify-center mx-auto mb-4">
                            <svg className="w-6 h-6 text-success" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                            </svg>
                        </div>
                        <h3 className="font-semibold mb-2">Discord Connected!</h3>
                        <p className="text-sm text-text-secondary">Your Discord account has been linked.</p>
                        <button
                            onClick={onClose}
                            className="mt-4 px-4 py-2 bg-accent hover:bg-accent-hover text-white rounded transition-colors"
                        >
                            Close
                        </button>
                    </>
                )}

                {status === 'error' && (
                    <>
                        <div className="w-12 h-12 bg-danger/20 rounded-full flex items-center justify-center mx-auto mb-4">
                            <svg className="w-6 h-6 text-danger" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </div>
                        <h3 className="font-semibold mb-2">Connection Failed</h3>
                        <p className="text-sm text-text-secondary">{errorMessage}</p>
                        <button
                            onClick={onClose}
                            className="mt-4 px-4 py-2 bg-oled-border hover:bg-oled-surface text-white rounded transition-colors"
                        >
                            Close
                        </button>
                    </>
                )}
            </div>
        </div>
    );
}
