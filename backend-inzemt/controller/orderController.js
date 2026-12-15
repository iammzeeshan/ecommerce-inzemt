const mongoose = require('mongoose');
const Order = require('../model/Order');
const Product = require('../model/Product');
const { getRazorpayClient } = require('../config/razorpay');
const { extractRefundReference, paymentMatchesOrder, describeGatewayError } = require('../utils/paymentUtils');
const { sendOrderStatusEmail } = require('../utils/orderEmail');
const { mergeTracking, orderStatusForShipment } = require('../utils/shipmentTracking');
const { cancelShipment } = require('../utils/shiprocketClient');

const EMAIL_STATUSES = new Set(['shipping', 'shipped', 'out_for_delivery', 'delivered', 'cancelled']);
const PAID_ORDER_STATUSES = new Set(['confirmed', 'processing', 'packed', 'shipping', 'shipped', 'out_for_delivery', 'delivered', 'fulfilled']);
const DISPATCHED_STATUSES = new Set(['shipped', 'out_for_delivery', 'delivered', 'fulfilled']);
const ORDER_SELECT = '-razorpaySignature';

function safeOrder(order) {
    if (!order) return order;
    const safe = order.toObject ? order.toObject() : { ...order };
    delete safe.razorpaySignature;
    return safe;
}

async function notifyOrder(order, status) {
    if (!EMAIL_STATUSES.has(status)) return;
    try {
        await sendOrderStatusEmail(order, status);
    } catch (error) {
        console.error(`Could not send order status email for ${order._id}:`, error.message);
    }
}

async function restockRefundedOrder(orderId) {
    return mongoose.connection.transaction(async (session) => {
        const order = await Order.findById(orderId).session(session);
        if (!order) throw new Error('Order not found while restoring refunded inventory.');
        if (order.refundStatus !== 'processed' || order.inventoryRestocked) return false;
        for (const item of order.items) {
            const product = await Product.findByIdAndUpdate(
                item.product,
                { $inc: { stock: item.quantity } },
                { new: true, session }
            );
            if (!product) throw new Error(`Product ${item.product} is missing while restoring inventory.`);
        }
        order.inventoryRestocked = true;
        await order.save({ session });
        return true;
    });
}

async function getOrders(req, res) {
    try {
        const isAdmin = req.user.role === 'admin';
        const query = isAdmin ? {} : { user: req.user._id };
        let ordersQuery = Order.find(query).select(ORDER_SELECT).sort({ createdAt: -1 });
        if (isAdmin) ordersQuery = ordersQuery.populate('user', 'name email').limit(200);
        const orders = await ordersQuery;
        return res.status(200).json({ orders });
    } catch (error) {
        console.error('Could not list orders:', error.message);
        return res.status(500).json({ message: 'Orders could not be loaded.' });
    }
}

async function getOrderById(req, res) {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Order not found.' });
    try {
        const order = await Order.findOne({ _id: req.params.id, user: req.user._id }).select(ORDER_SELECT);
        if (!order) return res.status(404).json({ message: 'Order not found.' });
        return res.status(200).json({ order });
    } catch (error) {
        console.error('Could not load order:', error.message);
        return res.status(500).json({ message: 'Order could not be loaded.' });
    }
}

async function updateOrderStatus(req, res) {
    const { id } = req.params;
    const { status } = req.body || {};
    const allowedStatuses = Order.schema.path('orderStatus').enumValues;
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Order not found.' });
    if (!allowedStatuses.includes(status)) return res.status(400).json({ message: 'Invalid order status.' });

    try {
        const order = await Order.findById(id);
        if (!order) return res.status(404).json({ message: 'Order not found.' });
        if (order.orderStatus === status) return res.status(200).json({ order: safeOrder(order) });
        if (PAID_ORDER_STATUSES.has(status) && order.paymentStatus !== 'paid') {
            return res.status(409).json({ message: 'Only paid orders can move to fulfillment.' });
        }
        if (['shipped', 'out_for_delivery', 'delivered', 'fulfilled'].includes(status)) {
            const verifiedStatus = order.shipment?.trackingHistory?.some((event) => event.verified && event.status === order.shipment.status);
            const trackingOrderStatus = orderStatusForShipment(order.shipment?.status);
            if (!verifiedStatus || trackingOrderStatus !== status) {
                return res.status(409).json({ message: 'Courier dispatch and delivery statuses update only from verified Shiprocket tracking events.' });
            }
        }
        if (status === 'cancelled' && order.paymentStatus === 'paid') {
            return res.status(409).json({ message: 'Use the cancel and refund action for a paid order.' });
        }

        order.orderStatus = status;
        if (status === 'cancelled') order.cancellationReason = String(req.body.reason || 'Cancelled by store').trim().slice(0, 300);
        await order.save();
        await notifyOrder(order, status);
        return res.status(200).json({ order: safeOrder(order) });
    } catch (error) {
        console.error('Could not update order status:', error.message);
        return res.status(500).json({ message: 'Order status could not be updated.' });
    }
}

async function cancelOrder(req, res) {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Order not found.' });
    let cancellationStage = 'load order';
    try {
        const order = await Order.findById(req.params.id);
        if (!order) return res.status(404).json({ message: 'Order not found.' });
        if (order.paymentProvider === 'test') {
            return res.status(409).json({ message: 'Local test orders cannot use the real refund or cancellation flow.' });
        }
        const courierHasParcel = ['out_for_pickup', 'picked_up', 'handed_to_courier', 'in_transit', 'destination_hub', 'out_for_delivery', 'delivered', 'rto_initiated', 'rto_in_transit', 'rto_delivered'].includes(order.shipment?.status);
        if (DISPATCHED_STATUSES.has(order.orderStatus) || courierHasParcel) {
            return res.status(409).json({ message: 'An order that has been dispatched cannot be cancelled here. Contact the delivery partner and update the order after return confirmation.' });
        }
        if (order.refundStatus === 'processed') {
            return res.status(200).json({ order: safeOrder(order), message: 'This order is already cancelled and refunded.' });
        }
        if (order.refundStatus === 'pending') {
            return res.status(409).json({ order: safeOrder(order), message: 'Refund confirmation is pending. Check the refund before trying again.' });
        }

        const stockoutCancellation = String(order.cancellationReason || '').startsWith('Automatic cancellation because requested stock');
        order.cancellationReason = stockoutCancellation
            ? order.cancellationReason
            : String(req.body?.reason || 'Cancelled by store').trim().slice(0, 300);
        if (order.paymentStatus !== 'paid') {
            order.statusBeforeCancellation = order.orderStatus;
            order.orderStatus = 'cancelled';
            order.refundStatus = 'none';
            await order.save();
            await notifyOrder(order, 'cancelled');
            return res.status(200).json({ order: safeOrder(order), message: 'Order cancelled.' });
        }

        if (!order.razorpayPaymentId) return res.status(409).json({ message: 'A payment reference is missing; contact support before cancelling this paid order.' });
        cancellationStage = 'verify payment with Razorpay';
        const client = getRazorpayClient();
        const payment = await client.payments.fetch(order.razorpayPaymentId);
        if (!paymentMatchesOrder(payment, order.razorpayOrderId, order) || payment.status !== 'captured') {
            return res.status(409).json({ message: 'Razorpay has not confirmed a refundable captured payment for this order.' });
        }

        if (order.shipment?.shiprocketOrderId && order.shipment.status !== 'cancelled') {
            if (!order.shipment.awb) {
                return res.status(409).json({ message: 'A Shiprocket order exists without a confirmed AWB. Reconcile or cancel it in Shiprocket before cancelling this website order.' });
            }
            try {
                await cancelShipment(order.shipment.awb);
                mergeTracking(order, [{ status: 'cancelled', description: 'Shiprocket shipment cancellation requested before pickup.', eventAt: new Date() }], { currentStatus: 'cancelled', source: 'admin', verified: true });
                order.shipment.lastSyncedAt = new Date();
                order.shipment.syncStatus = 'synced';
                await order.save();
            } catch (shippingError) {
                const status = shippingError.status || 502;
                return res.status(status).json({ message: status >= 500 ? 'Shiprocket cancellation could not be confirmed. Check Shiprocket before retrying the store cancellation.' : shippingError.message });
            }
        }

        cancellationStage = 'save cancellation status';
        order.statusBeforeCancellation = order.statusBeforeCancellation || order.orderStatus;
        order.orderStatus = 'cancelled';
        order.refundStatus = 'pending';
        await order.save();

        try {
            cancellationStage = 'request refund from Razorpay';
            const refund = await client.payments.refund(order.razorpayPaymentId, {
                amount: order.amount,
                receipt: `INZEMT-${order._id}`,
                notes: { order_id: String(order._id), reason: order.cancellationReason }
            });
            if (refund.payment_id !== order.razorpayPaymentId || Number(refund.amount) !== order.amount) {
                console.error(`Razorpay returned a refund that does not match order ${order._id}.`);
                await notifyOrder(order, 'cancelled');
                return res.status(202).json({ order: safeOrder(order), message: 'Cancellation was recorded; refund confirmation is still pending.' });
            }
            order.razorpayRefundId = refund.id || null;
            order.refundedAmount = Number(refund.amount) || 0;
            order.refundStatus = refund.status === 'processed' ? 'processed' : 'pending';
            const reference = extractRefundReference(refund);
            order.refundReference = reference.value;
            order.refundReferenceType = reference.type;
            await order.save();
            if (order.refundStatus === 'processed') await restockRefundedOrder(order._id);
            await notifyOrder(order, 'cancelled');
            return res.status(order.refundStatus === 'processed' ? 200 : 202).json({
                order: safeOrder(order),
                message: order.refundStatus === 'processed' ? 'Order cancelled and refund submitted.' : 'Order cancelled; Razorpay is processing the refund.'
            });
        } catch (gatewayError) {
            // The refund request may have reached Razorpay before a network timeout.
            // Keep it pending and require a gateway lookup before another request.
            const gateway = describeGatewayError(gatewayError);
            console.error(`Could not confirm Razorpay refund for order ${order._id}:`, gateway.log);
            await notifyOrder(order, 'cancelled');
            return res.status(202).json({ order: safeOrder(order), message: 'Cancellation was recorded; refund confirmation is pending.' });
        }
    } catch (error) {
        if (error?.status) return res.status(error.status).json({ message: error.message });
        if (error?.statusCode) {
            const gateway = describeGatewayError(error);
            const description = error?.error?.description || error?.description || 'Razorpay did not provide a reason.';
            const paymentNotFound = Number(error.statusCode) === 400 && /id provided does not exist/i.test(description);
            const message = Number(error.statusCode) === 401 || paymentNotFound
                ? gateway.message
                : `Razorpay rejected payment verification (${error.statusCode}): ${description}`;
            console.error(`Could not cancel order at ${cancellationStage}:`, gateway.log);
            return res.status(gateway.status).json({ message });
        }
        const message = error?.message || error?.error?.description || error?.description || 'Unknown cancellation error';
        console.error(`Could not cancel order at ${cancellationStage}:`, message, { code: error?.code, statusCode: error?.statusCode });
        return res.status(502).json({ message: 'Order cancellation could not be confirmed. Check the order before retrying.' });
    }
}

async function reconcileRefund(req, res) {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Order not found.' });
    try {
        const order = await Order.findById(req.params.id);
        if (!order) return res.status(404).json({ message: 'Order not found.' });
        if (order.refundStatus === 'processed') {
            if (!order.inventoryRestocked) await restockRefundedOrder(order._id);
            return res.status(200).json({ order: safeOrder(await Order.findById(order._id)), message: 'Refund is complete and inventory is restored.' });
        }
        if (order.refundStatus !== 'pending' || !order.razorpayPaymentId) {
            return res.status(200).json({ order: safeOrder(order), message: 'No refund is waiting for confirmation.' });
        }

        const client = getRazorpayClient();
        const refunds = await client.payments.fetchMultipleRefund(order.razorpayPaymentId, { count: 100 });
        const expectedReceipt = `INZEMT-${order._id}`;
        const refund = (refunds?.items || []).find((item) =>
            item.receipt === expectedReceipt && Number(item.amount) === order.amount && item.payment_id === order.razorpayPaymentId
        );
        if (refund) {
            const wasProcessed = order.refundStatus === 'processed';
            order.razorpayRefundId = refund.id;
            order.refundedAmount = Number(refund.amount);
            order.refundStatus = refund.status === 'processed' ? 'processed' : 'pending';
            const reference = extractRefundReference(refund);
            order.refundReference = reference.value;
            order.refundReferenceType = reference.type;
            await order.save();
            if (order.refundStatus === 'processed') {
                await restockRefundedOrder(order._id);
                if (!wasProcessed) await notifyOrder(order, 'cancelled');
            }
            return res.status(order.refundStatus === 'processed' ? 200 : 202).json({ order: safeOrder(order), message: 'Refund status refreshed from Razorpay.' });
        }

        // A successful lookup with no matching refund means the first request did
        // not create one; restore the prior state so an admin can safely retry.
        const stockoutCancellation = String(order.cancellationReason || '').startsWith('Automatic cancellation because requested stock');
        order.refundStatus = 'failed';
        if (!stockoutCancellation) {
            order.orderStatus = order.statusBeforeCancellation || 'confirmed';
            order.cancellationReason = null;
            order.statusBeforeCancellation = null;
        }
        await order.save();
        return res.status(200).json({
            order: safeOrder(order),
            message: stockoutCancellation
                ? 'Razorpay has no matching refund. The order remains cancelled because stock is unavailable; retry the refund.'
                : 'Razorpay has no matching refund. The order is restored; cancellation can be retried.'
        });
    } catch (error) {
        console.error('Could not reconcile Razorpay refund:', error.message);
        return res.status(202).json({ message: 'Razorpay has not returned a final refund result yet. Do not submit another refund.' });
    }
}

function parseIndiaDate(date, endOfDay = false) {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    const parsed = new Date(`${date}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}+05:30`);
    const localDay = Number.isNaN(parsed.getTime())
        ? ''
        : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(parsed);
    return localDay !== date ? null : parsed;
}

async function getAnalytics(req, res) {
    try {
        const now = new Date();
        const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
        const end = parseIndiaDate(req.query.to || today, true);
        const defaultStart = new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000);
        const defaultStartDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(defaultStart);
        const start = parseIndiaDate(req.query.from || defaultStartDay);
        if (!start || !end || start > end) return res.status(400).json({ message: 'Choose a valid date range.' });
        if (end - start > 366 * 24 * 60 * 60 * 1000) return res.status(400).json({ message: 'Choose a range of one year or less.' });

        const [analytics] = await Order.aggregate([
            { $match: { createdAt: { $gte: start, $lte: end }, paymentProvider: { $ne: 'test' } } },
            { $facet: {
                summary: [{ $group: {
                    _id: null,
                    totalOrders: { $sum: 1 },
                    paidOrders: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, 1, 0] } },
                    cancelledOrders: { $sum: { $cond: [{ $eq: ['$orderStatus', 'cancelled'] }, 1, 0] } },
                    cancelledUnrefundedOrders: { $sum: { $cond: [{ $and: [
                        { $eq: ['$orderStatus', 'cancelled'] },
                        { $ne: ['$refundStatus', 'processed'] }
                    ] }, 1, 0] } },
                    refundedOrders: { $sum: { $cond: [{ $eq: ['$refundStatus', 'processed'] }, 1, 0] } },
                    deliveredOrders: { $sum: { $cond: [{ $and: [
                        { $eq: ['$paymentStatus', 'paid'] },
                        { $in: ['$orderStatus', ['delivered', 'fulfilled']] },
                        { $ne: ['$refundStatus', 'processed'] }
                    ] }, 1, 0] } },
                    paidInProgressOrders: { $sum: { $cond: [{ $and: [
                        { $eq: ['$paymentStatus', 'paid'] },
                        { $in: ['$orderStatus', ['pending', 'confirmed', 'processing', 'packed', 'shipping', 'shipped', 'out_for_delivery']] },
                        { $ne: ['$refundStatus', 'processed'] }
                    ] }, 1, 0] } },
                    pendingOrders: { $sum: { $cond: [{ $in: ['$paymentStatus', ['created', 'processing']] }, 1, 0] } },
                    capturedAmountPaise: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$amount', 0] } },
                    refundedAmountPaise: { $sum: { $cond: [{ $eq: ['$refundStatus', 'processed'] }, '$refundedAmount', 0] } }
                } }],
                daily: [
                    { $group: {
                        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } },
                        orders: { $sum: 1 },
                        cancelled: { $sum: { $cond: [{ $eq: ['$orderStatus', 'cancelled'] }, 1, 0] } },
                        paid: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, 1, 0] } },
                        capturedAmountPaise: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$amount', 0] } },
                        refundedAmountPaise: { $sum: { $cond: [{ $eq: ['$refundStatus', 'processed'] }, '$refundedAmount', 0] } }
                    } },
                    { $sort: { _id: 1 } }
                ]
            } }
        ]);
        const summary = analytics?.summary?.[0] || {};
        return res.status(200).json({
            range: { from: req.query.from || defaultStartDay, to: req.query.to || today },
            summary: {
                totalOrders: summary.totalOrders || 0,
                paidOrders: summary.paidOrders || 0,
                cancelledOrders: summary.cancelledOrders || 0,
                cancelledUnrefundedOrders: summary.cancelledUnrefundedOrders || 0,
                refundedOrders: summary.refundedOrders || 0,
                deliveredOrders: summary.deliveredOrders || 0,
                paidInProgressOrders: summary.paidInProgressOrders || 0,
                pendingOrders: summary.pendingOrders || 0,
                capturedAmountPaise: summary.capturedAmountPaise || 0,
                refundedAmountPaise: summary.refundedAmountPaise || 0,
                averagePaidOrderPaise: summary.paidOrders ? Math.round((summary.capturedAmountPaise || 0) / summary.paidOrders) : 0,
                netRevenuePaise: Math.max(0, (summary.capturedAmountPaise || 0) - (summary.refundedAmountPaise || 0))
            },
            daily: (analytics?.daily || []).map((day) => ({
                date: day._id,
                orders: day.orders,
                paid: day.paid,
                cancelled: day.cancelled,
                capturedAmountPaise: day.capturedAmountPaise,
                refundedAmountPaise: day.refundedAmountPaise,
                netRevenuePaise: Math.max(0, day.capturedAmountPaise - day.refundedAmountPaise)
            }))
        });
    } catch (error) {
        console.error('Could not load order analytics:', error.message);
        return res.status(500).json({ message: 'Order analytics could not be loaded.' });
    }
}

module.exports = { getOrders, getOrderById, updateOrderStatus, cancelOrder, reconcileRefund, getAnalytics, restockRefundedOrder };
