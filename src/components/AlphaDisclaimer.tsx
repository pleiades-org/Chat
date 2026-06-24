import { useState, useEffect } from 'react';

const DISMISSED_KEY = 'alpha-disclaimer-dismissed';

export default function AlphaDisclaimer() {
    const [isVisible, setIsVisible] = useState(false);

    useEffect(() => {
        // Show after a brief delay if not dismissed
        const dismissed = localStorage.getItem(DISMISSED_KEY);
        if (!dismissed) {
            const timer = setTimeout(() => setIsVisible(true), 500);
            return () => clearTimeout(timer);
        }
    }, []);

    const handleDismiss = () => {
        setIsVisible(false);
        localStorage.setItem(DISMISSED_KEY, 'true');
    };

    if (!isVisible) return null;

    return (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 max-w-lg w-[calc(100%-2rem)] animate-in fade-in slide-in-from-bottom-4 duration-300">
            <div className="bg-warning/10 border border-warning/30 backdrop-blur-xl rounded-lg p-4 shadow-2xl">
                <div className="flex items-start gap-3">
                    <div className="flex-shrink-0 w-10 h-10 rounded-full bg-warning/20 flex items-center justify-center">
                        <svg className="w-5 h-5 text-warning" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                        </svg>
                    </div>
                    <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                            <span className="text-xs font-bold uppercase tracking-wider text-warning">Alpha Release</span>
                            <span className="text-[10px] px-1.5 py-0.5 bg-warning/20 text-warning rounded-full">Preview</span>
                        </div>
                        <p className="text-sm text-text-primary leading-relaxed">
                            Pleiades is in alpha. <strong>All data is subject to deletion</strong> as we develop and improve the platform. Expect bugs and breaking changes.
                        </p>
                    </div>
                    <button
                        onClick={handleDismiss}
                        className="flex-shrink-0 p-1.5 text-text-secondary hover:text-text-primary hover:bg-oled-surface rounded transition-colors"
                        aria-label="Dismiss"
                    >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                </div>
            </div>
        </div>
    );
}
