const test = require('node:test');
const assert = require('node:assert/strict');
const { buildOrderStatusEmail } = require('../utils/orderEmail');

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
    assert.match(shipped.html, /cid:inzemtLogo/);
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
