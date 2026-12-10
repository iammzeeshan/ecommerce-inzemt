const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const {
    buildTrustedOrderItems,
    extractPaymentReference,
    extractRefundReference,
    finalizePaidOrderOnce,
    verifyPaymentSignature,
    verifyWebhookSignature
} = require('../utils/paymentUtils');
const { webhook } = require('../controller/paymentController');

test('payment signature accepts valid signatures and rejects tampering', () => {
    const orderId = 'order_test_123';
    const paymentId = 'pay_test_456';
    const secret = 'test-secret';
    const valid = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');

    assert.equal(verifyPaymentSignature(orderId, paymentId, valid, secret), true);
    const tampered = `${valid[0] === '0' ? '1' : '0'}${valid.slice(1)}`;
    assert.equal(verifyPaymentSignature(orderId, paymentId, tampered, secret), false);
});

test('trusted order item prices and totals come only from database products', async () => {
    const databaseProduct = {
        _id: 'product-db-id',
        name: 'Database product',
        price: 12.5,
        stock: 5,
        imageUrl: '/database-image.png'
    };
    const result = await buildTrustedOrderItems(
        [{ id: 'legacy-id', title: 'Database product', price: 0.01, quantity: 2 }],
        async () => databaseProduct
    );

    assert.equal(result.amount, 2500);
    assert.equal(result.items[0].price, 12.5);
    assert.equal(result.items[0].name, 'Database product');
    assert.equal(result.items[0].image, '/database-image.png');
});

test('checkout rejects a cart quantity above the current database stock', async () => {
    const databaseProduct = { _id: 'product-db-id', name: 'Lavender Soap', price: 12.5, stock: 10 };
    await assert.rejects(
        buildTrustedOrderItems(
            [{ id: 'product-db-id', title: 'Lavender Soap', quantity: 11 }],
            async () => databaseProduct
        ),
        (error) => error.status === 409 && /not have enough stock/i.test(error.message)
    );
});

test('checkout permits quantities above 99 when they are within database stock', async () => {
    const databaseProduct = { _id: 'product-db-id', name: 'Lavender Soap', price: 12.5, stock: 120 };
    const result = await buildTrustedOrderItems(
        [{ id: 'product-db-id', title: 'Lavender Soap', quantity: 100 }],
        async () => databaseProduct
    );

    assert.equal(result.items[0].quantity, 100);
    assert.equal(result.amount, 125000);
});

test('paid-order finalization settles inventory only once', async () => {
    const order = { paymentStatus: 'created', orderStatus: 'pending' };
    let stockDecrements = 0;
    const persistAndSettle = async (changes) => {
        stockDecrements += 1;
        Object.assign(order, changes);
    };

    assert.equal(await finalizePaidOrderOnce(order, {
        paymentId: 'pay_1',
        gatewayPayment: { method: 'upi', acquirer_data: { rrn: '123456789012' } }
    }, persistAndSettle), true);
    assert.equal(await finalizePaidOrderOnce(order, { paymentId: 'pay_1' }, persistAndSettle), false);
    assert.equal(stockDecrements, 1);
    assert.equal(order.paymentStatus, 'paid');
    assert.equal(order.paymentMethod, 'upi');
    assert.equal(order.paymentReference, '123456789012');
    assert.equal(order.paymentReferenceType, 'rrn');
});

test('payment and refund bank references are extracted only when Razorpay supplies them', () => {
    assert.deepEqual(extractPaymentReference({
        method: 'upi',
        acquirer_data: { rrn: '123456789012', bank_transaction_id: 'bank-1' }
    }), { type: 'rrn', value: '123456789012' });
    assert.deepEqual(extractPaymentReference({ method: 'card', acquirer_data: {} }), { type: null, value: null });
    assert.deepEqual(extractRefundReference({ acquirer_data: { arn: 'ARN-123' } }), { type: 'arn', value: 'ARN-123' });
});

test('webhook signature rejects invalid signatures', () => {
    const rawBody = Buffer.from('{"event":"payment.captured"}');
    const valid = crypto.createHmac('sha256', 'test-secret').update(rawBody).digest('hex');
    assert.equal(verifyWebhookSignature(rawBody, valid, 'test-secret'), true);
    assert.equal(verifyWebhookSignature(rawBody, 'bad-signature', 'test-secret'), false);
});

test('webhook endpoint rejects a bad signature without processing its payload', async () => {
    const previousSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    process.env.RAZORPAY_WEBHOOK_SECRET = 'test-secret';
    const response = {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };

    try {
        await webhook({
            body: Buffer.from('{"event":"payment.captured"}'),
            get: () => 'bad-signature'
        }, response);
        assert.equal(response.statusCode, 400);
        assert.equal(response.body.message, 'Invalid webhook signature.');
    } finally {
        if (previousSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
        else process.env.RAZORPAY_WEBHOOK_SECRET = previousSecret;
    }
});

test('webhook event receipts suppress processed duplicates and avoid concurrent double processing', async () => {
    const RazorpayWebhookEvent = require('../model/RazorpayWebhookEvent');
    const { claimWebhookEvent } = require('../controller/paymentController');
    const original = {
        findById: RazorpayWebhookEvent.findById,
        create: RazorpayWebhookEvent.create,
        findOneAndUpdate: RazorpayWebhookEvent.findOneAndUpdate
    };
    const records = new Map();
    RazorpayWebhookEvent.findById = async (id) => records.get(id) || null;
    RazorpayWebhookEvent.create = async (record) => {
        if (records.has(record._id)) throw Object.assign(new Error('duplicate'), { code: 11000 });
        records.set(record._id, { ...record });
        return record;
    };
    RazorpayWebhookEvent.findOneAndUpdate = async (filter, update) => {
        const record = records.get(filter._id);
        if (!record || (record.status !== 'failed' && !(record.status === 'processing' && record.processingStartedAt <= filter.$or[1].processingStartedAt.$lte))) return null;
        Object.assign(record, update.$set);
        record.attempts = (record.attempts || 1) + update.$inc.attempts;
        return record;
    };

    try {
        assert.equal(await claimWebhookEvent('event-1', 'payment.captured'), 'claimed');
        assert.equal(await claimWebhookEvent('event-1', 'payment.captured'), 'busy');
        records.get('event-1').status = 'processed';
        assert.equal(await claimWebhookEvent('event-1', 'payment.captured'), 'duplicate');
    } finally {
        RazorpayWebhookEvent.findById = original.findById;
        RazorpayWebhookEvent.create = original.create;
        RazorpayWebhookEvent.findOneAndUpdate = original.findOneAndUpdate;
    }
});
