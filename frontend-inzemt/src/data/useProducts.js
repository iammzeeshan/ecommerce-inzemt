import { useCallback, useEffect, useState } from "react";
import { API_BASE_URL } from "../api";

let cache = null;
let inflight = null;

export function invalidateProductsCache() {
    cache = null;
    inflight = null;
}

// DB product -> the shape the shop components already use.
function toShopProduct(product) {
    return {
        id: String(product._id),
        title: product.name,
        description: product.description || "",
        image: product.imageUrl,
        category: product.category || "",
        price: Number(product.price),
        stock: Number(product.stock),
        rating: Number(product.rating) || 0,
        numReviews: Number(product.numReviews) || 0,
    };
}

function loadCatalog() {
    if (cache) return Promise.resolve(cache);
    if (!inflight) {
        inflight = fetch(`${API_BASE_URL}/api/products`)
            .then(async (response) => {
                if (!response.ok) throw new Error("Products could not be loaded.");
                const data = await response.json();
                const list = (Array.isArray(data) ? data : []).map(toShopProduct);
                if (!list.length) throw new Error("No products in the database yet.");
                cache = list;
                return list;
            })
            .finally(() => { inflight = null; });
    }
    return inflight;
}

// Real products from MongoDB (so checkout charges database prices).
// While loading, or if the API is unreachable / empty, the built-in catalogue is
// shown so the page is never blank; `fromServer` tells you which one you have.
export function useProducts() {
    const [attempt, setAttempt] = useState(0);
    const [state, setState] = useState(() => ({
        products: cache || [],
        loading: !cache,
        fromServer: Boolean(cache),
        error: "",
    }));
    const retry = useCallback(() => {
        invalidateProductsCache();
        setState((current) => ({ ...current, loading: true, error: "" }));
        setAttempt((value) => value + 1);
    }, []);

    useEffect(() => {
        let active = true;
        loadCatalog()
            .then((list) => active && setState({ products: list, loading: false, fromServer: true, error: "" }))
            .catch((failure) => active && setState({
                products: [],
                loading: false,
                fromServer: false,
                error: failure.message || "Products could not be loaded.",
            }));
        return () => { active = false; };
    }, [attempt]);

    return { ...state, retry };
}
