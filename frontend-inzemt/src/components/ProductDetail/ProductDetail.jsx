import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/useCart';
import { queueWishlistForAuth, useWishlist } from '../../context/WishlistContext';
import { products as fallbackProducts } from '../../data/products';
import ProductReviews, { Stars } from './ProductReviews';
import './ProductDetail.css';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

function shopShape(product) {
    return {
        id: String(product._id), title: product.name, description: product.description || '',
        category: product.category || '', image: product.imageUrl, price: Number(product.price),
        stock: Number(product.stock), benefits: product.benefits || [], galleryImages: product.galleryImages || []
    };
}

export default function ProductDetail() {
    const { id } = useParams();
    return <ProductDetailContent key={id} id={id} />;
}

function ProductDetailContent({ id }) {
    const location = useLocation();
    const navigate = useNavigate();
    const { session } = useAuth();
    const { addToCart, items } = useCart();
    const { isWishlisted, toggleWishlist } = useWishlist();
    const preview = fallbackProducts.find((product) => String(product.id) === id);
    const [product, setProduct] = useState(preview || null);
    const [loading, setLoading] = useState(!preview);
    const [error, setError] = useState('');
    const [attempt, setAttempt] = useState(0);
    const [selectedImage, setSelectedImage] = useState(0);
    const [summary, setSummary] = useState(null);

    useEffect(() => {
        if (preview) return undefined;
        const controller = new AbortController();
        fetch(API_BASE_URL + '/api/products/' + encodeURIComponent(id), { signal: controller.signal })
            .then(async (response) => {
                if (!response.ok) throw new Error(response.status === 404 ? 'This product could not be found.' : 'This product could not be loaded.');
                return response.json();
            })
            .then((result) => { setProduct(shopShape(result)); setError(''); })
            .catch((failure) => { if (failure.name !== 'AbortError') setError(failure.message || 'This product could not be loaded.'); })
            .finally(() => { if (!controller.signal.aborted) setLoading(false); });
        return () => controller.abort();
    }, [id, attempt, preview]);

    useEffect(() => {
        if (product && location.hash === '#reviews') {
            const frame = requestAnimationFrame(() => document.getElementById('reviews')?.scrollIntoView());
            return () => cancelAnimationFrame(frame);
        }
        return undefined;
    }, [product, location.hash]);

    function retry() { setLoading(true); setError(''); setAttempt((value) => value + 1); }
    function wishlist() {
        if (!session) {
            queueWishlistForAuth(product);
            navigate('/profile', { state: { returnTo: location.pathname, authMode: 'login' } });
            return;
        }
        toggleWishlist(product);
    }
    function jumpTo(section) { document.getElementById(section)?.scrollIntoView({ behavior: 'smooth' }); }

    if (loading) return <main className="pd-shell"><p role="status">Loading product…</p></main>;
    if (!product) return (
        <main className="pd-shell">
            <p className="pd-error" role="alert">{error || 'Product unavailable.'}</p>
            <div className="pd-actions"><button className="pd-secondary" type="button" onClick={retry}>Try again</button><Link className="pd-text-link" to="/shop">Back to shop</Link></div>
        </main>
    );

    const images = [...new Set([product.image, ...(product.galleryImages || [])].filter(Boolean))];
    const stock = Number(product.stock);
    const cartQuantity = items.find((item) => String(item.id) === String(product.id))?.quantity || 0;
    const canAdd = !preview && Number.isFinite(stock) && stock > cartQuantity;
    const saved = isWishlisted(product.id);
    return (
        <main className="pd-page">
            <div className="pd-shell">
                <nav className="pd-breadcrumb" aria-label="Breadcrumb">
                    <Link to="/">Home</Link><span aria-hidden="true">/</span><Link to="/shop">Shop</Link><span aria-hidden="true">/</span><span aria-current="page">{product.title}</span>
                </nav>
                <div className="pd-hero">
                    <div className="pd-gallery">
                        <div className="pd-main-image">
                            {images.length ? <img src={images[selectedImage]} alt={product.title + (selectedImage ? ' — image ' + (selectedImage + 1) : '')} /> : <span>Image unavailable</span>}
                            {images.length > 1 && <>
                                <button type="button" className="pd-image-arrow prev" aria-label="Previous image" onClick={() => setSelectedImage((selectedImage + images.length - 1) % images.length)}>‹</button>
                                <button type="button" className="pd-image-arrow next" aria-label="Next image" onClick={() => setSelectedImage((selectedImage + 1) % images.length)}>›</button>
                            </>}
                        </div>
                        {images.length > 1 && <div className="pd-thumbnails" aria-label="Product images">
                            {images.map((src, index) => <button key={src} type="button" aria-label={'Show image ' + (index + 1)}
                                aria-pressed={index === selectedImage} onClick={() => setSelectedImage(index)}><img src={src} alt="" /></button>)}
                        </div>}
                    </div>
                    <div className="pd-intro">
                        <p className="pd-eyebrow">{product.category || 'INZEMT soap'}</p>
                        <h1>{product.title}</h1>
                        {!preview && <button type="button" className="pd-rating-link" onClick={() => jumpTo('reviews')}>
                            <Stars rating={summary?.average || 0} />
                            <span>{summary?.count ? summary.average.toFixed(1) + ' · ' + summary.count + (summary.count === 1 ? ' review' : ' reviews') : summary ? 'No reviews yet' : 'View reviews'}</span>
                        </button>}
                        <p className="pd-price">₹{Number(product.price).toLocaleString('en-IN')}</p>
                        <p className="pd-description">{product.description}</p>
                        <p className="pd-stock">{preview ? 'Catalogue preview · availability is currently unavailable' : stock > 0 ? 'In stock' : 'Out of stock'}</p>
                        <div className="pd-actions">
                            <button type="button" className="pd-primary" disabled={!canAdd} onClick={() => addToCart(product)}>
                                {preview ? 'Stock unavailable' : stock < 1 ? 'Out of stock' : !canAdd ? 'Available quantity in cart' : 'Add to cart'}
                            </button>
                            <button type="button" className="pd-secondary" aria-pressed={saved} disabled={Boolean(preview)} onClick={wishlist}>{saved ? 'Saved to wishlist' : 'Save to wishlist'}</button>
                        </div>
                    </div>
                </div>
                <nav className="pd-section-nav" aria-label="Product sections">
                    <button type="button" onClick={() => jumpTo('description')}>Description</button>
                    <button type="button" onClick={() => jumpTo('benefits')}>Ingredients & benefits</button>
                    {!preview && <button type="button" onClick={() => jumpTo('reviews')}>Reviews</button>}
                </nav>
                <section id="description" className="pd-section">
                    <h2>Product description</h2><p>{product.description}</p>
                </section>
                <section id="benefits" className="pd-section">
                    <p className="pd-eyebrow">What goes into the experience</p>
                    <h2>Ingredients & benefits</h2>
                    {product.benefits?.length ? <>
                        <div className="pd-benefits">
                            {product.benefits.map(({ ingredient, effect }, index) => <article key={ingredient + index}>
                                <h3>{ingredient}</h3><p>{effect}</p>
                            </article>)}
                        </div>
                        <p className="pd-note">For the complete ingredient list and directions, check the product packaging.</p>
                    </> : <p>Ingredient details have not been added for this product yet. Check the product packaging for the full list.</p>}
                </section>
                {!preview && <ProductReviews productId={product.id} onSummary={setSummary} />}
            </div>
        </main>
    );
}
