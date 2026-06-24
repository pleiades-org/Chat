import { useState, useEffect, useCallback } from 'react';

const STORAGE_KEY = 'pleiades_favourites';

export function useFavourites() {
    const [favourites, setFavourites] = useState<string[]>(() => {
        try {
            const stored = localStorage.getItem(STORAGE_KEY);
            return stored ? JSON.parse(stored) : [];
        } catch {
            return [];
        }
    });

    // Persist to localStorage whenever favourites change
    useEffect(() => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(favourites));
    }, [favourites]);

    const toggleFavourite = useCallback((postId: bigint) => {
        const idStr = postId.toString();
        setFavourites(prev => {
            if (prev.includes(idStr)) {
                return prev.filter(id => id !== idStr);
            } else {
                return [...prev, idStr];
            }
        });
    }, []);

    const isFavourite = useCallback((postId: bigint) => {
        return favourites.includes(postId.toString());
    }, [favourites]);

    const addFavourite = useCallback((postId: bigint) => {
        const idStr = postId.toString();
        setFavourites(prev => {
            if (prev.includes(idStr)) return prev;
            return [...prev, idStr];
        });
    }, []);

    const removeFavourite = useCallback((postId: bigint) => {
        const idStr = postId.toString();
        setFavourites(prev => prev.filter(id => id !== idStr));
    }, []);

    return {
        favourites,
        toggleFavourite,
        isFavourite,
        addFavourite,
        removeFavourite,
    };
}
