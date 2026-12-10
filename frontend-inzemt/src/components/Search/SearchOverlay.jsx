import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useProducts } from "../../data/useProducts";
import { useCart } from "../../context/useCart";
import { useAuth } from "../../context/AuthContext";
import { queueWishlistForAuth, useWishlist } from "../../context/WishlistContext";
import "./SearchOverlay.css";

function formatPrice(value) {
    return "₹" + value.toLocaleString("en-IN");
}

export default function SearchOverlay({ open, onClose }) {
    const [query, setQuery] = useState("");
    const inputRef = useRef(null);
    const { addToCart } = useCart();
    const { products } = useProducts();
    const { session } = useAuth();
    const { isWishlisted, toggleWishlist } = useWishlist();
    const navigate = useNavigate();
    const location = useLocation();

    const results = useMemo(() => {
        const normalizedQuery = query.trim().toLocaleLowerCase();
        if (!normalizedQuery) return products;

        return products.filter((product) => {
            const searchableText = [
                product.title,
                product.category || "",
                product.description || "",
            ].join(" ").toLocaleLowerCase();
            return searchableText.includes(normalizedQuery);
        });
    }, [query, products]);

    useEffect(() => {
        if (!open) return undefined;
        inputRef.current?.focus();

        const closeOnEscape = (event) => {
            if (event.key === "Escape") onClose();
        };
        window.addEventListener("keydown", closeOnEscape);
        document.body.classList.add("search-is-open");

        return () => {
            window.removeEventListener("keydown", closeOnEscape);
            document.body.classList.remove("search-is-open");
        };
    }, [open, onClose]);

    function addResultToCart(product) {
        addToCart(product);
        onClose();
    }

    function toggleResultWishlist(product) {
        if (!session) {
            queueWishlistForAuth(product);
            onClose();
            navigate("/profile", {
                state: { returnTo: location.pathname + location.search + location.hash, authMode: "login" },
            });
            return;
        }
        toggleWishlist(product);
    }

    return (
        <div className={"search-layer" + (open ? " search-layer--open" : "")} aria-hidden={!open} inert={!open ? "" : undefined}>
            <button className="search-backdrop" type="button" onClick={onClose} aria-label="Close search" tabIndex={open ? 0 : -1} />
            <section className="search-panel" role="dialog" aria-modal="true" aria-labelledby="search-title">
                <div className="search-panel__header">
                    <div>
                        <p className="search-panel__eyebrow">INZEMT · PRODUCT SEARCH</p>
                        <h2 id="search-title">Find your soap</h2>
                    </div>
                    <button type="button" className="search-panel__close" onClick={onClose} aria-label="Close search">
                        <i className="ri-close-line" aria-hidden="true" />
                    </button>
                </div>

                <label className="search-input-wrap" htmlFor="product-search">
                    <i className="ri-search-2-line" aria-hidden="true" />
                    <input
                        ref={inputRef}
                        id="product-search"
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Search citrus, rose, papaya, sandal..."
                        autoComplete="off"
                    />
                    {query && (
                        <button type="button" onClick={() => setQuery("")} aria-label="Clear search">
                            <i className="ri-close-circle-line" aria-hidden="true" />
                        </button>
                    )}
                </label>

                <div className="search-results-heading">
                    <span>{query.trim() ? "MATCHING SOAPS" : "ALL SOAPS"}</span>
                    <span>{results.length} {results.length === 1 ? "soap" : "soaps"}</span>
                </div>

                {results.length > 0 ? (
                    <div className="search-results">
                        {results.map((product) => (
                            <article className="search-result" key={product.id}>
                                <Link className="search-result__link" to={"/shop#product-" + product.id} onClick={onClose}>
                                    <span className="search-result__image"><img src={product.image} alt="" /></span>
                                    <span className="search-result__copy">
                                        <span className="search-result__category">{product.category || "BOTANICAL SOAP"}</span>
                                        <strong>{product.title}</strong>
                                        <span className="search-result__description">{product.description}</span>
                                    </span>
                                    <span className="search-result__price">{formatPrice(product.price)}</span>
                                </Link>
                                <button
                                    type="button"
                                    className="search-result__add"
                                    onClick={() => addResultToCart(product)}
                                    aria-label={"Add " + product.title + " to cart"}
                                >
                                    <i className="ri-add-line" aria-hidden="true" />
                                </button>
                                <button
                                    type="button"
                                    className={isWishlisted(product.id) ? "search-result__wishlist search-result__wishlist--saved" : "search-result__wishlist"}
                                    onClick={() => toggleResultWishlist(product)}
                                    aria-label={(isWishlisted(product.id) ? "Remove " : "Save ") + product.title + " " + (isWishlisted(product.id) ? "from" : "to") + " wishlist"}
                                    aria-pressed={isWishlisted(product.id)}
                                >
                                    <i className={isWishlisted(product.id) ? "ri-heart-fill" : "ri-heart-line"} aria-hidden="true" />
                                </button>
                            </article>
                        ))}
                    </div>
                ) : (
                    <div className="search-no-results">
                        <i className="ri-search-eye-line" aria-hidden="true" />
                        <h3>No soaps found</h3>
                        <p>Try a product name or ingredient like rose, orange, papaya, or sandal.</p>
                    </div>
                )}
            </section>
        </div>
    );
}
