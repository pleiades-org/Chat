import { useState, useCallback, useEffect } from 'react';

const FAVORITES_KEY = 'gif_favorites';

export interface SavedGif {
    url: string;
    previewUrl: string;
    title: string;
}

export function useGifFavourites() {
    const [favorites, setFavorites] = useState<SavedGif[]>(() => {
        try {
            const saved = localStorage.getItem(FAVORITES_KEY);
            return saved ? JSON.parse(saved) : [];
        } catch {
            return [];
        }
    });

    useEffect(() => {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
    }, [favorites]);

    const isFavorited = useCallback((url: string) => {
        return favorites.some(f => f.url === url);
    }, [favorites]);

    const toggleFavorite = useCallback((gif: SavedGif) => {
        setFavorites(prev => {
            const exists = prev.some(f => f.url === gif.url);
            if (exists) {
                return prev.filter(f => f.url !== gif.url);
            } else {
                return [...prev, gif];
            }
        });
    }, []);

    return {
        favorites,
        isFavorited,
        toggleFavorite
    };
}
