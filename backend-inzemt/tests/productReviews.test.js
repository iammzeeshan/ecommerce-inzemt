const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { reviewId, reviewInput, purchaseQuery } = require('../controller/reviewController');
const { productHighlights } = require('../utils/productCare');

test('review input and one-review-per-product identity', () => {
    const user = 'aaaaaaaaaaaaaaaaaaaaaaaa';
    const product = 'bbbbbbbbbbbbbbbbbbbbbbbb';
    assert.equal(reviewId(user, product), reviewId(user.toUpperCase(), product.toUpperCase()));
    assert.notEqual(reviewId(user, product), reviewId(user, 'cccccccccccccccccccccccc'));
    assert.deepEqual(reviewInput({ rating: 4, title: '  Nice  ', comment: '  Good  ' }), { rating: 4, title: 'Nice', comment: 'Good' });
    for (const input of [null, {}, { rating: 0 }, { rating: 6 }, { rating: 2.5 }, { rating: '5' }, { rating: 5, comment: 'x'.repeat(2001) }]) {
        assert.equal(reviewInput(input), null);
    }
    const query = purchaseQuery(user, product);
    assert.equal(query.user, user);
    assert.equal(query['items.product'], product);
    assert.equal(query.paymentStatus, 'paid');
    assert.deepEqual(query.paymentProvider.$in, ['razorpay', null]);
    assert.deepEqual(query.orderStatus, { $ne: 'cancelled' });
    assert.ok(!query.refundStatus.$in.includes('processed'));
    assert.deepEqual(query.refundedAmount.$in, [0, null]);
});

test('catalogue highlights use saved details or existing catalogue descriptions', () => {
    const saved = [{ ingredient: 'Oat', effect: 'A gentle cleansing feel.' }];
    assert.deepEqual(productHighlights({ name: 'Custom', benefits: saved }), saved);
    assert.equal(productHighlights({ name: 'THE CITRUS RADIANCE.', benefits: [] })[0].ingredient, 'Orange extracts');
    assert.deepEqual(productHighlights({ name: 'Unknown soap' }), []);
});

const uri = process.env.INZEMT_TEST_MONGO_URI;
test('verified purchase reviews through the API with a temporary local database', { skip: !uri }, async () => {
    const parsed = new URL(uri);
    assert.ok(['localhost', '127.0.0.1'].includes(parsed.hostname), 'Test database must be local');
    const dbName = 'inzemt_review_test_' + randomUUID().replaceAll('-', '');
    const oldSecret = process.env.JWT_SECRET;
    const oldCloudName = process.env.CLOUDINARY_CLOUD_NAME;
    process.env.JWT_SECRET = 'local-review-test-session-secret-only';
    process.env.CLOUDINARY_CLOUD_NAME = 'fixture-cloud';
    const User = require('../model/User');
    const Product = require('../model/Product');
    const Order = require('../model/Order');
    const { app } = require('../index');
    let server;
    try {
        await mongoose.connect(uri, { dbName });
        const [buyer, other, unpaid, cancelled, refunded, simulated] = await User.create(
            ['Buyer One', 'Other Customer', 'Unpaid Customer', 'Cancelled Customer', 'Refunded Customer', 'Test Customer']
                .map((name, index) => ({ name, email: 'review-' + index + '@example.invalid', password: 'fixture' }))
        );
        const admin = await User.create({ name: 'Fixture Admin', email: 'admin@example.invalid', password: 'fixture', role: 'admin' });
        const [soap, otherSoap] = await Product.create(['Citrus', 'Rose'].map((name) => ({
            name, description: 'Fixture soap', category: 'Soap', price: 99, stock: 10, imageUrl: '/fixture.webp'
        })));
        const shippingAddress = { name: 'Fixture', phone: '9999999999', address: 'Fixture', city: 'Delhi', state: 'Delhi', postalCode: '110001' };
        function order(user, product, extra = {}) {
            return { user: user._id, items: [{ product: product._id, name: product.name, price: 99, quantity: 1 }],
                shippingAddress, amount: 9900, paymentProvider: 'razorpay', paymentStatus: 'paid', orderStatus: 'confirmed', ...extra };
        }
        await Order.create([
            order(buyer, soap), order(other, otherSoap),
            order(unpaid, soap, { paymentStatus: 'processing' }),
            order(cancelled, soap, { orderStatus: 'cancelled' }),
            order(refunded, soap, { refundStatus: 'processed', refundedAmount: 9900 }),
            order(simulated, soap, { paymentProvider: 'test' })
        ]);
        server = app.listen(0, '127.0.0.1');
        await once(server, 'listening');
        const base = 'http://127.0.0.1:' + server.address().port + '/api/products/';
        function token(user) { return jwt.sign({ id: String(user._id), purpose: 'session' }, process.env.JWT_SECRET); }
        async function call(product, suffix = '', { user, method = 'GET', body } = {}) {
            const response = await fetch(base + product._id + '/reviews' + suffix, {
                method, headers: { ...(user ? { Authorization: 'Bearer ' + token(user) } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
                ...(body ? { body: JSON.stringify(body) } : {})
            });
            return { status: response.status, data: await response.json() };
        }
        const galleryUrl = 'https://res.cloudinary.com/fixture-cloud/image/upload/v1/soap.webp';
        const update = await fetch(base + soap._id, {
            method: 'PUT', headers: { Authorization: 'Bearer ' + token(admin), 'Content-Type': 'application/json' },
            body: JSON.stringify({ benefits: [{ ingredient: 'Shea butter', effect: 'Leaves skin feeling soft.' }], galleryImages: [galleryUrl] })
        });
        assert.equal(update.status, 200);
        const detail = await (await fetch(base + soap._id)).json();
        assert.equal(detail.benefits[0].ingredient, 'Shea butter');
        assert.deepEqual(detail.galleryImages, [galleryUrl]);
        const badDetails = await fetch(base + soap._id, {
            method: 'PUT', headers: { Authorization: 'Bearer ' + token(admin), 'Content-Type': 'application/json' },
            body: JSON.stringify({ benefits: [{ ingredient: 'Missing effect' }] })
        });
        assert.equal(badDetails.status, 400);
        assert.equal((await call(soap, '/me')).status, 401);
        for (const user of [other, unpaid, cancelled, refunded, simulated]) {
            assert.equal((await call(soap, '/me', { user })).data.eligible, false);
            assert.equal((await call(soap, '/me', { user, method: 'PUT', body: { rating: 5, comment: 'No purchase' } })).status, 403);
        }
        assert.equal((await call(otherSoap, '/me', { user: buyer, method: 'PUT', body: { rating: 5 } })).status, 403);
        assert.equal((await call(soap, '/me', { user: buyer })).data.eligible, true);
        assert.equal((await call(soap, '/me', { user: buyer, method: 'PUT', body: { rating: 9 } })).status, 400);
        const first = await call(soap, '/me', { user: buyer, method: 'PUT', body: { rating: 5, title: 'Fresh', comment: 'My experience', user: other._id } });
        assert.equal(first.status, 200);
        assert.equal(first.data.review.displayName, 'Buyer');
        assert.equal(first.data.review.verifiedPurchase, true);
        assert.equal(first.data.review.user, undefined);
        assert.equal(first.data.review.order, undefined);
        const edited = await call(soap, '/me', { user: buyer, method: 'PUT', body: { rating: 3, comment: 'Updated' } });
        assert.equal(edited.data.review.id, first.data.review.id);
        let listed = await call(soap);
        assert.equal(listed.data.summary.count, 1);
        assert.equal(listed.data.summary.average, 3);
        assert.equal(listed.data.summary.distribution.find((entry) => entry.rating === 3).count, 1);
        let catalogue = await (await fetch(base)).json();
        assert.equal(catalogue.find((product) => product._id === String(soap._id)).numReviews, 1);
        assert.equal(catalogue.find((product) => product._id === String(soap._id)).rating, 3);
        assert.equal((await call(otherSoap)).data.summary.count, 0);
        assert.equal((await call(soap, '?sort=unknown')).status, 400);
        assert.equal((await call(soap, '?page=0')).status, 400);
        const moderationUrl = base.replace('/api/products/', '/api/reviews/admin/') + first.data.review.id + '/visibility';
        async function moderate(user, visibility, reason = '') {
            return fetch(moderationUrl, { method: 'PATCH', headers: { Authorization: 'Bearer ' + token(user), 'Content-Type': 'application/json' },
                body: JSON.stringify({ visibility, reason }) });
        }
        assert.equal((await moderate(buyer, 'hidden', 'Policy violation')).status, 403);
        assert.equal((await moderate(admin, 'hidden')).status, 400);
        assert.equal((await moderate(admin, 'hidden', 'Policy violation')).status, 200);
        assert.equal((await call(soap)).data.summary.count, 0);
        catalogue = await (await fetch(base)).json();
        assert.equal(catalogue.find((product) => product._id === String(soap._id)).numReviews, 0);
        assert.equal((await call(soap, '/me', { user: buyer })).data.review.visibility, 'hidden');
        assert.equal((await call(soap, '/me', { user: buyer, method: 'DELETE' })).status, 200);
        const resubmitted = await call(soap, '/me', { user: buyer, method: 'PUT', body: { rating: 4, comment: 'Edited' } });
        assert.equal(resubmitted.data.review.visibility, 'hidden');
        assert.equal((await call(soap)).data.summary.count, 0);
        const adminList = await fetch(base.replace('/api/products/', '/api/reviews/admin/?status=hidden'), {
            headers: { Authorization: 'Bearer ' + token(admin) }
        });
        assert.equal((await adminList.json()).reviews[0].productName, 'Citrus');
        assert.equal((await moderate(admin, 'published')).status, 200);
        assert.equal((await call(soap)).data.summary.average, 4);
        assert.equal((await call(soap, '/me', { user: other, method: 'DELETE' })).status, 200);
        assert.equal((await call(soap)).data.summary.count, 1);
        assert.equal((await call(soap, '/me', { user: buyer, method: 'DELETE' })).status, 200);
        listed = await call(soap);
        assert.equal(listed.data.summary.count, 0);
        const reviewers = await User.create(Array.from({ length: 11 }, (_, index) => ({
            name: 'Reviewer ' + index, email: `reviewer-${index}@example.invalid`, password: 'fixture'
        })));
        await Order.create(reviewers.map((user) => order(user, soap)));
        const submissions = await Promise.all(reviewers.map((user, index) => call(soap, '/me', {
            user, method: 'PUT', body: { rating: index < 5 ? 5 : 2 }
        })));
        assert.ok(submissions.every((result) => result.status === 200));
        const pageOne = (await call(soap, '?sort=highest&page=1')).data;
        const pageTwo = (await call(soap, '?sort=highest&page=2')).data;
        assert.equal(pageOne.summary.count, 11);
        assert.equal(pageOne.pages, 2);
        assert.equal(pageOne.reviews.length, 10);
        assert.equal(pageTwo.reviews.length, 1);
        assert.equal(pageOne.reviews[0].rating, 5);
        assert.equal(pageTwo.reviews[0].rating, 2);
    } finally {
        if (server) await new Promise((resolve) => server.close(resolve));
        if (mongoose.connection.readyState === 1 && mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
        if (oldSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = oldSecret;
        if (oldCloudName === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
        else process.env.CLOUDINARY_CLOUD_NAME = oldCloudName;
    }
});
