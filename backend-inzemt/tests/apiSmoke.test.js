const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');
const User = require('../model/User');
const Order = require('../model/Order');

test('API smoke checks: health, protected payment/admin routes, webhook signature and JSON 404', async () => {
    const previousCorsOrigins = process.env.CORS_ORIGINS;
    const cloudflareOrigin = 'https://ecommerce-inzemt.inzemtsupport.workers.dev';
    const configuredOrigin = 'https://inzemt-smoke.pages.dev';
    const configuredOrigins = String(previousCorsOrigins || 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174')
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean);
    process.env.CORS_ORIGINS = [...configuredOrigins, configuredOrigin].join(',');
    const { app } = require('../index');
    const previousWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const previousJwtSecret = process.env.JWT_SECRET;
    const previousFindById = User.findById;
    const previousUserExists = User.exists;
    const previousOrderExists = Order.exists;
    const previousOrderFindOne = Order.findOne;
    const previousShiprocketWebhookToken = process.env.SHIPROCKET_WEBHOOK_TOKEN;
    process.env.RAZORPAY_WEBHOOK_SECRET = 'smoke-test-secret';
    process.env.SHIPROCKET_WEBHOOK_TOKEN = 'carrier-smoke-test-secret';
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
        const health = await fetch(`${baseUrl}/api/health`);
        assert.equal(health.status, 200);
        assert.equal((await health.json()).status, 'ok');

        const vite5174 = await fetch(`${baseUrl}/api/health`, {
            headers: { Origin: 'http://localhost:5174' }
        });
        assert.equal(vite5174.status, 200);
        assert.equal(vite5174.headers.get('access-control-allow-origin'), 'http://localhost:5174');

        const cloudflare = await fetch(`${baseUrl}/api/health`, {
            headers: { Origin: cloudflareOrigin }
        });
        assert.equal(cloudflare.status, 200);
        assert.equal(cloudflare.headers.get('access-control-allow-origin'), cloudflareOrigin);

        const configuredPreview = await fetch(`${baseUrl}/api/health`, {
            headers: { Origin: configuredOrigin }
        });
        assert.equal(configuredPreview.status, 200);
        assert.equal(configuredPreview.headers.get('access-control-allow-origin'), configuredOrigin);

        const createOrder = await fetch(`${baseUrl}/api/payments/create-order`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: [] })
        });
        assert.equal(createOrder.status, 401);

        const analytics = await fetch(`${baseUrl}/api/orders/admin/analytics`);
        assert.equal(analytics.status, 401);

        const adminProducts = await fetch(`${baseUrl}/api/products/admin`);
        assert.equal(adminProducts.status, 401);

        const adminActivation = await fetch(`${baseUrl}/api/auth/admin/activate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ adminSignupCode: 'invalid' })
        });
        assert.equal(adminActivation.status, 401);

        for (const path of [
            '/api/auth/profile/phone/change/request',
            '/api/auth/profile/phone/change/verify',
            '/api/auth/profile/phone/change/cancel'
        ]) {
            const phoneChange = await fetch(`${baseUrl}${path}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: '{}'
            });
            assert.equal(phoneChange.status, 401, `${path} must require a signed-in user`);
        }

        process.env.JWT_SECRET = 'api-smoke-session-secret';
        const customer = {
            _id: 'customer-smoke',
            name: 'Smoke Customer',
            email: 'smoke@example.com',
            role: 'user',
            verified: true,
            phone: '9876543210',
            phoneNormalized: '9876543210',
            phoneOtpLastSentAt: null,
            profileImageUrl: '',
            address: {},
            async save() { throw new Error('The API smoke test must not save customer data'); }
        };
        User.findById = () => ({
            select: async () => customer,
            then(resolve, reject) { return Promise.resolve(customer).then(resolve, reject); }
        });
        User.exists = async (query) => query.phoneNormalized ? { _id: 'another-customer' } : null;
        Order.exists = async () => null;
        const token = jwt.sign({ id: customer._id, purpose: 'session' }, process.env.JWT_SECRET, { expiresIn: '5m' });

        Order.findOne = (query) => {
            assert.equal(String(query.user), String(customer._id), 'customer order reads must always scope by the authenticated owner');
            return { select: async () => null };
        };
        const foreignOrder = await fetch(`${baseUrl}/api/orders/000000000000000000000001`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        assert.equal(foreignOrder.status, 404, 'an order outside the customer ownership scope is not disclosed');

        const customerAdminSync = await fetch(`${baseUrl}/api/orders/admin/000000000000000000000001/tracking/sync`, {
            method: 'POST', headers: { Authorization: `Bearer ${token}` }
        });
        assert.equal(customerAdminSync.status, 403, 'a signed-in customer cannot call admin shipment operations');

        const customerStatusUpdate = await fetch(`${baseUrl}/api/orders/000000000000000000000001/status`, {
            method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ status: 'delivered' })
        });
        assert.equal(customerStatusUpdate.status, 403, 'a customer cannot write payment or shipping status');

        const duplicatePhone = await fetch(`${baseUrl}/api/auth/profile/phone/change/request`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ phone: '9876543211' })
        });
        assert.equal(duplicatePhone.status, 409);
        assert.equal((await duplicatePhone.json()).code, 'PHONE_ALREADY_IN_USE');

        const bypassPhoneOtp = await fetch(`${baseUrl}/api/auth/profile`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ name: customer.name, phone: '9876543211', address: {} })
        });
        assert.equal(bypassPhoneOtp.status, 409);
        assert.equal((await bypassPhoneOtp.json()).code, 'PHONE_CHANGE_EMAIL_VERIFICATION_REQUIRED');
        assert.equal(customer.phone, '9876543210');

        const removedPhoneOtp = await fetch(`${baseUrl}/api/auth/profile/phone/request-otp`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone: '9876543210' })
        });
        assert.equal(removedPhoneOtp.status, 404);

        const invalidWebhook = await fetch(`${baseUrl}/api/payments/webhook`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': 'invalid' },
            body: '{"event":"payment.captured"}'
        });

        assert.equal(invalidWebhook.status, 400);

        const canonicalInvalidWebhook = await fetch(baseUrl + '/api/webhooks/razorpay', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': 'invalid' },
            body: '{"event":"payment.captured"}'
        });
        assert.equal(canonicalInvalidWebhook.status, 400, 'the canonical endpoint receives raw bytes and rejects an invalid signature');


        const protectedTrackingSync = await fetch(`${baseUrl}/api/orders/admin/000000000000000000000000/tracking/sync`, { method: 'POST' });
        assert.equal(protectedTrackingSync.status, 401);

        const spoofedCarrierWebhook = await fetch(`${baseUrl}/api/webhooks/carrier-events`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-api-key': 'wrong-token' },
            body: JSON.stringify({ awb: 'FAKE-AWB', current_status: 'DELIVERED' })
        });

        assert.equal(spoofedCarrierWebhook.status, 401);

        const spoofedShiprocketAlias = await fetch(baseUrl + '/api/webhooks/shiprocket', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-api-key': 'wrong-token' },
            body: JSON.stringify({ awb: 'FAKE-AWB', current_status: 'DELIVERED' })
        });
        assert.equal(spoofedShiprocketAlias.status, 401, 'the requested alias requires Shiprocket x-api-key authentication');


        const unknown = await fetch(`${baseUrl}/api/not-a-route`);
        assert.equal(unknown.status, 404);
        assert.match((await unknown.json()).message, /API route not found/);
    } finally {
        User.findById = previousFindById;
        User.exists = previousUserExists;
        Order.exists = previousOrderExists;
        Order.findOne = previousOrderFindOne;
        if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = previousJwtSecret;
        if (previousWebhookSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
        else process.env.RAZORPAY_WEBHOOK_SECRET = previousWebhookSecret;
        if (previousShiprocketWebhookToken === undefined) delete process.env.SHIPROCKET_WEBHOOK_TOKEN;
        else process.env.SHIPROCKET_WEBHOOK_TOKEN = previousShiprocketWebhookToken;
        if (previousCorsOrigins === undefined) delete process.env.CORS_ORIGINS;
        else process.env.CORS_ORIGINS = previousCorsOrigins;
        server.closeAllConnections?.();
        await new Promise((resolve) => server.close(resolve));
    }
});
