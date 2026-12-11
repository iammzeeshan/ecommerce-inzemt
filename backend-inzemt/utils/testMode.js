function testPaymentsEnabled() {
    const environment = String(process.env.NODE_ENV || 'development').trim().toLowerCase();
    const keyId = String(process.env.RAZORPAY_KEY_ID || '').trim();
    const explicitlyDisabled = String(process.env.ENABLE_TEST_PAYMENTS || '').trim().toLowerCase() === 'false';

    // Never expose simulated payments in production or beside live Razorpay keys.
    return environment !== 'production' && !keyId.startsWith('rzp_live_') && !explicitlyDisabled;
}

module.exports = { testPaymentsEnabled };
