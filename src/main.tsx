import { StrictMode, ReactNode, useMemo, useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { AuthProvider as OidcAuthProvider, useAuth as useOidcAuth } from 'react-oidc-context';
import App from './App.tsx';
import './index.css';
import { Identity } from 'spacetimedb';
import { SpacetimeDBProvider } from 'spacetimedb/react';
import { DbConnection, ErrorContext } from './module_bindings/index.ts';
import { OIDC_CONFIG, isSpacetimeAuthConfigured } from './config/oidc.ts';
import { ThemeProvider } from './contexts/ThemeContext.tsx';

const HOST = import.meta.env.VITE_SPACETIMEDB_HOST ?? 'ws://localhost:3000';
const DB_NAME = import.meta.env.VITE_SPACETIMEDB_DB_NAME ?? 'pleiades';
const IS_FIREFOX = typeof navigator !== 'undefined' && /firefox/i.test(navigator.userAgent);

function normalizeSpacetimeHost(rawHost: string): string {
  const trimmed = rawHost.trim().replace(/\/+$/, '');
  if (/^wss?:\/\//i.test(trimmed) || /^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  // Keep startup resilient when the env var is a bare host like "maincloud.spacetimedb.com".
  return `https://${trimmed}`;
}

function extractConnectionErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message.trim()) return err.message.trim();
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const message = String((err as { message?: unknown }).message ?? '').trim();
    if (message) return message;
  }
  return 'Network/WebSocket connection failed';
}

declare global {
  interface Window {
    __db_conn: DbConnection | null;
    __my_identity: Identity | null;
    __app_logout?: (() => Promise<void>) | null;
  }
}

function onSigninCallback() {
  // Clean up URL after login redirect
  window.history.replaceState({}, document.title, window.location.pathname);
}

// Wrapper component to bridge OIDC auth with SpacetimeDB connection
function SpacetimeDBWrapper() {
  const oidcAuth = isSpacetimeAuthConfigured() ? useOidcAuth() : null;
  const normalizedHost = useMemo(() => normalizeSpacetimeHost(HOST), []);

  // When OIDC is configured, clear any stale auth_token from localStorage
  // to prevent the SDK from using an outdated token
  useMemo(() => {
    if (isSpacetimeAuthConfigured()) {
      localStorage.removeItem('auth_token');
    }
  }, []);

  // Determine the token to use
  const token = isSpacetimeAuthConfigured()
    ? oidcAuth?.user?.access_token
    : localStorage.getItem('auth_token');

  // Build the connection builder (must be called unconditionally for hooks rules)
  const connectionBuilder = useMemo(() => {
    let lastConnectionErrorLog = 0;

    const onConnect = (conn: DbConnection, identity: Identity, connToken: string) => {
      // Only set in localStorage if not using OIDC (OIDC handles its own storage)
      if (!isSpacetimeAuthConfigured()) {
        localStorage.setItem('auth_token', connToken);
      }
      window.__db_conn = conn;
      window.__my_identity = identity;
      console.log('Connected to SpacetimeDB with identity:', identity.toHexString());
    };

    const onDisconnect = () => {
      console.warn('Disconnected from SpacetimeDB');
    };

    const onConnectError = (_ctx: ErrorContext, err: unknown) => {
      const message = extractConnectionErrorMessage(err);
      if (message.includes('Unauthorized') || message.includes('401')) {
        if (!isSpacetimeAuthConfigured()) {
          localStorage.removeItem('auth_token');
          window.location.reload();
        }
        // Note: OIDC 401 handling is done via the early return flow
      }
      const now = Date.now();
      if (now - lastConnectionErrorLog > 10_000) {
        console.warn('Error connecting to SpacetimeDB:', message);
        lastConnectionErrorLog = now;
      }
    };

    return DbConnection.builder()
      .withUri(normalizedHost)
      .withModuleName(DB_NAME)
      .withToken(token || undefined)
      // Firefox has intermittent startup failures with gzip websocket payloads.
      .withCompression(IS_FIREFOX ? 'none' : 'gzip')
      .onConnect(onConnect)
      .onDisconnect(onDisconnect)
      .onConnectError(onConnectError);
  }, [normalizedHost, token]);

  useEffect(() => {
    window.__app_logout = async () => {
      localStorage.removeItem('auth_token');
      window.__db_conn = null;
      window.__my_identity = null;

      if (isSpacetimeAuthConfigured() && oidcAuth) {
        try {
          await oidcAuth.removeUser();
          await oidcAuth.signoutRedirect({
            post_logout_redirect_uri: window.location.origin,
          });
          return;
        } catch {
          // Fall through to hard reload if OIDC redirect fails.
        }
      }

      window.location.reload();
    };

    return () => {
      window.__app_logout = null;
    };
  }, [oidcAuth]);

  // If OIDC is configured but user hasn't logged in yet, don't try to connect
  // Show loading state while OIDC is initializing, then show login prompt
  // EXCEPTION: Allow Discord OAuth callback to pass through
  const isDiscordCallback = window.location.pathname === '/auth/discord/callback';

  if (isSpacetimeAuthConfigured() && !isDiscordCallback) {
    // OIDC is still loading
    if (oidcAuth?.isLoading) {
      return (
        <ThemeProvider>
          <div className="min-h-screen bg-oled-bg flex items-center justify-center">
            <div className="text-center">
              <div className="w-16 h-16 border-4 border-accent border-t-transparent rounded-full animate-spin mx-auto mb-4" />
              <p className="text-text-secondary">Initializing...</p>
            </div>
          </div>
        </ThemeProvider>
      );
    }

    // OIDC finished loading but user is not authenticated - prompt to sign in
    if (!oidcAuth?.isAuthenticated || !oidcAuth?.user?.access_token) {
      return (
        <ThemeProvider>
          <div className="min-h-screen bg-oled-bg flex items-center justify-center p-4">
            <div className="w-full max-w-xl border border-oled-border bg-oled-surface/80 p-8 md:p-10">
              <div className="text-center mb-8">
                <img
                  src="/landing-white-logo.png"
                  alt="Pleiades"
                  className="landing-logo landing-logo-white h-24 md:h-32 w-auto mx-auto mb-3"
                />
                <img
                  src="/landing-black-logo.png"
                  alt="Pleiades"
                  className="landing-logo landing-logo-black h-24 md:h-32 w-auto mx-auto mb-3"
                />
                <p className="text-text-secondary text-sm md:text-base max-w-md mx-auto">
                  Real-time social space for servers, friends, events, and your global feed.
                </p>
              </div>

              <div className="mb-8 text-xs text-text-secondary text-center flex flex-wrap items-center justify-center gap-2">
                <span>Global Feed</span>
                <span className="text-text-muted">|</span>
                <span>Servers + DMs</span>
                <span className="text-text-muted">|</span>
                <span>LFG + Calendar</span>
              </div>

              <button
                onClick={() => oidcAuth?.signinRedirect()}
                className="w-full py-4 px-6 bg-accent hover:bg-accent-hover text-white rounded-lg font-medium transition-colors"
              >
                Sign In / Sign Up
              </button>

              <div className="mt-8 pt-6 border-t border-oled-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
                <span className="text-text-muted">Other Projects</span>
                <a
                  href="https://warmind.app"
                  target="_blank"
                  rel="noreferrer"
                  className="text-accent hover:text-accent-hover transition-colors inline-flex items-center gap-2"
                >
                  <span className="inline-flex items-center justify-center w-6 h-3 rounded-sm bg-accent/90">
                    <img src="/favicon-warmind.svg" alt="" aria-hidden="true" className="w-5 h-5" />
                  </span>
                  warmind.app
                </a>
              </div>
            </div>
          </div>
        </ThemeProvider>
      );
    }
  }

  // For Discord OAuth callback, render the callback handler without SpacetimeDB
  // since the user may not be logged in yet
  if (isDiscordCallback) {
    // Import dynamically to avoid circular deps
    return (
      <ThemeProvider>
        <DiscordOAuthCallbackStandalone />
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider>
      <SpacetimeDBProvider connectionBuilder={connectionBuilder}>
        <App />
      </SpacetimeDBProvider>
    </ThemeProvider>
  );
}

// Standalone Discord OAuth callback that doesn't require SpacetimeDB
function DiscordOAuthCallbackStandalone() {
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
        const response = await fetch('/api/discord-oauth', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            code,
            redirect_uri: `${window.location.origin}/auth/discord/callback`,
          }),
        });

        const data = await response.json();

        if (!data.success) {
          throw new Error(data.error || 'Failed to connect Discord');
        }

        // Store the Discord user info temporarily for when user logs in
        sessionStorage.setItem('pending_discord_connection', JSON.stringify({
          discordId: data.user.id,
          username: data.user.global_name || data.user.username,
          avatar: data.user.avatar,
        }));

        setStatus('success');
        setMessage(`Connected as ${data.user.global_name || data.user.username}!`);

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
            <h3 className="font-semibold mb-2 text-white">Connecting Discord...</h3>
            <p className="text-sm text-text-secondary">{message}</p>
          </>
        )}

        {status === 'success' && (
          <>
            <div className="w-12 h-12 bg-green-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-6 h-6 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h3 className="font-semibold mb-2 text-green-500">Discord Connected!</h3>
            <p className="text-sm text-text-secondary">{message}</p>
          </>
        )}

        {status === 'error' && (
          <>
            <div className="w-12 h-12 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-6 h-6 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </div>
            <h3 className="font-semibold mb-2 text-red-500">Connection Failed</h3>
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

function MaybeStrictMode({ children }: { children: ReactNode }) {
  if (import.meta.env.DEV) return <>{children}</>;
  return <StrictMode>{children}</StrictMode>;
}

function Root() {
  // If SpacetimeAuth is configured, wrap with OIDC provider
  if (isSpacetimeAuthConfigured()) {
    return (
      <MaybeStrictMode>
        <OidcAuthProvider {...OIDC_CONFIG} onSigninCallback={onSigninCallback}>
          <SpacetimeDBWrapper />
        </OidcAuthProvider>
      </MaybeStrictMode>
    );
  }

  // Fallback to SpacetimeDB identity-only auth
  return (
    <MaybeStrictMode>
      <SpacetimeDBWrapper />
    </MaybeStrictMode>
  );
}

createRoot(document.getElementById('root')!).render(<Root />);
