const crypto = require('crypto');
const mongoose = require('mongoose');
const Product = require('../model/Product');
const Order = require('../model/Order');
const Review = require('../model/Review');

const SORTS = {
    newest: { createdAt: -1, _id: -1 },
    oldest: { createdAt: 1, _id: 1 },
    highest: { rating: -1, createdAt: -1, _id: -1 },
    lowest: { rating: 1, createdAt: -1, _id: -1 }
};
const PAGE_SIZE = 10;

function reviewId(userId, productId) {
    return crypto.createHash('sha256').update(`${String(userId).toLowerCase()}:${String(productId).toLowerCase()}`).digest('hex');
}

function purchaseQuery(userId, productId) {
    return {
        user: userId,
        'items.product': productId,
        paymentStatus: 'paid',
        paymentProvider: { $in: ['razorpay', null] },
        orderStatus: { $ne: 'cancelled' },
        refundStatus: { $in: ['none', 'failed', null] },
        refundedAmount: { $in: [0, null] }
    };
}

function reviewInput(body = {}) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    const { rating, title = '', comment = '' } = body;
    if (!Number.isInteger(rating) || rating < 1 || rating > 5 ||
        typeof title !== 'string' || typeof comment !== 'string' ||
        title.trim().length > 100 || comment.trim().length > 2000) return null;
    return { rating, title: title.trim(), comment: comment.trim() };
}

function publicReview(review) {
    if (!review) return null;
    return {
        id: String(review._id), displayName: review.displayName,
        rating: review.rating, title: review.title || '', comment: review.comment || '',
        verifiedPurchase: true, createdAt: review.createdAt, updatedAt: review.updatedAt
    };
}

function ownerReview(review) {
    return review && !review.withdrawnAt ? { ...publicReview(review), visibility: review.visibility || 'published' } : null;
}

async function activeProduct(productId) {
    if (!mongoose.isObjectIdOrHexString(productId)) return false;
    return Boolean(await Product.exists({ _id: productId, isActive: { $ne: false } }));
}

function failure(res, error) {
    console.error('Review operation failed:', error.message);
    return res.status(500).json({ message: 'Reviews could not be loaded or saved. Please try again.' });
}

async function listReviews(req, res) {
    try {
        const { productId } = req.params;
        if (!await activeProduct(productId)) return res.status(404).json({ message: 'Product not found.' });
        const sort = req.query.sort || 'newest';
        const page = Number(req.query.page || 1);
        if (!Object.hasOwn(SORTS, sort) || !Number.isSafeInteger(page) || page < 1 || page > 10000) {
            return res.status(400).json({ message: 'Invalid review page or sort.' });
        }
        const product = new mongoose.Types.ObjectId(productId);
        const visible = { product, visibility: { $ne: 'hidden' }, withdrawnAt: null };
        const [groups, reviews] = await Promise.all([
            Review.aggregate([{ $match: visible }, { $group: { _id: '$rating', count: { $sum: 1 } } }]),
            Review.find(visible).sort(SORTS[sort]).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean()
        ]);
        const counts = Object.fromEntries(groups.map((group) => [group._id, group.count]));
        const distribution = [5, 4, 3, 2, 1].map((rating) => ({ rating, count: counts[rating] || 0 }));
        const count = distribution.reduce((sum, row) => sum + row.count, 0);
        const average = count ? distribution.reduce((sum, row) => sum + row.rating * row.count, 0) / count : 0;
        return res.json({ summary: { count, average, distribution }, reviews: reviews.map(publicReview), page, pages: Math.ceil(count / PAGE_SIZE) });
    } catch (error) { return failure(res, error); }
}

async function myReview(req, res) {
    try {
        const { productId } = req.params;
        if (!await activeProduct(productId)) return res.status(404).json({ message: 'Product not found.' });
        const [order, review] = await Promise.all([
            Order.findOne(purchaseQuery(req.user._id, productId)).select('_id'),
            Review.findById(reviewId(req.user._id, productId)).lean()
        ]);
        return res.json({ eligible: Boolean(order), review: ownerReview(review) });
    } catch (error) { return failure(res, error); }
}

async function saveReview(req, res) {
    try {
        const { productId } = req.params;
        if (!await activeProduct(productId)) return res.status(404).json({ message: 'Product not found.' });
        const input = reviewInput(req.body);
        if (!input) return res.status(400).json({ message: 'Choose 1–5 stars. Titles may be up to 100 characters and comments up to 2,000.' });
        const order = await Order.findOne(purchaseQuery(req.user._id, productId)).select('_id');
        if (!order) return res.status(403).json({ message: 'A paid, non-cancelled purchase of this product is required to review it.' });
        const id = reviewId(req.user._id, productId);
        const displayName = String(req.user.name || 'Customer').trim().split(/\s+/)[0].slice(0, 80) || 'Customer';
        let review;
        try {
            review = await Review.findOneAndUpdate(
                { _id: id },
                { $set: { ...input, withdrawnAt: null }, $setOnInsert: { product: productId, user: req.user._id, order: order._id, displayName } },
                { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
            );
        } catch (error) {
            // Concurrent first submissions can race on the same built-in _id.
            if (error.code !== 11000) throw error;
            review = await Review.findByIdAndUpdate(id, { $set: { ...input, withdrawnAt: null } }, { returnDocument: 'after', runValidators: true });
            if (!review) throw error;
        }
        return res.json({ review: ownerReview(review) });
    } catch (error) { return failure(res, error); }
}

async function deleteReview(req, res) {
    try {
        const { productId } = req.params;
        if (!mongoose.isObjectIdOrHexString(productId)) return res.status(404).json({ message: 'Product not found.' });
        // Retain the moderation state if the customer later submits again.
        await Review.findByIdAndUpdate(reviewId(req.user._id, productId), {
            $set: { withdrawnAt: new Date(), title: '', comment: '' }
        });
        return res.json({ message: 'Your review was removed.' });
    } catch (error) { return failure(res, error); }
}

async function adminReviews(req, res) {
    try {
        const page = Number(req.query.page || 1);
        const status = req.query.status || 'all';
        if (!Number.isSafeInteger(page) || page < 1 || page > 10000 || !['all', 'published', 'hidden'].includes(status)) {
            return res.status(400).json({ message: 'Invalid review page or status.' });
        }
        const filter = { withdrawnAt: null, ...(status === 'all' ? {} : { visibility: status }) };
        const [count, reviews] = await Promise.all([
            Review.countDocuments(filter),
            Review.find(filter).populate('product', 'name').sort(SORTS.newest).skip((page - 1) * 20).limit(20).lean()
        ]);
        return res.json({ page, pages: Math.ceil(count / 20), reviews: reviews.map((review) => ({
            ...ownerReview(review), productName: review.product?.name || 'Removed product'
        })) });
    } catch (error) { return failure(res, error); }
}

async function moderateReview(req, res) {
    try {
        if (!/^[a-f0-9]{64}$/.test(req.params.id)) return res.status(404).json({ message: 'Review not found.' });
        const { visibility, reason = '' } = req.body || {};
        if (!['published', 'hidden'].includes(visibility) || typeof reason !== 'string' || reason.trim().length > 300 || (visibility === 'hidden' && !reason.trim())) {
            return res.status(400).json({ message: 'Choose a visibility and provide a reason (up to 300 characters) when hiding a review.' });
        }
        const event = { visibility, reason: reason.trim(), moderator: req.user._id, at: new Date() };
        const review = await Review.findOneAndUpdate({ _id: req.params.id, withdrawnAt: null }, {
            $set: { visibility }, $push: { moderationEvents: { $each: [event], $slice: -50 } }
        }, { returnDocument: 'after', runValidators: true });
        if (!review) return res.status(404).json({ message: 'Review not found.' });
        return res.json({ review: ownerReview(review) });
    } catch (error) { return failure(res, error); }
}

module.exports = { listReviews, myReview, saveReview, deleteReview, adminReviews, moderateReview, reviewId, purchaseQuery, reviewInput, publicReview };
