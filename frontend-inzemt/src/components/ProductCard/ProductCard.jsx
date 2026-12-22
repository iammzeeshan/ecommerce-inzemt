
import { Link } from 'react-router-dom';

const ProductCard = ({ product, fromServer = true, cartQuantity = 0, onAddToCart, isWishlisted = false, onToggleWishlist }) => {
    const { title, description, image, price } = product;
    const stock = Number(product.stock);
    const hasKnownStock = Number.isFinite(stock);
    const stockLimit = hasKnownStock ? Math.max(0, Math.floor(stock)) : 0;
    const quantityInCart = Math.max(0, Number(cartQuantity) || 0);
    const stockLimitReached = hasKnownStock && quantityInCart >= stockLimit;
    const outOfStock = hasKnownStock && stockLimit < 1;
    const stockUnavailable = !hasKnownStock;

    return (
        <article className="relative flex min-h-64 flex-col overflow-hidden bg-[#F8F8F8] p-6 sm:p-8">
            <div className="relative z-10 max-w-[68%]">
                <p className="mb-2 text-xs font-semibold tracking-[0.15em] text-gray-500">
                    {product.category}
                </p>
                <h2 className="text-xl font-bold text-black"><Link className="hover:underline focus-visible:underline" to={'/shop/' + product.id}>{title}</Link></h2>
                <p className="mt-2 text-sm leading-6 text-gray-600">{description}</p>
                {fromServer && <Link to={'/shop/' + product.id + '#reviews'} className="mt-2 inline-flex flex-wrap items-center gap-1 text-sm font-semibold text-[#a9510b] underline-offset-4 hover:underline" aria-label={'Read reviews for ' + title}>
                    <span aria-hidden="true" className="tracking-tight">{[1, 2, 3, 4, 5].map((star) => <span key={star} className={star <= Math.round(product.rating || 0) ? '' : 'text-gray-300'}>★</span>)}</span>
                    <span>{product.numReviews ? `${Number(product.rating).toFixed(1)} · ${product.numReviews} ${product.numReviews === 1 ? 'review' : 'reviews'}` : 'No reviews yet'}</span>
                </Link>}
                {(
                    <p className={outOfStock || stockLimitReached || stockUnavailable ? "mt-2 text-xs font-medium text-[#9b4b24]" : "mt-2 text-xs font-medium text-[#6b665f]"} role={stockLimitReached || stockUnavailable ? "status" : undefined}>
                        {stockUnavailable
                            ? "Stock availability could not be loaded. Refresh the shop before adding this item."
                            : outOfStock
                            ? "Out of stock."
                            : stockLimitReached
                                ? `All ${stockLimit} available units are in your cart. No more can be added.`
                                : `Only ${stockLimit} in stock. You can add ${Math.max(0, stockLimit - quantityInCart)} more to your cart.`}
                    </p>
                )}
                <Link className="mt-3 inline-block text-sm font-semibold text-[#a9510b] underline underline-offset-4" to={'/shop/' + product.id}>View product details</Link>
            </div>
            <Link to={'/shop/' + product.id} aria-label={'View ' + title} className="absolute right-4 top-5 h-36 w-32 sm:right-6 sm:h-40 sm:w-36">
                <img src={image} alt="" className="h-full w-full object-contain" />
            </Link>
            <button
                type="button"
                onClick={() => onToggleWishlist?.(product)}
                aria-label={(isWishlisted ? "Remove " : "Save ") + title + (isWishlisted ? " from wishlist" : " to wishlist")}
                aria-pressed={isWishlisted}
                title={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}
                className="absolute right-3 top-3 z-20 grid h-11 w-11 place-items-center rounded-full border border-gray-200 bg-white/95 text-xl text-[#292929] shadow-sm transition hover:border-[#FB9F36] hover:text-[#e88922] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FB9F36] sm:right-4 sm:top-4"
            >
                <i className={isWishlisted ? "ri-heart-fill text-[#e88922]" : "ri-heart-line"} aria-hidden="true" />
            </button>
            <div className="mt-auto flex items-center justify-between gap-3 pt-7">
                <span className="text-base font-semibold text-black">₹{price.toLocaleString("en-IN")}</span>
                <button
                    type="button"
                    disabled={stockUnavailable || outOfStock || stockLimitReached}
                    onClick={() => onAddToCart(product)}
                    aria-label={stockUnavailable ? "Stock availability for " + title + " is unknown" : outOfStock ? title + " is out of stock" : stockLimitReached ? "Available stock for " + title + " is already in your cart" : "Add " + title + " to cart"}
                    className="inline-flex min-h-11 items-center gap-2 bg-[#FB9F36] px-4 text-sm font-semibold text-white transition hover:bg-[#e88922] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FB9F36] disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600 disabled:opacity-70"
                >
                    <i className="ri-shopping-bag-3-line" aria-hidden="true"></i>
                    <span className="hidden sm:inline">{stockUnavailable ? "STOCK UNAVAILABLE" : outOfStock ? "OUT OF STOCK" : stockLimitReached ? "MAX IN CART" : "ADD TO CART"}</span>
                    <span className="sm:hidden">{stockUnavailable || outOfStock ? "SOLD OUT" : stockLimitReached ? "MAX" : "ADD"}</span>
                </button>
            </div>
        </article>
    );
};

export default ProductCard;
