
import { useState, useEffect } from 'react';
import Layout from './components/Layout';
import LoginScreen from './components/LoginScreen';
import AlphaDisclaimer from './components/AlphaDisclaimer';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { UIProvider } from './contexts/UIContext';
import { VoiceProvider } from './contexts/VoiceContext';
import { TooltipProvider } from './components/Tooltip';
import { useNotificationDelivery } from './hooks/useNotificationDelivery';
import { DISCORD_CONFIG } from './config/discord';
import type { DiscordUser } from './config/discord';
import { useReducers } from './hooks/useDb';

// Handle Discord OAuth callback
function DiscordOAuthCallback() {
  const reducers = useReducers();
  const [status, setStatus] = useState<'processing' | 'success' | 'error'>('processing');
  const [message, setMessage] = useState('Connecting Discord...');

  useEffect(() => {
    const handleCallback = async () => {
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code');
      const state = params.get('state');
      const error = params.get('error');
      const errorDescription = params.get('error_description');

      // Verify state to prevent CSRF
      const savedState = sessionStorage.getItem('discord_oauth_state');
      sessionStorage.removeItem('discord_oauth_state');

      if (error) {
        setStatus('error');
        setMessage(errorDescription || error);
        return;
      }

      if (!code) {
        setStatus('error');
        setMessage('No authorization code received');
        return;
      }

      if (state !== savedState) {
        setStatus('error');
        setMessage('Invalid state - possible CSRF attack');
        return;
      }

      try {
        // Call our Vercel Edge Function to exchange the code for tokens
        // This keeps the client secret secure on the server
        const response = await fetch('/api/discord-oauth', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            code,
            redirect_uri: DISCORD_CONFIG.redirectUri,
          }),
        });

        const data = await response.json();

        if (!data.success) {
          throw new Error(data.error || 'Failed to connect Discord');
        }

        const discordUser: DiscordUser = data.user;

        // Save the Discord connection to SpacetimeDB
        if (reducers) {
          const handle = discordUser.global_name || discordUser.username;
          const profileUrl = `https://discord.com/users/${discordUser.id}`;

          reducers.upsertUserConnection({
            provider: 'discord',
            handle,
            profileUrl,
          });
        }

        setStatus('success');
        setMessage(`Connected as ${discordUser.global_name || discordUser.username}!`);

        // Redirect back to app after a short delay
        setTimeout(() => {
          window.history.replaceState({}, document.title, '/');
          window.location.reload();
        }, 1500);
      } catch (err) {
        setStatus('error');
        setMessage(err instanceof Error ? err.message : 'Unknown error occurred');
      }
    };

    handleCallback();
  }, []);

  return (
    <div className="min-h-screen bg-oled-bg flex items-center justify-center">
      <div className="bg-oled-surface border border-oled-border rounded-lg p-8 max-w-sm w-full mx-4 text-center">
        {status === 'processing' && (
          <>
            <div className="w-12 h-12 border-4 border-[#5865F2] border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <h3 className="font-semibold mb-2">Connecting Discord...</h3>
            <p className="text-sm text-text-secondary">{message}</p>
          </>
        )}

        {status === 'success' && (
          <>
            <div className="w-12 h-12 bg-success/20 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-6 h-6 text-success" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h3 className="font-semibold mb-2 text-success">Discord Connected!</h3>
            <p className="text-sm text-text-secondary">{message}</p>
          </>
        )}

        {status === 'error' && (
          <>
            <div className="w-12 h-12 bg-danger/20 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-6 h-6 text-danger" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </div>
            <h3 className="font-semibold mb-2 text-danger">Connection Failed</h3>
            <p className="text-sm text-text-secondary mb-4">{message}</p>
            <button
              onClick={() => {
                window.history.replaceState({}, document.title, '/');
                window.location.reload();
              }}
              className="px-4 py-2 bg-oled-border hover:bg-oled-surface text-white rounded transition-colors"
            >
              Go Back
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function AppContent() {
  const { isAuthenticated, isLoading, currentUser } = useAuth();
  const reducers = useReducers();
  useNotificationDelivery();

  // Process any pending Discord connection when user is authenticated
  useEffect(() => {
    if (isAuthenticated && currentUser) {
      const pendingConnection = sessionStorage.getItem('pending_discord_connection');
      if (pendingConnection) {
        try {
          const discordData = JSON.parse(pendingConnection);
          if (reducers) {
            reducers.upsertUserConnection({
              provider: 'discord',
              handle: discordData.username,
              profileUrl: `https://discord.com/users/${discordData.discordId}`,
            });
            sessionStorage.removeItem('pending_discord_connection');
            console.log('Saved pending Discord connection:', discordData.username);
          }
        } catch (err) {
          console.error('Failed to save pending Discord connection:', err);
          sessionStorage.removeItem('pending_discord_connection');
        }
      }
    }
  }, [isAuthenticated, currentUser, reducers]);

  // Handle Discord OAuth callback
  if (window.location.pathname === '/auth/discord/callback') {
    return <DiscordOAuthCallback />;
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-oled-bg flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-accent border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-text-secondary">Connecting...</p>
        </div>
      </div>
    );
  }

  // If authenticated and profile is complete, go straight to app
  if (isAuthenticated && currentUser?.hasSetUsername) {
    return (
      <>
        <Layout />
        <AlphaDisclaimer />
      </>
    );
  }

  return (
    <LoginScreen />
  );
}

function App() {
  return (
    <AuthProvider>
      <VoiceProvider>
        <UIProvider>
          <TooltipProvider>
            <AppContent />
          </TooltipProvider>
        </UIProvider>
      </VoiceProvider>
    </AuthProvider>
  );
}

export default App;

