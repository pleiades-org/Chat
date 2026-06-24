import { WebStorageStateStore } from 'oidc-client-ts';

// OIDC Configuration for SpacetimeAuth
// Replace YOUR_CLIENT_ID with your actual client ID from SpacetimeAuth dashboard

export const OIDC_CONFIG = {
    authority: 'https://auth.spacetimedb.com/oidc',
    client_id: import.meta.env.VITE_SPACETIMEAUTH_CLIENT_ID || 'YOUR_CLIENT_ID',
    redirect_uri: `${window.location.origin}`,
    post_logout_redirect_uri: window.location.origin,
    scope: 'openid profile email offline_access',
    response_type: 'code',
    automaticSilentRenew: true,
    userStore: new WebStorageStateStore({ store: window.localStorage }),
};

// Check if SpacetimeAuth is configured
export const isSpacetimeAuthConfigured = () => {
    return OIDC_CONFIG.client_id !== 'YOUR_CLIENT_ID' && OIDC_CONFIG.client_id !== '';
};
