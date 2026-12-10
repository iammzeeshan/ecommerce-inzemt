const mongoose = require('mongoose');

const razorpayWebhookEventSchema = new mongoose.Schema({
    _id: { type: String, required: true },
    eventName: { type: String, required: true },
    status: { type: String, enum: ['processing', 'processed', 'failed'], default: 'processing', index: true },
    attempts: { type: Number, default: 1 },
    processingStartedAt: { type: Date, default: Date.now },
    processedAt: { type: Date, default: null },
    lastError: { type: String, default: null, maxlength: 300 }
}, { timestamps: true });

// Keep only a bounded deduplication window; Razorpay retries are much shorter.
razorpayWebhookEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 });

module.exports = mongoose.model('RazorpayWebhookEvent', razorpayWebhookEventSchema);
