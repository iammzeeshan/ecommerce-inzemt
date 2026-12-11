const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema({
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    hsnCode: { type: String, default: '3401', maxlength: 12 },
    gstRate: { type: Number, default: 5, min: 0, max: 100 },
    quantity: { type: Number, required: true, min: 1, max: 1000000 },
    image: { type: String, default: '' }
}, { _id: false });

const shippingAddressSchema = new mongoose.Schema({
    name: { type: String, required: true },
    phone: { type: String, required: true },
    email: { type: String, default: '' },
    address: { type: String, required: true },
    landmark: { type: String, default: '' },
    city: { type: String, required: true },
    state: { type: String, required: true },
    postalCode: { type: String, required: true },
    country: { type: String, default: 'India' }
}, { _id: false });

const trackingEventSchema = new mongoose.Schema({
    eventKey: { type: String, required: true, maxlength: 100 },
    status: { type: String, required: true, maxlength: 80 },
    description: { type: String, default: '', maxlength: 500 },
    location: { type: String, default: '', maxlength: 180 },
    statusCode: { type: Number, default: null },
    eventAt: { type: Date, default: null },
    observedAt: { type: Date, default: Date.now },
    source: { type: String, enum: ['webhook', 'tracking_api', 'admin'], required: true },
    verified: { type: Boolean, default: true }
}, { _id: false });

const shipmentSchema = new mongoose.Schema({
    provider: { type: String, enum: ['shiprocket', 'test'], default: 'shiprocket' },
    shiprocketOrderId: { type: String, default: '' },
    shipmentId: { type: String, default: '' },
    channelId: { type: String, default: '' },
    pickupLocation: { type: String, default: '' },
    awb: { type: String, default: '' },
    courierName: { type: String, default: '' },
    trackingUrl: { type: String, default: '' },
    labelUrl: { type: String, default: '' },
    invoiceUrl: { type: String, default: '' },
    manifestUrl: { type: String, default: '' },
    status: { type: String, default: '' },
    statusUpdatedAt: { type: Date, default: null },
    trackingHistory: { type: [trackingEventSchema], default: [] },
    expectedDeliveryAt: { type: Date, default: null },
    pickupScheduledAt: { type: Date, default: null },
    pickupScheduleStatus: { type: String, enum: ['idle', 'queued', 'syncing', 'scheduled', 'retrying', 'manual_required', 'failed'], default: 'idle' },
    pickupScheduleError: { type: String, default: '', maxlength: 300 },
    pickupScheduleLockAt: { type: Date, default: null },
    autoPickupRequestedAt: { type: Date, default: null },
    nextAutoPickupAt: { type: Date, default: null },
    autoPickupAttempts: { type: Number, default: 0, min: 0 },
    notificationLockAt: { type: Date, default: null },
    notifiedTrackingStatuses: { type: [String], default: [] },
    lastSyncedAt: { type: Date, default: null },
    lastSyncError: { type: String, default: '', maxlength: 300 },
    syncStatus: { type: String, enum: ['idle', 'queued', 'syncing', 'synced', 'retrying', 'failed', 'not_configured', 'manual_required'], default: 'idle' },
    nextTrackingSyncAt: { type: Date, default: null },
    trackingSyncLockAt: { type: Date, default: null },
    autoCreateRequestedAt: { type: Date, default: null },
    nextAutoCreateAt: { type: Date, default: null },
    autoCreateAttempts: { type: Number, default: 0, min: 0 },
    processing: { type: Boolean, default: false },
    processingStartedAt: { type: Date, default: null },
    weightKg: { type: Number, min: 0 },
    lengthCm: { type: Number, min: 0 },
    breadthCm: { type: Number, min: 0 },
    heightCm: { type: Number, min: 0 },
    createdAt: { type: Date, default: null },
    awbAssignedAt: { type: Date, default: null },
    labelGeneratedAt: { type: Date, default: null }
}, { _id: false });

const orderSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    items: { type: [orderItemSchema], required: true },
    shippingAddress: { type: shippingAddressSchema, required: true },
    amount: { type: Number, required: true, min: 1 },
    currency: { type: String, enum: ['INR'], default: 'INR', required: true },
    paymentProvider: { type: String, enum: ['razorpay', 'test'], default: 'razorpay', required: true, index: true },
    paymentStatus: {
        type: String,
        enum: ['created', 'processing', 'paid', 'failed'],
        default: 'created',
        required: true
    },
    orderStatus: {
        type: String,
        enum: ['pending', 'confirmed', 'processing', 'packed', 'shipping', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'fulfilled'],
        default: 'pending',
        required: true
    },
    razorpayOrderId: { type: String, default: null, index: true },
    razorpayPaymentId: { type: String, default: null },
    razorpaySignature: { type: String, default: null },
    paymentMethod: { type: String, default: null, maxlength: 32 },
    paymentReference: { type: String, default: null, maxlength: 120 },
    paymentReferenceType: { type: String, default: null, maxlength: 40 },
    invoiceNumber: { type: String, default: null, maxlength: 16 },
    invoiceCreatedAt: { type: Date, default: null },
    shipment: { type: shipmentSchema, default: undefined },
    failureReason: { type: String, default: null },
    paidAt: { type: Date, default: null },
    refundStatus: { type: String, enum: ['none', 'pending', 'processed', 'failed'], default: 'none' },
    refundedAmount: { type: Number, default: 0, min: 0 },
    razorpayRefundId: { type: String, default: null },
    refundReference: { type: String, default: null, maxlength: 120 },
    refundReferenceType: { type: String, default: null, maxlength: 40 },
    cancellationReason: { type: String, default: null },
    statusBeforeCancellation: { type: String, default: null },
    inventoryDeducted: { type: Boolean, default: false },
    inventoryRestocked: { type: Boolean, default: false }
}, { timestamps: true });

// One captured Razorpay payment can belong to exactly one local order.
// Unpaid orders store null, which is excluded from this partial unique index.
orderSchema.index(
    { razorpayPaymentId: 1 },
    { unique: true, partialFilterExpression: { razorpayPaymentId: { $type: 'string' } } }
);
orderSchema.index({ 'shipment.awb': 1 }, { sparse: true });
orderSchema.index({ paymentStatus: 1, 'shipment.nextTrackingSyncAt': 1, 'shipment.status': 1 });

module.exports = mongoose.model('Order', orderSchema);
