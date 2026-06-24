import { useState, useRef, useEffect } from 'react';

export interface GameOption {
    id: string;
    name: string;
    icon: React.ReactNode;
}

const GAMES: GameOption[] = [
    {
        id: 'valorant',
        name: 'Valorant',
        icon: <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor"><path d="M4.14 10.054l1.836-1.836H24v13.628l-2.154 2.154H4.14v-13.946zm2.154.318v11.474h16.232v-11.474H6.294zM0 12h2.154v9.846H0V12z" /></svg>
    },
    {
        id: 'league',
        name: 'League of Legends',
        icon: <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor"><path d="M2.516 2.05l9.043 14.93L1.572 17.5v4.45h20.856v-3.793h-14.73l7.986-12.72L2.516 2.05z" /></svg>
    },
    {
        id: 'minecraft',
        name: 'Minecraft',
        icon: <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor"><path d="M4 2h16a2 2 0 012 2v16a2 2 0 01-2 2H4a2 2 0 01-2-2V4a2 2 0 012-2zm2 10v6h12v-6l-6-4-6 4zm6 2l3-2-3-2-3 2 3 2z" /></svg>
    },
    {
        id: 'cs2',
        name: 'Counter-Strike 2',
        icon: <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 15h-2v-2h2v2zm4 0h-2v-2h2v2zm-2-4h-2V7h2v6z" /></svg>
    },
    {
        id: 'fortnite',
        name: 'Fortnite',
        icon: <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L1 22h22L12 2zm0 3.8l7.2 13.2H4.8L12 5.8z" /></svg>
    },
    {
        id: 'apex',
        name: 'Apex Legends',
        icon: <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l-9.5 5.5v9L12 22l9.5-5.5v-9L12 2zm0 2.3l7.5 4.3v7.4L12 20.3l-7.5-4.3V8.6L12 4.3z" /></svg>
    }
];

interface GameSelectorProps {
    value: string;
    onChange: (value: string) => void;
}

export default function GameSelector({ value, onChange }: GameSelectorProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [search, setSearch] = useState('');
    const wrapperRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        }
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [wrapperRef]);

    const filteredGames = GAMES.filter(game =>
        game.name.toLowerCase().includes(search.toLowerCase())
    );

    const selectedGame = GAMES.find(g => g.name === value);

    return (
        <div className="relative" ref={wrapperRef}>
            <button
                type="button"
                className={`w-10 h-10 rounded-lg flex items-center justify-center transition-colors ${selectedGame
                    ? 'bg-accent/20 text-accent'
                    : 'bg-oled-surface text-text-secondary hover:bg-oled-surface/80 hover:text-text-primary'
                    }`}
                onClick={() => setIsOpen(!isOpen)}
                title={selectedGame ? selectedGame.name : "Select Game"}
            >
                {selectedGame ? selectedGame.icon : (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 10l-2 1m0 0l-2-1m2 1v2.5M20 7l-2 1m2-1l-2-1m2 1v2.5M14 4l-2-1-2 1M4 7l2-1M4 7l2 1M4 7v2.5M12 21l-2-1m2 1l2-1m-2 1v-2.5M6 18l-2-1v-2.5M18 18l2-1v-2.5" />
                    </svg>
                )}
            </button>

            {isOpen && (
                <div className="absolute top-full right-0 mt-2 w-64 bg-oled-surface border border-oled-border rounded-lg shadow-xl z-50 max-h-80 overflow-hidden flex flex-col">
                    <div className="p-2 border-b border-oled-border">
                        <input
                            type="text"
                            placeholder="Search games..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="w-full bg-oled-bg border border-oled-border rounded px-2 py-1.5 text-sm focus:outline-none focus:border-accent"
                            autoFocus
                        />
                    </div>
                    <div className="flex-1 overflow-y-auto p-1">
                        <button
                            onClick={() => {
                                onChange('');
                                setIsOpen(false);
                                setSearch('');
                            }}
                            className="w-full text-left px-3 py-2 rounded flex items-center gap-2 hover:bg-oled-bg transition-colors text-text-secondary hover:text-text-primary"
                        >
                            <span className="w-5 h-5 flex items-center justify-center">×</span>
                            <span>Clear Selection</span>
                        </button>
                        {filteredGames.length > 0 ? (
                            filteredGames.map(game => (
                                <button
                                    key={game.id}
                                    onClick={() => {
                                        onChange(game.name);
                                        setIsOpen(false);
                                        setSearch('');
                                    }}
                                    className={`w-full text-left px-3 py-2 rounded flex items-center gap-2 hover:bg-oled-bg transition-colors ${selectedGame?.id === game.id ? 'bg-accent/10 text-accent' : 'text-text-secondary hover:text-text-primary'
                                        }`}
                                >
                                    <span className={selectedGame?.id === game.id ? 'text-accent' : 'text-text-secondary'}>{game.icon}</span>
                                    <span>{game.name}</span>
                                </button>
                            ))
                        ) : (
                            <div className="p-3 text-center text-xs text-text-secondary">
                                No games found
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
