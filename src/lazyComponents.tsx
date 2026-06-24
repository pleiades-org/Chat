import { lazy, Suspense, ReactNode } from 'react';

// ============================================
// LOADING FALLBACKS
// ============================================

export function LoadingSpinner() {
    return (
        <div className="flex items-center justify-center p-8">
            <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin" />
        </div>
    );
}

export function LoadingPage() {
    return (
        <div className="flex-1 flex items-center justify-center">
            <div className="text-center">
                <div className="w-12 h-12 border-2 border-accent border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                <p className="text-text-secondary text-sm">Loading...</p>
            </div>
        </div>
    );
}

export function LoadingSkeleton({ height = 100 }: { height?: number }) {
    return (
        <div
            className="bg-oled-surface/50 rounded-lg animate-pulse"
            style={{ height }}
        />
    );
}

// ============================================
// LAZY COMPONENT WRAPPER
// ============================================

interface LazyWrapperProps {
    children: ReactNode;
    fallback?: ReactNode;
}

export function LazyWrapper({ children, fallback }: LazyWrapperProps) {
    return (
        <Suspense fallback={fallback || <LoadingSpinner />}>
            {children}
        </Suspense>
    );
}

// ============================================
// LAZY LOADED VIEWS
// ============================================

// Heavy views that should be code-split
export const LazyGlobalFeed = lazy(() => import('./components/views/GlobalFeed'));
export const LazyLFGView = lazy(() => import('./components/views/LFGView'));
export const LazyCalendarView = lazy(() => import('./components/views/CalendarView'));
export const LazyChannelView = lazy(() => import('./components/views/ChannelView'));
export const LazyDMsView = lazy(() => import('./components/views/DMsView'));

// Heavy components
export const LazyEmojiPicker = lazy(() =>
    import('emoji-picker-react').then(module => ({ default: module.default }))
);

export const LazyGifPicker = lazy(() => import('./components/GifPicker'));
export const LazySettingsModal = lazy(() => import('./components/SettingsModal'));
export const LazyServerSettingsModal = lazy(() => import('./components/ServerSettingsModal'));

// ============================================
// SUSPENSE WRAPPED EXPORTS
// ============================================

// Helper component for wrapping lazy components with Suspense
export function SuspenseWrapper({
    children,
    fallback = <LoadingSpinner />
}: {
    children: ReactNode;
    fallback?: ReactNode;
}) {
    return <Suspense fallback={fallback}>{children}</Suspense>;
}
