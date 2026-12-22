const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const User = require('../model/User');

const sentEmails = [];
const mailerPath = require.resolve('../config/mailer');
const originalMailer = require.cache[mailerPath];
const mockSendEmail = async (to, subject, text, html) => {
    sentEmails.push({ to, subject, text, html });
    return { messageId: 'mock-message-id' };
};
require.cache[mailerPath] = {
    id: mailerPath,
    filename: mailerPath,
    loaded: true,
    exports: mockSendEmail
};
const {
    registerUser,
    requestLoginOtp,
    requestPasswordResetOtp,
    verifyPasswordResetOtp,
    resetPassword
} = require('../controller/authController');
if (originalMailer) require.cache[mailerPath] = originalMailer;
else delete require.cache[mailerPath];

function query(value) {
    return {
        select: async () => value,
        then(resolve, reject) {
            return Promise.resolve(value).then(resolve, reject);
        }
    };
}

function responseRecorder() {
    return {
        statusCode: 200,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; }
    };
}

function request(body) {
    return { body };
}

function installUserLookups(lookup, update) {
    const originalFindOne = User.findOne;
    const originalFindOneAndUpdate = User.findOneAndUpdate;
    User.findOne = lookup;
    if (update) User.findOneAndUpdate = update;
    return () => {
        User.findOne = originalFindOne;
        User.findOneAndUpdate = originalFindOneAndUpdate;
    };
}

function mockUser(email, password) {
    const user = {
        _id: 'user-1',
        name: 'Test Customer',
        email,
        verified: false,
        password,
        passwordResetOtpHash: null,
        passwordResetOtpExpiresAt: null,
        passwordResetOtpAttempts: 0,
        passwordResetOtpLastSentAt: null,
        passwordResetTokenHash: null,
        passwordResetTokenExpiresAt: null,
        otpHash: 'old-login-code-hash',
        otpExpiresAt: new Date(Date.now() + 60_000),
        otpAttempts: 0,
        otpLastSentAt: new Date(),
        async save() {}
    };
    return user;
}

test('forgot password and sign-in OTP require a registered account; registration rejects duplicates', async () => {
    sentEmails.length = 0;
    const restore = installUserLookups(() => query(null));
    try {
        const forgot = responseRecorder();
        await requestPasswordResetOtp(request({ email: 'missing@example.test' }), forgot);
        assert.equal(forgot.statusCode, 404);
        assert.equal(forgot.body.code, 'ACCOUNT_NOT_FOUND');

        const otpLogin = responseRecorder();
        await requestLoginOtp(request({ email: 'missing@example.test' }), otpLogin);
        assert.equal(otpLogin.statusCode, 404);
        assert.equal(otpLogin.body.code, 'ACCOUNT_NOT_FOUND');

        const existingUser = mockUser('taken@example.test', 'hashed-password');
        User.findOne = () => query(existingUser);
        const duplicate = responseRecorder();
        await registerUser(request({ email: existingUser.email }), duplicate);
        assert.equal(duplicate.statusCode, 409);
        assert.equal(duplicate.body.code, 'USER_ALREADY_EXISTS');
        assert.equal(sentEmails.length, 0);
    } finally {
        restore();
    }
});

test('password reset requires email OTP, stores only hashes and persists a new password once', async () => {
    sentEmails.length = 0;
    const oldPasswordHash = await bcrypt.hash('old-password-123', 4);
    const user = mockUser('customer@example.test', oldPasswordHash);
    const restore = installUserLookups(
        (filter) => query(filter.email === user.email ? user : null),
        async (filter, update) => {
            const expiresAt = user.passwordResetTokenExpiresAt;
            if (filter.passwordResetTokenHash !== user.passwordResetTokenHash) return null;
            if (!expiresAt || expiresAt <= filter.passwordResetTokenExpiresAt.$gt) return null;
            Object.assign(user, update.$set);
            return user;
        }
    );

    try {
        const requested = responseRecorder();
        await requestPasswordResetOtp(request({ email: user.email.toUpperCase() }), requested);
        assert.equal(requested.statusCode, 200);
        assert.equal(requested.body.code, 'PASSWORD_RESET_OTP_SENT');
        assert.equal(sentEmails.length, 1);
        assert.equal(sentEmails[0].to, user.email);
        assert.match(sentEmails[0].subject, /password reset/i);
        const otp = sentEmails[0].text.match(/\b\d{6}\b/)?.[0];
        assert.ok(otp, 'email should contain a six-digit reset code');
        assert.notEqual(user.passwordResetOtpHash, otp);
        assert.equal(await bcrypt.compare('old-password-123', user.password), true);

        const cooldown = responseRecorder();
        await requestPasswordResetOtp(request({ email: user.email }), cooldown);
        assert.equal(cooldown.statusCode, 429);
        assert.equal(sentEmails.length, 1);

        const wrongOtp = responseRecorder();
        const wrongCode = otp === '000000' ? '000001' : '000000';
        await verifyPasswordResetOtp(request({ email: user.email, otp: wrongCode }), wrongOtp);
        assert.equal(wrongOtp.statusCode, 400);
        assert.equal(wrongOtp.body.code, 'OTP_INCORRECT');
        assert.equal(user.passwordResetOtpAttempts, 1);

        const verified = responseRecorder();
        await verifyPasswordResetOtp(request({ email: user.email, otp }), verified);
        assert.equal(verified.statusCode, 200);
        assert.equal(verified.body.code, 'PASSWORD_RESET_OTP_VERIFIED');
        assert.ok(verified.body.resetToken);
        assert.notEqual(user.passwordResetTokenHash, verified.body.resetToken);
        assert.equal(user.passwordResetOtpHash, null);
        assert.equal(await bcrypt.compare('old-password-123', user.password), true);

        const mismatch = responseRecorder();
        await resetPassword(request({
            resetToken: verified.body.resetToken,
            password: 'new-password-123',
            confirmPassword: 'different-password'
        }), mismatch);
        assert.equal(mismatch.statusCode, 400);
        assert.equal(mismatch.body.code, 'PASSWORDS_DO_NOT_MATCH');
        assert.equal(await bcrypt.compare('old-password-123', user.password), true);

        const saved = responseRecorder();
        await resetPassword(request({
            resetToken: verified.body.resetToken,
            password: 'new-password-123',
            confirmPassword: 'new-password-123'
        }), saved);
        assert.equal(saved.statusCode, 200);
        assert.equal(saved.body.code, 'PASSWORD_RESET');
        assert.equal(await bcrypt.compare('new-password-123', user.password), true);
        assert.equal(await bcrypt.compare('old-password-123', user.password), false);
        assert.equal(user.verified, true);
        assert.equal(user.passwordResetTokenHash, null);
        assert.equal(user.otpHash, null);

        const replay = responseRecorder();
        await resetPassword(request({
            resetToken: verified.body.resetToken,
            password: 'another-password-123',
            confirmPassword: 'another-password-123'
        }), replay);
        assert.equal(replay.statusCode, 401);
        assert.equal(replay.body.code, 'PASSWORD_RESET_SESSION_EXPIRED');
        assert.equal(await bcrypt.compare('new-password-123', user.password), true);
    } finally {
        restore();
    }
});
