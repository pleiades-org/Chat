import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';

interface ContextMenuItem {
    label: string;
    icon?: React.ReactNode;
    onClick: () => void;
    variant?: 'default' | 'danger';
    disabled?: boolean;
}

interface ContextMenuSeparator {
    type: 'separator';
}

type ContextMenuEntry = ContextMenuItem | ContextMenuSeparator;

interface ContextMenuProps {
    items: ContextMenuEntry[];
    position: { x: number; y: number };
    onClose: () => void;
}

export default function ContextMenu({ items, position, onClose }: ContextMenuProps) {
    const menuRef = useRef<HTMLDivElement>(null);
    const [adjustedPosition, setAdjustedPosition] = useState(position);

    // Adjust position to stay on screen
    useEffect(() => {
        if (menuRef.current) {
            const menu = menuRef.current;
            const rect = menu.getBoundingClientRect();
            const padding = 8;

            let x = position.x;
            let y = position.y;

            // Adjust horizontal position
            if (x + rect.width > window.innerWidth - padding) {
                x = window.innerWidth - rect.width - padding;
            }
            if (x < padding) {
                x = padding;
            }

            // Adjust vertical position
            if (y + rect.height > window.innerHeight - padding) {
                y = window.innerHeight - rect.height - padding;
            }
            if (y < padding) {
                y = padding;
            }

            setAdjustedPosition({ x, y });
        }
    }, [position]);

    // Close on click outside
    useEffect(() => {
        const handleClick = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                onClose();
            }
        };

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                onClose();
            }
        };

        // Use setTimeout to avoid catching the same click that opened the menu
        setTimeout(() => {
            document.addEventListener('mousedown', handleClick);
            document.addEventListener('keydown', handleKeyDown);
        }, 0);

        return () => {
            document.removeEventListener('mousedown', handleClick);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [onClose]);

    const handleItemClick = (item: ContextMenuItem) => {
        if (item.disabled) return;
        item.onClick();
        onClose();
    };

    return createPortal(
        <div
            ref={menuRef}
            className="fixed z-[100] min-w-[180px] py-1.5 bg-oled-surface border border-oled-border shadow-2xl animate-in fade-in zoom-in-95 duration-100"
            style={{
                left: adjustedPosition.x,
                top: adjustedPosition.y,
            }}
        >
            {items.map((item, index) => {
                if ('type' in item && item.type === 'separator') {
                    return (
                        <div
                            key={`sep-${index}`}
                            className="my-1.5 mx-2 h-px bg-oled-border"
                        />
                    );
                }

                const menuItem = item as ContextMenuItem;
                return (
                    <button
                        key={index}
                        onClick={() => handleItemClick(menuItem)}
                        disabled={menuItem.disabled}
                        className={`w-full px-3 py-1.5 text-left text-sm flex items-center gap-2.5 transition-colors ${menuItem.disabled
                            ? 'text-text-secondary/50 cursor-not-allowed'
                            : menuItem.variant === 'danger'
                                ? 'text-danger hover:bg-danger/10'
                                : 'text-text-primary hover:bg-oled-bg'
                            }`}
                    >
                        {menuItem.icon && (
                            <span className="w-4 h-4 flex items-center justify-center opacity-70">
                                {menuItem.icon}
                            </span>
                        )}
                        <span>{menuItem.label}</span>
                    </button>
                );
            })}
        </div>,
        document.body
    );
}

// Hook to handle context menu state
export function useContextMenu() {
    const [contextMenu, setContextMenu] = useState<{
        items: ContextMenuEntry[];
        position: { x: number; y: number };
    } | null>(null);

    const openContextMenu = useCallback(
        (e: React.MouseEvent, items: ContextMenuEntry[]) => {
            e.preventDefault();
            e.stopPropagation();
            setContextMenu({
                items,
                position: { x: e.clientX, y: e.clientY },
            });
        },
        []
    );

    const closeContextMenu = useCallback(() => {
        setContextMenu(null);
    }, []);

    const ContextMenuComponent = contextMenu ? (
        <ContextMenu
            items={contextMenu.items}
            position={contextMenu.position}
            onClose={closeContextMenu}
        />
    ) : null;

    return {
        openContextMenu,
        closeContextMenu,
        ContextMenuComponent,
    };
}
