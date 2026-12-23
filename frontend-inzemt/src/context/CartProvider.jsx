/* These effects hydrate signed-in and guest carts after the account changes. */
/* eslint-disable react-hooks/set-state-in-effect */
import { useCallback, useEffect, useState } from "react";
import { CartContext } from "./CartContext";
import { readAuthSession, useAuth } from "./AuthContext";

const GUEST_STORAGE_KEY = "inzemt-cart";
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

function userStorageKey(userId) {
    return `inzemt-cart:${userId}`;
}

function readCart() {
    try {
        const saved = window.localStorage.getItem(GUEST_STORAGE_KEY);
        const parsed = saved ? JSON.parse(saved) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function readUserCart(userId) {
    try {
        const parsed = JSON.parse(window.localStorage.getItem(userStorageKey(userId)) || "[]");
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function mergeCarts(primary, incoming) {
    const merged = new Map(primary.map((item) => [String(item.id), { ...item }]));
    incoming.forEach((item) => {
        const key = String(item.id);
        const current = merged.get(key);
        merged.set(key, current
            ? { ...current, quantity: Math.min(1000000, current.quantity + item.quantity) }
            : { ...item });
    });
    return [...merged.values()];
}

function readInitialCart() {
    const userId = readAuthSession()?.user?._id;
    return userId ? readUserCart(userId) : readCart();
}

export function CartProvider({ children }) {
    const { session } = useAuth();
    const userId = session?.user?._id || "";
    const [items, setItems] = useState(readInitialCart);
    const [loadedFor, setLoadedFor] = useState(() => userId ? "" : "guest");
    const [isOpen, setIsOpen] = useState(false);

    useEffect(() => {
        let active = true;
        if (!userId || !session?.token) {
            setItems(readCart());
            setLoadedFor("guest");
            return () => { active = false; };
        }

        setLoadedFor("");
        const guestItems = readCart();
        const cachedItems = readUserCart(userId);
        setItems(cachedItems);
        fetch(`${API_BASE_URL}/api/customer-data/cart`, {
            headers: { Authorization: `Bearer ${session.token}` },
        })
            .then(async (response) => {
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(data.message || "Cart could not be loaded.");
                return Array.isArray(data.items) ? data.items : [];
            })
            .then((savedItems) => {
                if (!active) return;
                const merged = mergeCarts(savedItems, guestItems);
                setItems(merged);
                setLoadedFor(userId);
                window.localStorage.removeItem(GUEST_STORAGE_KEY);
            })
            .catch(() => {
                if (!active) return;
                setItems(mergeCarts(cachedItems, guestItems));
                setLoadedFor(userId);
                window.localStorage.removeItem(GUEST_STORAGE_KEY);
            });

        return () => { active = false; };
    }, [session?.token, userId]);

    useEffect(() => {
        if (userId) {
            if (loadedFor !== userId || !session?.token) return undefined;
            try {
                window.localStorage.setItem(userStorageKey(userId), JSON.stringify(items));
            } catch {
                // The server copy still saves signed-in carts.
            }

            const timer = window.setTimeout(() => {
                fetch(`${API_BASE_URL}/api/customer-data/cart`, {
                    method: "PUT",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${session.token}`,
                    },
                    body: JSON.stringify({ items }),
                }).catch(() => {});
            }, 250);
            return () => window.clearTimeout(timer);
        }

        if (loadedFor === "guest") {
            try {
                window.localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(items));
            } catch {
                // Cart actions still work for this session if storage is unavailable.
            }
        }
        return undefined;
    }, [items, loadedFor, session?.token, userId]);

    const openCart = useCallback(() => setIsOpen(true), []);
    const closeCart = useCallback(() => setIsOpen(false), []);
    const addToCart = useCallback((product) => {
        const stock = Number(product.stock);
        const hasKnownStock = Number.isFinite(stock);
        if (!hasKnownStock) return;
        const maxQuantity = Math.min(1000000, Math.max(0, Math.floor(stock)));
        if (maxQuantity < 1) return;
        setItems((currentItems) => {
            const existing = currentItems.find((item) => String(item.id) === String(product.id));
            if (existing) {
                return currentItems.map((item) =>
                    String(item.id) === String(product.id)
                        ? { ...item, ...product, stock: hasKnownStock ? maxQuantity : item.stock, quantity: Math.min(maxQuantity, item.quantity + 1), stockWasAdjusted: false }
                        : item,
                );
            }
            return [...currentItems, { ...product, stock: hasKnownStock ? maxQuantity : product.stock, quantity: 1 }];
        });
        setIsOpen(true);
    }, []);
    const changeQuantity = useCallback((productId, quantity) => {
        if (quantity < 1) {
            setItems((currentItems) => currentItems.filter((item) => String(item.id) !== String(productId)));
            return;
        }
        setItems((currentItems) => currentItems.map((item) => {
            if (String(item.id) !== String(productId)) return item;
            const stock = Number(item.stock);
            if (quantity > item.quantity && !Number.isFinite(stock)) return item;
            const maxQuantity = Number.isFinite(stock) ? Math.min(1000000, Math.max(0, Math.floor(stock))) : 1000000;
            if (maxQuantity < 1) return item;
            return { ...item, quantity: Math.min(maxQuantity, Math.max(1, Math.floor(quantity))), stockWasAdjusted: false };
        }));
    }, []);
    const removeFromCart = useCallback((productId) => {
        setItems((currentItems) => currentItems.filter((item) => String(item.id) !== String(productId)));
    }, []);

    const syncProductStock = useCallback((products) => {
        const stockById = new Map((Array.isArray(products) ? products : [])
            .filter((product) => Number.isFinite(Number(product.stock)))
            .map((product) => [String(product.id), Math.min(1000000, Math.max(0, Math.floor(Number(product.stock))))]));
        if (!stockById.size) return;

        setItems((currentItems) => {
            let changed = false;
            const nextItems = currentItems.map((item) => {
                const id = String(item.id);
                if (!stockById.has(id)) return item;
                const stock = stockById.get(id);
                const previousQuantity = Math.max(1, Number(item.quantity) || 1);
                const quantity = stock > 0 ? Math.min(previousQuantity, stock) : previousQuantity;
                const stockWasAdjusted = Boolean(item.stockWasAdjusted) || previousQuantity > stock;
                if (Number(item.stock) === stock && item.quantity === quantity && Boolean(item.stockWasAdjusted) === stockWasAdjusted) return item;
                changed = true;
                return { ...item, stock, quantity, stockWasAdjusted };
            });
            return changed ? nextItems : currentItems;
        });
    }, []);

    const removePurchasedItems = useCallback((purchasedItems) => {
        const remaining = (Array.isArray(purchasedItems) ? purchasedItems : []).map((item) => ({
            id: String(item.id ?? item.productId ?? ''),
            name: String(item.title ?? item.name ?? '').trim().replace(/[.\s]+$/, '').replace(/\s+/g, ' ').toLowerCase(),
            quantity: Number(item.quantity) || 0,
        }));
        setItems((currentItems) => currentItems.flatMap((item) => {
            const id = String(item.id ?? '');
            const name = String(item.title ?? item.name ?? '').trim().replace(/[.\s]+$/, '').replace(/\s+/g, ' ').toLowerCase();
            const purchase = remaining.find((line) => line.quantity > 0 && line.id && line.id === id)
                || remaining.find((line) => line.quantity > 0 && line.name && line.name === name);
            if (!purchase) return [item];
            const quantity = Number(item.quantity) || 0;
            const consumed = Math.min(quantity, purchase.quantity);
            purchase.quantity -= consumed;
            const left = quantity - consumed;
            return left > 0 ? [{ ...item, quantity: left }] : [];
        }));
    }, []);

    const clearCart = useCallback(() => setItems([]), []);

    const itemCount = items.reduce((total, item) => total + item.quantity, 0);

    return (
        <CartContext.Provider value={{
            items,
            itemCount,
            isOpen,
            addToCart,
            changeQuantity,
            syncProductStock,
            removeFromCart,
            removePurchasedItems,
            clearCart,
            openCart,
            closeCart,
        }}>
            {children}
        </CartContext.Provider>
    );
}
