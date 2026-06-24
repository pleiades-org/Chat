import { useState } from 'react';
import { GiphyFetch } from '@giphy/js-fetch-api';
import { Grid } from '@giphy/react-components';
import { useGifFavourites } from '../hooks/useGifFavourites';

interface GifPickerProps {
    onSelect: (gifUrl: string) => void;
    onClose: () => void;
    position?: 'above' | 'below';
}

const GIPHY_API_KEY = import.meta.env.VITE_GIPHY_API_KEY;
// Initialize GiphyFetch only if key exists
const gf = GIPHY_API_KEY ? new GiphyFetch(GIPHY_API_KEY) : null;

export default function GifPicker({ onSelect, onClose, position = 'above' }: GifPickerProps) {
    const [search, setSearch] = useState('');
    const [activeTab, setActiveTab] = useState<'trending' | 'favorites'>('trending');
    const { favorites, isFavorited, toggleFavorite } = useGifFavourites();

    const fetchGifs = (offset: number) => {
        if (!gf) return Promise.resolve({ data: [], pagination: { total_count: 0, count: 0, offset: 0 }, meta: { status: 200, msg: 'OK', response_id: '' } });

        if (search.trim()) {
            return gf.search(search, { offset, limit: 10 });
        } else {
            return gf.trending({ offset, limit: 10 });
        }
    };

    const handleToggleFavorite = (gifUrl: string, previewUrl: string, title: string) => {
        toggleFavorite({ url: gifUrl, previewUrl, title });
    };

    const positionClasses = position === 'below'
        ? 'top-full left-0 mt-3'
        : 'bottom-full right-0 mb-0';

    return (
        <div className={`absolute ${positionClasses} w-[400px] bg-oled-bg border border-oled-border shadow-2xl overflow-hidden z-50 flex flex-col h-[500px]`}>
            {/* Tabs */}
            <div className="flex border-b border-white/10">
                <button
                    onClick={() => setActiveTab('trending')}
                    className={`flex-1 px-4 py-2 text-sm font-medium transition-colors ${activeTab === 'trending'
                        ? 'text-accent border-b-2 border-accent bg-accent/5'
                        : 'text-text-secondary hover:text-text-primary'
                        }`}
                >
                    {search ? 'Search' : 'Trending'}
                </button>
                <button
                    onClick={() => setActiveTab('favorites')}
                    className={`flex-1 px-4 py-2 text-sm font-medium transition-colors flex items-center justify-center gap-1.5 ${activeTab === 'favorites'
                        ? 'text-accent border-b-2 border-accent bg-accent/5'
                        : 'text-text-secondary hover:text-text-primary'
                        }`}
                >
                    <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M3.172 5.172a4 4 0 015.656 0L10 6.343l1.172-1.171a4 4 0 115.656 5.656L10 17.657l-6.828-6.829a4 4 0 010-5.656z" clipRule="evenodd" />
                    </svg>
                    Favorites {favorites.length > 0 && `(${favorites.length})`}
                </button>
            </div>

            {/* Search (only in trending tab) */}
            {activeTab === 'trending' && (
                <div className="p-3 border-b border-oled-border">
                    <input
                        type="text"
                        placeholder="Search Giphy..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="w-full bg-oled-bg border border-oled-border rounded px-3 py-1.5 text-sm focus:outline-none focus:border-accent"
                        autoFocus
                    />
                </div>
            )}

            <div className="flex-1 overflow-y-auto p-2 [&::-webkit-scrollbar]:hidden">
                {activeTab === 'favorites' ? (
                    favorites.length === 0 ? (
                        <div className="text-center text-text-secondary p-8 text-sm">
                            <svg className="w-12 h-12 mx-auto mb-3 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                            </svg>
                            <p className="font-medium mb-1">No favorites yet</p>
                            <p className="text-xs opacity-70">Click the heart on a GIF to save it</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 gap-1.5">
                            {favorites.map((gif, idx) => (
                                <div key={idx} className="relative group overflow-hidden cursor-pointer aspect-video bg-oled-bg">
                                    <img
                                        src={gif.previewUrl}
                                        alt={gif.title}
                                        className="w-full h-full object-cover hover:scale-110 transition-transform duration-200"
                                        onClick={() => onSelect(gif.url)}
                                    />
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            handleToggleFavorite(gif.url, gif.previewUrl, gif.title);
                                        }}
                                        className="absolute top-1 right-1 p-1 bg-black/30 rounded-full opacity-0 group-hover:opacity-100 transition-opacity text-danger"
                                        title="Remove from favorites"
                                    >
                                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                                            <path fillRule="evenodd" d="M3.172 5.172a4 4 0 015.656 0L10 6.343l1.172-1.171a4 4 0 115.656 5.656L10 17.657l-6.828-6.829a4 4 0 010-5.656z" clipRule="evenodd" />
                                        </svg>
                                    </button>
                                </div>
                            ))}
                        </div>
                    )
                ) : !GIPHY_API_KEY ? (
                    <div className="text-center text-text-secondary p-4 text-xs">
                        <p>No Giphy API Key found.</p>
                        <p>Please add VITE_GIPHY_API_KEY to .env.local</p>
                    </div>
                ) : (
                    <div className="gif-picker-grid [&_img]:rounded-none">
                    <Grid
                        width={384}
                        columns={2}
                        gutter={6}
                        fetchGifs={fetchGifs}
                        key={search} // Force re-render on search change to reset grid
                        onGifClick={(gif, e) => {
                            e.preventDefault();
                            onSelect(gif.images.original.url);
                        }}
                        noLink={true}
                        hideAttribution={true}
                        overlay={({ gif }) => (
                            <button
                                onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    handleToggleFavorite(
                                        gif.images.original.url,
                                        gif.images.fixed_width_small.url,
                                        gif.title || ''
                                    );
                                }}
                                className={`absolute top-1 right-1 p-1.5 rounded-full transition-all ${isFavorited(gif.images.original.url)
                                    ? 'bg-danger text-white'
                                    : 'bg-black/30 text-white/80 hover:text-white hover:bg-black/70'
                                    }`}
                                title={isFavorited(gif.images.original.url) ? 'Remove from favorites' : 'Add to favorites'}
                            >
                                <svg className="w-4 h-4" fill={isFavorited(gif.images.original.url) ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                                </svg>
                            </button>
                        )}
                    />
                    </div>
                )}
            </div>

            <div className="p-2 border-t border-oled-border bg-oled-bg/50">
                <div className="flex justify-between items-center px-1">
                    <img src="https://developers.giphy.com/branch/master/static/header-logo-0fec0225d189bc0eae27dac3e3770582.gif" alt="Powered by Giphy" className="h-4" />
                </div>
            </div>

            {/* Backdrop for closing */}
            <div
                className="fixed inset-0 -z-10"
                onClick={onClose}
            ></div>
        </div>
    );
}
