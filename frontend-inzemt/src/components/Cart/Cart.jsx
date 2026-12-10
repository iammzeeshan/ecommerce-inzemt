import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useCart } from "../../context/useCart";
import { useProducts } from "../../data/useProducts";
import "./Cart.css";

function formatPrice(value) {
    return "₹" + value.toLocaleString("en-IN");
}

export default function CartDrawer() {
    const navigate = useNavigate();
    const { items, itemCount, isOpen, closeCart, changeQuantity, removeFromCart, syncProductStock } = useCart();
    const { products } = useProducts();
    const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const hasUnavailableStock = items.some((item) => {
        const stock = Number(item.stock);
        return !Number.isFinite(stock) || stock < 1 || Number(item.quantity) > stock;
    });

    useEffect(() => {
        syncProductStock(products);
    }, [items, products, syncProductStock]);

    useEffect(() => {
        if (!isOpen) return undefined;
        const closeOnEscape = (event) => {
            if (event.key === "Escape") closeCart();
        };
        window.addEventListener("keydown", closeOnEscape);
        document.body.classList.add("cart-is-open");
        return () => {
            window.removeEventListener("keydown", closeOnEscape);
            document.body.classList.remove("cart-is-open");
        };
    }, [isOpen, closeCart]);

    return (
        <>
            <button
                type="button"
                className={"cart-overlay" + (isOpen ? " cart-overlay--open" : "")}
                onClick={closeCart}
                aria-label="Close cart"
                tabIndex={isOpen ? 0 : -1}
                aria-hidden={!isOpen}
            />
            <aside
                className={"cart-panel" + (isOpen ? " cart-panel--open" : "")}
                role="dialog"
                aria-modal="true"
                aria-labelledby="cart-title"
                aria-hidden={!isOpen}
                inert={!isOpen ? "" : undefined}
            >
                <div className="cart-panel__header">
                    <div>
                        <p className="cart-panel__eyebrow">INZEMT · YOUR SELECTION</p>
                        <h2 id="cart-title">Your cart <span>({itemCount})</span></h2>
                    </div>
                    <button type="button" className="cart-panel__close" onClick={closeCart} aria-label="Close cart">
                        <i className="ri-close-line" aria-hidden="true" />
                    </button>
                </div>

                {items.length === 0 ? (
                    <div className="cart-empty">
                        <span className="cart-empty__icon" aria-hidden="true"><i className="ri-shopping-bag-3-line" /></span>
                        <h3>Your cart is empty</h3>
                        <p>Find a favourite from our botanical soap collection.</p>
                        <button type="button" className="cart-primary-button" onClick={closeCart}>Continue shopping</button>
                    </div>
                ) : (
                    <>
                        <div className="cart-panel__items">
                            {items.map((item) => (
                                <article className="cart-line" key={item.id}>
                                    <div className="cart-line__image"><img src={item.image} alt={item.title} /></div>
                                    <div className="cart-line__details">
                                        <div className="cart-line__top">
                                            <div>
                                                <p className="cart-line__category">{item.category || "BOTANICAL SOAP"}</p>
                                                <h3>{item.title}</h3>
                                            </div>
                                            <button type="button" className="cart-line__remove" onClick={() => removeFromCart(item.id)}>
                                                Remove
                                            </button>
                                        </div>
                                        <div className="cart-line__bottom">
                                            <div className="cart-quantity" aria-label={"Quantity: " + item.quantity}>
                                                <button type="button" onClick={() => changeQuantity(item.id, item.quantity - 1)} aria-label={"Decrease " + item.title + " quantity"}>−</button>
                                                <span>{item.quantity}</span>
                                                <button type="button" onClick={() => changeQuantity(item.id, item.quantity + 1)} disabled={!Number.isFinite(Number(item.stock)) || Number(item.stock) < 1 || Number(item.quantity) >= Number(item.stock)} aria-label={"Increase " + item.title + " quantity"}>+</button>
                                            </div>
                                            <strong>{formatPrice(item.price * item.quantity)}</strong>
                                        </div>
                                        {(
                                            <p className="cart-stock-note" role={!Number.isFinite(Number(item.stock)) || item.stockWasAdjusted || Number(item.stock) < 1 || Number(item.quantity) >= Number(item.stock) ? "status" : undefined}>
                                                {!Number.isFinite(Number(item.stock))
                                                    ? "Stock availability could not be loaded. Refresh before checkout."
                                                    : Number(item.stock) < 1
                                                    ? "This item is out of stock. Remove it before checkout."
                                                    : item.stockWasAdjusted
                                                        ? `Quantity was adjusted to the current stock limit of ${item.stock}.`
                                                        : Number(item.quantity) >= Number(item.stock)
                                                            ? `All ${item.stock} available units are in your cart.`
                                                            : `Stock limit: ${item.stock}. You can add ${Number(item.stock) - Number(item.quantity)} more.`}
                                            </p>
                                        )}
                                    </div>
                                </article>
                            ))}
                        </div>
                        <div className="cart-panel__footer">
                            <div className="cart-shipping"><i className="ri-truck-line" aria-hidden="true" /><span>Shipping is calculated at checkout.</span></div>
                            <div className="cart-subtotal"><span>Subtotal</span><strong>{formatPrice(subtotal)}</strong></div>
                            <p className="cart-tax-note">Taxes and delivery are confirmed at checkout.</p>
                            {hasUnavailableStock && <p className="cart-stock-warning" role="alert">Stock could not be confirmed for one or more items. Refresh the shop or remove those items before checkout.</p>}
                            <button type="button" className="cart-primary-button" disabled={hasUnavailableStock} onClick={() => { closeCart(); navigate("/checkout"); }}>
                                Checkout <i className="ri-arrow-right-line" aria-hidden="true" />
                            </button>
                            <p className="cart-checkout-note">Continue with delivery and payment details.</p>
                        </div>
                    </>
                )}
            </aside>
        </>
    );
}
