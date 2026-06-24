import { createContext, useContext, useState, useEffect, ReactNode } from 'react';

export type ThemeMode = 'dark' | 'light' | 'medium' | 'offwhite';

export type AccentColor = 'blue' | 'purple' | 'pink' | 'red' | 'orange' | 'green' | 'cyan' | 'yellow';

export const ACCENT_COLORS: { id: AccentColor; name: string; color: string; hover: string }[] = [
    { id: 'blue', name: 'Blue', color: '#3b82f6', hover: '#2563eb' },
    { id: 'purple', name: 'Purple', color: '#8b5cf6', hover: '#7c3aed' },
    { id: 'pink', name: 'Pink', color: '#ec4899', hover: '#db2777' },
    { id: 'red', name: 'Red', color: '#ef4444', hover: '#dc2626' },
    { id: 'orange', name: 'Orange', color: '#f97316', hover: '#ea580c' },
    { id: 'green', name: 'Green', color: '#22c55e', hover: '#16a34a' },
    { id: 'cyan', name: 'Cyan', color: '#06b6d4', hover: '#0891b2' },
    { id: 'yellow', name: 'Yellow', color: '#eab308', hover: '#ca8a04' },
];

interface ThemeContextType {
    theme: ThemeMode;
    setTheme: (theme: ThemeMode) => void;
    accentColor: AccentColor;
    setAccentColor: (color: AccentColor) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const THEME_STORAGE_KEY = 'pleiades-theme';
const ACCENT_STORAGE_KEY = 'pleiades-accent';

// Get initial theme and apply it immediately (before React hydrates)
function getInitialTheme(): ThemeMode {
    if (typeof window !== 'undefined') {
        const stored = localStorage.getItem(THEME_STORAGE_KEY);
        if (stored && ['dark', 'light', 'medium', 'offwhite'].includes(stored)) {
            // Apply immediately to avoid flash
            document.documentElement.setAttribute('data-theme', stored);
            return stored as ThemeMode;
        }
    }
    return 'dark';
}

function getInitialAccent(): AccentColor {
    if (typeof window !== 'undefined') {
        const stored = localStorage.getItem(ACCENT_STORAGE_KEY);
        if (stored && ACCENT_COLORS.some(c => c.id === stored)) {
            // Apply immediately
            applyAccentColor(stored as AccentColor);
            return stored as AccentColor;
        }
    }
    return 'blue';
}

function applyAccentColor(color: AccentColor) {
    const colorData = ACCENT_COLORS.find(c => c.id === color);
    if (colorData) {
        document.documentElement.style.setProperty('--accent', colorData.color);
        document.documentElement.style.setProperty('--accent-hover', colorData.hover);
    }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
    const [theme, setThemeState] = useState<ThemeMode>(getInitialTheme);
    const [accentColor, setAccentState] = useState<AccentColor>(getInitialAccent);

    const setTheme = (newTheme: ThemeMode) => {
        setThemeState(newTheme);
        localStorage.setItem(THEME_STORAGE_KEY, newTheme);
        document.documentElement.setAttribute('data-theme', newTheme);
    };

    const setAccentColor = (color: AccentColor) => {
        setAccentState(color);
        localStorage.setItem(ACCENT_STORAGE_KEY, color);
        applyAccentColor(color);
    };

    // Also apply on mount in case of SSR hydration mismatch
    useEffect(() => {
        document.documentElement.setAttribute('data-theme', theme);
        applyAccentColor(accentColor);
    }, [theme, accentColor]);

    return (
        <ThemeContext.Provider value={{ theme, setTheme, accentColor, setAccentColor }}>
            {children}
        </ThemeContext.Provider>
    );
}

export function useTheme() {
    const context = useContext(ThemeContext);
    if (context === undefined) {
        throw new Error('useTheme must be used within a ThemeProvider');
    }
    return context;
}
