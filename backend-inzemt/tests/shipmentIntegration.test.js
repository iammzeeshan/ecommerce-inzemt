const test = require('node:test');
const assert = require('node:assert/strict');
const { checkServiceability, createShipmentForOrder, resetTokenCacheForTests, schedulePickup } = require('../utils/shiprocketClient');
const { mergeTracking, normalizeStatus, parseEventDate } = require('../utils/shipmentTracking');
const { automaticPickupEnabled, queuePickupSchedule, queueShipmentCreation } = require('../utils/shipmentWorkers');
const { buildOrderStatusEmail } = require('../utils/orderEmail');
const { shiprocketWebhook } = require('../controller/shipmentController');
const Order = require('../model/Order');
const ShiprocketWebhookEvent = require('../model/ShiprocketWebhookEvent');

const ENV_KEYS = [
    'SHIPROCKET_EMAIL', 'SHIPROCKET_PASSWORD', 'SHIPROCKET_BASE_URL', 'SHIPROCKET_PICKUP_LOCATION',
    'SHIPROCKET_PICKUP_POSTCODE', 'SHIPROCKET_CHANNEL_ID', 'SHIPROCKET_AUTO_CREATE', 'SHIPROCKET_LIVE_CREATION_APPROVED',
    'SHIPROCKET_AUTO_PICKUP', 'SHIPROCKET_LIVE_PICKUP_APPROVED'
];

function saveEnvironment() {
    return Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
}

function restoreEnvironment(saved) {
    for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
    }
}

function jsonResponse(status, payload) {
    return new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } });
}

test('fake paid order completes a fully mocked prepaid Shiprocket flow without requesting pickup', async () => {
    const savedEnv = saveEnvironment();
    const savedFetch = global.fetch;
    const calls = [];
    resetTokenCacheForTests();
    Object.assign(process.env, {
        SHIPROCKET_EMAIL: 'fake-api-user@example.invalid',
        SHIPROCKET_PASSWORD: 'fake-password-only-for-this-test',
        SHIPROCKET_BASE_URL: 'https://apiv2.shiprocket.in/v1/external',
        SHIPROCKET_PICKUP_LOCATION: 'FAKE_TEST_PICKUP',
        SHIPROCKET_PICKUP_POSTCODE: '100001',
        SHIPROCKET_CHANNEL_ID: '13263932'
    });
    global.fetch = async (input, options = {}) => {
        const url = new URL(String(input));
        calls.push({ url, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null });
        if (url.pathname.endsWith('/auth/login')) return jsonResponse(200, { token: 'mock-only-token' });
        if (url.pathname.endsWith('/courier/serviceability/')) {
            assert.equal(url.searchParams.get('cod'), '0');
            return jsonResponse(200, { data: { available_courier_companies: [{ courier_company_id: 42, courier_name: 'Mock Courier', freight_charge: 25, etd: '3 days' }] } });
        }
        if (url.pathname.endsWith('/orders/create/adhoc')) return jsonResponse(200, { order_id: 700001, shipment_id: 700002 });
        if (url.pathname.endsWith('/courier/assign/awb')) return jsonResponse(200, { response: { data: { awb_code: 'FAKE-AWB-001', courier_name: 'Mock Courier' } } });
        if (url.pathname.endsWith('/courier/generate/label')) return jsonResponse(200, { label_url: 'https://mock.invalid/fake-label.pdf' });
        throw new Error(`Unexpected mocked Shiprocket call: ${url.pathname}`);
    };

    try {
        const order = {
            _id: 'FAKE-INZEMT-ORDER-001',
            createdAt: new Date('2026-01-01T10:00:00+05:30'),
            paymentStatus: 'paid',
            orderStatus: 'confirmed',
            razorpayPaymentId: 'FAKE-RAZORPAY-PAYMENT-001',
            amount: 10000,
            items: [{ product: 'FAKE-PRODUCT-001', name: 'Mock Soap', price: 100, quantity: 1, hsnCode: '3401' }],
            shippingAddress: { name: 'Fake Customer', phone: '9000000000', email: 'fake@example.invalid', address: '1 Test Road', city: 'Test City', state: 'Test State', postalCode: '200002', country: 'India' },
            shipment: {},
            async save() { return this; }
        };
        const updated = await createShipmentForOrder(order, { weightKg: 0.5, lengthCm: 10, breadthCm: 10, heightCm: 5 }, '42');
        assert.equal(updated.shipment.shiprocketOrderId, '700001');
        assert.equal(updated.shipment.shipmentId, '700002');
        assert.equal(updated.shipment.awb, 'FAKE-AWB-001');
        assert.equal(updated.shipment.courierName, 'Mock Courier');
        assert.equal(updated.shipment.labelUrl, 'https://mock.invalid/fake-label.pdf');
        assert.equal(updated.shipment.status, 'label_ready');
        assert.equal(updated.orderStatus, 'confirmed', 'order creation and AWB assignment must not mark dispatch');
        assert.equal(calls.find((call) => call.url.pathname.endsWith('/orders/create/adhoc')).body.payment_method, 'Prepaid');
        assert.equal(calls.some((call) => call.url.pathname.endsWith('/courier/generate/pickup')), false, 'pickup stays a separate explicit action');
        assert.equal(calls.some((call) => call.url.hostname !== 'apiv2.shiprocket.in'), false);

        await createShipmentForOrder(updated, { weightKg: 0.5, lengthCm: 10, breadthCm: 10, heightCm: 5 }, '42');
        assert.equal(calls.filter((call) => call.url.pathname.endsWith('/orders/create/adhoc')).length, 1, 'retrying a completed shipment does not create another Shiprocket order');
        assert.equal(calls.filter((call) => call.url.pathname.endsWith('/courier/assign/awb')).length, 1, 'retrying a completed shipment does not assign another AWB');
        assert.equal(calls.filter((call) => call.url.pathname.endsWith('/courier/generate/label')).length, 1, 'retrying a completed shipment does not generate a duplicate label');
    } finally {
        global.fetch = savedFetch;
        resetTokenCacheForTests();
        restoreEnvironment(savedEnv);
    }
});

test('a definite AWB rejection keeps its Shiprocket reason and lets the admin retry the existing shipment', async () => {
    const savedEnv = saveEnvironment();
    const savedFetch = global.fetch;
    const calls = [];
    let rejectFirstAssignment = true;
    resetTokenCacheForTests();
    Object.assign(process.env, {
        SHIPROCKET_EMAIL: 'fake-api-user@example.invalid',
        SHIPROCKET_PASSWORD: 'fake-password-only-for-this-test',
        SHIPROCKET_BASE_URL: 'https://apiv2.shiprocket.in/v1/external',
        SHIPROCKET_PICKUP_LOCATION: 'FAKE_TEST_PICKUP',
        SHIPROCKET_PICKUP_POSTCODE: '100001',
        SHIPROCKET_CHANNEL_ID: '13263932'
    });
    global.fetch = async (input, options = {}) => {
        const url = new URL(String(input));
        calls.push({ url, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null });
        if (url.pathname.endsWith('/auth/login')) return jsonResponse(200, { token: 'mock-only-token' });
        if (url.pathname.endsWith('/courier/serviceability/')) {
            return jsonResponse(200, { data: { available_courier_companies: [{ courier_company_id: 42, courier_name: 'Mock Courier', freight_charge: 25 }] } });
        }
        if (url.pathname.endsWith('/courier/assign/awb') && rejectFirstAssignment) {
            rejectFirstAssignment = false;
            return jsonResponse(422, { message: 'Insufficient wallet balance for AWB assignment.' });
        }
        if (url.pathname.endsWith('/courier/assign/awb')) {
            return jsonResponse(200, { awb_assign_status: 1, response: { data: { awb_code: 'FAKE-AWB-RETRY-001', courier_name: 'Mock Courier' } } });
        }
        if (url.pathname.endsWith('/courier/generate/label')) return jsonResponse(200, { label_url: 'https://mock.invalid/fake-label.pdf' });
        throw new Error(`Unexpected mocked Shiprocket call: ${url.pathname}`);
    };

    try {
        const order = {
            _id: 'FAKE-INZEMT-ORDER-RETRY',
            paymentStatus: 'paid',
            orderStatus: 'confirmed',
            razorpayPaymentId: 'FAKE-RAZORPAY-PAYMENT-RETRY',
            amount: 10000,
            items: [{ product: 'FAKE-PRODUCT-001', name: 'Mock Soap', price: 100, quantity: 1, hsnCode: '3401' }],
            shippingAddress: { name: 'Fake Customer', phone: '9000000000', email: 'fake@example.invalid', address: '1 Test Road', city: 'Test City', state: 'Test State', postalCode: '200002', country: 'India' },
            shipment: { shiprocketOrderId: '700101', shipmentId: '700102', status: 'awb_assignment_failed' },
            async save() { return this; }
        };
        const dimensions = { weightKg: 0.5, lengthCm: 10, breadthCm: 10, heightCm: 5 };

        await assert.rejects(createShipmentForOrder(order, dimensions, '42'), /Insufficient wallet balance/);
        assert.equal(order.shipment.status, 'awb_assignment_failed');
        assert.equal(order.shipment.syncStatus, 'failed');
        assert.match(order.shipment.lastSyncError, /Insufficient wallet balance/);

        const updated = await createShipmentForOrder(order, dimensions, '42');
        assert.equal(updated.shipment.awb, 'FAKE-AWB-RETRY-001');
        assert.equal(updated.shipment.status, 'label_ready');
        assert.equal(calls.filter((call) => call.url.pathname.endsWith('/orders/create/adhoc')).length, 0, 'retry must reuse the existing Shiprocket order');
        assert.equal(calls.filter((call) => call.url.pathname.endsWith('/courier/assign/awb')).length, 2);
    } finally {
        global.fetch = savedFetch;
        resetTokenCacheForTests();
        restoreEnvironment(savedEnv);
    }
});

test('unpaid orders are rejected before configuration or any Shiprocket request', async () => {
    const savedEnv = saveEnvironment();
    const savedFetch = global.fetch;
    global.fetch = async () => { throw new Error('network must not be called'); };
    for (const key of ['SHIPROCKET_EMAIL', 'SHIPROCKET_PASSWORD', 'SHIPROCKET_PICKUP_LOCATION', 'SHIPROCKET_PICKUP_POSTCODE']) delete process.env[key];
    try {
        await assert.rejects(
            createShipmentForOrder({ paymentStatus: 'processing', razorpayPaymentId: null }, {}),
            (error) => error.status === 409
        );
    } finally {
        global.fetch = savedFetch;
        restoreEnvironment(savedEnv);
    }
});

test('a rejected Shiprocket JWT is authenticated again once before retrying the API call', async () => {
    const savedEnv = saveEnvironment();
    const savedFetch = global.fetch;
    const calls = [];
    resetTokenCacheForTests();
    Object.assign(process.env, {
        SHIPROCKET_EMAIL: 'fake-api-user@example.invalid',
        SHIPROCKET_PASSWORD: 'fake-password-only-for-this-test',
        SHIPROCKET_BASE_URL: 'https://apiv2.shiprocket.in/v1/external',
        SHIPROCKET_PICKUP_LOCATION: 'FAKE_TEST_PICKUP',
        SHIPROCKET_PICKUP_POSTCODE: '100001',
        SHIPROCKET_CHANNEL_ID: '13263932'
    });
    global.fetch = async (input, options = {}) => {
        const url = new URL(String(input));
        calls.push({ url, authorization: options.headers?.Authorization });
        if (url.pathname.endsWith('/auth/login')) return jsonResponse(200, { token: `mock-token-${calls.filter((call) => call.url.pathname.endsWith('/auth/login')).length}` });
        if (url.pathname.endsWith('/courier/serviceability/')) {
            if (calls.filter((call) => call.url.pathname.endsWith('/courier/serviceability/')).length === 1) return jsonResponse(401, { message: 'Do not expose this response.' });
            return jsonResponse(200, { available_courier_companies: [{ courier_company_id: 7, courier_name: 'Mock Courier', rate: 10 }] });
        }
        throw new Error(`Unexpected mocked Shiprocket call: ${url.pathname}`);
    };
    try {
        const result = await checkServiceability(
            { amount: 10000, shippingAddress: { postalCode: '200002' } },
            { weightKg: 0.5, lengthCm: 10, breadthCm: 10, heightCm: 5 }
        );
        assert.equal(result.couriers[0].courierId, '7');
        assert.equal(calls.filter((call) => call.url.pathname.endsWith('/auth/login')).length, 2);
        assert.deepEqual(calls.filter((call) => call.url.pathname.endsWith('/courier/serviceability/')).map((call) => call.authorization), [
            'Bearer mock-token-1', 'Bearer mock-token-2'
        ]);
    } finally {
        global.fetch = savedFetch;
        resetTokenCacheForTests();
        restoreEnvironment(savedEnv);
    }
});

test('automatic live order creation stays off unless an operator enables the feature flag', async () => {
    const savedEnv = saveEnvironment();
    const previousFindById = require('../model/Order').findById;
    process.env.SHIPROCKET_AUTO_CREATE = 'true';
    delete process.env.SHIPROCKET_LIVE_CREATION_APPROVED;
    require('../model/Order').findById = () => { throw new Error('disabled queue must not query orders'); };
    try {
        assert.equal(await queueShipmentCreation('FAKE-INZEMT-ORDER-002'), false);
    } finally {
        require('../model/Order').findById = previousFindById;
        restoreEnvironment(savedEnv);
    }
});

test('automatic pickup needs its separate live approval and queues only complete shipments', async () => {
    const savedEnv = saveEnvironment();
    const order = {
        _id: 'FAKE-INZEMT-ORDER-004',
        paymentStatus: 'paid', razorpayPaymentId: 'FAKE-PAYMENT-001', orderStatus: 'confirmed',
        shipment: { shipmentId: '700002', awb: 'FAKE-AWB-001', labelUrl: 'https://mock.invalid/label.pdf' },
        async save() { return this; }
    };
    try {
        process.env.SHIPROCKET_AUTO_PICKUP = 'true';
        delete process.env.SHIPROCKET_LIVE_PICKUP_APPROVED;
        assert.equal(automaticPickupEnabled(), false);
        assert.equal(await queuePickupSchedule(order), false);
        assert.equal(order.shipment.autoPickupRequestedAt, undefined);
        process.env.SHIPROCKET_LIVE_PICKUP_APPROVED = 'true';
        assert.equal(automaticPickupEnabled(), true);
        assert.equal(await queuePickupSchedule(order), true);
        assert.equal(order.shipment.pickupScheduleStatus, 'queued');
        assert.ok(order.shipment.autoPickupRequestedAt instanceof Date);
    } finally {
        restoreEnvironment(savedEnv);
    }
});

test('pickup client uses the mocked official pickup endpoint and shipment ID', async () => {
    const savedEnv = saveEnvironment();
    const savedFetch = global.fetch;
    const calls = [];
    resetTokenCacheForTests();
    Object.assign(process.env, {
        SHIPROCKET_EMAIL: 'fake-api-user@example.invalid',
        SHIPROCKET_PASSWORD: 'fake-password-only-for-this-test',
        SHIPROCKET_BASE_URL: 'https://apiv2.shiprocket.in/v1/external'
    });
    global.fetch = async (input, options = {}) => {
        const url = new URL(String(input));
        calls.push({ url, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null });
        if (url.pathname.endsWith('/auth/login')) return jsonResponse(200, { token: 'mock-only-token' });
        if (url.pathname.endsWith('/courier/generate/pickup')) return jsonResponse(200, { pickup_scheduled_date: '2026-12-11 10:00:00' });
        throw new Error(`Unexpected mocked Shiprocket call: ${url.pathname}`);
    };
    try {
        const result = await schedulePickup('700002');
        assert.equal(result.pickup_scheduled_date, '2026-12-11 10:00:00');
        assert.deepEqual(calls.find((call) => call.url.pathname.endsWith('/courier/generate/pickup')).body, { shipment_id: 700002 });
    } finally {
        global.fetch = savedFetch;
        resetTokenCacheForTests();
        restoreEnvironment(savedEnv);
    }
});

test('configured customer emails can describe failed, delayed, return, and transit milestones', () => {
    const order = {
        _id: 'FAKE-INZEMT-ORDER-003', orderStatus: 'shipped', paymentStatus: 'paid',
        razorpayPaymentId: 'FAKE-RAZORPAY-PAYMENT-003', amount: 10000, currency: 'INR',
        items: [{ name: 'Mock Soap', price: 100, quantity: 1 }],
        shippingAddress: { name: 'Fake Customer', phone: '9000000000', address: '1 Test Road', city: 'Test City', state: 'Test State', postalCode: '200002', country: 'India' }
    };
    for (const status of ['pickup_scheduled', 'picked_up', 'in_transit', 'out_for_delivery', 'delayed', 'delivery_failed', 'delivered', 'rto_initiated', 'rto_delivered']) {
        const email = buildOrderStatusEmail(order, { name: 'Fake Customer', email: 'fake@example.invalid' }, status);
        assert.match(email.subject, /INZEMT/);
        assert.match(email.text, new RegExp(status.replaceAll('_', ' '), 'i'));
    }
});

test('tracking uses Shiprocket canonical status codes and India-local timestamps', () => {
    assert.equal(normalizeStatus('IN TRANSIT', 18), 'in_transit');
    assert.equal(normalizeStatus('DELIVERED', 7), 'delivered');
    assert.equal(parseEventDate('2026-02-03 12:30:00').toISOString(), '2026-02-03T07:00:00.000Z');
});

test('duplicate and out-of-order carrier events do not duplicate history or roll status backward', () => {
    const order = {
        paymentStatus: 'paid',
        orderStatus: 'delivered',
        shipment: {
            status: 'delivered',
            statusUpdatedAt: new Date('2026-03-10T10:00:00Z'),
            trackingHistory: [{ eventKey: 'delivered-key', status: 'delivered', eventAt: new Date('2026-03-10T10:00:00Z'), verified: true }]
        }
    };
    const older = { status: 'in_transit', statusCode: 18, eventAt: new Date('2026-03-09T10:00:00Z'), description: 'In transit' };
    mergeTracking(order, [older], { currentStatus: 'in_transit', currentCode: 18, source: 'webhook', verified: true });
    mergeTracking(order, [older], { currentStatus: 'in_transit', currentCode: 18, source: 'webhook', verified: true });
    assert.equal(order.shipment.status, 'delivered');
    assert.equal(order.orderStatus, 'delivered');
    assert.equal(order.shipment.trackingHistory.length, 2, 'new old event is kept once for full history');
});

function responseRecorder() {
    return {
        statusCode: 200,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; }
    };
}

function shiprocketRequest(body, token) {
    return {
        body,
        get(name) {
            return name.toLowerCase() === 'x-api-key' ? token : undefined;
        }
    };
}

test('Shiprocket webhook rejects a missing token and malformed tracking payloads', async () => {
    const previousToken = process.env.SHIPROCKET_WEBHOOK_TOKEN;
    process.env.SHIPROCKET_WEBHOOK_TOKEN = 'shiprocket-webhook-test-token';
    try {
        const unauthorized = responseRecorder();
        await shiprocketWebhook(shiprocketRequest({ awb: 'FAKE-AWB', current_status: 'DELIVERED' }, 'wrong-token'), unauthorized);
        assert.equal(unauthorized.statusCode, 401);

        const invalidPayload = responseRecorder();
        await shiprocketWebhook(shiprocketRequest({ awb: 'FAKE-AWB', current_status: 'UNKNOWN STATUS' }, 'shiprocket-webhook-test-token'), invalidPayload);
        assert.equal(invalidPayload.statusCode, 400);
    } finally {
        if (previousToken === undefined) delete process.env.SHIPROCKET_WEBHOOK_TOKEN;
        else process.env.SHIPROCKET_WEBHOOK_TOKEN = previousToken;
    }
});

test('Shiprocket webhook applies a verified tracking update once and acknowledges a duplicate', async () => {
    const previousToken = process.env.SHIPROCKET_WEBHOOK_TOKEN;
    const original = {
        orderFindOne: Order.findOne,
        orderFindOneAndUpdate: Order.findOneAndUpdate,
        eventFindById: ShiprocketWebhookEvent.findById,
        eventCreate: ShiprocketWebhookEvent.create,
        eventFindOneAndUpdate: ShiprocketWebhookEvent.findOneAndUpdate,
        eventUpdateOne: ShiprocketWebhookEvent.updateOne
    };
    const eventRecords = new Map();
    let orderLookupCount = 0;
    const order = {
        _id: 'FAKE-INZEMT-ORDER-WEBHOOK',
        paymentStatus: 'paid',
        orderStatus: 'confirmed',
        shipment: { awb: 'FAKE-AWB-WEBHOOK', shipmentId: 'FAKE-SHIPMENT-WEBHOOK', trackingHistory: [] },
        async save() { return this; }
    };
    process.env.SHIPROCKET_WEBHOOK_TOKEN = 'shiprocket-webhook-test-token';
    Order.findOne = async () => { orderLookupCount += 1; return order; };
    Order.findOneAndUpdate = async () => null;
    ShiprocketWebhookEvent.findById = async (id) => eventRecords.get(id) || null;
    ShiprocketWebhookEvent.create = async (record) => {
        if (eventRecords.has(record._id)) throw Object.assign(new Error('duplicate'), { code: 11000 });
        eventRecords.set(record._id, { ...record });
        return record;
    };
    ShiprocketWebhookEvent.findOneAndUpdate = async (filter, update) => {
        const record = eventRecords.get(filter._id);
        if (!record || (record.status !== 'failed' && record.status !== 'processing')) return null;
        Object.assign(record, update.$set);
        record.attempts = (record.attempts || 1) + (update.$inc?.attempts || 0);
        return record;
    };
    ShiprocketWebhookEvent.updateOne = async (filter, update) => {
        const record = eventRecords.get(filter._id);
        if (record?.status === filter.status) Object.assign(record, update.$set);
        return { acknowledged: true };
    };
    try {
        const payload = {
            awb: 'FAKE-AWB-WEBHOOK',
            shipment_id: 'FAKE-SHIPMENT-WEBHOOK',
            current_status: 'IN TRANSIT',
            current_status_id: 18,
            current_timestamp: '2026-12-10 12:00:00'
        };
        const first = responseRecorder();
        await shiprocketWebhook(shiprocketRequest(payload, 'shiprocket-webhook-test-token'), first);
        assert.equal(first.statusCode, 200);
        assert.equal(first.body.matched, true);
        assert.equal(order.shipment.status, 'in_transit');
        assert.equal(order.orderStatus, 'shipped');
        assert.equal(order.shipment.trackingHistory.length, 1);

        const duplicate = responseRecorder();
        await shiprocketWebhook(shiprocketRequest(payload, 'shiprocket-webhook-test-token'), duplicate);
        assert.equal(duplicate.statusCode, 200);
        assert.equal(duplicate.body.duplicate, true);
        assert.equal(orderLookupCount, 1, 'duplicate deliveries do not reapply the tracking update');
        assert.equal(order.shipment.trackingHistory.length, 1);
    } finally {
        Order.findOne = original.orderFindOne;
        Order.findOneAndUpdate = original.orderFindOneAndUpdate;
        ShiprocketWebhookEvent.findById = original.eventFindById;
        ShiprocketWebhookEvent.create = original.eventCreate;
        ShiprocketWebhookEvent.findOneAndUpdate = original.eventFindOneAndUpdate;
        ShiprocketWebhookEvent.updateOne = original.eventUpdateOne;
        if (previousToken === undefined) delete process.env.SHIPROCKET_WEBHOOK_TOKEN;
        else process.env.SHIPROCKET_WEBHOOK_TOKEN = previousToken;
    }
});
