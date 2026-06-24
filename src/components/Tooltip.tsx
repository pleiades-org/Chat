import { useState, useRef, useEffect, ReactNode, createContext, useContext, useCallback } from 'react';
import { createPortal } from 'react-dom';

// ============================================
// TOOLTIP CONTEXT & PROVIDER
// ============================================

interface TooltipState {
    content: ReactNode;
    x: number;
    y: number;
    position: 'top' | 'bottom' | 'left' | 'right';
    visible: boolean;
}

interface TooltipContextType {
    showTooltip: (content: ReactNode, rect: DOMRect, position?: 'top' | 'bottom' | 'left' | 'right') => void;
    hideTooltip: () => void;
}

const TooltipContext = createContext<TooltipContextType | null>(null);

export function TooltipProvider({ children }: { children: ReactNode }) {
    const [tooltip, setTooltip] = useState<TooltipState>({
        content: null,
        x: 0,
        y: 0,
        position: 'top',
        visible: false,
    });

    const showTooltip = useCallback((content: ReactNode, rect: DOMRect, position: 'top' | 'bottom' | 'left' | 'right' = 'top') => {
        let x = 0;
        let y = 0;

        switch (position) {
            case 'top':
                x = rect.left + rect.width / 2;
                y = rect.top;
                break;
            case 'bottom':
                x = rect.left + rect.width / 2;
                y = rect.bottom;
                break;
            case 'left':
                x = rect.left;
                y = rect.top + rect.height / 2;
                break;
            case 'right':
                x = rect.right;
                y = rect.top + rect.height / 2;
                break;
        }

        setTooltip({ content, x, y, position, visible: true });
    }, []);

    const hideTooltip = useCallback(() => {
        setTooltip(prev => ({ ...prev, visible: false }));
    }, []);

    return (
        <TooltipContext.Provider value={{ showTooltip, hideTooltip }}>
            {children}
            {tooltip.visible && <TooltipPortal tooltip={tooltip} />}
        </TooltipContext.Provider>
    );
}

function TooltipPortal({ tooltip }: { tooltip: TooltipState }) {
    const ref = useRef<HTMLDivElement>(null);
    const [adjustedPosition, setAdjustedPosition] = useState({ x: tooltip.x, y: tooltip.y });

    useEffect(() => {
        if (ref.current) {
            const el = ref.current;
            const rect = el.getBoundingClientRect();
            let x = tooltip.x;
            let y = tooltip.y;

            // Adjust based on position
            switch (tooltip.position) {
                case 'top':
                    x -= rect.width / 2;
                    y -= rect.height + 8;
                    break;
                case 'bottom':
                    x -= rect.width / 2;
                    y += 8;
                    break;
                case 'left':
                    x -= rect.width + 8;
                    y -= rect.height / 2;
                    break;
                case 'right':
                    x += 8;
                    y -= rect.height / 2;
                    break;
            }

            // Keep within viewport
            x = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8));
            y = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8));

            setAdjustedPosition({ x, y });
        }
    }, [tooltip]);

    return createPortal(
        <div
            ref={ref}
            className="fixed z-[9999] px-2.5 py-1.5 bg-oled-surface text-text-primary text-sm rounded-md shadow-lg border border-oled-border pointer-events-none animate-in fade-in zoom-in-95 duration-100"
            style={{
                left: adjustedPosition.x,
                top: adjustedPosition.y,
            }}
        >
            {tooltip.content}
        </div>,
        document.body
    );
}

export function useTooltip() {
    const context = useContext(TooltipContext);
    if (!context) {
        throw new Error('useTooltip must be used within a TooltipProvider');
    }
    return context;
}

// ============================================
// TOOLTIP COMPONENT (Wraps children)
// ============================================

interface TooltipProps {
    content: ReactNode;
    position?: 'top' | 'bottom' | 'left' | 'right';
    delay?: number;
    children: ReactNode;
    disabled?: boolean;
}

export function Tooltip({ content, position = 'top', delay = 300, children, disabled = false }: TooltipProps) {
    const { showTooltip, hideTooltip } = useTooltip();
    const timeoutRef = useRef<NodeJS.Timeout | null>(null);
    const elementRef = useRef<HTMLDivElement>(null);

    const handleMouseEnter = () => {
        if (disabled) return;

        timeoutRef.current = setTimeout(() => {
            if (elementRef.current) {
                const rect = elementRef.current.getBoundingClientRect();
                showTooltip(content, rect, position);
            }
        }, delay);
    };

    const handleMouseLeave = () => {
        if (timeoutRef.current) {
            clearTimeout(timeoutRef.current);
            timeoutRef.current = null;
        }
        hideTooltip();
    };

    useEffect(() => {
        return () => {
            if (timeoutRef.current) {
                clearTimeout(timeoutRef.current);
            }
        };
    }, []);

    return (
        <div
            ref={elementRef}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            className="inline-flex"
        >
            {children}
        </div>
    );
}

// ============================================
// SIMPLE TOOLTIP (No context needed, uses title attribute fallback)
// ============================================

interface SimpleTooltipProps {
    content: string;
    position?: 'top' | 'bottom' | 'left' | 'right';
    delay?: number;
    children: ReactNode;
}

export function SimpleTooltip({ content, position = 'top', delay = 400, children }: SimpleTooltipProps) {
    const [show, setShow] = useState(false);
    const [coords, setCoords] = useState({ x: 0, y: 0 });
    const timeoutRef = useRef<NodeJS.Timeout | null>(null);
    const elementRef = useRef<HTMLDivElement>(null);

    const handleMouseEnter = () => {
        timeoutRef.current = setTimeout(() => {
            if (elementRef.current) {
                const rect = elementRef.current.getBoundingClientRect();
                let x = 0, y = 0;

                switch (position) {
                    case 'top':
                        x = rect.left + rect.width / 2;
                        y = rect.top - 8;
                        break;
                    case 'bottom':
                        x = rect.left + rect.width / 2;
                        y = rect.bottom + 8;
                        break;
                    case 'left':
                        x = rect.left - 8;
                        y = rect.top + rect.height / 2;
                        break;
                    case 'right':
                        x = rect.right + 8;
                        y = rect.top + rect.height / 2;
                        break;
                }

                setCoords({ x, y });
                setShow(true);
            }
        }, delay);
    };

    const handleMouseLeave = () => {
        if (timeoutRef.current) {
            clearTimeout(timeoutRef.current);
            timeoutRef.current = null;
        }
        setShow(false);
    };

    useEffect(() => {
        return () => {
            if (timeoutRef.current) {
                clearTimeout(timeoutRef.current);
            }
        };
    }, []);

    return (
        <div
            ref={elementRef}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            className="inline-flex"
        >
            {children}
            {show && <SimpleTooltipPortal content={content} x={coords.x} y={coords.y} position={position} />}
        </div>
    );
}

function SimpleTooltipPortal({ content, x, y, position }: { content: string; x: number; y: number; position: string }) {
    const ref = useRef<HTMLDivElement>(null);
    const [finalPos, setFinalPos] = useState({ x, y });

    useEffect(() => {
        if (ref.current) {
            const rect = ref.current.getBoundingClientRect();
            let fx = x, fy = y;

            switch (position) {
                case 'top':
                    fx -= rect.width / 2;
                    fy -= rect.height;
                    break;
                case 'bottom':
                    fx -= rect.width / 2;
                    break;
                case 'left':
                    fx -= rect.width;
                    fy -= rect.height / 2;
                    break;
                case 'right':
                    fy -= rect.height / 2;
                    break;
            }

            // Keep in viewport
            fx = Math.max(8, Math.min(fx, window.innerWidth - rect.width - 8));
            fy = Math.max(8, Math.min(fy, window.innerHeight - rect.height - 8));

            setFinalPos({ x: fx, y: fy });
        }
    }, [x, y, position]);

    return createPortal(
        <div
            ref={ref}
            className="fixed z-[9999] px-2 py-1 bg-gray-900 text-white text-xs rounded shadow-lg pointer-events-none animate-in fade-in zoom-in-95 duration-100 whitespace-nowrap"
            style={{ left: finalPos.x, top: finalPos.y }}
        >
            {content}
        </div>,
        document.body
    );
}
