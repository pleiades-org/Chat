import { useState, useEffect } from 'react';
import { useAuth as useOidcAuth, hasAuthParams } from 'react-oidc-context';
import { useAuth } from '../contexts/AuthContext';
import { isSpacetimeAuthConfigured } from '../config/oidc';
import { hasAgeConsent, setAgeConsent } from '../utils/legal';
import { useReducers } from '../hooks/useDb';

interface LoginScreenProps { }

export default function LoginScreen({ }: LoginScreenProps) {
    const oidcAuth = isSpacetimeAuthConfigured() ? useOidcAuth() : null;
    const { isConnected, isLoading, currentUser } = useAuth();
    const reducers = useReducers();
    const [username, setUsername] = useState('');
    const [displayName, setDisplayName] = useState('');
    const [signupError, setSignupError] = useState('');
    const [isSigning, setIsSigning] = useState(false);
    const [isAgeConfirmed, setIsAgeConfirmed] = useState(() => hasAgeConsent());

    const persistAgeConfirmation = (checked: boolean) => {
        setIsAgeConfirmed(checked);
        setAgeConsent(checked);
    };

    // Auto sign-in when returning from OAuth callback
    useEffect(() => {
        if (
            oidcAuth &&
            !hasAuthParams() &&
            !oidcAuth.isAuthenticated &&
            !oidcAuth.activeNavigator &&
            !oidcAuth.isLoading &&
            oidcAuth.user
        ) {
            oidcAuth.signinSilent().catch(() => {
                oidcAuth.signinRedirect();
            });
        }
    }, [oidcAuth]);

    // Show loading while checking connection
    if (isLoading || (oidcAuth?.isLoading)) {
        return (
            <div className="min-h-screen bg-oled-bg flex items-center justify-center">
                <div className="flex flex-col items-center gap-4">
                    <div className="w-8 h-8 border-2 border-text-secondary border-t-accent rounded-full animate-spin" />
                </div>
            </div>
        );
    }

    // If connected but user hasn't set username yet, show username setup form
    if (isConnected && currentUser && !currentUser.hasSetUsername && oidcAuth?.isAuthenticated) {
        const handleSignup = () => {
            if (!username.trim()) {
                setSignupError('Username is required');
                return;
            }
            if (username.trim().length < 3) {
                setSignupError('Username must be at least 3 characters');
                return;
            }

            setIsSigning(true);
            setSignupError('');

            if (reducers) {
                reducers.completeSignup({
                    username: username.trim(),
                    displayName: displayName.trim() || username.trim(),
                });
            }

            setTimeout(() => setIsSigning(false), 2000);
        };

        return (
            <div className="min-h-screen bg-oled-bg flex items-center justify-center p-4">
                <div className="w-full max-w-sm">
                    <div className="mb-12 text-center">
                        <div className="inline-block px-3 py-1 bg-accent/10 text-accent rounded-full text-xs font-mono mb-4 tracking-widest">
                            PROFILE SETUP
                        </div>
                        <h1 className="text-3xl font-light text-text-primary mb-2">
                            Welcome
                        </h1>
                        <p className="text-text-secondary font-light">
                            Choose how you appear to others
                        </p>
                    </div>

                    <div className="space-y-6">
                        <div className="space-y-2">
                            <label className="text-xs font-medium text-text-secondary uppercase tracking-wider">Username</label>
                            <input
                                type="text"
                                value={username}
                                onChange={e => {
                                    setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''));
                                    setSignupError('');
                                }}
                                className="w-full bg-transparent border-b border-oled-border py-2 text-lg focus:outline-none focus:border-accent transition-colors placeholder-oled-border"
                                placeholder="username"
                                maxLength={20}
                            />
                        </div>

                        <div className="space-y-2">
                            <label className="text-xs font-medium text-text-secondary uppercase tracking-wider">Display Name</label>
                            <input
                                type="text"
                                value={displayName}
                                onChange={e => setDisplayName(e.target.value)}
                                className="w-full bg-transparent border-b border-oled-border py-2 text-lg focus:outline-none focus:border-accent transition-colors placeholder-oled-border"
                                placeholder="Optional"
                                maxLength={50}
                            />
                        </div>

                        {signupError && (
                            <div className="text-red-400 text-sm py-2">
                                {signupError}
                            </div>
                        )}

                        <button
                            onClick={handleSignup}
                            disabled={isSigning || !username.trim() || !isAgeConfirmed}
                            className="w-full py-4 bg-accent text-white rounded hover:bg-accent-hover transition-colors font-medium text-sm mt-8 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {isSigning ? 'Setting up...' : 'Complete Setup'}
                        </button>
                        <label className="flex items-start gap-3 text-xs text-text-secondary">
                            <input
                                type="checkbox"
                                className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
                                checked={isAgeConfirmed}
                                onChange={e => persistAgeConfirmation(e.target.checked)}
                            />
                            <span>I confirm that I am at least 16 years old.</span>
                        </label>
                    </div>
                </div>
            </div>
        );
    }

    // Login Screen
    const handleOAuthLogin = () => {
        if (oidcAuth) {
            oidcAuth.signinRedirect();
        }
    };

    return (
        <div className="min-h-screen bg-oled-bg flex flex-col items-center justify-center p-4">
            <div className="w-full max-w-xl border border-oled-border bg-oled-surface/80 rounded-2xl p-8 md:p-10">
                <div className="mb-8 text-center">
                    <div className="inline-flex items-center px-3 py-1 rounded-full border border-accent/40 bg-accent/10 text-accent text-[11px] font-medium uppercase tracking-wider mb-4">
                        Early Access
                    </div>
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
                        Your real-time social hub for friends, groups, events, and everything in between.
                    </p>
                </div>

                <div className="mb-8 text-xs text-text-secondary text-center flex flex-wrap items-center justify-center gap-2">
                    <span>Global Feed</span>
                    <span className="text-text-muted">|</span>
                    <span>Servers + DMs</span>
                    <span className="text-text-muted">|</span>
                    <span>LFG + Calendar</span>
                </div>

                <div className="space-y-4">
                    {isSpacetimeAuthConfigured() ? (
                        <>
                            <button
                                onClick={handleOAuthLogin}
                                className="w-full py-4 bg-accent text-white rounded-lg hover:bg-accent-hover transition-all font-medium text-sm flex items-center justify-center gap-3 group"
                            >
                                <span>Enter Pleiades</span>
                                <svg className="w-4 h-4 transition-transform group-hover:translate-x-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 8l4 4m0 0l-4 4m4-4H3" />
                                </svg>
                            </button>
                            <p className="text-xs text-text-secondary text-center opacity-70">
                                Secure login powered by Spacetime Auth
                            </p>
                        </>
                    ) : (
                        <div className="border border-red-900/50 bg-red-900/10 text-red-400 p-4 rounded-lg text-sm text-center">
                            Configuration Missing
                            <div className="text-xs opacity-75 mt-1">Set VITE_SPACETIMEAUTH_CLIENT_ID</div>
                        </div>
                    )}
                </div>

                <div className="mt-8 pt-6 border-t border-oled-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
                    <span className="text-text-muted">Other Projects</span>
                    <div className="flex items-center gap-3">
                        <a
                            href="https://warmind.app"
                            target="_blank"
                            rel="noreferrer"
                            className="text-accent hover:text-accent-hover transition-colors inline-flex items-center gap-2"
                        >
                            <span className="inline-flex items-center justify-center w-4 h-4 rounded-sm bg-accent/90">
                                <img src="/favicon-warmind.svg" alt="" aria-hidden="true" className="w-3 h-3" />
                            </span>
                            warmind.app
                        </a>
                    </div>
                </div>
            </div>

            <div className="mt-6 text-xs text-text-muted font-mono">
                v0.1.0 | EARLY ACCESS
            </div>
        </div>
    );
}

