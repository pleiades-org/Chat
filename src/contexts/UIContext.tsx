import React, { createContext, useContext, useState, ReactNode } from 'react';
import UserProfilePopup from '../components/UserProfilePopup';

interface UIContextType {
    openProfile: (userId: bigint, positionOrEvent?: { x: number; y: number } | React.MouseEvent | React.FocusEvent, context?: 'chat' | 'sidebar' | 'default') => void;
    closeProfile: () => void;
    setProfileConversationStarter: (starter: ((conversationId: bigint) => void) | null) => void;
    headerActions: ReactNode | null;
    setHeaderActions: (node: ReactNode | null) => void;
}

const UIContext = createContext<UIContextType | undefined>(undefined);

export function UIProvider({ children }: { children: ReactNode }) {
    const [profileTarget, setProfileTarget] = useState<{ userId: bigint; position?: { x: number; y: number }; context?: 'chat' | 'sidebar' | 'default' } | null>(null);
    const [profileConversationStarter, setProfileConversationStarter] = useState<((conversationId: bigint) => void) | null>(null);
    const [headerActions, setHeaderActions] = useState<ReactNode | null>(null);

    const openProfile = (userId: bigint, positionOrEvent?: { x: number; y: number } | React.MouseEvent | React.FocusEvent, context: 'chat' | 'sidebar' | 'default' = 'default') => {
        let position: { x: number; y: number } | undefined;

        if (positionOrEvent) {
            if ('clientX' in positionOrEvent) {
                // It's an event
                const rect = (positionOrEvent.target as Element).getBoundingClientRect();
                // Position to the right of the target if space permits, or fallback
                position = {
                    x: rect.right + 10,
                    y: rect.top
                };
            } else if ('x' in positionOrEvent) {
                // It's coordinates
                position = positionOrEvent;
            }
        }

        setProfileTarget({ userId, position, context });
    };

    const closeProfile = () => {
        setProfileTarget(null);
    };

    return (
        <UIContext.Provider
            value={{
                openProfile,
                closeProfile,
                setProfileConversationStarter,
                headerActions,
                setHeaderActions
            }}
        >
            {children}
            {profileTarget && (
                <UserProfilePopup
                    userId={profileTarget.userId}
                    position={profileTarget.position}
                    onClose={closeProfile}
                    onStartConversation={profileConversationStarter ?? undefined}
                    context={profileTarget.context}
                />
            )}
        </UIContext.Provider>
    );
}

export function useUI() {
    const context = useContext(UIContext);
    if (context === undefined) {
        throw new Error('useUI must be used within a UIProvider');
    }
    return context;
}
