const mongoose = require('mongoose');

// The id is derived from the product and customer ids. MongoDB's built-in
// unique _id index permits one review per customer per product.
const reviewSchema = new mongoose.Schema({
    _id: { type: String, required: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
    displayName: { type: String, required: true, trim: true, maxlength: 80 },
    rating: { type: Number, required: true, min: 1, max: 5, validate: Number.isInteger },
    title: { type: String, default: '', trim: true, maxlength: 100 },
    comment: { type: String, default: '', trim: true, maxlength: 2000 },
    visibility: { type: String, enum: ['published', 'hidden'], default: 'published' },
    withdrawnAt: { type: Date, default: null },
    moderationEvents: { type: [{
        visibility: { type: String, enum: ['published', 'hidden'], required: true },
        reason: { type: String, trim: true, maxlength: 300, default: '' },
        moderator: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        at: { type: Date, default: Date.now }
    }], default: [], select: false }
}, { timestamps: true });

reviewSchema.index({ product: 1, createdAt: -1 });

module.exports = mongoose.model('Review', reviewSchema);
