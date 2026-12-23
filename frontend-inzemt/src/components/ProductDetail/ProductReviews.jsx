import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const EMPTY_FORM = { rating: 0, title: '', comment: '' };

async function request(path, { token, method = 'GET', body, signal } = {}) {
    const response = await fetch(API_BASE_URL + path, {
        method, signal,
        headers: {
            ...(token ? { Authorization: 'Bearer ' + token } : {}),
            ...(body ? { 'Content-Type': 'application/json' } : {})
        },
        ...(body ? { body: JSON.stringify(body) } : {})
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || 'Reviews could not be loaded or saved. Please try again.');
    return data;
}

export function Stars({ rating, size = '' }) {
    const rounded = Math.round(Number(rating) || 0);
    return (
        <span className={'pd-stars ' + size} role="img" aria-label={Number(rating || 0).toFixed(1) + ' out of 5 stars'}>
            {[1, 2, 3, 4, 5].map((star) => <span key={star} aria-hidden="true" className={star <= rounded ? '' : 'pd-star-empty'}>★</span>)}
        </span>
    );
}

function ReviewForm({ initial, saving, onSave, onCancel }) {
    const [form, setForm] = useState(() => initial ? {
        rating: initial.rating, title: initial.title || '', comment: initial.comment || ''
    } : EMPTY_FORM);
    const [error, setError] = useState('');
    function submit(event) {
        event.preventDefault();
        if (!form.rating) { setError('Choose a star rating first.'); return; }
        setError('');
        onSave(form);
    }
    return (
        <form className="pd-review-form" onSubmit={submit}>
            <h3>{initial ? 'Edit your review' : 'Write a review'}</h3>
            <fieldset>
                <legend>Your rating</legend>
                <div className="pd-rating-input">
                    {[1, 2, 3, 4, 5].map((star) => (
                        <label key={star} className={star <= form.rating ? 'selected' : ''}>
                            <input type="radio" name="rating" value={star} checked={form.rating === star}
                                onChange={() => setForm({ ...form, rating: star })} aria-label={star + (star === 1 ? ' star' : ' stars')} />
                            <span aria-hidden="true">★</span>
                        </label>
                    ))}
                </div>
            </fieldset>
            <label>Review title <span>(optional)</span>
                <input value={form.title} maxLength={100} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="A short summary" />
            </label>
            <label>Your feedback <span>(optional)</span>
                <textarea value={form.comment} maxLength={2000} rows={5} onChange={(event) => setForm({ ...form, comment: event.target.value })} placeholder="Share your experience with this soap" />
            </label>
            {error && <p className="pd-error" role="alert">{error}</p>}
            <div className="pd-actions">
                <button className="pd-primary" disabled={saving} type="submit">{saving ? 'Saving…' : 'Save review'}</button>
                <button className="pd-secondary" disabled={saving} type="button" onClick={onCancel}>Cancel</button>
            </div>
        </form>
    );
}

function ReviewListItem({ review }) {
    const date = new Date(review.createdAt);
    const validDate = !Number.isNaN(date.getTime());
    return (
        <article className="pd-review-item">
            <div className="pd-review-meta">
                <div className="pd-avatar" aria-hidden="true">{review.displayName?.charAt(0).toUpperCase() || 'C'}</div>
                <div>
                    <strong>{review.displayName || 'Customer'}</strong>
                    <span className="pd-verified"><i className="ri-checkbox-circle-line" aria-hidden="true" /> Verified purchase</span>
                </div>
                {validDate && <time dateTime={date.toISOString()}>{date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</time>}
            </div>
            <Stars rating={review.rating} />
            {review.title && <h4>{review.title}</h4>}
            {review.comment && <p className="pd-comment">{review.comment}</p>}
        </article>
    );
}

export default function ProductReviews({ productId, onSummary }) {
    const { session } = useAuth();
    const location = useLocation();
    return <ReviewsContent key={productId + ':' + (session?.user?._id || 'guest')} productId={productId}
        token={session?.token} returnTo={location.pathname + '#reviews'} onSummary={onSummary} />;
}

function ReviewsContent({ productId, token, returnTo, onSummary }) {
    const path = '/api/products/' + productId + '/reviews';
    const [sort, setSort] = useState('newest');
    const [page, setPage] = useState(1);
    const [refresh, setRefresh] = useState(0);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [account, setAccount] = useState(null);
    const [accountError, setAccountError] = useState('');
    const [accountRefresh, setAccountRefresh] = useState(0);
    const [editing, setEditing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState('');
    const [actionError, setActionError] = useState('');

    useEffect(() => {
        const controller = new AbortController();
        request(path + '?sort=' + sort + '&page=' + page, { signal: controller.signal })
            .then((result) => { setData(result); onSummary(result.summary); setLoadError(''); })
            .catch((error) => { if (error.name !== 'AbortError') setLoadError(error.message); })
            .finally(() => { if (!controller.signal.aborted) setLoading(false); });
        return () => controller.abort();
    }, [path, sort, page, refresh, onSummary]);

    useEffect(() => {
        if (!token) return undefined;
        const controller = new AbortController();
        request(path + '/me', { token, signal: controller.signal })
            .then((result) => { setAccount(result); setAccountError(''); })
            .catch((error) => { if (error.name !== 'AbortError') setAccountError(error.message); });
        return () => controller.abort();
    }, [path, token, accountRefresh]);

    function reloadList() {
        setLoading(true);
        setLoadError('');
        setRefresh((value) => value + 1);
    }
    async function save(form) {
        setSaving(true); setActionError(''); setMessage('');
        try {
            const result = await request(path + '/me', { token, method: 'PUT', body: form });
            setAccount({ eligible: true, review: result.review });
            setEditing(false); setMessage(result.review.visibility === 'hidden' ? 'Your review was saved and remains hidden pending moderation.' : 'Your review has been saved.');
            setPage(1); setLoading(true); setRefresh((value) => value + 1);
        } catch (error) {
            setActionError(error.message);
            setAccountRefresh((value) => value + 1);
        } finally { setSaving(false); }
    }
    async function remove() {
        if (!window.confirm('Remove your review for this product?')) return;
        setSaving(true); setActionError(''); setMessage('');
        try {
            await request(path + '/me', { token, method: 'DELETE' });
            setAccount((current) => ({ ...current, review: null }));
            setEditing(false); setMessage('Your review was removed.');
            setPage(1); setLoading(true); setRefresh((value) => value + 1);
        } catch (error) { setActionError(error.message); }
        finally { setSaving(false); }
    }
    return (
        <section id="reviews" className="pd-reviews" aria-labelledby="reviews-title">
            <p className="pd-eyebrow">Customer experiences</p>
            <h2 id="reviews-title">Ratings & reviews</h2>
            {data && (
                <div className="pd-summary">
                    <div className="pd-average">
                        <strong>{data.summary.count ? data.summary.average.toFixed(1) : '—'}</strong>
                        <span>out of 5</span>
                        <Stars rating={data.summary.average} />
                        <small>{data.summary.count} {data.summary.count === 1 ? 'review' : 'reviews'}</small>
                    </div>
                    <div className="pd-distribution" aria-label="Rating distribution">
                        {data.summary.distribution.map(({ rating, count }) => (
                            <div key={rating} className="pd-bar-row">
                                <span>{rating} star</span>
                                <span className="pd-bar-track"><span style={{ width: (data.summary.count ? count / data.summary.count * 100 : 0) + '%' }} /></span>
                                <span>{count}</span>
                            </div>
                        ))}
                    </div>
                </div>
            )}
            <div className="pd-review-account">
                {!token ? (
                    <p><Link className="pd-text-link" to="/profile" state={{ authMode: 'login', returnTo }}>Sign in</Link> to check whether you can review this product.</p>
                ) : accountError ? (
                    <p role="alert" className="pd-error">{accountError} <button type="button" className="pd-text-link" onClick={() => { setAccountError(''); setAccountRefresh((value) => value + 1); }}>Retry</button></p>
                ) : !account ? <p>Checking your purchase…</p> : (
                    <>
                        {account.eligible ? (
                            editing ? <ReviewForm initial={account.review} saving={saving} onSave={save} onCancel={() => setEditing(false)} /> : (<>
                                {account.review?.visibility === 'hidden' && <p>Your review is hidden pending moderation.</p>}
                                <div className="pd-actions">
                                    <button className="pd-primary" type="button" onClick={() => { setEditing(true); setMessage(''); setActionError(''); }}>
                                        {account.review ? 'Edit your review' : 'Write a review'}
                                    </button>
                                    {account.review && <button className="pd-secondary" type="button" disabled={saving} onClick={remove}>Remove review</button>}
                                </div>
                            </>)
                        ) : (
                            <div>
                                <p>A paid, non-cancelled purchase of this product is required to rate or review it.</p>
                                {account.review && <button className="pd-secondary" type="button" disabled={saving} onClick={remove}>Remove your review</button>}
                            </div>
                        )}
                    </>
                )}
                {message && <p className="pd-success" role="status">{message}</p>}
                {actionError && <p className="pd-error" role="alert">{actionError}</p>}
            </div>
            <div className="pd-list-heading">
                <h3>Review list</h3>
                <label>Sort by
                    <select value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); setLoading(true); setLoadError(''); }}>
                        <option value="newest">Newest</option><option value="oldest">Oldest</option>
                        <option value="highest">Highest rated</option><option value="lowest">Lowest rated</option>
                    </select>
                </label>
            </div>
            {loadError ? <p className="pd-error" role="alert">{loadError} <button className="pd-text-link" type="button" onClick={reloadList}>Retry</button></p>
                : loading ? <p role="status">Loading reviews…</p>
                : data?.reviews?.length ? data.reviews.map((review) => <ReviewListItem key={review.id} review={review} />)
                : <p className="pd-empty">No reviews yet. Verified customer reviews will appear here.</p>}
            {!loading && !loadError && data?.pages > 1 && (
                <nav className="pd-pagination" aria-label="Review pages">
                    <button className="pd-secondary" type="button" disabled={page <= 1} onClick={() => { setPage(page - 1); setLoading(true); }}>Previous</button>
                    <span>Page {page} of {data.pages}</span>
                    <button className="pd-secondary" type="button" disabled={page >= data.pages} onClick={() => { setPage(page + 1); setLoading(true); }}>Next</button>
                </nav>
            )}
        </section>
    );
}
