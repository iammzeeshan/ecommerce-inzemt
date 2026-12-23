const test = require('node:test');
const assert = require('node:assert/strict');
const { buildOrderStatusEmail, trackingEmailForStatus } = require('../utils/orderEmail');

test('order status emails include the order number and lifecycle status', () => {
    const order = {
        _id: 'abc123',
        amount: 20000,
        currency: 'INR',
        razorpayPaymentId: 'pay_test_456',
        orderStatus: 'shipped',
        items: [{ name: 'Citrus Soap', price: 100, quantity: 2 }],
        shippingAddress: {
            name: 'Customer',
            phone: '9876543210',
            address: '12 Main Street',
            city: 'Pune',
            state: 'Maharashtra',
            postalCode: '411001',
            country: 'India'
        }
    };
    const user = { name: 'Customer', email: 'customer@example.com' };
    const placed = buildOrderStatusEmail(order, user, 'confirmed');
    const shipped = buildOrderStatusEmail(order, user, 'shipped');
    const delivered = buildOrderStatusEmail(order, user, 'delivered');

    assert.match(placed.subject, /ABC123/);
    assert.match(shipped.text, /order #ABC123 has shipped/);
    assert.match(delivered.text, /order #ABC123 has been delivered/);
    assert.match(shipped.text, /Customer.*customer@example.com/);
    assert.match(shipped.text, /Citrus Soap x 2/);
    assert.match(shipped.text, /Total amount:.*200/);
    assert.match(shipped.text, /Payment ID: pay_test_456/);
    assert.match(shipped.text, /12 Main Street/);
    assert.doesNotMatch(shipped.html, /cid:inzemtLogo|<img\b/i);
    assert.match(shipped.html, /Total amount:/);
    assert.match(shipped.html, /Payment ID:.*pay_test_456/);
});

test('order email HTML escapes customer and product content', () => {
    const email = buildOrderStatusEmail({
        _id: 'abc123',
        amount: 10000,
        currency: 'INR',
        razorpayPaymentId: 'pay_123',
        orderStatus: 'shipped',
        items: [{ name: '<script>alert(1)</script>', price: 100, quantity: 1 }],
        shippingAddress: {
            name: '<img src=x>',
            phone: '9876543210',
            address: '12 Main Street',
            city: 'Pune',
            state: 'Maharashtra',
            postalCode: '411001',
            country: 'India'
        }
    }, { name: '<b>Customer</b>', email: 'customer@example.com' }, 'shipped');

    assert.doesNotMatch(email.html, /<script>|<img src=x>|<b>Customer<\/b>/);
    assert.match(email.html, /&lt;script&gt;/);
    assert.match(email.html, /&lt;b&gt;Customer&lt;\/b&gt;/);
});

test('shipment emails include tracking details and only use a configured storefront URL', () => {
    const original = process.env.STORE_FRONTEND_URL;
    process.env.STORE_FRONTEND_URL = 'https://shop.example.test/';
    try {
        const email = buildOrderStatusEmail({
            _id: 'abc123',
            amount: 10000,
            currency: 'INR',
            razorpayPaymentId: 'pay_123',
            items: [{ name: 'Citrus Soap', price: 100, quantity: 1 }],
            shippingAddress: { name: 'Customer', phone: '9876543210', address: '12 Main Street', city: 'Pune', state: 'Maharashtra', postalCode: '411001', country: 'India' },
            shipment: {
                courierName: 'Blue Dart',
                awb: 'BD123456',
                expectedDeliveryAt: '2026-12-15T00:00:00.000Z',
                trackingHistory: [{ status: 'delivered', verified: true, eventAt: '2026-12-14T10:30:00.000Z' }]
            }
        }, { name: 'Customer', email: 'customer@example.com' }, 'shipped');

        assert.match(email.text, /Courier: Blue Dart/);
        assert.match(email.text, /AWB \/ tracking ID: BD123456/);
        assert.match(email.text, /Estimated delivery \(courier estimate\):/);
        assert.match(email.text, /https:\/\/shop\.example\.test\/orders\/abc123/);
        assert.match(email.html, /Track your order on INZEMT/);
        assert.match(email.html, /https:\/\/shop\.example\.test\/contact/);
        assert.doesNotMatch(email.html, /<img\b/i);

        const paymentEmail = buildOrderStatusEmail({
            _id: 'abc123', amount: 10000, currency: 'INR', razorpayPaymentId: 'pay_123',
            items: [{ name: 'Citrus Soap', price: 100, quantity: 1 }],
            shippingAddress: { name: 'Customer', phone: '9876543210', address: '12 Main Street', city: 'Pune', state: 'Maharashtra', postalCode: '411001', country: 'India' },
            shipment: { courierName: 'Blue Dart', awb: 'BD123456' }
        }, { name: 'Customer', email: 'customer@example.com' }, 'confirmed');
        assert.doesNotMatch(paymentEmail.text, /Shipment details:/);
    } finally {
        if (original === undefined) delete process.env.STORE_FRONTEND_URL;
        else process.env.STORE_FRONTEND_URL = original;
    }
});

test('tracking email policy waits for pickup and omits routine transit scans', () => {
    assert.equal(trackingEmailForStatus('pickup_scheduled'), null);
    assert.equal(trackingEmailForStatus('in_transit'), null);
    assert.deepEqual(trackingEmailForStatus('picked_up'), {
        notificationKey: 'shipment_dispatched', emailStatus: 'shipped', legacyKeys: ['picked_up', 'handed_to_courier', 'shipped']
    });
    assert.equal(trackingEmailForStatus('handed_to_courier').notificationKey, 'shipment_dispatched');
    assert.equal(trackingEmailForStatus('out_for_delivery').emailStatus, 'out_for_delivery');
    assert.equal(trackingEmailForStatus('delivered').emailStatus, 'delivered');
});

test('shipment tracking links use the deployed storefront origin when no override is set', () => {
    const original = process.env.STORE_FRONTEND_URL;
    delete process.env.STORE_FRONTEND_URL;
    try {
        const email = buildOrderStatusEmail({
            _id: 'abc123', amount: 10000, currency: 'INR', razorpayPaymentId: 'pay_123',
            items: [{ name: 'Soap', price: 100, quantity: 1 }],
            shippingAddress: { name: 'Customer', phone: '9876543210', address: '12 Main Street', city: 'Pune', state: 'Maharashtra', postalCode: '411001', country: 'India' },
            shipment: { courierName: 'Blue Dart', awb: 'BD123456' }
        }, { name: 'Customer', email: 'customer@example.com' }, 'shipped');
        assert.match(email.text, /https:\/\/ecommerce-inzemt\.inzemtsupport\.workers\.dev\/orders\/abc123/);
    } finally {
        if (original === undefined) delete process.env.STORE_FRONTEND_URL;
        else process.env.STORE_FRONTEND_URL = original;
    }
});

test('shipment email escapes courier and tracking values', () => {
    const original = process.env.STORE_FRONTEND_URL;
    process.env.STORE_FRONTEND_URL = 'https://shop.example.test';
    try {
        const email = buildOrderStatusEmail({
            _id: 'abc123', amount: 10000, currency: 'INR', razorpayPaymentId: 'pay_123',
            items: [{ name: 'Soap', price: 100, quantity: 1 }],
            shippingAddress: { name: 'Customer', phone: '9876543210', address: '12 Main Street', city: 'Pune', state: 'Maharashtra', postalCode: '411001', country: 'India' },
            shipment: { courierName: '<img src=x>', awb: 'AWB&123' }
        }, { name: 'Customer', email: 'customer@example.com' }, 'shipped');
        assert.doesNotMatch(email.html, /<img src=x>/);
        assert.match(email.html, /&lt;img src=x&gt;/);
        assert.match(email.html, /AWB&amp;123/);
    } finally {
        if (original === undefined) delete process.env.STORE_FRONTEND_URL;
        else process.env.STORE_FRONTEND_URL = original;
    }
});
