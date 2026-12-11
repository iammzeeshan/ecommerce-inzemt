const mongoose = require('mongoose');
const crypto = require('crypto');
const { logWebhook } = require('../utils/webhookLog');
const Order = require('../model/Order');
const RazorpayWebhookEvent = require('../model/RazorpayWebhookEvent');
const Product = require('../model/Product');
const User = require('../model/User');
const { getRazorpayClient } = require('../config/razorpay');
const { sendOrderStatusEmail } = require('../utils/orderEmail');
const { getOrCreateInvoice } = require('../utils/invoiceUtils');
const { normalizeIndianPhone } = require('../utils/phoneUtils');
const { queueShipmentCreation } = require('../utils/shipmentWorkers');
const { testPaymentsEnabled } = require('../utils/testMode');
const { restockRefundedOrder } = require('./orderController');
const {
    PAYABLE_STATUSES,
    buildTrustedOrderItems,
    consumePurchasedCart,
    describeGatewayError,
    extractPaymentReference,
    extractRefundReference,
    finalizePaidOrderOnce,
    paymentError,
    paymentMatchesOrder,
    pickPaymentOutcome,
    productNameMatcher,
    shouldCaptureAuthorizedPayment,
    shouldRefundCapturedPayment,
    verifyPaymentSignature,
    verifyWebhookSignature
} = require('../utils/paymentUtils');

function normalizeShippingAddress(input = {}) {
    const address = {
        name: String(input.name ?? input.fullName ?? '').trim(),
        phone: normalizeIndianPhone(input.phone) || '',
        email: '',
        address: String(input.address ?? '').trim(),
        landmark: String(input.landmark ?? '').trim(),
        city: String(input.city ?? '').trim(),
        state: String(input.state ?? '').trim(),
        postalCode: String(input.postalCode ?? input.pincode ?? '').trim(),
        country: 'India'
    };
    const required = ['name', 'phone', 'address', 'city', 'state', 'postalCode'];
    if (required.some((key) => !address[key]) || !/^[6-9]\d{9}$/.test(address.phone) || !/^\d{6}$/.test(address.postalCode)) {
        throw paymentError(400, 'Enter valid delivery details before paying.');
    }
    return address;
}

// Finds the real database product for a cart line. The shop now sends the
// MongoDB _id; older carts may still hold a legacy id (1, 2, ...) plus the
// product name, so the name is matched case-insensitively as a fallback.
async function findDatabaseProduct(productId, requestedName) {
    if (mongoose.isValidObjectId(productId)) {
        const byId = await Product.findById(productId);
        if (byId && byId.isActive !== false) return byId;
    }
    const matcher = productNameMatcher(requestedName);
    if (!matcher) return null;
    const matches = await Product.find({ name: matcher, isActive: { $ne: false } }).limit(2);
    return matches.length === 1 ? matches[0] : null;
}

/* ------------------------------------------------------------------ */
/* 1. CREATE ORDER                                                    */
/* ------------------------------------------------------------------ */
async function createOrder(req, res) {
    let order;
    try {
        const client = getRazorpayClient();
        const shippingAddress = normalizeShippingAddress(req.body.shippingAddress || req.body.customer);
        const accountPhone = normalizeIndianPhone(req.user.phone);
        if (!accountPhone) {
            return res.status(400).json({ message: 'Save a valid mobile number in your profile before checkout.' });
        }
        if (shippingAddress.phone !== accountPhone) {
            return res.status(400).json({ message: 'Use the mobile number saved in your profile for this order.' });
        }
        shippingAddress.email = req.user.email;
        const { items, amount } = await buildTrustedOrderItems(
            req.body.items,
            findDatabaseProduct
        );

        order = new Order({
            _id: new mongoose.Types.ObjectId(),
            user: req.user._id,
            items,
            shippingAddress,
            amount,
            currency: 'INR',
            paymentStatus: 'created',
            orderStatus: 'pending'
        });
        await order.save();

        const razorpayOrder = await client.orders.create({
            amount,
            currency: 'INR',
            receipt: String(order._id)
        });
        order.razorpayOrderId = razorpayOrder.id;
        await order.save();

        return res.status(201).json({
            orderId: String(order._id),
            razorpayOrderId: razorpayOrder.id,
            amount,
            currency: 'INR',
            keyId: process.env.RAZORPAY_KEY_ID
        });
    } catch (error) {
        if (order && !order.razorpayOrderId) {
            await Order.deleteOne({ _id: order._id }).catch((cleanupError) => {
                console.error('Could not remove incomplete payment order:', cleanupError.message);
            });
        }
        if (error.status) return res.status(error.status).json({ message: error.message });

        const gateway = describeGatewayError(error);
        console.error('Could not create Razorpay order:', gateway.log);
        return res.status(gateway.status).json({ message: gateway.message });
    }
}

function getTestPaymentMode(req, res) {
    return res.status(200).json({ enabled: req.user?.role === 'admin' && testPaymentsEnabled() });
}

async function createTestOrder(req, res) {
    if (req.user?.role !== 'admin') return res.status(403).json({ message: 'Only a store administrator can create a local test order.' });
    if (!testPaymentsEnabled()) return res.status(404).json({ message: 'Local test payments are unavailable.' });
    const outcome = String(req.body?.outcome || '').trim().toLowerCase();
    if (!['paid', 'failed'].includes(outcome)) {
        return res.status(400).json({ message: 'Choose a simulated paid or failed payment.' });
    }

    try {
        const shippingAddress = normalizeShippingAddress(req.body.shippingAddress || req.body.customer);
        const accountPhone = normalizeIndianPhone(req.user.phone);
        if (!accountPhone) return res.status(400).json({ message: 'Save a valid mobile number in your profile before checkout.' });
        if (shippingAddress.phone !== accountPhone) {
            return res.status(400).json({ message: 'Use the mobile number saved in your profile for this order.' });
        }
        shippingAddress.email = req.user.email;
        const { items, amount } = await buildTrustedOrderItems(req.body.items, findDatabaseProduct);
        const paid = outcome === 'paid';
        const order = await Order.create({
            user: req.user._id,
            items,
            shippingAddress,
            amount,
            currency: 'INR',
            paymentProvider: 'test',
            paymentStatus: paid ? 'paid' : 'failed',
            orderStatus: paid ? 'confirmed' : 'cancelled',
            paymentMethod: 'test',
            paidAt: paid ? new Date() : null,
            failureReason: paid ? null : 'Payment was simulated as failed in local test mode.'
        });

        return res.status(201).json({
            orderId: String(order._id),
            amount: order.amount / 100,
            currency: order.currency,
            paymentProvider: 'test',
            paymentStatus: order.paymentStatus,
            orderStatus: order.orderStatus,
            paymentMethod: 'test',
            paidAt: order.paidAt
        });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        console.error('Could not create local test order:', error.message);
        return res.status(500).json({ message: 'The local test order could not be created.' });
    }
}

/* ------------------------------------------------------------------ */
/* 2. SETTLE (mark paid, cut stock, empty cart, send email) - once    */
/* ------------------------------------------------------------------ */
async function settlePaidOrder(order, paymentId, signature, gatewayPayment = null) {
    if (order.paymentProvider === 'test') throw paymentError(409, 'Local test orders cannot be settled by Razorpay.');
    let settlement;
    try {
        settlement = await mongoose.connection.transaction(async (session) => {
        const currentOrder = await Order.findById(order._id).session(session);
        if (!currentOrder) throw paymentError(404, 'Order not found.');
        if (currentOrder.paymentStatus === 'paid') {
            if (currentOrder.razorpayPaymentId !== paymentId) {
                throw paymentError(409, 'This order was paid with a different payment.');
            }
            return currentOrder.orderStatus === 'cancelled' && currentOrder.refundStatus === 'pending' && !currentOrder.razorpayRefundId
                ? { settled: false, needsRefund: true }
                : { settled: false, needsRefund: false };
        }

        // An unpaid order explicitly cancelled by the customer/store must never
        // be resurrected by a late capture or a delayed webhook.
        if (shouldRefundCapturedPayment(currentOrder)) {
            const reference = extractPaymentReference(gatewayPayment);
            currentOrder.paymentStatus = 'paid';
            currentOrder.razorpayPaymentId = paymentId;
            currentOrder.razorpaySignature = signature || null;
            currentOrder.paymentMethod = gatewayPayment?.method || null;
            currentOrder.paymentReference = reference.value;
            currentOrder.paymentReferenceType = reference.type;
            currentOrder.paidAt = new Date();
            currentOrder.failureReason = 'Payment was captured after the order was cancelled; a full refund is required.';
            currentOrder.refundStatus = 'pending';
            currentOrder.refundedAmount = 0;
            currentOrder.inventoryDeducted = false;
            currentOrder.inventoryRestocked = true;
            await currentOrder.save({ session });
            return { settled: false, needsRefund: true, lateCapture: true };
        }

        const settled = await finalizePaidOrderOnce(
            currentOrder,
            { paymentId, signature, gatewayPayment },
            async (changes) => {
                const updated = await Order.findOneAndUpdate(
                    { _id: currentOrder._id, paymentStatus: { $in: PAYABLE_STATUSES } },
                    { $set: changes },
                    { new: true, session }
                );
                if (!updated) throw paymentError(409, 'Order payment status changed. Please refresh.');

                for (const item of currentOrder.items) {
                    const product = await Product.findOneAndUpdate(
                        { _id: item.product, stock: { $gte: item.quantity } },
                        { $inc: { stock: -item.quantity } },
                        { new: true, session }
                    );
                    if (!product) throw paymentError(409, `${item.name} is no longer available in the requested quantity.`);
                }
                const user = await User.findById(currentOrder.user).session(session);
                if (user) {
                    user.cart = consumePurchasedCart(user.cart, currentOrder.items);
                    await user.save({ session });
                }
                currentOrder.inventoryDeducted = true;
                await currentOrder.save({ session });
            }
        );
        return { settled, needsRefund: false };
        });
    } catch (error) {
        if (error.code === 11000 && error.keyPattern?.razorpayPaymentId) {
            throw paymentError(409, 'This Razorpay payment was already applied to another order.');
        }
        if (error.status === 409 && /no longer available in the requested quantity/i.test(error.message)) {
            await refundCapturedOrderForStockout(order, paymentId, signature, gatewayPayment);
            return { settled: false, needsRefund: true };
        }
        throw error;
    }

    if (settlement.needsRefund) {
        await refundCapturedOrderForStockout(
            order,
            paymentId,
            signature,
            gatewayPayment,
            settlement.lateCapture ? 'Payment was captured after cancellation; refund the customer.' : undefined
        );
    }

    if (settlement.settled) {
        try {
            await queueShipmentCreation(order._id);
        } catch (error) {
            // Payment settlement must not be rolled back because the optional
            // carrier queue is unavailable. The order stays paid and can be
            // queued by the normal worker/admin flow later.
            console.error('Could not queue the paid order for carrier processing:', error.message);
        }
        try {
            // Reload: the `order` we were handed is from before the payment and
            // has no payment ID yet, which the email template requires.
            const paidOrder = await Order.findById(order._id);
            const invoiceCustomer = await User.findById(paidOrder.user).select('name email gstin');
            const invoice = await getOrCreateInvoice(paidOrder, invoiceCustomer);
            paidOrder.invoiceNumber = invoice.invoiceNumber;
            paidOrder.invoiceCreatedAt = invoice.issuedAt;
            await paidOrder.save();
            await sendOrderStatusEmail(paidOrder, 'confirmed');
        } catch (error) {
            console.error(`Could not finish invoice/order confirmation email for ${order._id}:`, error.message);
        }
    }
    return settlement.settled;
}

async function refundCapturedOrderForStockout(order, paymentId, signature, gatewayPayment = null, reason = 'Payment was captured, but the products sold out before the order could be confirmed.') {
    const orderToRefund = await mongoose.connection.transaction(async (session) => {
        const currentOrder = await Order.findById(order._id).session(session);
        if (!currentOrder) throw paymentError(404, 'Order not found.');
        if (currentOrder.paymentStatus === 'paid') {
            if (currentOrder.razorpayPaymentId !== paymentId) throw paymentError(409, 'This order was paid with a different payment.');
            return currentOrder;
        }
        currentOrder.paymentStatus = 'paid';
        currentOrder.statusBeforeCancellation = currentOrder.orderStatus;
        currentOrder.orderStatus = 'cancelled';
        currentOrder.razorpayPaymentId = paymentId;
        currentOrder.razorpaySignature = signature || null;
        currentOrder.paidAt = new Date();
        const reference = extractPaymentReference(gatewayPayment);
        currentOrder.paymentMethod = gatewayPayment?.method || currentOrder.paymentMethod || null;
        currentOrder.paymentReference = reference.value || currentOrder.paymentReference || null;
        currentOrder.paymentReferenceType = reference.type || currentOrder.paymentReferenceType || null;
        currentOrder.failureReason = reason;
        currentOrder.cancellationReason = currentOrder.cancellationReason || 'Automatic cancellation because requested stock was no longer available.';
        currentOrder.refundStatus = 'pending';
        currentOrder.refundedAmount = 0;
        currentOrder.inventoryDeducted = false;
        currentOrder.inventoryRestocked = true;
        await currentOrder.save({ session });
        return currentOrder;
    });

    if (orderToRefund.orderStatus !== 'cancelled' || orderToRefund.refundStatus !== 'pending' || orderToRefund.razorpayRefundId) return orderToRefund;
    try {
        const client = getRazorpayClient();
        let refund = null;
        const existingRefunds = await client.payments.fetchMultipleRefund(paymentId, { count: 100 });
        refund = (existingRefunds?.items || []).find((item) =>
            item.receipt === `INZEMT-${orderToRefund._id}` && Number(item.amount) === orderToRefund.amount && item.payment_id === paymentId
        ) || null;
        if (!refund) {
            refund = await client.payments.refund(paymentId, {
                amount: orderToRefund.amount,
                receipt: `INZEMT-${orderToRefund._id}`,
                notes: { order_id: String(orderToRefund._id), reason }
            });
        }
        if (refund.payment_id !== paymentId || Number(refund.amount) !== orderToRefund.amount) {
            console.error(`Razorpay refund did not match stockout order ${orderToRefund._id}; reconciliation is required.`);
        } else {
            orderToRefund.razorpayRefundId = refund.id || null;
            orderToRefund.refundedAmount = Number(refund.amount) || 0;
            orderToRefund.refundStatus = refund.status === 'processed' ? 'processed' : 'pending';
            const reference = extractRefundReference(refund);
            orderToRefund.refundReference = reference.value;
            orderToRefund.refundReferenceType = reference.type;
            await orderToRefund.save();
        }
    } catch (error) {
        console.error('Could not confirm automatic stockout refund:', describeGatewayError(error).log);
    }
    try {
        const latestOrder = await Order.findById(orderToRefund._id);
        await sendOrderStatusEmail(latestOrder, 'cancelled');
    } catch (error) {
        console.error(`Could not send stockout cancellation email for ${orderToRefund._id}:`, error.message);
    }
    return orderToRefund;
}

async function markOrderFailed(order, payment) {
    const reason = payment?.error_description || payment?.error_reason || 'The payment was not completed.';
    await Order.updateOne(
        { _id: order._id, paymentStatus: { $in: ['created', 'processing'] } },
        {
            $set: {
                paymentStatus: 'failed',
                orderStatus: 'cancelled',
                razorpayPaymentId: payment?.id || null,
                failureReason: reason
            }
        }
    );
}

function paymentSummary(order) {
    return {
        orderId: String(order._id),
        amount: order.amount / 100,
        currency: order.currency,
        paymentStatus: order.paymentStatus,
        paymentProvider: order.paymentProvider || 'razorpay',
        orderStatus: order.orderStatus,
        refundStatus: order.refundStatus || 'none',
        paymentId: order.razorpayPaymentId || null,
        paymentMethod: order.paymentMethod || null,
        paymentReference: order.paymentReference || null,
        paymentReferenceType: order.paymentReferenceType || null,
        refundReference: order.refundReference || null,
        refundReferenceType: order.refundReferenceType || null,
        failureReason: order.failureReason || null
    };
}

/* ------------------------------------------------------------------ */
/* 3. VERIFY (called by the browser right after Razorpay succeeds)    */
/* ------------------------------------------------------------------ */
async function verifyPayment(req, res) {
    try {
        const { orderId, razorpay_order_id: razorpayOrderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
        if (!mongoose.isValidObjectId(orderId) || !razorpayOrderId || !paymentId || !signature) {
            return res.status(400).json({ message: 'Payment details are incomplete.' });
        }

        const order = await Order.findOne({ _id: orderId, user: req.user._id });
        if (!order) return res.status(404).json({ message: 'Order not found.' });
        if (order.razorpayOrderId !== razorpayOrderId) {
            return res.status(400).json({ message: 'Payment does not match this order.' });
        }
        if (!verifyPaymentSignature(razorpayOrderId, paymentId, signature, process.env.RAZORPAY_KEY_SECRET)) {
            return res.status(400).json({ message: 'Payment signature is invalid.' });
        }

        // A valid signature proves the callback belongs to this Razorpay order.
        // It does not prove that the payment was captured, so only the gateway's
        // captured state can settle inventory and mark this order paid.
        const client = getRazorpayClient();
        let gatewayPayment;
        try {
            gatewayPayment = await client.payments.fetch(paymentId);
        } catch (lookupError) {
            await Order.updateOne({ _id: order._id, paymentStatus: 'created' }, { $set: { paymentStatus: 'processing' } });
            console.error('Could not confirm payment at Razorpay:', describeGatewayError(lookupError).log);
            const fresh = await Order.findById(order._id);
            return res.status(202).json({ ...paymentSummary(fresh), reconciled: false });
        }
        if (!paymentMatchesOrder(gatewayPayment, razorpayOrderId, order, paymentId)) {
            return res.status(400).json({ message: 'Payment does not match this order.' });
        }

        if (gatewayPayment.status === 'authorized' && !shouldCaptureAuthorizedPayment(gatewayPayment, order)) {
            await Order.updateOne({ _id: order._id, paymentStatus: 'created' }, { $set: { paymentStatus: 'processing' } });
            const fresh = await Order.findById(order._id);
            return res.status(202).json({ ...paymentSummary(fresh), reconciled: false });
        }

        if (shouldCaptureAuthorizedPayment(gatewayPayment, order)) {
            try {
                await client.payments.capture(paymentId, order.amount, order.currency);
            } catch (captureError) {
                // Capture can time out after succeeding. Always fetch the state
                // again before deciding whether the customer has paid.
                console.error('Razorpay capture needs reconciliation:', describeGatewayError(captureError).log);
            }
            try {
                gatewayPayment = await client.payments.fetch(paymentId);
            } catch (lookupError) {
                console.error('Could not confirm captured payment:', describeGatewayError(lookupError).log);
                gatewayPayment = null;
            }
        }

        if (gatewayPayment?.status === 'captured' && paymentMatchesOrder(gatewayPayment, razorpayOrderId, order)) {
            await settlePaidOrder(order, paymentId, signature, gatewayPayment);
        } else if (gatewayPayment?.status === 'failed') {
            await markOrderFailed(order, gatewayPayment);
        } else {
            await Order.updateOne({ _id: order._id, paymentStatus: 'created' }, { $set: { paymentStatus: 'processing' } });
            const fresh = await Order.findById(order._id);
            return res.status(202).json({ ...paymentSummary(fresh), reconciled: false });
        }

        const fresh = await Order.findById(order._id);
        return res.status(200).json(paymentSummary(fresh));
    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        console.error('Could not verify Razorpay payment:', error.message);
        return res.status(500).json({ message: 'Could not verify payment. Please contact support if money was deducted.' });
    }
}

/* ------------------------------------------------------------------ */
/* 4. STATUS (backend asks Razorpay what really happened)             */
/* ------------------------------------------------------------------ */
async function reconcileOrder(order) {
    if (order.paymentStatus === 'paid') {
        if (order.refundStatus === 'pending' && order.razorpayRefundId && order.razorpayPaymentId) {
            const client = getRazorpayClient();
            const refund = await client.payments.fetchRefund(order.razorpayPaymentId, order.razorpayRefundId);
            if (Number(refund.amount) === order.amount && refund.payment_id === order.razorpayPaymentId) {
                if (refund.status === 'processed') {
                    order.refundStatus = 'processed';
                    order.refundedAmount = Number(refund.amount);
                    const reference = extractRefundReference(refund);
                    order.refundReference = reference.value;
                    order.refundReferenceType = reference.type;
                    await order.save();
                } else if (refund.status === 'failed') {
                    order.refundStatus = 'failed';
                    const reference = extractRefundReference(refund);
                    order.refundReference = reference.value;
                    order.refundReferenceType = reference.type;
                    if (!String(order.cancellationReason || '').startsWith('Automatic cancellation because requested stock')) {
                        order.orderStatus = order.statusBeforeCancellation || 'confirmed';
                        order.statusBeforeCancellation = null;
                        order.cancellationReason = null;
                    }
                    await order.save();
                }
            }
        }
        return Order.findById(order._id);
    }
    if (!order.razorpayOrderId) return order;

    const client = getRazorpayClient();
    const list = await client.orders.fetchPayments(order.razorpayOrderId);
    let { outcome, payment } = pickPaymentOutcome(list?.items, order);

    if (outcome === 'authorized') {
        if (!shouldCaptureAuthorizedPayment(payment, order)) {
            await Order.updateOne({ _id: order._id, paymentStatus: 'created' }, { $set: { paymentStatus: 'processing' } });
            return Order.findById(order._id);
        }
        try {
            await client.payments.capture(payment.id, order.amount, order.currency);
        } catch (captureError) {
            console.error('Razorpay status capture needs reconciliation:', describeGatewayError(captureError).log);
        }
        const confirmed = await client.payments.fetch(payment.id);
        if (paymentMatchesOrder(confirmed, order.razorpayOrderId, order) && confirmed.status === 'captured') {
            payment = confirmed;
            outcome = 'paid';
        } else {
            outcome = confirmed?.status === 'failed' ? 'failed' : 'processing';
            payment = confirmed || payment;
        }
    }

    if (outcome === 'paid') {
        await settlePaidOrder(order, payment.id, null, payment);
    } else if (outcome === 'failed') {
        await markOrderFailed(order, payment);
    } else if (outcome === 'processing') {
        await Order.updateOne({ _id: order._id, paymentStatus: 'created' }, { $set: { paymentStatus: 'processing' } });
    }
    return Order.findById(order._id);
}

async function getPaymentStatus(req, res) {
    try {
        if (!mongoose.isValidObjectId(req.params.orderId)) {
            return res.status(404).json({ message: 'Order not found.' });
        }
        let order = await Order.findOne({ _id: req.params.orderId, user: req.user._id });
        if (!order) return res.status(404).json({ message: 'Order not found.' });

        let reconciled = true;
        try {
            order = await reconcileOrder(order);
        } catch (error) {
            if (error.status && error.status !== 409) throw error;
            reconciled = false;
            console.error('Could not reconcile payment status:', error.status ? error.message : describeGatewayError(error).log);
            order = await Order.findById(order._id);
        }
        return res.status(200).json({ ...paymentSummary(order), reconciled });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        console.error('Could not read payment status:', error.message);
        return res.status(500).json({ message: 'Could not check payment status.' });
    }
}

async function claimWebhookEvent(eventId, eventName) {
    const now = new Date();
    let existing = await RazorpayWebhookEvent.findById(eventId);
    if (!existing) {
        try {
            await RazorpayWebhookEvent.create({ _id: eventId, eventName, status: 'processing', processingStartedAt: now });
            return 'claimed';
        } catch (error) {
            if (error.code !== 11000) throw error;
            existing = await RazorpayWebhookEvent.findById(eventId);
        }
    }
    if (existing?.status === 'processed') return 'duplicate';

    const staleBefore = new Date(now.getTime() - 2 * 60 * 1000);
    const reclaimed = await RazorpayWebhookEvent.findOneAndUpdate(
        {
            _id: eventId,
            $or: [
                { status: 'failed' },
                { status: 'processing', processingStartedAt: { $lte: staleBefore } }
            ]
        },
        {
            $set: { eventName, status: 'processing', processingStartedAt: now, lastError: null },
            $inc: { attempts: 1 }
        },
        { new: true }
    );
    return reclaimed ? 'claimed' : 'busy';
}

/* ------------------------------------------------------------------ */
/* 5. WEBHOOK (Razorpay -> server, works even if the browser closes)  */
/* ------------------------------------------------------------------ */
async function webhook(req, res) {
    const signature = req.get('X-Razorpay-Signature');
    if (!verifyWebhookSignature(req.body, signature, process.env.RAZORPAY_WEBHOOK_SECRET)) {
        logWebhook('razorpay', 'rejected', { endpoint: '/api/webhooks/razorpay', reason: 'invalid_signature' });
        return res.status(400).json({ message: 'Invalid webhook signature.' });
    }

    let event;
    try {
        event = JSON.parse(req.body.toString('utf8'));
    } catch {
        logWebhook('razorpay', 'rejected', { endpoint: '/api/webhooks/razorpay', reason: 'invalid_json' });
        return res.status(400).json({ message: 'Invalid webhook payload.' });
    }
    if (!event || typeof event !== 'object' || Array.isArray(event) || typeof event.event !== 'string' || !event.event.trim() || event.event.length > 100) {
        logWebhook('razorpay', 'rejected', { endpoint: '/api/webhooks/razorpay', reason: 'invalid_event' });
        return res.status(400).json({ message: 'Invalid webhook payload.' });
    }

    const suppliedEventId = req.get('X-Razorpay-Event-Id');
    const eventId = suppliedEventId && suppliedEventId.length <= 200
        ? suppliedEventId
        : crypto.createHash('sha256').update(req.body).digest('hex');
    let claim;
    try {
        claim = await claimWebhookEvent(eventId, String(event.event || 'unknown'));
    } catch (error) {
        logWebhook('razorpay', 'failed', { eventId, eventType: event.event, reason: 'receipt_store_unavailable' });
        return res.status(503).json({ message: 'Webhook receipt could not be recorded. Razorpay should retry.' });
    }
    if (claim === 'duplicate') {
        logWebhook('razorpay', 'duplicate', { eventId, eventType: event.event });
        return res.status(200).json({ received: true, duplicate: true });
    }
    if (claim === 'busy') {
        logWebhook('razorpay', 'busy', { eventId, eventType: event.event });
        return res.status(503).json({ message: 'This webhook event is already being processed. Please retry.' });
    }

    let processingFailed = false;
    let receiptUpdateFailed = false;
    let orderId = '';
    try {
        if (event.event === 'refund.processed' || event.event === 'refund.created' || event.event === 'refund.failed') {
            const refund = event.payload?.refund?.entity;
            if (!refund?.payment_id || !refund?.id) return res.status(200).json({ received: true });
            const refundOrder = await Order.findOne({ razorpayPaymentId: refund.payment_id });
            if (!refundOrder) return res.status(200).json({ received: true });
            if (Number(refund.amount) !== refundOrder.amount) {
                console.error(`Razorpay refund ${refund.id} is not a full order refund; admin reconciliation is required.`);
                return res.status(200).json({ received: true });
            }

            if (event.event === 'refund.failed') {
                // Webhook deliveries can arrive out of order. A late failure
                // notification must not undo an already processed refund.
                if (refundOrder.refundStatus !== 'processed') {
                    refundOrder.refundStatus = 'failed';
                    if (!String(refundOrder.cancellationReason || '').startsWith('Automatic cancellation because requested stock')) {
                        refundOrder.orderStatus = refundOrder.statusBeforeCancellation || 'confirmed';
                        refundOrder.statusBeforeCancellation = null;
                        refundOrder.cancellationReason = null;
                    }
                }
            } else {
                refundOrder.razorpayRefundId = refund.id;
                refundOrder.refundedAmount = Number(refund.amount);
                if (event.event === 'refund.processed') refundOrder.refundStatus = 'processed';
                else if (refundOrder.refundStatus !== 'processed') refundOrder.refundStatus = 'pending';
                refundOrder.orderStatus = 'cancelled';
                const reference = extractRefundReference(refund);
                refundOrder.refundReference = reference.value;
                refundOrder.refundReferenceType = reference.type;
            }
            await refundOrder.save();
            if (event.event === 'refund.processed') {
                await restockRefundedOrder(refundOrder._id);
                try { await sendOrderStatusEmail(refundOrder, 'cancelled'); }
                catch (emailError) { console.error(`Could not send refund confirmation email for ${refundOrder._id}:`, emailError.message); }
            }
            return res.status(200).json({ received: true });
        }

        const payment = event.payload?.payment?.entity;
        const razorpayOrderId = payment?.order_id || event.payload?.order?.entity?.id;
        if (!razorpayOrderId) return res.status(200).json({ received: true });

        const order = await Order.findOne({ razorpayOrderId });
        if (!order) return res.status(200).json({ received: true });
        orderId = String(order._id);
        if (payment && !paymentMatchesOrder(payment, razorpayOrderId, order)) {
            return res.status(400).json({ message: 'Payment does not match this order.' });
        }

        if (event.event === 'payment.captured' || event.event === 'order.paid') {
            if (!payment || payment.status !== 'captured') return res.status(200).json({ received: true });
            if (!paymentMatchesOrder(payment, razorpayOrderId, order)) {
                return res.status(400).json({ message: 'Captured payment amount does not match the order.' });
            }
            await settlePaidOrder(order, payment.id, null, payment);
        } else if (event.event === 'payment.authorized') {
            await Order.updateOne({ _id: order._id, paymentStatus: 'created' }, { $set: { paymentStatus: 'processing' } });
        } else if (event.event === 'payment.failed') {
            await markOrderFailed(order, payment);
        }
        return res.status(200).json({ received: true });
    } catch (error) {
        processingFailed = true;
        if (error.status) return res.status(error.status).json({ message: error.message });
        return res.status(500).json({ message: 'Webhook processing failed.' });
    } finally {
        await RazorpayWebhookEvent.updateOne(
            { _id: eventId, status: 'processing' },
            {
                $set: processingFailed
                    ? { status: 'failed', lastError: 'Webhook processing failed.' }
                    : { status: 'processed', processedAt: new Date(), lastError: null }
            }
        ).catch(() => {
            receiptUpdateFailed = true;
            logWebhook('razorpay', 'failed', { eventId, eventType: event.event, orderId, reason: 'receipt_update_failed' });
        });
        logWebhook('razorpay', processingFailed || receiptUpdateFailed ? 'failed' : 'processed', {
            endpoint: '/api/webhooks/razorpay',
            eventId,
            eventType: event.event,
            orderId,
            reason: processingFailed ? 'handler_error' : receiptUpdateFailed ? 'receipt_update_failed' : undefined
        });
    }
}

module.exports = { createOrder, createTestOrder, getTestPaymentMode, verifyPayment, getPaymentStatus, webhook, claimWebhookEvent };
