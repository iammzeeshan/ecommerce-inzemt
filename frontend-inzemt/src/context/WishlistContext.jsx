/* This context module intentionally exports helper functions beside its provider. */
/* eslint-disable react-refresh/only-export-components, react-hooks/set-state-in-effect */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';

const WishlistContext = createContext(null);
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const PENDING_WISHLIST_KEY = 'inzemt-pending-wishlist';

export function queueWishlistForAuth(product) {
    try {
        sessionStorage.setItem(PENDING_WISHLIST_KEY, JSON.stringify({ product, createdAt: Date.now() }));
    } catch {
        // The sign-in flow still works if session storage is unavailable.
    }
}

function addPendingWishlistItem(items) {
    try {
        const pending = JSON.parse(sessionStorage.getItem(PENDING_WISHLIST_KEY) || 'null');
        sessionStorage.removeItem(PENDING_WISHLIST_KEY);
        if (!pending?.product || Date.now() - pending.createdAt > 30 * 60 * 1000) return items;
        if (items.some((item) => String(item.id) === String(pending.product.id))) return items;
        return [...items, { ...pending.product, quantity: 1 }];
    } catch {
        return items;
    }
}

function userWishlistKey(userId) {
    return `inzemt-wishlist:${userId}`;
}

function readSavedWishlist(userId) {
    try {
        return JSON.parse(localStorage.getItem(userWishlistKey(userId)) || '[]');
    } catch {
        return [];
    }
}

export function WishlistProvider({ children }) {
    const { session } = useAuth();
    const userId = session?.user?._id || '';
    const [items, setItems] = useState([]);
    const [loadedFor, setLoadedFor] = useState('');

    useEffect(() => {
        let active = true;
        setLoadedFor('');
        if (!userId || !session?.token) {
            setItems([]);
            return () => { active = false; };
        }

        const cached = readSavedWishlist(userId);
        setItems(cached);
        fetch(`${API_BASE_URL}/api/customer-data/wishlist`, {
            headers: { Authorization: `Bearer ${session.token}` },
        })
            .then(async (response) => {
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(data.message || 'Wishlist could not be loaded.');
                return Array.isArray(data.items) ? data.items : [];
            })
            .then((savedItems) => {
                if (active) setItems(addPendingWishlistItem(savedItems));
            })
            .catch(() => {
                if (active) setItems(addPendingWishlistItem(cached));
            })
            .finally(() => {
                if (active) setLoadedFor(userId);
            });

        return () => { active = false; };
    }, [userId, session?.token]);

    useEffect(() => {
        if (!userId || loadedFor !== userId) return;
        localStorage.setItem(userWishlistKey(userId), JSON.stringify(items));
        fetch(`${API_BASE_URL}/api/customer-data/wishlist`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${session.token}`,
            },
            body: JSON.stringify({ items }),
        }).catch(() => {});
    }, [items, loadedFor, session?.token, userId]);

    const isWishlisted = useCallback((productId) =>
        items.some((item) => String(item.id) === String(productId)), [items]);

    const toggleWishlist = useCallback((product) => {
        if (!userId) return false;
        setItems((current) => current.some((item) => String(item.id) === String(product.id))
            ? current.filter((item) => String(item.id) !== String(product.id))
            : [...current, { ...product, quantity: 1 }]);
        return true;
    }, [userId]);

    const value = useMemo(() => ({ items, isWishlisted, toggleWishlist }), [items, isWishlisted, toggleWishlist]);
    return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}

export function useWishlist() {
    const context = useContext(WishlistContext);
    if (!context) throw new Error('useWishlist must be used inside WishlistProvider');
    return context;
}
