import ProductCard from "../ProductCard/ProductCard";
import { useCart } from "../../context/useCart";
import { useProducts } from "../../data/useProducts";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { queueWishlistForAuth, useWishlist } from "../../context/WishlistContext";

const Shop = () => {
    const { addToCart, items: cartItems } = useCart();
    const { products } = useProducts();
    const { session } = useAuth();
    const { isWishlisted, toggleWishlist } = useWishlist();
    const navigate = useNavigate();
    const location = useLocation();

    function handleWishlist(product) {
        if (!session) {
            queueWishlistForAuth(product);
            navigate("/profile", {
                state: { returnTo: location.pathname + location.search + location.hash, authMode: "login" },
            });
            return;
        }
        toggleWishlist(product);
    }

    return (
        <main className="w-full min-h-screen bg-white">
            <section className="w-full py-12 sm:py-14 md:py-16">
                <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-8 lg:px-12">
                    <div className="w-full text-center mb-10 sm:mb-12 md:mb-14">
                        <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-black tracking-wide">
                            OUR PRODUCTS
                        </h1>
                    </div>
                    <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-6 md:gap-8 lg:gap-10 items-stretch">
                        {products.map((product) => (
                            <div id={"product-" + product.id} key={product.id} className="w-full min-w-0 flex scroll-mt-8">
                                <div className="w-full">
                                    <ProductCard product={product} cartQuantity={cartItems.find((item) => String(item.id) === String(product.id))?.quantity || 0} onAddToCart={addToCart} isWishlisted={isWishlisted(product.id)} onToggleWishlist={handleWishlist} />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </section>
        </main>
    );
};

export default Shop;
