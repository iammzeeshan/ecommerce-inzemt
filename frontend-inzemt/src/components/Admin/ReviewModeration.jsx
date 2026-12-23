import { useEffect, useState } from 'react';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

async function request(path, token, body, signal) {
    const response = await fetch(API_BASE_URL + path, {
        method: body ? 'PATCH' : 'GET', signal,
        headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {})
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || 'Review management could not be completed.');
    return data;
}

export default function ReviewModeration({ token }) {
    const [status, setStatus] = useState('all');
    const [page, setPage] = useState(1);
    const [refresh, setRefresh] = useState(0);
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [editing, setEditing] = useState('');
    const [reason, setReason] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        request('/api/reviews/admin?status=' + status + '&page=' + page, token, null, controller.signal)
            .then((result) => { setData(result); setError(''); })
            .catch((failure) => { if (failure.name !== 'AbortError') setError(failure.message); });
        return () => controller.abort();
    }, [token, status, page, refresh]);

    async function changeVisibility(id, visibility) {
        setSaving(true); setError(''); setNotice('');
        try {
            await request('/api/reviews/admin/' + id + '/visibility', token, { visibility, reason: visibility === 'hidden' ? reason : '' });
            setEditing(''); setReason(''); setData(null); setPage(1); setRefresh((value) => value + 1);
            setNotice(visibility === 'hidden' ? 'Review hidden from the storefront.' : 'Review restored to the storefront.');
        } catch (failure) { setError(failure.message); }
        finally { setSaving(false); }
    }

    return (
        <section aria-labelledby="moderation-title" className="mb-10 rounded-xl border border-[#eee8de] bg-white p-4 sm:p-6">
            <h2 id="moderation-title" className="text-xl font-semibold">Customer reviews</h2>
            <p className="mt-1 text-sm text-[#6b665f]">Manage published reviews. Hide a review only when it violates your store’s review policy.</p>
            <label className="mt-4 inline-flex items-center gap-2 text-sm">Visibility
                <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); setData(null); setEditing(''); setNotice(''); }}
                    className="rounded border border-[#d8d1c8] bg-white px-3 py-2">
                    <option value="all">All</option><option value="published">Published</option><option value="hidden">Hidden</option>
                </select>
            </label>
            {error && <p role="alert" className="mt-3 text-sm text-red-700">{error} <button type="button" className="underline" onClick={() => { setError(''); setRefresh((value) => value + 1); }}>Retry</button></p>}
            {notice && <p role="status" className="mt-3 text-sm text-green-700">{notice}</p>}
            {!data && !error ? <p role="status" className="mt-4 text-sm">Loading reviews…</p> : data?.reviews?.length === 0 ? <p className="mt-4 text-sm text-[#6b665f]">No reviews in this view.</p> : data?.reviews?.map((review) => (
                <article key={review.id} className="mt-4 border-t border-[#eee8de] pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong>{review.productName} · {review.rating}/5</strong>
                        <span className="rounded-full bg-[#f6efe5] px-3 py-1 text-xs">{review.visibility}</span>
                    </div>
                    <p className="mt-1 text-xs text-[#6b665f]">{review.displayName} · {new Date(review.createdAt).toLocaleDateString('en-IN')}</p>
                    {review.title && <h3 className="mt-2 font-semibold">{review.title}</h3>}
                    {review.comment && <p className="mt-1 whitespace-pre-wrap break-words text-sm">{review.comment}</p>}
                    {editing === review.id ? (
                        <form className="mt-3 space-y-2" onSubmit={(event) => { event.preventDefault(); changeVisibility(review.id, 'hidden'); }}>
                            <label className="block text-sm">Reason for hiding
                                <textarea required maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)}
                                    className="mt-1 block w-full rounded border border-[#d8d1c8] p-2" rows={2} />
                            </label>
                            <div className="flex gap-3 text-sm">
                                <button type="submit" disabled={saving || !reason.trim()} className="rounded bg-[#292929] px-3 py-2 text-white disabled:opacity-50">Confirm hide</button>
                                <button type="button" onClick={() => { setEditing(''); setReason(''); }}>Cancel</button>
                            </div>
                        </form>
                    ) : (
                        <button type="button" disabled={saving} className="mt-3 rounded border border-[#d8d1c8] px-3 py-2 text-xs font-semibold"
                            onClick={() => review.visibility === 'hidden' ? changeVisibility(review.id, 'published') : (setEditing(review.id), setReason(''))}>
                            {review.visibility === 'hidden' ? 'Restore review' : 'Hide review'}
                        </button>
                    )}
                </article>
            ))}
            {data?.pages > 1 && <nav aria-label="Admin review pages" className="mt-4 flex items-center gap-3 text-sm">
                <button type="button" disabled={page <= 1} onClick={() => { setData(null); setPage(page - 1); }} className="underline disabled:opacity-40">Previous</button>
                <span>Page {page} of {data.pages}</span>
                <button type="button" disabled={page >= data.pages} onClick={() => { setData(null); setPage(page + 1); }} className="underline disabled:opacity-40">Next</button>
            </nav>}
        </section>
    );
}
