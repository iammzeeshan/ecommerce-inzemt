const crypto = require('crypto');

function safeEqualHex(expectedHex, receivedHex) {
    if (typeof receivedHex !== 'string' || !/^[a-f\d]+$/i.test(receivedHex) || receivedHex.length !== expectedHex.length) {
        return false;
    }

    return crypto.timingSafeEqual(Buffer.from(expectedHex, 'hex'), Buffer.from(receivedHex, 'hex'));
}

function verifyPaymentSignature(orderId, paymentId, signature, secret) {
    if (!orderId || !paymentId || !secret) return false;
    const expected = crypto
        .createHmac('sha256', secret)
        .update(`${orderId}|${paymentId}`)
        .digest('hex');
    return safeEqualHex(expected, signature);
}

function verifyWebhookSignature(rawBody, signature, secret) {
    if (!Buffer.isBuffer(rawBody) || !secret) return false;
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    return safeEqualHex(expected, signature);
}

// A payment can still succeed while the order is in any of these states
// (the customer may retry inside the Razorpay window after a failed attempt).
const PAYABLE_STATUSES = ['created', 'processing', 'failed'];

function paymentError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

async function buildTrustedOrderItems(requestedItems, findProduct) {
    if (!Array.isArray(requestedItems) || requestedItems.length < 1 || requestedItems.length > 100) {
        throw paymentError(400, 'Add at least one product to your order.');
    }

    const seenProducts = new Set();
    const items = [];
    let amount = 0;

    for (const requested of requestedItems) {
        const productId = String(requested?.productId ?? requested?.id ?? '').trim();
        const requestedName = String(requested?.name ?? requested?.title ?? '').trim();
        const quantity = Number(requested?.quantity);
        if (!productId || !Number.isInteger(quantity) || quantity < 1 || quantity > 1000000) {
            throw paymentError(400, 'One or more order items are invalid.');
        }

        const product = await findProduct(productId, requestedName);
        if (!product) throw paymentError(400, 'One or more products are no longer available.');
        const productKey = String(product._id);
        if (seenProducts.has(productKey)) throw paymentError(400, 'Products must be unique in an order.');
        seenProducts.add(productKey);

        if (quantity > product.stock) {
            throw paymentError(409, `${product.name} does not have enough stock.`);
        }

        const pricePaise = Math.round(Number(product.price) * 100);
        if (!Number.isSafeInteger(pricePaise) || pricePaise < 100) {
            throw paymentError(400, `${product.name} has an invalid price.`);
        }
        amount += pricePaise * quantity;
        if (!Number.isSafeInteger(amount)) throw paymentError(400, 'Order total is invalid.');

        items.push({
            product: product._id,
            name: product.name,
            price: pricePaise / 100,
            hsnCode: product.hsnCode || '3401',
            gstRate: Number.isFinite(Number(product.gstRate)) ? Number(product.gstRate) : 5,
            quantity,
            image: product.imageUrl || ''
        });
    }

    return { items, amount };
}

function paymentMatchesOrder(payment, razorpayOrderId, order, expectedPaymentId = null) {
    return Boolean(
        payment &&
        (!expectedPaymentId || payment.id === expectedPaymentId) &&
        payment.order_id === razorpayOrderId &&
        Number(payment.amount) === Number(order.amount) &&
        payment.currency === order.currency
    );
}

function shouldCaptureAuthorizedPayment(payment, order) {
    return Boolean(
        payment?.status === 'authorized' &&
        !(order?.orderStatus === 'cancelled' && order?.cancellationReason)
    );
}

function shouldRefundCapturedPayment(order) {
    return Boolean(order?.orderStatus === 'cancelled' && order?.cancellationReason);
}

function consumePurchasedCart(cart, orderItems) {
    const remaining = (Array.isArray(orderItems) ? orderItems : []).map((item) => ({
        productId: String(item.product || ''),
        name: normalizeProductName(item.name),
        quantity: Number(item.quantity) || 0
    }));

    return (Array.isArray(cart) ? cart : []).flatMap((item) => {
        const itemId = String(item.id || '');
        const itemName = normalizeProductName(item.title || item.name);
        const match = remaining.find((purchase) =>
            purchase.quantity > 0 && purchase.productId && purchase.productId === itemId
        ) || remaining.find((purchase) =>
            purchase.quantity > 0 && purchase.name && purchase.name === itemName
        );
        const quantity = Number(item.quantity);
        if (!match || !Number.isInteger(quantity) || quantity < 1) return [item];

        const consumed = Math.min(quantity, match.quantity);
        match.quantity -= consumed;
        const left = quantity - consumed;
        return left > 0 ? [{ ...item, quantity: left }] : [];
    });
}

async function finalizePaidOrderOnce(order, paymentDetails, persistAndSettle) {
    if (order.paymentStatus === 'paid') return false;
    if (!PAYABLE_STATUSES.includes(order.paymentStatus)) {
        throw paymentError(409, 'This order is not awaiting payment.');
    }

    const reference = extractPaymentReference(paymentDetails.gatewayPayment);
    const changes = {
        paymentStatus: 'paid',
        orderStatus: 'confirmed',
        razorpayPaymentId: paymentDetails.paymentId,
        razorpaySignature: paymentDetails.signature || null,
        paymentMethod: paymentDetails.gatewayPayment?.method || null,
        paymentReference: reference.value,
        paymentReferenceType: reference.type,
        failureReason: null,
        paidAt: new Date()
    };

    await persistAndSettle(changes);
    Object.assign(order, changes);
    return true;
}

function extractPaymentReference(payment) {
    const acquirer = payment?.acquirer_data || {};
    const candidates = [
        ['rrn', acquirer.rrn],
        ['utr', acquirer.utr],
        ['bank_transaction_id', acquirer.bank_transaction_id],
        ['upi_transaction_id', acquirer.upi_transaction_id],
        ['arn', acquirer.arn]
    ];
    const match = candidates.find(([, value]) => value !== undefined && value !== null && String(value).trim());
    return match ? { type: match[0], value: String(match[1]).trim() } : { type: null, value: null };
}

function extractRefundReference(refund) {
    const acquirer = refund?.acquirer_data || {};
    const candidates = [
        ['rrn', acquirer.rrn],
        ['utr', acquirer.utr],
        ['arn', acquirer.arn],
        ['bank_transaction_id', acquirer.bank_transaction_id]
    ];
    const match = candidates.find(([, value]) => value !== undefined && value !== null && String(value).trim());
    return match ? { type: match[0], value: String(match[1]).trim() } : { type: null, value: null };
}

function normalizeProductName(name) {
    return String(name ?? '').trim().replace(/[.\s]+$/, '').replace(/\s+/g, ' ').toLowerCase();
}

function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Matches "THE CITRUS RADIANCE." and "the citrus radiance" as the same product.
function productNameMatcher(requestedName) {
    const base = String(requestedName ?? '').trim().replace(/[.\s]+$/, '').replace(/\s+/g, ' ');
    if (!base) return null;
    return new RegExp(`^\\s*${escapeRegExp(base).replace(/ /g, '\\s+')}[.\\s]*$`, 'i');
}

// Turns a Razorpay SDK error into a safe message for the shop and a detailed
// line for the server log. SDK errors look like { statusCode, error: { description } }.
function describeGatewayError(error) {
    const statusCode = Number(error?.statusCode || 0);
    const description = error?.error?.description || error?.description || error?.message || 'Unknown gateway error';
    if (statusCode === 401 || /authentication failed/i.test(description)) {
        return {
            status: 503,
            message: 'Payments are temporarily unavailable (gateway credentials rejected). Please contact the store.',
            log: `Razorpay rejected the API keys: ${description}. Check RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are a matching pair (both test or both live).`
        };
    }
    if (statusCode === 400 && /id provided does not exist/i.test(description)) {
        return {
            status: 409,
            message: 'Razorpay could not find this payment in the configured account. Confirm the backend uses the API key pair and Test/Live mode that created the payment.',
            log: `Razorpay could not find the payment under the configured account (${statusCode}): ${description}. Check that the API key ID and secret belong to the same account and Test/Live mode used for this order.`
        };
    }
    if (statusCode >= 400 && statusCode < 500) {
        return {
            status: 502,
            message: 'The payment gateway could not accept this order. Please try again.',
            log: `Razorpay rejected the request (${statusCode}): ${description}`
        };
    }
    return {
        status: 502,
        message: 'The payment gateway is not reachable right now. Please try again in a moment.',
        log: `Razorpay request failed: ${description}`
    };
}

// Decides what really happened to an order from Razorpay's own list of payment
// attempts (never from the browser). Only attempts that match the order's
// amount and currency are considered.
function pickPaymentOutcome(payments, order) {
    const attempts = (Array.isArray(payments) ? payments : []).filter((payment) =>
        payment &&
        Number(payment.amount) === Number(order.amount) &&
        payment.currency === order.currency &&
        (!order.razorpayOrderId || payment.order_id === order.razorpayOrderId)
    );
    const captured = attempts.find((payment) => payment.status === 'captured');
    if (captured) return { outcome: 'paid', payment: captured };
    const authorized = attempts.find((payment) => payment.status === 'authorized');
    if (authorized) return { outcome: 'authorized', payment: authorized };
    const inFlight = attempts.find((payment) => payment.status === 'created');
    if (inFlight) return { outcome: 'processing', payment: inFlight };
    const failed = attempts
        .filter((payment) => payment.status === 'failed')
        .sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0));
    if (failed.length) return { outcome: 'failed', payment: failed[0] };
    return { outcome: 'none', payment: null };
}

module.exports = {
    PAYABLE_STATUSES,
    buildTrustedOrderItems,
    consumePurchasedCart,
    describeGatewayError,
    extractPaymentReference,
    extractRefundReference,
    finalizePaidOrderOnce,
    normalizeProductName,
    paymentError,
    paymentMatchesOrder,
    pickPaymentOutcome,
    productNameMatcher,
    shouldCaptureAuthorizedPayment,
    shouldRefundCapturedPayment,
    verifyPaymentSignature,
    verifyWebhookSignature
};
