import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { Identity } from 'spacetimedb';
import { useSpacetimeDB, useTable } from 'spacetimedb/react';
import { tables } from '../module_bindings';
import { useUsersByIdentityMap } from '../hooks/useLookupMaps';

interface AuthContextType {
    isAuthenticated: boolean;
    isConnected: boolean;
    isLoading: boolean;
    identity: Identity | null;
    currentUser: {
        id: bigint;
        username: string;
        displayName: string;
        avatarUrl?: string;
        bio?: string;
        status: string;
        hasSetUsername: boolean;
    } | null;
    logout: () => void;
    hasCompletedOnboarding: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}

interface AuthProviderProps {
    children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
    const conn = useSpacetimeDB();
    const [users] = useTable(tables.user);
    const [isLoading, setIsLoading] = useState(true);
    const usersByIdentity = useUsersByIdentityMap(users);

    const myIdentity = window.__my_identity;

    // Find current user from the users table.
    const currentUser = myIdentity ? usersByIdentity.get(myIdentity.toHexString()) ?? null : null;

    // Determine if user has completed onboarding (has a username set via signup)
    const hasCompletedOnboarding = Boolean(currentUser && currentUser.hasSetUsername);

    useEffect(() => {
        // Set loading to false once we have connection info
        if (conn.isActive !== undefined) {
            // Give a brief delay to allow users to load
            const timer = setTimeout(() => {
                setIsLoading(false);
            }, 500);
            return () => clearTimeout(timer);
        }
    }, [conn.isActive]);

    const logout = () => {
        if (window.__app_logout) {
            void window.__app_logout();
            return;
        }

        // Fallback for legacy startup paths.
        localStorage.removeItem('auth_token');
        window.__db_conn = null;
        window.__my_identity = null;
        window.location.reload();
    };

    const value: AuthContextType = {
        isAuthenticated: Boolean(myIdentity && currentUser),
        isConnected: conn.isActive,
        isLoading,
        identity: myIdentity,
        currentUser: currentUser ? {
            id: currentUser.id,
            username: currentUser.username,
            displayName: currentUser.displayName,
            avatarUrl: currentUser.avatarUrl,
            bio: currentUser.bio,
            status: currentUser.status,
            hasSetUsername: currentUser.hasSetUsername,
        } : null,
        logout,
        hasCompletedOnboarding,
    };

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
