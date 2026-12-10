const mongoose = require('mongoose');

const pendingRegistrationSchema = new mongoose.Schema({
    email: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        lowercase: true
    },
    otpHash: {
        type: String,
        default: null,
        select: false
    },
    otpExpiresAt: {
        type: Date,
        default: null,
        select: false
    },
    otpAttempts: {
        type: Number,
        default: 0,
        select: false
    },
    otpLastSentAt: {
        type: Date,
        default: null,
        select: false
    },
    cleanupAt: {
        type: Date,
        default: () => new Date(Date.now() + 24 * 60 * 60 * 1000)
    }
}, { timestamps: true });

pendingRegistrationSchema.index({ cleanupAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('PendingRegistration', pendingRegistrationSchema);
