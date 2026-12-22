const mongoose = require('mongoose');

const savedProductSchema = new mongoose.Schema({
    id: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    image: { type: String, default: '' },
    category: { type: String, default: '' },
    price: { type: Number, required: true, min: 0 },
    quantity: { type: Number, default: 1, min: 1, max: 1000000 }
}, { _id: false });

const userSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true
    },
    email: {
        type: String,
        required: true,
        unique: true
    },
    gstin: {
        type: String,
        trim: true,
        uppercase: true,
        default: '',
        maxlength: 15,
        validate: {
            validator(value) { return !value || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(value); },
            message: 'Enter a valid GSTIN.'
        }
    },
    password: {
        type: String,
        required: true
    },
    role: {
        type: String,
        enum: ['user', 'admin'],
        default: 'user'
    },
    verified: {
        type: Boolean,
        default: false
    },
    profileComplete: {
        type: Boolean,
        default: true
    },
    phone: {
        type: String,
        trim: true,
        default: ''
    },
    phoneNormalized: {
        type: String,
        trim: true,
        default: null,
        select: false,
        maxlength: 10
    },
    profileImageUrl: {
        type: String,
        trim: true,
        default: ''
    },
    profileImagePublicId: {
        type: String,
        trim: true,
        default: '',
        select: false
    },
    // Legacy field retained for old records; account phone changes now use email OTP only.
    phoneVerified: {
        type: Boolean,
        default: false
    },
    address: {
        apartment: { type: String, trim: true, default: '' },
        street: { type: String, trim: true, default: '' },
        landmark: { type: String, trim: true, default: '' },
        city: { type: String, trim: true, default: '' },
        state: { type: String, trim: true, default: '' },
        postalCode: { type: String, trim: true, default: '' },
        country: { type: String, trim: true, default: 'India' }
    },
    // Deprecated SMS fields are retained for compatibility but are never read by the email flow.
    pendingPhone: {
        type: String,
        trim: true,
        default: null,
        select: false
    },
    phoneOtpHash: {
        type: String,
        default: null,
        select: false
    },
    phoneOtpExpiresAt: {
        type: Date,
        default: null,
        select: false
    },
    phoneOtpAttempts: {
        type: Number,
        default: 0,
        select: false
    },
    phoneOtpLastSentAt: {
        type: Date,
        default: null,
        select: false
    },
    // New email-only phone-change state; kept separate so an old SMS code can never authorize a change.
    pendingPhoneChange: {
        type: String,
        trim: true,
        default: null,
        select: false
    },
    phoneChangeOtpHash: {
        type: String,
        default: null,
        select: false
    },
    phoneChangeOtpExpiresAt: {
        type: Date,
        default: null,
        select: false
    },
    phoneChangeOtpAttempts: {
        type: Number,
        default: 0,
        select: false
    },
    phoneChangeOtpLastSentAt: {
        type: Date,
        default: null,
        select: false
    },
    cart: {
        type: [savedProductSchema],
        default: []
    },
    wishlist: {
        type: [savedProductSchema],
        default: []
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
    passwordResetOtpHash: {
        type: String,
        default: null,
        select: false
    },
    passwordResetOtpExpiresAt: {
        type: Date,
        default: null,
        select: false
    },
    passwordResetOtpAttempts: {
        type: Number,
        default: 0,
        select: false
    },
    passwordResetOtpLastSentAt: {
        type: Date,
        default: null,
        select: false
    },
    passwordResetTokenHash: {
        type: String,
        default: null,
        select: false
    },
    passwordResetTokenExpiresAt: {
        type: Date,
        default: null,
        select: false
    }
});

userSchema.index(
    { phoneNormalized: 1 },
    { unique: true, partialFilterExpression: { phoneNormalized: { $type: 'string' } } }
);

module.exports = mongoose.model('User', userSchema);
