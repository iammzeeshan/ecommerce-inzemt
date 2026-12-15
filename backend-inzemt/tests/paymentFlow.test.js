const test = require('node:test');
const assert = require('node:assert/strict');
const {
    describeGatewayError,
    consumePurchasedCart,
    finalizePaidOrderOnce,
    paymentMatchesOrder,
    pickPaymentOutcome,
    productNameMatcher,
    shouldCaptureAuthorizedPayment,
    shouldRefundCapturedPayment
} = require('../utils/paymentUtils');

const order = { amount: 9900, currency: 'INR' };
const pay = (status, extra = {}) => ({ id: `pay_${status}`, status, amount: 9900, currency: 'INR', ...extra });

test('product names match regardless of case, spacing and trailing dot', () => {
    const matcher = productNameMatcher('THE CITRUS RADIANCE.');
    assert.ok(matcher.test('THE CITRUS RADIANCE.'));
    assert.ok(matcher.test('the citrus radiance'));
    assert.ok(matcher.test('  The   Citrus Radiance  '));
    assert.ok(!matcher.test('THE CITRUS RADIANCE EXTRA'));
    assert.equal(productNameMatcher('   '), null);
});

test('regex characters in a product name cannot widen the match', () => {
    const matcher = productNameMatcher('.*');
    assert.ok(!matcher.test('anything at all'));
});

test('gateway outcome: captured payment wins over earlier failures', () => {
    const result = pickPaymentOutcome([pay('failed'), pay('captured')], order);
    assert.equal(result.outcome, 'paid');
    assert.equal(result.payment.id, 'pay_captured');
});

test('gateway outcome: authorized payment is reported so it can be captured', () => {
    assert.equal(pickPaymentOutcome([pay('authorized')], order).outcome, 'authorized');
});

test('gateway outcome: in-flight payment is processing, not failed', () => {
    assert.equal(pickPaymentOutcome([pay('created')], order).outcome, 'processing');
});

test('gateway outcome: only failed attempts means failed (latest reason kept)', () => {
    const result = pickPaymentOutcome([
        pay('failed', { id: 'old', created_at: 1, error_description: 'old' }),
        pay('failed', { id: 'new', created_at: 2, error_description: 'new' })
    ], order);
    assert.equal(result.outcome, 'failed');
    assert.equal(result.payment.id, 'new');
});

test('gateway outcome: no attempts, or wrong amount, is none', () => {
    assert.equal(pickPaymentOutcome([], order).outcome, 'none');
    assert.equal(pickPaymentOutcome(undefined, order).outcome, 'none');
    assert.equal(pickPaymentOutcome([pay('captured', { amount: 100 })], order).outcome, 'none');
});

test('gateway outcome ignores a payment linked to another Razorpay order', () => {
    const linkedOrder = { ...order, razorpayOrderId: 'order_expected' };
    const wrongPayment = pay('captured', { order_id: 'order_other' });
    assert.equal(pickPaymentOutcome([wrongPayment], linkedOrder).outcome, 'none');
    assert.equal(paymentMatchesOrder({ ...wrongPayment, order_id: 'order_expected' }, 'order_expected', linkedOrder), true);
    assert.equal(paymentMatchesOrder(wrongPayment, 'order_expected', linkedOrder), false);
    assert.equal(paymentMatchesOrder({ ...wrongPayment, order_id: 'order_expected', id: 'pay_actual' }, 'order_expected', linkedOrder, 'pay_expected'), false);
});

test('an authorized payment is not captured after an explicit order cancellation', () => {
    const authorized = pay('authorized');
    assert.equal(shouldCaptureAuthorizedPayment(authorized, { orderStatus: 'pending' }), true);
    assert.equal(shouldCaptureAuthorizedPayment(authorized, { orderStatus: 'cancelled', cancellationReason: 'Customer cancelled' }), false);
    assert.equal(shouldRefundCapturedPayment({ orderStatus: 'cancelled', cancellationReason: 'Customer cancelled' }), true);
    assert.equal(shouldRefundCapturedPayment({ orderStatus: 'cancelled', cancellationReason: null }), false);
});

test('settling a purchase consumes only purchased cart quantities', () => {
    const cart = [
        { id: 'legacy-soap', title: 'Citrus Soap', quantity: 3 },
        { id: 'brush', title: 'Soap Dish', quantity: 1 }
    ];
    const remaining = consumePurchasedCart(cart, [{ product: 'db-soap', name: 'Citrus Soap.', quantity: 1 }]);
    assert.deepEqual(remaining, [
        { id: 'legacy-soap', title: 'Citrus Soap', quantity: 2 },
        { id: 'brush', title: 'Soap Dish', quantity: 1 }
    ]);
});

test('invalid Razorpay keys give a clear log line and a safe shop message', () => {
    const result = describeGatewayError({ statusCode: 401, error: { description: 'Authentication failed' } });
    assert.equal(result.status, 503);
    assert.match(result.log, /RAZORPAY_KEY_ID/);
    assert.doesNotMatch(result.message, /RAZORPAY_KEY/);
});

test('network problems are reported as a retryable gateway error', () => {
    const result = describeGatewayError(new Error('getaddrinfo ENOTFOUND api.razorpay.com'));
    assert.equal(result.status, 502);
    assert.match(result.message, /try again/i);
});

test('Razorpay SDK response objects retain their rejection reason for cancellation diagnostics', () => {
    const result = describeGatewayError({ statusCode: 400, error: { description: 'Payment is not captured' } });
    assert.equal(result.status, 502);
    assert.match(result.log, /Payment is not captured/);
});

test('missing Razorpay payment IDs explain account and mode mismatch without retry advice', () => {
    const result = describeGatewayError({ statusCode: 400, error: { description: 'The id provided does not exist' } });
    assert.equal(result.status, 409);
    assert.match(result.message, /configured account/i);
    assert.match(result.message, /Test\/Live mode/i);
    assert.match(result.log, /same account and Test\/Live mode/i);
});

test('a failed order can still be settled when the customer retries and pays', async () => {
    const failedOrder = { paymentStatus: 'failed', orderStatus: 'cancelled' };
    const settled = await finalizePaidOrderOnce(failedOrder, { paymentId: 'pay_9' }, async () => {});
    assert.equal(settled, true);
    assert.equal(failedOrder.paymentStatus, 'paid');
    assert.equal(failedOrder.orderStatus, 'confirmed');
    assert.equal(failedOrder.failureReason, null);
    assert.ok(failedOrder.paidAt instanceof Date);
});

test('a processing order (payment in flight) can be settled', async () => {
    const processing = { paymentStatus: 'processing', orderStatus: 'pending' };
    assert.equal(await finalizePaidOrderOnce(processing, { paymentId: 'pay_8' }, async () => {}), true);
});
