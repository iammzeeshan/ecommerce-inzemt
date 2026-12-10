import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/useCart';
import { useWishlist } from '../../context/WishlistContext';

function Wishlist() {
    const { session } = useAuth();
    const { items, toggleWishlist } = useWishlist();
    const { addToCart } = useCart();
    const navigate = useNavigate();

    if (!session) {
        return (
            <main className="min-h-[65vh] bg-[#f6f6f4] px-4 py-12 sm:py-16">
                <section className="mx-auto max-w-lg border border-gray-200 bg-white p-6 text-center shadow-sm sm:p-10">
                    <i className="ri-heart-line text-4xl text-[#e88922]" aria-hidden="true" />
                    <h1 className="mt-4 text-3xl font-semibold text-[#292929]">Your wishlist</h1>
                    <p className="mt-3 text-sm leading-6 text-[#666]">Sign in or create an account to save products to your wishlist.</p>
                    <div className="mt-7 grid gap-3 sm:grid-cols-2">
                        <button type="button" onClick={() => navigate('/profile', { state: { returnTo: '/wishlist', authMode: 'login' } })} className="min-h-12 bg-[#292929] px-5 text-sm font-semibold text-white hover:bg-[#e88922]">Sign in</button>
                        <button type="button" onClick={() => navigate('/profile', { state: { returnTo: '/wishlist', authMode: 'register' } })} className="min-h-12 border border-[#292929] px-5 text-sm font-semibold text-[#292929] hover:border-[#e88922] hover:text-[#e88922]">Create account</button>
                    </div>
                </section>
            </main>
        );
    }

    return (
        <main className="min-h-[65vh] bg-white px-4 py-10 sm:px-6 sm:py-14 md:px-10">
            <section className="mx-auto max-w-7xl">
                <p className="text-[10px] font-bold tracking-[.16em] text-gray-500">INZEMT · YOUR SAVED PRODUCTS</p>
                <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
                    <h1 className="text-3xl font-semibold text-[#292929] sm:text-4xl">Wishlist</h1>
                    <span className="text-sm text-gray-500">{items.length} {items.length === 1 ? 'product' : 'products'}</span>
                </div>

                {items.length ? (
                    <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        {items.map((product) => (
                            <article key={product.id} className="relative flex min-h-60 flex-col overflow-hidden border border-gray-200 bg-[#f8f8f8] p-5 sm:p-6">
                                <button type="button" onClick={() => toggleWishlist(product)} aria-label={'Remove ' + product.title + ' from wishlist'} className="absolute right-3 top-3 z-10 grid h-11 w-11 place-items-center rounded-full border border-[#f2c18a] bg-white text-xl text-[#e88922]">
                                    <i className="ri-heart-fill" aria-hidden="true" />
                                </button>
                                <div className="relative z-[1] max-w-[68%]">
                                    <p className="mb-2 text-xs font-semibold tracking-[.12em] text-gray-500">{product.category}</p>
                                    <h2 className="text-lg font-bold text-black">{product.title}</h2>
                                </div>
                                {product.image && <img src={product.image} alt={product.title} className="absolute right-4 top-9 h-32 w-28 object-contain sm:right-5 sm:h-36 sm:w-32" />}
                                <div className="mt-auto flex items-center justify-between gap-3 pt-8">
                                    <strong className="text-sm text-[#292929]">₹{Number(product.price || 0).toLocaleString('en-IN')}</strong>
                                    <button type="button" onClick={() => addToCart(product)} className="min-h-11 bg-[#FB9F36] px-4 text-xs font-semibold text-white hover:bg-[#e88922]">Add to cart</button>
                                </div>
                            </article>
                        ))}
                    </div>
                ) : (
                    <div className="mt-8 border border-gray-200 bg-[#f8f8f8] px-5 py-12 text-center">
                        <i className="ri-heart-line text-4xl text-[#e88922]" aria-hidden="true" />
                        <h2 className="mt-3 text-xl font-semibold text-[#292929]">Nothing saved yet</h2>
                        <p className="mt-2 text-sm text-gray-600">Tap the heart on a product to keep it here.</p>
                        <button type="button" onClick={() => navigate('/shop')} className="mt-6 min-h-11 bg-[#292929] px-6 text-sm font-semibold text-white hover:bg-[#e88922]">Explore products</button>
                    </div>
                )}
            </section>
        </main>
    );
}

export default Wishlist;
