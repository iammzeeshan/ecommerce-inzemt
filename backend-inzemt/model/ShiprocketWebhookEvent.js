const mongoose = require('mongoose');

const shiprocketWebhookEventSchema = new mongoose.Schema({
    _id: { type: String, required: true },
    status: { type: String, enum: ['processing', 'processed', 'failed'], default: 'processing', index: true },
    attempts: { type: Number, default: 1 },
    processingStartedAt: { type: Date, default: Date.now },
    processedAt: { type: Date, default: null },
    lastError: { type: String, default: null, maxlength: 200 }
}, { timestamps: true });

shiprocketWebhookEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 });

module.exports = mongoose.model('ShiprocketWebhookEvent', shiprocketWebhookEventSchema);
