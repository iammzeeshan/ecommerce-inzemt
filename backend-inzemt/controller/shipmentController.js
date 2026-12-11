const crypto = require('crypto');
const mongoose = require('mongoose');
const { logWebhook } = require('../utils/webhookLog');
const Order = require('../model/Order');
const ShiprocketWebhookEvent = require('../model/ShiprocketWebhookEvent');
const { getTrackingByAwb, checkServiceability, schedulePickup, generateManifest, generateShiprocketInvoice, cancelShipment } = require('../utils/shiprocketClient');
const { mergeTracking, normalizeStatus, parseEventDate, trackingParts } = require('../utils/shipmentTracking');
const { sendPendingShipmentStatusEmails } = require('../utils/orderEmail');
const { testPaymentsEnabled } = require('../utils/testMode');

const TEST_SHIPMENT_STEPS = [
    ['shipment_booked', 'Local test: order handed to Blue Dart for shipment simulation.'],
    ['awb_assigned', 'Local test: simulated tracking ID assigned.'],
    ['pickup_scheduled', 'Local test: courier pickup scheduled.'],
    ['picked_up', 'Local test: courier picked up the parcel.'],
    ['in_transit', 'Local test: parcel is moving through the courier network.'],
    ['out_for_delivery', 'Local test: parcel is out for delivery.'],
    ['delivered', 'Local test: parcel marked delivered.']
];

const ALLOWED_WEBHOOK_STATUSES = new Set([
    'awb_assigned', 'label_generated', 'pickup_scheduled', 'pickup_queued', 'manifest_generated',
    'picked_up', 'delivered', 'cancelled', 'rto_initiated', 'rto_delivered', 'lost', 'pickup_failed',
    'rto_acknowledged', 'pickup_rescheduled', 'cancellation_requested', 'out_for_delivery', 'in_transit',
    'out_for_pickup', 'pickup_exception', 'delivery_failed', 'delayed', 'partially_delivered', 'destroyed',
    'damaged', 'destination_hub', 'misrouted', 'rto_ndr', 'rto_out_for_delivery', 'rto_in_transit',
    'reached_warehouse', 'handed_to_courier', 'shipment_booked'
]);

function safeText(value, max = 500) {
    return String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

function stableJson(value) {
    if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
    if (value && typeof value === 'object') {
        return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
    }
    return JSON.stringify(value);
}

function tokenMatches(expectedValue, suppliedValue) {
    const expected = Buffer.from(String(expectedValue || ''), 'utf8');
    const supplied = Buffer.from(String(suppliedValue || ''), 'utf8');
    return expected.length > 0 && expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
}

async function claimEvent(eventId) {
    const now = new Date();
    let existing = await ShiprocketWebhookEvent.findById(eventId);
    if (!existing) {
        try {
            await ShiprocketWebhookEvent.create({ _id: eventId, status: 'processing', processingStartedAt: now });
            return 'claimed';
        } catch (error) {
            if (error.code !== 11000) throw error;
            existing = await ShiprocketWebhookEvent.findById(eventId);
        }
    }
    if (existing?.status === 'processed') return 'duplicate';
    const stale = new Date(now.getTime() - 2 * 60 * 1000);
    const reclaimed = await ShiprocketWebhookEvent.findOneAndUpdate(
        { _id: eventId, $or: [{ status: 'failed' }, { status: 'processing', processingStartedAt: { $lte: stale } }] },
        { $set: { status: 'processing', processingStartedAt: now, lastError: null }, $inc: { attempts: 1 } },
        { new: true }
    );
    return reclaimed ? 'claimed' : 'busy';
}

function webhookEvent(body) {
    const awb = safeText(body.awb || body.awb_code, 80);
    const shipmentId = safeText(body.shipment_id || body.shipmentId, 80);
    const statusCode = Number(body.shipment_status_id ?? body.status_id ?? body.current_status_id);
    const rawStatus = body.shipment_status || body.current_status || body.status;
    const status = normalizeStatus(rawStatus, statusCode);
    const eventAt = parseEventDate(body.event_time || body.date || body.updated_at || body.created_at || body.current_timestamp);
    if ((!awb && !shipmentId) || !ALLOWED_WEBHOOK_STATUSES.has(status)) return null;
    return {
        awb,
        shipmentId,
        status,
        statusCode: Number.isInteger(statusCode) ? statusCode : null,
        description: safeText(body.current_status || body.shipment_status || body.status || status),
        location: safeText(body.location || body.current_location || body.city, 180),
        eventAt
    };
}

async function shiprocketWebhook(req, res) {
    const configuredToken = process.env.SHIPROCKET_WEBHOOK_TOKEN || '';
    if (!configuredToken) {
        logWebhook('shiprocket', 'rejected', { endpoint: '/api/webhooks/carrier-events', reason: 'token_not_configured' });
        return res.status(503).json({ message: 'Carrier webhook is not configured.' });
    }
    if (!tokenMatches(configuredToken, req.get('x-api-key'))) {
        logWebhook('shiprocket', 'rejected', { endpoint: '/api/webhooks/carrier-events', reason: 'invalid_token' });
        return res.status(401).json({ message: 'Webhook authentication failed.' });
    }
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        logWebhook('shiprocket', 'rejected', { endpoint: '/api/webhooks/carrier-events', reason: 'invalid_payload' });
        return res.status(400).json({ message: 'Invalid webhook payload.' });
    }

    const parsed = webhookEvent(req.body);
    if (!parsed) {
        logWebhook('shiprocket', 'rejected', { endpoint: '/api/webhooks/carrier-events', reason: 'invalid_shipment_reference_or_status' });
        return res.status(400).json({ message: 'Webhook payload is missing a shipment reference or valid status.' });
    }
    const stableBody = stableJson(req.body);
    const eventReference = safeText(req.body.event_id || req.get('x-shiprocket-event-id'), 160);
    const eventId = eventReference || crypto.createHash('sha256').update(stableBody).digest('hex');
    let claim;
    try { claim = await claimEvent(eventId); }
    catch (error) {
        logWebhook('shiprocket', 'failed', { eventId, status: parsed.status, reason: 'receipt_store_unavailable' });
        return res.status(503).json({ message: 'Webhook receipt could not be recorded. Please retry.' });
    }
    if (claim === 'duplicate') {
        logWebhook('shiprocket', 'duplicate', { eventId, status: parsed.status });
        return res.status(200).json({ received: true, duplicate: true });
    }
    if (claim === 'busy') {
        logWebhook('shiprocket', 'busy', { eventId, status: parsed.status });
        return res.status(503).json({ message: 'This webhook event is already being processed. Please retry.' });
    }

    let processingFailed = false;
    let matchedOrder = null;
    try {
        const match = { paymentStatus: 'paid', paymentProvider: { $ne: 'test' }, 'shipment.provider': { $ne: 'test' } };
        if (parsed.awb) match['shipment.awb'] = parsed.awb;
        if (parsed.shipmentId) match['shipment.shipmentId'] = parsed.shipmentId;
        matchedOrder = await Order.findOne(match);
        if (!matchedOrder || !matchedOrder.shipment) return res.status(200).json({ received: true, matched: false });

        const { added } = mergeTracking(matchedOrder, [parsed], {
            currentStatus: parsed.status,
            currentCode: parsed.statusCode,
            source: 'webhook',
            verified: true
        });
        if (added.length) {
            matchedOrder.shipment.lastSyncedAt = new Date();
            matchedOrder.shipment.lastSyncError = '';
            matchedOrder.shipment.syncStatus = 'synced';
            matchedOrder.shipment.nextTrackingSyncAt = new Date(Date.now() + 15 * 60 * 1000);
            await matchedOrder.save();
            try { await sendPendingShipmentStatusEmails(matchedOrder); }
                catch (emailError) { console.error('Could not send shipment update email:', emailError.message); }
        }
        return res.status(200).json({ received: true, matched: true });
    } catch (error) {
        processingFailed = true;
        if (matchedOrder?.shipment) {
            matchedOrder.shipment.syncStatus = 'failed';
            matchedOrder.shipment.lastSyncError = 'Carrier webhook could not be applied. Check the webhook receipt and retry tracking sync.';
            await matchedOrder.save().catch(() => {});
        }
        return res.status(500).json({ message: 'Webhook processing failed.' });
    } finally {
        let receiptUpdateFailed = false;
        await ShiprocketWebhookEvent.updateOne(
            { _id: eventId, status: 'processing' },
            { $set: processingFailed ? { status: 'failed', lastError: 'Webhook processing failed.' } : { status: 'processed', processedAt: new Date(), lastError: null } }
        ).catch(() => {
            receiptUpdateFailed = true;
            logWebhook('shiprocket', 'failed', { eventId, status: parsed.status, reason: 'receipt_update_failed' });
        });
        logWebhook('shiprocket', processingFailed || receiptUpdateFailed ? 'failed' : matchedOrder ? 'processed' : 'unmatched', {
            endpoint: '/api/webhooks/carrier-events',
            eventId,
            status: parsed.status,
            orderId: matchedOrder?._id,
            matched: Boolean(matchedOrder),
            reason: processingFailed ? 'handler_error' : receiptUpdateFailed ? 'receipt_update_failed' : undefined
        });
    }
}

async function getPaidOrder(id) {
    if (!mongoose.isValidObjectId(id)) return { error: { status: 404, message: 'Order not found.' } };
    const order = await Order.findById(id).select('-razorpaySignature');
    if (!order) return { error: { status: 404, message: 'Order not found.' } };
    if (order.paymentProvider === 'test') return { error: { status: 409, message: 'Local test orders cannot be sent to a real courier.' } };
    if (order.paymentStatus !== 'paid' || !order.razorpayPaymentId) return { error: { status: 409, message: 'Only backend-verified paid orders can use Shiprocket.' } };
    if (order.orderStatus === 'cancelled') return { error: { status: 409, message: 'A cancelled order cannot use Shiprocket.' } };
    return { order };
}

async function advanceTestShipment(req, res) {
    if (!testPaymentsEnabled()) return res.status(404).json({ message: 'Local shipment simulation is unavailable.' });
    if (!mongoose.isValidObjectId(req.params.orderId)) return res.status(404).json({ message: 'Order not found.' });

    try {
        const order = await Order.findById(req.params.orderId).select('-razorpaySignature');
        if (!order) return res.status(404).json({ message: 'Order not found.' });
        if (order.paymentProvider !== 'test' || order.paymentStatus !== 'paid') {
            return res.status(409).json({ message: 'Only paid local test orders can use shipment simulation.' });
        }
        if (order.orderStatus === 'cancelled' || order.orderStatus === 'delivered') {
            return res.status(409).json({ message: 'This test shipment is already in a final state.' });
        }

        const currentIndex = TEST_SHIPMENT_STEPS.findIndex(([status]) => status === order.shipment?.status);
        const nextStep = TEST_SHIPMENT_STEPS[currentIndex + 1];
        if (!nextStep) return res.status(409).json({ message: 'The test shipment is already delivered.' });
        if (String(req.body?.status || '') !== nextStep[0]) {
            return res.status(409).json({ message: `Advance the test shipment to ${nextStep[0]} next.` });
        }

        const [status, description] = nextStep;
        const now = new Date();
        if (!order.shipment) order.shipment = { provider: 'test' };
        order.shipment.provider = 'test';
        order.shipment.courierName = 'Blue Dart (test)';
        order.shipment.trackingUrl = '';
        if (status === 'awb_assigned') order.shipment.awb = `TEST-${String(order._id).slice(-8).toUpperCase()}`;
        mergeTracking(order, [{ status, description, eventAt: now }], {
            currentStatus: status,
            source: 'admin',
            verified: true,
            now
        });
        order.shipment.lastSyncedAt = now;
        order.shipment.syncStatus = 'synced';
        order.shipment.lastSyncError = '';
        await order.save();
        return res.status(200).json({ order: orderResponse(order), testMode: true });
    } catch (error) {
        console.error('Could not advance local test shipment:', error.message);
        return res.status(500).json({ message: 'The local shipment status could not be updated.' });
    }
}

function orderResponse(order) {
    const safe = order.toObject ? order.toObject() : order;
    delete safe.razorpaySignature;
    return safe;
}

async function getCourierServiceability(req, res) {
    try {
        const result = await getPaidOrder(req.params.orderId);
        if (result.error) return res.status(result.error.status).json({ message: result.error.message });
        const serviceability = await checkServiceability(result.order, req.body || {});
        return res.status(200).json(serviceability);
    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        console.error('Could not check courier serviceability:', error.message);
        return res.status(502).json({ message: 'Courier serviceability could not be checked. Please retry.' });
    }
}

async function syncOrderTracking(req, res) {
    try {
        const result = await getPaidOrder(req.params.orderId);
        if (result.error) return res.status(result.error.status).json({ message: result.error.message });
        const order = result.order;
        if (!order.shipment?.awb) return res.status(409).json({ message: 'This order does not have an AWB to track yet.' });
        const stale = new Date(Date.now() - 2 * 60 * 1000);
        const locked = await Order.findOneAndUpdate(
            { _id: order._id, $or: [{ 'shipment.trackingSyncLockAt': null }, { 'shipment.trackingSyncLockAt': { $lte: stale } }] },
            { $set: { 'shipment.trackingSyncLockAt': new Date(), 'shipment.syncStatus': 'syncing' } },
            { new: true }
        ).select('-razorpaySignature');
        if (!locked) return res.status(409).json({ message: 'Tracking is already being synchronized. Try again shortly.' });
        try {
            const payload = await getTrackingByAwb(locked.shipment.awb);
            const parts = trackingParts(payload);
            const { added } = mergeTracking(locked, parts.events, { currentStatus: parts.currentStatus, currentCode: parts.currentCode, source: 'tracking_api', verified: true });
            if (parts.trackUrl && /^https:\/\//i.test(parts.trackUrl)) locked.shipment.trackingUrl = parts.trackUrl;
            if (parts.etd) locked.shipment.expectedDeliveryAt = parts.etd;
            locked.shipment.lastSyncedAt = new Date();
            locked.shipment.lastSyncError = '';
            locked.shipment.syncStatus = 'synced';
            locked.shipment.trackingSyncLockAt = null;
            locked.shipment.nextTrackingSyncAt = new Date(Date.now() + 15 * 60 * 1000);
            await locked.save();
            try { await sendPendingShipmentStatusEmails(locked); }
                catch (emailError) { console.error('Could not send shipment update email:', emailError.message); }
            return res.status(200).json({ order: orderResponse(locked), addedEvents: added.length });
        } catch (error) {
            locked.shipment.trackingSyncLockAt = null;
            locked.shipment.syncStatus = 'failed';
            locked.shipment.lastSyncError = safeText(error.message || 'Tracking synchronization failed.', 300);
            locked.shipment.nextTrackingSyncAt = new Date(Date.now() + 5 * 60 * 1000);
            await locked.save().catch(() => {});
            if (error.status) return res.status(error.status).json({ message: error.message });
            console.error('Could not synchronize tracking:', error.message);
            return res.status(502).json({ message: 'Tracking could not be synchronized. Please retry.' });
        }
    } catch (error) {
        console.error('Could not load shipment for tracking:', error.message);
        return res.status(500).json({ message: 'Tracking could not be loaded.' });
    }
}

async function requestPickup(req, res) {
    try {
        const result = await getPaidOrder(req.params.orderId);
        if (result.error) return res.status(result.error.status).json({ message: result.error.message });
        const { order } = result;
        if (!order.shipment?.shipmentId || !order.shipment?.awb || !order.shipment?.labelUrl) {
            return res.status(409).json({ message: 'Create the Shiprocket order, AWB, and shipping label before requesting pickup.' });
        }
        if (order.shipment.pickupScheduledAt || order.shipment.pickupScheduleStatus === 'scheduled') return res.status(409).json({ message: 'A pickup request is already recorded for this shipment.' });
        if (['syncing', 'manual_required'].includes(order.shipment.pickupScheduleStatus)) return res.status(409).json({ message: 'Pickup scheduling needs reconciliation before another request can be sent.' });
        if (['picked_up', 'in_transit', 'out_for_delivery', 'delivered'].includes(order.shipment.status)) {
            return res.status(409).json({ message: 'This shipment has already been handed to the courier.' });
        }
        const now = new Date();
        const locked = await Order.findOneAndUpdate({
            _id: order._id,
            paymentStatus: 'paid',
            'shipment.pickupScheduledAt': null,
            'shipment.pickupScheduleStatus': { $nin: ['syncing', 'scheduled', 'manual_required'] },
            'shipment.pickupScheduleLockAt': null
        }, { $set: { 'shipment.pickupScheduleStatus': 'syncing', 'shipment.pickupScheduleLockAt': now } }, { new: true });
        if (!locked) return res.status(409).json({ message: 'Pickup scheduling is already in progress or needs reconciliation.' });
        let response;
        try {
            response = await schedulePickup(locked.shipment.shipmentId);
            locked.shipment.pickupScheduledAt = new Date();
            locked.shipment.pickupScheduleStatus = 'scheduled';
            locked.shipment.pickupScheduleError = '';
            locked.shipment.pickupScheduleLockAt = null;
            mergeTracking(locked, [{ status: 'pickup_scheduled', description: 'Pickup request accepted by Shiprocket.', eventAt: now }], { currentStatus: 'pickup_scheduled', source: 'tracking_api', verified: true, now });
            locked.shipment.lastSyncError = '';
            locked.shipment.syncStatus = 'synced';
            await locked.save();
        } catch (error) {
            locked.shipment.pickupScheduleLockAt = null;
            locked.shipment.pickupScheduleStatus = error.status === 429 ? 'failed' : 'manual_required';
            locked.shipment.pickupScheduleError = String(error.message || 'Pickup scheduling could not be confirmed.').slice(0, 300);
            if (locked.shipment.pickupScheduleStatus === 'manual_required') locked.shipment.syncStatus = 'manual_required';
            await locked.save().catch(() => {});
            throw error;
        }
        try { await sendPendingShipmentStatusEmails(locked); }
        catch (emailError) { console.error('Could not send shipment update email:', emailError.message); }
        return res.status(200).json({ order: orderResponse(locked), pickup: response });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        console.error('Could not schedule carrier pickup:', error.message);
        return res.status(502).json({ message: 'Pickup could not be requested. Check Shiprocket before retrying.' });
    }
}

async function createManifest(req, res) {
    try {
        const result = await getPaidOrder(req.params.orderId);
        if (result.error) return res.status(result.error.status).json({ message: result.error.message });
        const { order } = result;
        if (!order.shipment?.shipmentId || !order.shipment?.pickupScheduledAt) return res.status(409).json({ message: 'Schedule pickup before generating a manifest.' });
        const url = await generateManifest(order.shipment.shipmentId);
        if (!url) return res.status(502).json({ message: 'Shiprocket did not return a manifest URL.' });
        order.shipment.manifestUrl = url;
        await order.save();
        return res.status(200).json({ order: orderResponse(order) });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        console.error('Could not generate shipment manifest:', error.message);
        return res.status(502).json({ message: 'Manifest could not be generated. Please retry.' });
    }
}

async function createShiprocketInvoice(req, res) {
    try {
        const result = await getPaidOrder(req.params.orderId);
        if (result.error) return res.status(result.error.status).json({ message: result.error.message });
        const { order } = result;
        if (!order.shipment?.shiprocketOrderId) return res.status(409).json({ message: 'Create the Shiprocket order before generating its carrier invoice.' });
        const url = await generateShiprocketInvoice(order.shipment.shiprocketOrderId);
        if (!url) return res.status(502).json({ message: 'Shiprocket did not return an invoice URL.' });
        order.shipment.invoiceUrl = url;
        await order.save();
        return res.status(200).json({ order: orderResponse(order) });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        console.error('Could not generate carrier invoice:', error.message);
        return res.status(502).json({ message: 'Carrier invoice could not be generated. Please retry.' });
    }
}

async function cancelShiprocketShipment(req, res) {
    try {
        const result = await getPaidOrder(req.params.orderId);
        if (result.error) return res.status(result.error.status).json({ message: result.error.message });
        const { order } = result;
        if (!order.shipment?.awb) return res.status(409).json({ message: 'This order does not have an AWB to cancel.' });
        if (['picked_up', 'in_transit', 'out_for_delivery', 'delivered'].includes(order.shipment.status)) {
            return res.status(409).json({ message: 'The courier has picked up this parcel. Use the return process instead of shipment cancellation.' });
        }
        await cancelShipment(order.shipment.awb);
        mergeTracking(order, [{ status: 'cancelled', description: 'Shipment cancellation requested by the store.', eventAt: new Date() }], { currentStatus: 'cancelled', source: 'admin', verified: true });
        order.shipment.lastSyncedAt = new Date();
        order.shipment.syncStatus = 'synced';
        await order.save();
        return res.status(200).json({ order: orderResponse(order) });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        console.error('Could not cancel carrier shipment:', error.message);
        return res.status(502).json({ message: 'Shipment cancellation could not be confirmed. Check Shiprocket before retrying.' });
    }
}

module.exports = { advanceTestShipment, cancelShiprocketShipment, createManifest, createShiprocketInvoice, getCourierServiceability, requestPickup, shiprocketWebhook, syncOrderTracking };
