const Order = require('../model/Order');
const User = require('../model/User');
const sendEmail = require('../config/mailer');
const getOrderEmailTemplate = require('./orderEmailTemplate');
const Invoice = require('../model/Invoice');
const { renderInvoicePdf } = require('./pdfDocuments');

const ORDER_STATUS_MESSAGES = {
    confirmed: {
        subject: 'Your order has been placed',
        heading: 'CONFIRMED',
        message: 'has been placed and confirmed.'
    },
    shipping: {
        subject: 'Your order is shipping',
        heading: 'IS SHIPPING',
        message: 'is now shipping.'
    },
    shipped: {
        subject: 'Your order has shipped',
        heading: 'HAS SHIPPED',
        message: 'has shipped.'
    },
    out_for_delivery: {
        subject: 'Your order is out for delivery',
        heading: 'IS OUT FOR DELIVERY',
        message: 'is out for delivery.'
    },
    delivered: {
        subject: 'Your order has been delivered',
        heading: 'IS DELIVERED',
        message: 'has been delivered.'
    },
    pickup_scheduled: {
        subject: 'Courier pickup scheduled for your order',
        heading: 'PICKUP SCHEDULED',
        message: 'has a courier pickup request confirmed.'
    },
    picked_up: {
        subject: 'The courier picked up your order',
        heading: 'PICKED UP BY COURIER',
        message: 'has been handed to the courier.'
    },
    in_transit: {
        subject: 'Your order is in transit',
        heading: 'IN TRANSIT',
        message: 'is moving through the courier network.'
    },
    delayed: {
        subject: 'Your delivery is delayed',
        heading: 'DELIVERY DELAYED',
        message: 'has a delay reported by the courier.'
    },
    delivery_failed: {
        subject: 'The courier could not deliver your order',
        heading: 'DELIVERY ATTEMPT FAILED',
        message: 'could not be delivered on the latest attempt.'
    },
    rto_initiated: {
        subject: 'Your order is being returned to the store',
        heading: 'RETURN TO ORIGIN STARTED',
        message: 'is being returned to the store by the courier.'
    },
    rto_delivered: {
        subject: 'Your returned order reached the store',
        heading: 'RETURN RECEIVED',
        message: 'has been returned to the store.'
    },
    cancelled: {
        subject: 'Your order was cancelled',
        heading: 'WAS CANCELLED',
        message: 'was cancelled.'
    }
};

function buildOrderStatusEmail(order, user, status, invoice = null) {
    const statusMessage = ORDER_STATUS_MESSAGES[status];
    if (!statusMessage || !user?.email) return null;
    if (!Array.isArray(order.items) || order.items.length === 0 || !order.shippingAddress) {
        throw new Error(`Order ${order._id} is missing email details.`);
    }

    const orderNumber = String(order._id).toUpperCase();
    const formatINR = (amountPaise) => new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: order.currency || 'INR'
    }).format(amountPaise / 100);
    const emailItems = order.items.map((item) => {
        const unitPricePaise = Math.round(Number(item.price) * 100);
        if (!item.name || !Number.isSafeInteger(unitPricePaise) || !Number.isInteger(item.quantity) || item.quantity < 1) {
            throw new Error(`Order ${order._id} contains an invalid item for its status email.`);
        }
        const lineTotalPaise = unitPricePaise * Number(item.quantity);
        return {
            name: item.name,
            quantity: item.quantity,
            unitPrice: formatINR(unitPricePaise),
            lineTotal: formatINR(lineTotalPaise)
        };
    });
    const address = order.shippingAddress;
    const shippingLines = [
        address.name,
        address.phone,
        address.address,
        address.landmark,
        [address.city, address.state, address.postalCode].filter(Boolean).join(', '),
        address.country
    ].filter(Boolean);
    if (!Number.isSafeInteger(Number(order.amount)) || Number(order.amount) < 1) {
        throw new Error(`Order ${order._id} has an invalid total for its status email.`);
    }
    if (!order.razorpayPaymentId && status !== 'cancelled') {
        throw new Error(`Order ${order._id} has no payment ID for its status email.`);
    }
    const paymentLabel = order.razorpayPaymentId || 'Not paid';
    const refundLabel = status === 'cancelled' && order.paymentStatus === 'paid'
        ? (order.refundStatus === 'processed' ? `Refund completed: ${formatINR(order.refundedAmount || order.amount)}` : 'Refund requested; processing time depends on your bank.')
        : '';
    const text = [
        `Customer: ${user.name || 'Customer'} (${user.email})`,
        '',
        `Your INZEMT order #${orderNumber} ${statusMessage.message}`,
        '',
        'Items:',
        ...emailItems.map((item) => `- ${item.name} x ${item.quantity} at ${item.unitPrice} each: ${item.lineTotal}`),
        `Total amount: ${formatINR(Number(order.amount))}`,
        ...(invoice ? [`Invoice number: ${invoice.invoiceNumber}`] : []),
        `Payment ID: ${paymentLabel}`,
        ...(refundLabel ? [refundLabel] : []),
        `Latest update: ${String(status).replaceAll('_', ' ')}`,
        '',
        'Shipping address:',
        ...shippingLines,
        '',
        'Thank you for shopping with INZEMT.'
    ].join('\n');
    const html = getOrderEmailTemplate({
        customerName: user.name || 'Customer',
        statusMessage,
        orderNumber,
        orderStatus: status,
        items: emailItems,
        totalAmount: formatINR(Number(order.amount)),
        paymentId: paymentLabel,
        refundLabel,
        shippingAddress: shippingLines,
        invoiceNumber: invoice?.invoiceNumber || ''
    });

    return {
        to: user.email,
        subject: `INZEMT | ${statusMessage.subject} #${orderNumber}`,
        text,
        html
    };
}

async function sendOrderStatusEmail(order, status) {
    const statusMessage = ORDER_STATUS_MESSAGES[status];
    if (!statusMessage) return false;

    const [latestOrder, user] = await Promise.all([
        Order.findById(order._id),
        User.findById(order.user).select('email name')
    ]);
    if (!latestOrder) throw new Error(`Order ${order._id} could not be loaded for its status email.`);
    if (!user?.email) throw new Error(`No email address is available for order ${order._id}.`);

    const invoice = status === 'confirmed' ? await Invoice.findOne({ order: latestOrder._id }) : null;
    const email = buildOrderStatusEmail(latestOrder, user, status, invoice);
    const attachments = invoice ? [{
        filename: `${invoice.invoiceNumber.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`,
        content: await renderInvoicePdf(invoice),
        contentType: 'application/pdf'
    }] : [];
    try {
        await sendEmail(email.to, email.subject, email.text, email.html, attachments);
        if (invoice) {
            invoice.events.push({ action: 'emailed', detail: 'Invoice attached to the order confirmation email.' });
            await invoice.save();
        }
    } catch (error) {
        if (invoice) {
            invoice.events.push({ action: 'email_failed', detail: String(error.code || 'email delivery error').slice(0, 120) });
            await invoice.save().catch((saveError) => console.error('Could not record invoice email failure:', saveError.message));
        }
        throw error;
    }
    return true;
}

const TRACKING_EMAIL_STATUSES = new Set([
    'shipped', 'pickup_scheduled', 'picked_up', 'in_transit', 'out_for_delivery',
    'delayed', 'delivery_failed', 'delivered', 'rto_initiated', 'rto_delivered'
]);

async function sendPendingShipmentStatusEmails(order) {
    if (!order?._id) return 0;
    const lockAt = new Date();
    const stale = new Date(lockAt.getTime() - 5 * 60 * 1000);
    const claimed = await Order.findOneAndUpdate(
        { _id: order._id, $or: [{ 'shipment.notificationLockAt': null }, { 'shipment.notificationLockAt': { $lte: stale } }] },
        { $set: { 'shipment.notificationLockAt': lockAt } },
        { new: true }
    );
    if (!claimed?.shipment) return 0;
    let sent = 0;
    try {
        const alreadyNotified = new Set(claimed.shipment.notifiedTrackingStatuses || []);
        const pending = [...new Set((claimed.shipment.trackingHistory || []).map((event) => event.status))]
            .filter((status) => TRACKING_EMAIL_STATUSES.has(status) && !alreadyNotified.has(status));
        for (const status of pending) {
            await sendOrderStatusEmail(claimed, status);
            claimed.shipment.notifiedTrackingStatuses.push(status);
            alreadyNotified.add(status);
            await claimed.save();
            sent += 1;
        }
        return sent;
    } finally {
        await Order.updateOne(
            { _id: claimed._id, 'shipment.notificationLockAt': lockAt },
            { $set: { 'shipment.notificationLockAt': null } }
        );
    }
}

module.exports = { buildOrderStatusEmail, sendOrderStatusEmail, sendPendingShipmentStatusEmails };
