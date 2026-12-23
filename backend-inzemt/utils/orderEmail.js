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

const SHIPMENT_EMAIL_STATUSES = new Set([
    'shipped', 'out_for_delivery', 'delivered', 'delayed', 'delivery_failed', 'rto_initiated', 'rto_delivered'
]);

function getStorefrontBaseUrl() {
    const configured = String(process.env.STORE_FRONTEND_URL || 'https://ecommerce-inzemt.inzemtsupport.workers.dev').trim();
    if (!configured) return '';
    try {
        const url = new URL(configured);
        const isLocalHost = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
        if (url.username || url.password || url.search || url.hash) return '';
        if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocalHost)) return '';
        return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
    } catch {
        return '';
    }
}

function getShipmentEmailDetails(order, status) {
    if (!SHIPMENT_EMAIL_STATUSES.has(status)) return null;
    const shipment = order.shipment || {};
    const baseUrl = getStorefrontBaseUrl();
    const history = Array.isArray(shipment.trackingHistory) ? shipment.trackingHistory : [];
    const deliveredEvent = status === 'delivered'
        ? history.filter((event) => event.status === 'delivered' && event.verified !== false)
            .sort((a, b) => new Date(a.eventAt || a.observedAt || 0) - new Date(b.eventAt || b.observedAt || 0)).at(-1)
        : null;
    const deliveredAt = deliveredEvent?.eventAt || deliveredEvent?.observedAt || (status === 'delivered' ? shipment.statusUpdatedAt : null);
    const expectedDeliveryAt = shipment.expectedDeliveryAt && !Number.isNaN(new Date(shipment.expectedDeliveryAt).getTime())
        ? new Date(shipment.expectedDeliveryAt)
        : null;
    return {
        courierName: shipment.courierName || '',
        awb: shipment.awb || '',
        expectedDeliveryAt,
        deliveredAt: deliveredAt && !Number.isNaN(new Date(deliveredAt).getTime()) ? new Date(deliveredAt) : null,
        trackingPageUrl: baseUrl ? `${baseUrl}/orders/${encodeURIComponent(String(order._id))}` : '',
        contactPageUrl: baseUrl ? `${baseUrl}/contact` : '',
        supportEmail: 'support@inzemt.info'
    };
}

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
    const shipmentDetails = getShipmentEmailDetails(order, status);
    const shipmentText = shipmentDetails ? [
        '',
        'Shipment details:',
        ...(shipmentDetails.courierName ? [`Courier: ${shipmentDetails.courierName}`] : []),
        ...(shipmentDetails.awb ? [`AWB / tracking ID: ${shipmentDetails.awb}`] : []),
        ...(shipmentDetails.expectedDeliveryAt ? [`Estimated delivery (courier estimate): ${shipmentDetails.expectedDeliveryAt.toLocaleDateString('en-IN')}`] : []),
        ...(shipmentDetails.deliveredAt ? [`Delivered at: ${shipmentDetails.deliveredAt.toLocaleString('en-IN')}`] : []),
        ...(shipmentDetails.trackingPageUrl ? [`Track your order: ${shipmentDetails.trackingPageUrl}`] : []),
        ...(shipmentDetails.contactPageUrl ? [`Contact support: ${shipmentDetails.contactPageUrl}`] : [`Contact support: mailto:${shipmentDetails.supportEmail}`])
    ] : [];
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
        ...shipmentText,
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
        invoiceNumber: invoice?.invoiceNumber || '',
        shipmentDetails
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

    const invoice = status === 'delivered' ? await Invoice.findOne({ order: latestOrder._id }) : null;
    const email = buildOrderStatusEmail(latestOrder, user, status, invoice);
    const attachments = invoice ? [{
        filename: `${invoice.invoiceNumber.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`,
        content: await renderInvoicePdf(invoice),
        contentType: 'application/pdf'
    }] : [];
    try {
        await sendEmail(email.to, email.subject, email.text, email.html, attachments);
        if (invoice) {
            invoice.events.push({ action: 'emailed', detail: 'Invoice attached to the delivery confirmation email.' });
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

function trackingEmailForStatus(status) {
    if (['picked_up', 'handed_to_courier', 'shipped'].includes(status)) {
        return { notificationKey: 'shipment_dispatched', emailStatus: 'shipped', legacyKeys: ['picked_up', 'handed_to_courier', 'shipped'] };
    }
    if (['out_for_delivery', 'delivered', 'delayed', 'delivery_failed', 'rto_initiated', 'rto_delivered'].includes(status)) {
        return { notificationKey: status, emailStatus: status, legacyKeys: [status] };
    }
    return null;
}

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
        const pendingByKey = new Map();
        for (const event of claimed.shipment.trackingHistory || []) {
            if (event.verified === false) continue;
            if (['delayed', 'delivery_failed', 'rto_initiated'].includes(event.status) && event.status !== claimed.shipment.status) continue;
            const notification = trackingEmailForStatus(event.status);
            if (!notification || notification.legacyKeys.some((key) => alreadyNotified.has(key))) continue;
            if (!pendingByKey.has(notification.notificationKey)) pendingByKey.set(notification.notificationKey, notification);
        }
        for (const notification of pendingByKey.values()) {
            await sendOrderStatusEmail(claimed, notification.emailStatus);
            claimed.shipment.notifiedTrackingStatuses.push(notification.notificationKey);
            alreadyNotified.add(notification.notificationKey);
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

module.exports = { buildOrderStatusEmail, sendOrderStatusEmail, sendPendingShipmentStatusEmails, trackingEmailForStatus };
