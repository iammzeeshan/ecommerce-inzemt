const test = require('node:test');
const assert = require('node:assert/strict');
const { hashOtp, verifyOtp } = require('../utils/otpUtils');

test('OTP is stored as a bcrypt hash and can only be verified with the right code', async () => {
    const otp = '042731';
    const hash = await hashOtp(otp);

    assert.notEqual(hash, otp);
    assert.match(hash, /^\$2[aby]\$/);
    assert.equal(await verifyOtp(otp, hash), true);
    assert.equal(await verifyOtp('042732', hash), false);
});

test('verification safely rejects legacy or malformed OTP hashes', async () => {
    assert.equal(await verifyOtp('042731', 'not-a-bcrypt-hash'), false);
});
