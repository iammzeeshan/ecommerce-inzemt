const test = require('node:test');
const assert = require('node:assert/strict');
const User = require('../model/User');
const Order = require('../model/Order');

const sentEmails = [];
let failEmailDelivery = false;
const mailerPath = require.resolve('../config/mailer');
const originalMailer = require.cache[mailerPath];
const mockSendEmail = async (to, subject, text, html) => {
    if (failEmailDelivery) throw new Error('mock email delivery failure');
    sentEmails.push({ to, subject, text, html });
};
require.cache[mailerPath] = {
    id: mailerPath,
    filename: mailerPath,
    loaded: true,
    exports: mockSendEmail
};
const {
    requestPhoneChangeOtp,
    verifyPhoneChangeOtp,
    cancelPhoneChangeOtp,
    completeProfile
} = require('../controller/authController');
if (originalMailer) require.cache[mailerPath] = originalMailer;
else delete require.cache[mailerPath];

function responseRecorder() {
    return {
        statusCode: 200,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; }
    };
}

function mockUser(overrides = {}) {
    return {
        _id: 'customer-1',
        name: 'Customer',
        email: 'verified@example.com',
        role: 'user',
        verified: true,
        phone: '9876543210',
        phoneNormalized: '9876543210',
        profileImageUrl: '',
        address: {
            apartment: 'Flat 4B',
            street: 'Green Street',
            city: 'Mumbai',
            state: 'Maharashtra',
            postalCode: '400001'
        },
        pendingPhoneChange: null,
        phoneChangeOtpHash: null,
        phoneChangeOtpExpiresAt: null,
        phoneChangeOtpAttempts: 0,
        phoneChangeOtpLastSentAt: null,
        profileComplete: true,
        saveCount: 0,
        async save() { this.saveCount += 1; },
        ...overrides
    };
}

function installMocks(user, hooks = {}) {
    const previous = {
        findById: User.findById,
        exists: User.exists,
        findOneAndUpdate: User.findOneAndUpdate,
        orderExists: Order.exists,
        jwtSecret: process.env.JWT_SECRET
    };
    User.findById = () => ({
        select: async () => user,
        then(resolve, reject) { return Promise.resolve(user).then(resolve, reject); }
    });
    User.exists = hooks.userExists || (async () => null);
    Order.exists = hooks.orderExists || (async () => null);
    User.findOneAndUpdate = hooks.findOneAndUpdate || (async (filter, update) => {
        if (filter.verified && !user.verified) return null;
        if (filter.$or) {
            const cutoff = filter.$or.find((part) => part.phoneChangeOtpLastSentAt?.$lte)?.phoneChangeOtpLastSentAt.$lte;
            if (user.phoneChangeOtpLastSentAt && cutoff && user.phoneChangeOtpLastSentAt > cutoff) return null;
        }
        if (filter.phoneChangeOtpHash !== undefined && filter.phoneChangeOtpHash !== user.phoneChangeOtpHash) return null;
        if (filter.pendingPhoneChange !== undefined && filter.pendingPhoneChange !== user.pendingPhoneChange) return null;
        if (filter.phoneChangeOtpExpiresAt?.$gt && user.phoneChangeOtpExpiresAt <= filter.phoneChangeOtpExpiresAt.$gt) return null;
        if (filter.phoneChangeOtpAttempts?.$lt !== undefined && user.phoneChangeOtpAttempts >= filter.phoneChangeOtpAttempts.$lt) return null;
        if (filter.phoneChangeOtpAttempts?.$gte !== undefined && user.phoneChangeOtpAttempts < filter.phoneChangeOtpAttempts.$gte) return null;
        if (update.$inc?.phoneChangeOtpAttempts) user.phoneChangeOtpAttempts += update.$inc.phoneChangeOtpAttempts;
        if (update.$set) Object.assign(user, update.$set);
        return user;
    });
    process.env.JWT_SECRET = 'test-session-secret';
    return () => {
        User.findById = previous.findById;
        User.exists = previous.exists;
        User.findOneAndUpdate = previous.findOneAndUpdate;
        Order.exists = previous.orderExists;
        if (previous.jwtSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = previous.jwtSecret;
    };
}

function request(user, body = {}) {
    return { authPurpose: 'session', user: { _id: user._id }, body };
}

function emailOtp() {
    const match = sentEmails.at(-1)?.text.match(/verification code is: (\d{6})/i);
    assert.ok(match, 'email should contain a six-digit verification code');
    return match[1];
}

test('duplicate number is rejected before an email is sent', async () => {
    sentEmails.length = 0;
    const user = mockUser();
    const restore = installMocks(user, { userExists: async () => ({ _id: 'other-user' }) });
    const response = responseRecorder();
    try {
        await requestPhoneChangeOtp(request(user, { phone: '9876543211' }), response);
        assert.equal(response.statusCode, 409);
        assert.equal(response.body.code, 'PHONE_ALREADY_IN_USE');
        assert.match(response.body.message, /already being used by another account/i);
        assert.equal(sentEmails.length, 0);
        assert.equal(user.phone, '9876543210');
        assert.equal(user.saveCount, 0);
    } finally {
        restore();
    }
});

test('email phone-change OTP fields are private and separate from legacy SMS fields', async () => {
    for (const field of [
        'pendingPhoneChange',
        'phoneChangeOtpHash',
        'phoneChangeOtpExpiresAt',
        'phoneChangeOtpAttempts',
        'phoneChangeOtpLastSentAt'
    ]) {
        assert.equal(User.schema.path(field).options.select, false);
    }

    const user = mockUser({
        pendingPhone: '9876543211',
        phoneOtpHash: 'legacy-sms-hash',
        phoneOtpExpiresAt: new Date(Date.now() + 60_000)
    });
    const restore = installMocks(user);
    const response = responseRecorder();
    try {
        await verifyPhoneChangeOtp(request(user, { otp: '123456' }), response);
        assert.equal(response.statusCode, 400);
        assert.equal(response.body.code, 'OTP_NOT_AVAILABLE');
        assert.equal(user.phone, '9876543210');
    } finally {
        restore();
    }
});

test('change request sends a hashed one-time code only to the verified account email', async () => {
    sentEmails.length = 0;
    failEmailDelivery = false;
    const user = mockUser();
    const restore = installMocks(user);
    const response = responseRecorder();
    try {
        await requestPhoneChangeOtp(request(user, { phone: '+91 98765 43211' }), response);
        assert.equal(response.statusCode, 200);
        assert.equal(response.body.code, 'EMAIL_OTP_SENT');
        assert.equal(response.body.otp, undefined);
        assert.equal(sentEmails.length, 1);
        assert.equal(sentEmails[0].to, 'verified@example.com');
        assert.match(sentEmails[0].subject, /confirm mobile number change/i);
        assert.match(sentEmails[0].html, /CONFIRM YOUR NUMBER CHANGE/);
        assert.equal(user.pendingPhoneChange, '9876543211');
        assert.equal(user.phone, '9876543210');
        assert.notEqual(user.phoneChangeOtpHash, emailOtp());
        assert.ok(user.phoneChangeOtpExpiresAt > new Date());
        assert.equal(user.phoneChangeOtpAttempts, 0);
    } finally {
        restore();
    }
});

test('email delivery failure clears the pending code and allows a retry', async () => {
    sentEmails.length = 0;
    failEmailDelivery = true;
    const user = mockUser();
    const restore = installMocks(user);
    const response = responseRecorder();
    try {
        await requestPhoneChangeOtp(request(user, { phone: '9876543211' }), response);
        assert.equal(response.statusCode, 503);
        assert.equal(response.body.code, 'EMAIL_OTP_SEND_FAILED');
        assert.equal(user.pendingPhoneChange, null);
        assert.equal(user.phoneChangeOtpHash, null);
        assert.equal(user.phoneChangeOtpLastSentAt, null);
    } finally {
        failEmailDelivery = false;
        restore();
    }
});

test('recent code requests are throttled before another email is sent', async () => {
    sentEmails.length = 0;
    const user = mockUser({ phoneChangeOtpLastSentAt: new Date() });
    const restore = installMocks(user);
    const response = responseRecorder();
    try {
        await requestPhoneChangeOtp(request(user, { phone: '9876543211' }), response);
        assert.equal(response.statusCode, 429);
        assert.equal(response.body.code, 'OTP_RESEND_TOO_SOON');
        assert.ok(response.body.retryAfterSeconds > 0);
        assert.equal(sentEmails.length, 0);
        assert.equal(user.phone, '9876543210');
    } finally {
        restore();
    }
});

test('wrong code leaves the saved number unchanged and a correct email code saves it once', async () => {
    sentEmails.length = 0;
    const user = mockUser();
    const restore = installMocks(user);
    try {
        const requested = responseRecorder();
        await requestPhoneChangeOtp(request(user, { phone: '9876543211' }), requested);
        assert.equal(requested.statusCode, 200);
        const code = emailOtp();

        const wrongCode = code === '000000' ? '000001' : '000000';
        const wrongResponse = responseRecorder();
        await verifyPhoneChangeOtp(request(user, { otp: wrongCode }), wrongResponse);
        assert.equal(wrongResponse.statusCode, 400);
        assert.equal(wrongResponse.body.code, 'OTP_INCORRECT');
        assert.equal(user.phone, '9876543210');
        assert.equal(user.phoneChangeOtpAttempts, 1);

        const verifyResponse = responseRecorder();
        await verifyPhoneChangeOtp(request(user, { otp: code }), verifyResponse);
        assert.equal(verifyResponse.statusCode, 200);
        assert.equal(verifyResponse.body.phone, '9876543211');
        assert.equal(user.phone, '9876543211');
        assert.equal(user.phoneNormalized, '9876543211');
        assert.equal(user.pendingPhoneChange, null);
        assert.equal(user.phoneChangeOtpHash, null);
        assert.ok(user.phoneChangeOtpLastSentAt instanceof Date);

        const replayResponse = responseRecorder();
        await verifyPhoneChangeOtp(request(user, { otp: code }), replayResponse);
        assert.equal(replayResponse.statusCode, 400);
        assert.equal(replayResponse.body.code, 'OTP_NOT_AVAILABLE');
        assert.equal(user.phone, '9876543211');
    } finally {
        restore();
    }
});

test('five incorrect codes invalidate the pending code without changing the saved number', async () => {
    sentEmails.length = 0;
    const user = mockUser();
    const restore = installMocks(user);
    try {
        await requestPhoneChangeOtp(request(user, { phone: '9876543211' }), responseRecorder());
        const code = emailOtp();
        let response;
        for (let attempt = 0; attempt < 5; attempt += 1) {
            response = responseRecorder();
            await verifyPhoneChangeOtp(request(user, { otp: code === '000000' ? '000001' : '000000' }), response);
        }
        assert.equal(response.statusCode, 429);
        assert.equal(response.body.code, 'OTP_TOO_MANY_ATTEMPTS');
        assert.equal(user.phone, '9876543210');
        assert.equal(user.pendingPhoneChange, null);
        assert.equal(user.phoneChangeOtpHash, null);
    } finally {
        restore();
    }
});

test('expired email code is cleared but the resend cooldown remains in force', async () => {
    const lastSentAt = new Date(Date.now() - 5_000);
    const user = mockUser({
        pendingPhoneChange: '9876543211',
        phoneChangeOtpHash: 'expired-hash',
        phoneChangeOtpExpiresAt: new Date(Date.now() - 1_000),
        phoneChangeOtpLastSentAt: lastSentAt
    });
    const restore = installMocks(user);
    const response = responseRecorder();
    try {
        await verifyPhoneChangeOtp(request(user, { otp: '123456' }), response);
        assert.equal(response.statusCode, 400);
        assert.equal(response.body.code, 'OTP_EXPIRED');
        assert.equal(user.phone, '9876543210');
        assert.equal(user.pendingPhoneChange, null);
        assert.equal(user.phoneChangeOtpHash, null);
        assert.equal(user.phoneChangeOtpLastSentAt, lastSentAt);
    } finally {
        restore();
    }
});

test('shipped order lock is checked again when the email code is verified', async () => {
    sentEmails.length = 0;
    let inTransit = false;
    const user = mockUser();
    const restore = installMocks(user, { orderExists: async () => inTransit ? { _id: 'order-1' } : null });
    try {
        await requestPhoneChangeOtp(request(user, { phone: '9876543211' }), responseRecorder());
        const code = emailOtp();
        inTransit = true;
        const response = responseRecorder();
        await verifyPhoneChangeOtp(request(user, { otp: code }), response);
        assert.equal(response.statusCode, 409);
        assert.equal(response.body.code, 'PHONE_CHANGE_LOCKED_BY_SHIPPED_ORDER');
        assert.equal(user.phone, '9876543210');
        assert.equal(user.pendingPhoneChange, null);
    } finally {
        restore();
    }
});

test('pending verification can be cancelled without changing the saved number', async () => {
    const user = mockUser({
        pendingPhoneChange: '9876543211',
        phoneChangeOtpHash: 'hidden-hash',
        phoneChangeOtpExpiresAt: new Date(Date.now() + 60_000),
        phoneChangeOtpLastSentAt: new Date()
    });
    const restore = installMocks(user);
    const response = responseRecorder();
    try {
        await cancelPhoneChangeOtp(request(user), response);
        assert.equal(response.statusCode, 200);
        assert.equal(response.body.code, 'PHONE_CHANGE_CANCELLED');
        assert.equal(user.phone, '9876543210');
        assert.equal(user.pendingPhoneChange, null);
        assert.equal(user.phoneChangeOtpHash, null);
        assert.ok(user.phoneChangeOtpLastSentAt instanceof Date);
        assert.ok(response.body.retryAfterSeconds > 0);
    } finally {
        restore();
    }
});

test('profile endpoint refuses direct phone changes but still saves address and name', async () => {
    const user = mockUser();
    const restore = installMocks(user);
    try {
        const changed = responseRecorder();
        await completeProfile(request(user, {
            name: 'Updated Customer',
            phone: '9876543211',
            address: { apartment: 'Flat 8', street: 'New Street', city: 'Pune', state: 'Maharashtra', postalCode: '411001' }
        }), changed);
        assert.equal(changed.statusCode, 409);
        assert.equal(changed.body.code, 'PHONE_CHANGE_EMAIL_VERIFICATION_REQUIRED');
        assert.equal(user.phone, '9876543210');
        assert.equal(user.saveCount, 0);

        const saved = responseRecorder();
        await completeProfile(request(user, {
            name: 'Updated Customer',
            address: { apartment: 'Flat 8', street: 'New Street', city: 'Pune', state: 'Maharashtra', postalCode: '411001' }
        }), saved);
        assert.equal(saved.statusCode, 200);
        assert.equal(saved.body.phone, '9876543210');
        assert.equal(user.name, 'Updated Customer');
        assert.equal(user.address.city, 'Pune');
        assert.equal(user.phone, '9876543210');
        assert.equal(user.saveCount, 1);
    } finally {
        restore();
    }
});
