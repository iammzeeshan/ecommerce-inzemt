const Order = require('../model/Order');
const { createShipmentForOrder, getTrackingByAwb, schedulePickup } = require('./shiprocketClient');
const { mergeTracking, trackingParts } = require('./shipmentTracking');
const { sendPendingShipmentStatusEmails } = require('./orderEmail');

const DEFAULT_TRACKING_INTERVAL_MS = 15 * 60 * 1000;
const STALE_LOCK_MS = 2 * 60 * 1000;
let trackingTimer;
let autoCreateTimer;
let autoPickupTimer;
let trackingRunActive = false;
let autoCreateRunActive = false;
let autoPickupRunActive = false;

function automaticCreationEnabled() {
    return String(process.env.SHIPROCKET_AUTO_CREATE || '').toLowerCase() === 'true'
        && String(process.env.SHIPROCKET_LIVE_CREATION_APPROVED || '').toLowerCase() === 'true';
}

function automaticPickupEnabled() {
    return String(process.env.SHIPROCKET_AUTO_PICKUP || '').toLowerCase() === 'true'
        && String(process.env.SHIPROCKET_LIVE_PICKUP_APPROVED || '').toLowerCase() === 'true';
}

function positiveEnvironment(name) {
    const value = Number(process.env[name]);
    return Number.isFinite(value) && value > 0 ? value : null;
}

function parcelDimensionsFromEnvironment() {
    return {
        weightKg: positiveEnvironment('SHIPROCKET_PACKAGE_WEIGHT_KG'),
        lengthCm: positiveEnvironment('SHIPROCKET_PACKAGE_LENGTH_CM'),
        breadthCm: positiveEnvironment('SHIPROCKET_PACKAGE_BREADTH_CM'),
        heightCm: positiveEnvironment('SHIPROCKET_PACKAGE_HEIGHT_CM')
    };
}

function hasParcelDimensions(dimensions) {
    return Object.values(dimensions).every((value) => Number.isFinite(value) && value > 0);
}

async function queueShipmentCreation(orderId) {
    if (!automaticCreationEnabled()) return false;
    const order = await Order.findById(orderId);
    if (!order || order.paymentProvider === 'test' || order.paymentStatus !== 'paid' || !order.razorpayPaymentId || order.orderStatus === 'cancelled') return false;
    if (order.shipment?.shiprocketOrderId || order.shipment?.status === 'creation_unknown') return false;
    if (!order.shipment) order.shipment = { provider: 'shiprocket' };
    order.shipment.autoCreateRequestedAt = order.shipment.autoCreateRequestedAt || new Date();
    order.shipment.nextAutoCreateAt = order.shipment.nextAutoCreateAt || new Date();
    order.shipment.syncStatus = 'queued';
    await order.save();
    return true;
}

async function queuePickupSchedule(orderOrId) {
    if (!automaticPickupEnabled()) return false;
    const order = typeof orderOrId === 'object' && orderOrId?._id
        ? orderOrId
        : await Order.findById(orderOrId);
    if (!order || order.paymentProvider === 'test' || order.paymentStatus !== 'paid' || !order.razorpayPaymentId || order.orderStatus === 'cancelled') return false;
    if (!order.shipment?.shipmentId || !order.shipment?.awb || !order.shipment?.labelUrl || order.shipment.pickupScheduledAt) return false;
    if (order.shipment.pickupScheduleStatus === 'manual_required') return false;
    order.shipment.pickupScheduleStatus = 'queued';
    order.shipment.pickupScheduleError = '';
    order.shipment.autoPickupRequestedAt = order.shipment.autoPickupRequestedAt || new Date();
    order.shipment.nextAutoPickupAt = order.shipment.nextAutoPickupAt || new Date();
    await order.save();
    return true;
}

async function processAutoCreateQueue() {
    if (autoCreateRunActive || !automaticCreationEnabled()) return;
    autoCreateRunActive = true;
    const now = new Date();
    const stale = new Date(now.getTime() - STALE_LOCK_MS);
    try {
        const pending = await Order.find({
            paymentStatus: 'paid',
            paymentProvider: { $ne: 'test' },
            orderStatus: { $ne: 'cancelled' },
            'shipment.autoCreateRequestedAt': { $ne: null },
            'shipment.nextAutoCreateAt': { $lte: now },
            $and: [{ $or: [
                { 'shipment.shiprocketOrderId': { $in: ['', null] }, 'shipment.status': { $nin: ['creation_unknown', 'awb_assignment_unknown'] } },
                { 'shipment.shiprocketOrderId': { $nin: ['', null] }, 'shipment.labelUrl': { $in: ['', null] }, 'shipment.status': { $ne: 'awb_assignment_unknown' } }
            ] }, { $or: [{ 'shipment.processing': { $ne: true } }, { 'shipment.processingStartedAt': { $lte: stale } }] }]
        }).sort({ 'shipment.autoCreateRequestedAt': 1 }).limit(10);

        for (const candidate of pending) {
            const locked = await Order.findOneAndUpdate(
                {
                    _id: candidate._id,
                    paymentStatus: 'paid',
                    paymentProvider: { $ne: 'test' },
                    orderStatus: { $ne: 'cancelled' },
                    'shipment.autoCreateRequestedAt': { $ne: null },
                    'shipment.nextAutoCreateAt': { $lte: now },
                    $and: [{ $or: [
                        { 'shipment.shiprocketOrderId': { $in: ['', null] }, 'shipment.status': { $nin: ['creation_unknown', 'awb_assignment_unknown'] } },
                        { 'shipment.shiprocketOrderId': { $nin: ['', null] }, 'shipment.labelUrl': { $in: ['', null] }, 'shipment.status': { $ne: 'awb_assignment_unknown' } }
                    ] }, { $or: [{ 'shipment.processing': { $ne: true } }, { 'shipment.processingStartedAt': { $lte: stale } }] }]
                },
                { $set: { 'shipment.processing': true, 'shipment.processingStartedAt': now, 'shipment.syncStatus': 'syncing' }, $inc: { 'shipment.autoCreateAttempts': 1 } },
                { new: true }
            );
            if (!locked) continue;
            const dimensions = parcelDimensionsFromEnvironment();
            if (!hasParcelDimensions(dimensions)) {
                locked.shipment.processing = false;
                locked.shipment.processingStartedAt = null;
                locked.shipment.syncStatus = 'not_configured';
                locked.shipment.lastSyncError = 'Set measured SHIPROCKET_PACKAGE_WEIGHT_KG and package dimensions before enabling automatic shipping.';
                locked.shipment.nextAutoCreateAt = new Date(Date.now() + 60 * 60 * 1000);
                await locked.save();
                continue;
            }
            try {
                await createShipmentForOrder(locked, dimensions);
                locked.shipment.processing = false;
                locked.shipment.processingStartedAt = null;
                locked.shipment.autoCreateRequestedAt = null;
                locked.shipment.nextAutoCreateAt = null;
                locked.shipment.syncStatus = 'synced';
                locked.shipment.lastSyncError = '';
                await queuePickupSchedule(locked);
                await locked.save();
            } catch (error) {
                locked.shipment.processing = false;
                locked.shipment.processingStartedAt = null;
                if (['creation_unknown', 'awb_assignment_unknown'].includes(locked.shipment.status)) {
                    locked.shipment.syncStatus = 'manual_required';
                    locked.shipment.nextAutoCreateAt = null;
                } else {
                    const attempts = Math.max(1, Number(locked.shipment.autoCreateAttempts) || 1);
                    const delay = Math.min(60 * 60 * 1000, 60 * 1000 * (2 ** Math.min(attempts - 1, 6)));
                    locked.shipment.syncStatus = error.status === 422 || error.status === 400 ? 'failed' : 'retrying';
                    locked.shipment.lastSyncError = String(error.message || 'Shiprocket synchronization failed.').slice(0, 300);
                    locked.shipment.nextAutoCreateAt = new Date(Date.now() + delay);
                }
                await locked.save().catch((saveError) => console.error('Could not save shipment retry state:', saveError.message));
            }
        }
    } catch (error) {
        console.error('Automatic shipment queue could not run:', error.message);
    } finally {
        autoCreateRunActive = false;
    }
}

async function processAutoPickupQueue() {
    if (autoPickupRunActive || !automaticPickupEnabled()) return;
    autoPickupRunActive = true;
    const now = new Date();
    try {
        const pending = await Order.find({
            paymentStatus: 'paid',
            paymentProvider: { $ne: 'test' },
            orderStatus: { $ne: 'cancelled' },
            'shipment.shipmentId': { $nin: ['', null] },
            'shipment.awb': { $nin: ['', null] },
            'shipment.labelUrl': { $nin: ['', null] },
            'shipment.pickupScheduledAt': null,
            'shipment.autoPickupRequestedAt': { $ne: null },
            'shipment.nextAutoPickupAt': { $lte: now },
            'shipment.pickupScheduleStatus': { $nin: ['manual_required', 'scheduled'] },
            'shipment.pickupScheduleLockAt': null
        }).sort({ 'shipment.autoPickupRequestedAt': 1 }).limit(10);

        for (const candidate of pending) {
            const locked = await Order.findOneAndUpdate({
                _id: candidate._id,
                paymentStatus: 'paid',
                paymentProvider: { $ne: 'test' },
                orderStatus: { $ne: 'cancelled' },
                'shipment.shipmentId': { $nin: ['', null] },
                'shipment.awb': { $nin: ['', null] },
                'shipment.labelUrl': { $nin: ['', null] },
                'shipment.pickupScheduledAt': null,
                'shipment.autoPickupRequestedAt': { $ne: null },
                'shipment.nextAutoPickupAt': { $lte: now },
                'shipment.pickupScheduleStatus': { $nin: ['manual_required', 'scheduled'] },
                'shipment.pickupScheduleLockAt': null
            }, {
                $set: { 'shipment.pickupScheduleLockAt': now, 'shipment.pickupScheduleStatus': 'syncing' },
                $inc: { 'shipment.autoPickupAttempts': 1 }
            }, { new: true });
            if (!locked) continue;

            try {
                const response = await schedulePickup(locked.shipment.shipmentId);
                locked.shipment.pickupScheduledAt = new Date();
                locked.shipment.pickupScheduleStatus = 'scheduled';
                locked.shipment.pickupScheduleError = '';
                locked.shipment.pickupScheduleLockAt = null;
                locked.shipment.autoPickupRequestedAt = null;
                locked.shipment.nextAutoPickupAt = null;
                locked.shipment.syncStatus = 'synced';
                mergeTracking(locked, [{ status: 'pickup_scheduled', description: 'Pickup request accepted by Shiprocket.', eventAt: new Date() }], { currentStatus: 'pickup_scheduled', source: 'tracking_api', verified: true, now });
                await locked.save();
                try { await sendPendingShipmentStatusEmails(locked); }
                catch (emailError) { console.error('Could not send shipment update email:', emailError.message); }
                const data = response?.data?.pickup_scheduled_date || response?.pickup_scheduled_date;
                if (data && !Number.isNaN(new Date(data).getTime())) {
                    locked.shipment.pickupScheduledAt = new Date(data);
                    await locked.save();
                }
            } catch (error) {
                locked.shipment.pickupScheduleLockAt = null;
                locked.shipment.pickupScheduleError = String(error.message || 'Pickup scheduling failed.').slice(0, 300);
                if (error.status === 429) {
                    const attempts = Math.max(1, Number(locked.shipment.autoPickupAttempts) || 1);
                    const delay = Math.min(60 * 60 * 1000, 60 * 1000 * (2 ** Math.min(attempts - 1, 6)));
                    locked.shipment.pickupScheduleStatus = 'retrying';
                    locked.shipment.nextAutoPickupAt = new Date(Date.now() + delay);
                } else if (error.status && error.status < 500) {
                    locked.shipment.pickupScheduleStatus = 'failed';
                    locked.shipment.autoPickupRequestedAt = null;
                    locked.shipment.nextAutoPickupAt = null;
                } else {
                    // The carrier may have accepted the request before a timeout or 5xx.
                    // Stop automatic retries and require a human reconciliation.
                    locked.shipment.pickupScheduleStatus = 'manual_required';
                    locked.shipment.syncStatus = 'manual_required';
                    locked.shipment.autoPickupRequestedAt = null;
                    locked.shipment.nextAutoPickupAt = null;
                }
                await locked.save().catch((saveError) => console.error('Could not save pickup retry state:', saveError.message));
            }
        }
    } catch (error) {
        console.error('Automatic pickup queue could not run:', error.message);
    } finally {
        autoPickupRunActive = false;
    }
}

async function syncTrackedOrder(orderId) {
    const now = new Date();
    const stale = new Date(now.getTime() - STALE_LOCK_MS);
    const order = await Order.findOneAndUpdate(
        {
            _id: orderId,
            paymentStatus: 'paid',
            paymentProvider: { $ne: 'test' },
            'shipment.awb': { $nin: ['', null] },
            $or: [{ 'shipment.trackingSyncLockAt': null }, { 'shipment.trackingSyncLockAt': { $lte: stale } }]
        },
        { $set: { 'shipment.trackingSyncLockAt': now, 'shipment.syncStatus': 'syncing' } },
        { new: true }
    );
    if (!order) return false;
    try {
        const payload = await getTrackingByAwb(order.shipment.awb);
        const parts = trackingParts(payload);
        mergeTracking(order, parts.events, { currentStatus: parts.currentStatus, currentCode: parts.currentCode, source: 'tracking_api', verified: true, now });
        if (parts.trackUrl && /^https:\/\//i.test(parts.trackUrl)) order.shipment.trackingUrl = parts.trackUrl;
        if (parts.etd) order.shipment.expectedDeliveryAt = parts.etd;
        order.shipment.lastSyncedAt = now;
        order.shipment.lastSyncError = '';
        order.shipment.syncStatus = 'synced';
        order.shipment.nextTrackingSyncAt = new Date(now.getTime() + DEFAULT_TRACKING_INTERVAL_MS);
        order.shipment.trackingSyncLockAt = null;
        await order.save();
        try { await sendPendingShipmentStatusEmails(order); }
        catch (emailError) { console.error('Could not send shipment update email:', emailError.message); }
        return true;
    } catch (error) {
        order.shipment.trackingSyncLockAt = null;
        order.shipment.syncStatus = 'retrying';
        order.shipment.lastSyncError = String(error.message || 'Tracking synchronization failed.').slice(0, 300);
        order.shipment.nextTrackingSyncAt = new Date(now.getTime() + 5 * 60 * 1000);
        await order.save().catch((saveError) => console.error('Could not save tracking retry state:', saveError.message));
        return false;
    }
}

async function processTrackingFallback() {
    if (trackingRunActive) return;
    trackingRunActive = true;
    try {
        const now = new Date();
        const terminal = ['delivered', 'rto_delivered', 'cancelled'];
        const due = await Order.find({
            paymentStatus: 'paid',
            paymentProvider: { $ne: 'test' },
            'shipment.awb': { $nin: ['', null] },
            'shipment.status': { $nin: terminal },
            $or: [{ 'shipment.nextTrackingSyncAt': null }, { 'shipment.nextTrackingSyncAt': { $lte: now } }]
        }).select('_id').sort({ 'shipment.nextTrackingSyncAt': 1 }).limit(25);
        for (const order of due) await syncTrackedOrder(order._id);
    } catch (error) {
        console.error('Scheduled tracking synchronization failed:', error.message);
    } finally {
        trackingRunActive = false;
    }
}

function startShipmentWorkers() {
    if (!trackingTimer) {
        trackingTimer = setInterval(processTrackingFallback, DEFAULT_TRACKING_INTERVAL_MS);
        trackingTimer.unref?.();
    }
    if (automaticCreationEnabled() && !autoCreateTimer) {
        autoCreateTimer = setInterval(processAutoCreateQueue, 15000);
        autoCreateTimer.unref?.();
        processAutoCreateQueue().catch((error) => console.error('Automatic shipment queue could not start:', error.message));
    }
    if (automaticPickupEnabled() && !autoPickupTimer) {
        autoPickupTimer = setInterval(processAutoPickupQueue, 15000);
        autoPickupTimer.unref?.();
        processAutoPickupQueue().catch((error) => console.error('Automatic pickup queue could not start:', error.message));
    }
}

function stopShipmentWorkers() {
    if (trackingTimer) clearInterval(trackingTimer);
    if (autoCreateTimer) clearInterval(autoCreateTimer);
    if (autoPickupTimer) clearInterval(autoPickupTimer);
    trackingTimer = null;
    autoCreateTimer = null;
    autoPickupTimer = null;
}

module.exports = { automaticPickupEnabled, parcelDimensionsFromEnvironment, processAutoPickupQueue, queuePickupSchedule, queueShipmentCreation, startShipmentWorkers, stopShipmentWorkers };
