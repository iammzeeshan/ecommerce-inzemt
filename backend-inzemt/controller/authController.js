const crypto = require('crypto');
const User = require('../model/User');
const PendingRegistration = require('../model/PendingRegistration');
const LoginEvent = require('../model/LoginEvent');
const Order = require('../model/Order');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { hashOtp, verifyOtp: verifyOtpHash } = require('../utils/otpUtils');

const sendEmail = require('../config/mailer');
const getOTPTemplate = require('../utils/emailTemplates');
const { normalizeIndianPhone } = require('../utils/phoneUtils');


const OTP_TTL_MS = 10 * 60 * 1000;
const PASSWORD_RESET_TOKEN_TTL_MS = 10 * 60 * 1000;
// Wait time before another code can be requested (default 60s, override in .env).
const OTP_RESEND_COOLDOWN_MS = (Number(process.env.OTP_RESEND_COOLDOWN_SECONDS) || 60) * 1000;
const MAX_OTP_ATTEMPTS = 5;
const OTP_FIELDS = '+otpHash +otpExpiresAt +otpAttempts +otpLastSentAt';
const PASSWORD_RESET_FIELDS = '+passwordResetOtpHash +passwordResetOtpExpiresAt +passwordResetOtpAttempts +passwordResetOtpLastSentAt +passwordResetTokenHash +passwordResetTokenExpiresAt';
const PHONE_CHANGE_OTP_FIELDS = '+pendingPhoneChange +phoneChangeOtpHash +phoneChangeOtpExpiresAt +phoneChangeOtpAttempts +phoneChangeOtpLastSentAt';
const CLEARED_PHONE_CHANGE_OTP_FIELDS = {
    pendingPhoneChange: null,
    phoneChangeOtpHash: null,
    phoneChangeOtpExpiresAt: null,
    phoneChangeOtpAttempts: 0
};

const generateToken = (id, purpose = 'session', expiresIn = '30d') => {
    return jwt.sign({ id, purpose }, process.env.JWT_SECRET, { expiresIn });
};

const generateRegistrationToken = (email) => {
    return jwt.sign({ email, purpose: 'registration' }, process.env.JWT_SECRET, { expiresIn: '30m' });
};

const normalizeEmail = (email) => String(email || '').trim().toLowerCase();


const createOtp = () => crypto.randomInt(0, 1000000).toString().padStart(6, '0');

const clearOtp = (user) => {
    user.otpHash = null;
    user.otpExpiresAt = null;
    user.otpAttempts = 0;
    user.otpLastSentAt = null;
};

const clearPasswordResetOtp = (user, clearCooldown = false) => {
    user.passwordResetOtpHash = null;
    user.passwordResetOtpExpiresAt = null;
    user.passwordResetOtpAttempts = 0;
    if (clearCooldown) user.passwordResetOtpLastSentAt = null;
};

const clearPhoneChangeOtp = (user) => {
    user.pendingPhoneChange = null;
    user.phoneChangeOtpHash = null;
    user.phoneChangeOtpExpiresAt = null;
    user.phoneChangeOtpAttempts = 0;
};

const sendVerificationOtp = async (user) => {
    const otp = createOtp();

    user.otpHash = await hashOtp(otp);
    user.otpExpiresAt = new Date(Date.now() + OTP_TTL_MS);
    user.otpAttempts = 0;
    user.otpLastSentAt = new Date();

    await user.save();

    const name = user.name || "there";

    const message = `
Welcome to INZEMT, ${name}!

Your email verification OTP is: ${otp}

This OTP is valid for 10 minutes.

For your security, never share this code.

Care Inspired by Nature.
`;

    const html = getOTPTemplate(name, otp);

    try {
        await sendEmail(
            user.email,
            "INZEMT | Email Verification",
            message,
            html
        );

    } catch (error) {
        clearOtp(user);
        await user.save();
        throw error;
    }
};

const sendRegistrationOtp = async (registration) => {
    const otp = createOtp();
    const now = new Date();

    registration.otpHash = await hashOtp(otp);
    registration.otpExpiresAt = new Date(
        now.getTime() + OTP_TTL_MS
    );

    registration.otpAttempts = 0;
    registration.otpLastSentAt = now;

    registration.cleanupAt = new Date(
        now.getTime() + 24 * 60 * 60 * 1000
    );

    await registration.save();

    const name = "there";

    const message = `
Welcome to INZEMT!

Your registration OTP is: ${otp}

This OTP is valid for 10 minutes.

For your security, never share this code.

Care Inspired by Nature.
`;

    const html = getOTPTemplate(name, otp);

    try {
        await sendEmail(
            registration.email,
            "INZEMT | Email Verification",
            message,
            html
        );

    } catch (error) {
        clearOtp(registration);
        await registration.save();
        throw error;
    }
};

const checkOtp = async (record, otp) => {
    if (!record.otpHash || !record.otpExpiresAt) {
        return {
            status: 400,
            body: { code: 'OTP_NOT_AVAILABLE', message: 'No active verification code was found. Request a new code.' }
        };
    }

    if (record.otpExpiresAt.getTime() <= Date.now()) {
        clearOtp(record);
        await record.save();
        return {
            status: 400,
            body: { code: 'OTP_EXPIRED', message: 'This verification code has expired. Request a new code.' }
        };
    }

    if (record.otpAttempts >= MAX_OTP_ATTEMPTS) {
        clearOtp(record);
        await record.save();
        return {
            status: 429,
            body: { code: 'OTP_TOO_MANY_ATTEMPTS', message: 'Too many incorrect attempts. Request a new verification code.' }
        };
    }

    const matches = await verifyOtpHash(otp, record.otpHash);

    if (!matches) {
        record.otpAttempts += 1;
        const attemptsLeft = MAX_OTP_ATTEMPTS - record.otpAttempts;
        if (attemptsLeft <= 0) {
            clearOtp(record);
            await record.save();
            return {
                status: 429,
                body: { code: 'OTP_TOO_MANY_ATTEMPTS', message: 'Too many incorrect attempts. Request a new verification code.' }
            };
        }

        await record.save();
        return {
            status: 400,
            body: {
                code: 'OTP_INCORRECT',
                attemptsLeft,
                message: 'Incorrect verification code. Check the email and try again.'
            }
        };
    }

    clearOtp(record);
    await record.save();
    return null;
};

const hasCompleteAddress = (address = {}) => Boolean(
    String(address.apartment || '').trim() &&
    String(address.street || '').trim() &&
    String(address.city || '').trim() &&
    String(address.state || '').trim() &&
    /^\d{6}$/.test(String(address.postalCode || '').trim())
);

const sessionResponse = (user) => ({
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    phone: normalizeIndianPhone(user.phone) || '',
    address: user.address || {},
    profileImageUrl: user.profileImageUrl || '',
    profileComplete: Boolean(normalizeIndianPhone(user.phone) && hasCompleteAddress(user.address)),
    token: generateToken(user._id)
});

const registerUser = async (req, res) => {
    const email = normalizeEmail(req.body.email);

    if (!email || email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({
            code: 'EMAIL_INVALID',
            message: 'Enter a valid email address.'
        });
    }

    try {
        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(409).json({
                code: 'USER_ALREADY_EXISTS',
                message: 'This email is already registered. Sign in instead.'
            });
        }

        let registration = await PendingRegistration.findOne({ email }).select(OTP_FIELDS);
        if (registration?.otpLastSentAt) {
            const elapsed = Date.now() - registration.otpLastSentAt.getTime();
            if (elapsed < OTP_RESEND_COOLDOWN_MS) {
                return res.status(429).json({
                    code: 'OTP_RESEND_TOO_SOON',
                    retryAfterSeconds: Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000),
                    message: 'Please wait before requesting another verification code.'
                });
            }
        }

        const isNewRegistration = !registration;
        if (!registration) registration = await PendingRegistration.create({ email });
        await sendRegistrationOtp(registration);
        return res.status(201).json({
            code: 'OTP_SENT',
            email,
            message: 'A verification code was sent to your email. Verify it to continue creating your account.',
            isNewRegistration,
            retryAfterSeconds: OTP_RESEND_COOLDOWN_MS / 1000
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                code: 'USER_ALREADY_EXISTS',
                message: 'This email is already registered. Sign in instead.'
            });
        }
        console.error('OTP email request failed:', error.code || error.name, error.message);
        return res.status(502).json({
            code: 'OTP_SEND_FAILED',
            message: 'We could not send a verification code. Please try again shortly.'
        });
    }
};

const verifyOtp = async (req, res) => {
    const email = normalizeEmail(req.body.email);
    const otp = String(req.body.otp || '').trim();

    if (!email || !/^\d{6}$/.test(otp)) {
        return res.status(400).json({
            code: 'OTP_REQUIRED',
            message: 'Enter your email and the 6-digit verification code.'
        });
    }

    try {
        const user = await User.findOne({ email }).select(OTP_FIELDS);
        if (user) {
            const otpFailure = await checkOtp(user, otp);
            if (otpFailure) return res.status(otpFailure.status).json(otpFailure.body);

            user.verified = true;
            await user.save();
            await LoginEvent.create({ userId: user._id });
            return res.status(200).json({
                message: 'Welcome back.',
                ...sessionResponse(user)
            });
        }

        const registration = await PendingRegistration.findOne({ email }).select(OTP_FIELDS);
        if (!registration) {
            return res.status(404).json({
                code: 'ACCOUNT_NOT_FOUND',
                email,
                message: 'No account or active signup was found for this email. Please create an account first.'
            });
        }

        const otpFailure = await checkOtp(registration, otp);
        if (otpFailure) return res.status(otpFailure.status).json(otpFailure.body);

        await PendingRegistration.deleteOne({ _id: registration._id });
        return res.status(200).json({
            code: 'EMAIL_VERIFIED',
            nextStep: 'create_account',
            email,
            registrationToken: generateRegistrationToken(email),
            message: 'Email verified. Enter your name and create a password to finish your account.'
        });
    } catch (error) {
        return res.status(500).json({
            code: 'OTP_VERIFICATION_FAILED',
            message: 'We could not verify the code. Please try again.'
        });
    }
};

const sendOtpForExistingAccount = async (req, res) => {
    const email = normalizeEmail(req.body.email);
    if (!email) {
        return res.status(400).json({
            code: 'EMAIL_REQUIRED',
            message: 'Enter the email address for your account.'
        });
    }

    try {
        const user = await User.findOne({ email }).select(OTP_FIELDS);
        if (!user) {
            return res.status(404).json({
                code: 'ACCOUNT_NOT_FOUND',
                email,
                message: 'No account exists for this email. Please create an account first.'
            });
        }

        if (user.otpLastSentAt) {
            const elapsed = Date.now() - user.otpLastSentAt.getTime();
            if (elapsed < OTP_RESEND_COOLDOWN_MS) {
                const retryAfterSeconds = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000);
                return res.status(429).json({
                    code: 'OTP_RESEND_TOO_SOON',
                    retryAfterSeconds,
                    message: 'Please wait before requesting another verification code.'
                });
            }
        }

        await sendVerificationOtp(user);
        return res.status(200).json({
            code: 'OTP_SENT',
            email: user.email,
            message: 'If an account exists for that email, a verification code has been sent.',
            retryAfterSeconds: OTP_RESEND_COOLDOWN_MS / 1000
        });
    } catch (error) {
        console.error('OTP email request failed:', error.code || error.name, error.message);
        return res.status(502).json({
            code: 'OTP_SEND_FAILED',
            message: 'We could not send a verification code. Please try again shortly.'
        });
    }
};

const requestLoginOtp = sendOtpForExistingAccount;

const resendOtp = async (req, res) => {
    const email = normalizeEmail(req.body.email);
    if (!email) {
        return res.status(400).json({
            code: 'EMAIL_REQUIRED',
            message: 'Enter the email address for your account.'
        });
    }

    try {
        const user = await User.findOne({ email }).select(OTP_FIELDS);
        const registration = user
            ? null
            : await PendingRegistration.findOne({ email }).select(OTP_FIELDS);
        const target = user || registration;

        if (!target) {
            return res.status(404).json({
                code: 'ACCOUNT_NOT_FOUND',
                email,
                message: 'No account exists for this email. Please create an account first.'
            });
        }

        if (target.otpLastSentAt) {
            const elapsed = Date.now() - target.otpLastSentAt.getTime();
            if (elapsed < OTP_RESEND_COOLDOWN_MS) {
                return res.status(429).json({
                    code: 'OTP_RESEND_TOO_SOON',
                    retryAfterSeconds: Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000),
                    message: 'Please wait before requesting another verification code.'
                });
            }
        }

        if (user) await sendVerificationOtp(user);
        else await sendRegistrationOtp(registration);

        return res.status(200).json({
            code: 'OTP_SENT',
            message: 'If an account exists for that email, a verification code has been sent.',
            retryAfterSeconds: OTP_RESEND_COOLDOWN_MS / 1000
        });
    } catch (error) {
        console.error('OTP email request failed:', error.code || error.name, error.message);
        return res.status(502).json({
            code: 'OTP_SEND_FAILED',
            message: 'We could not send a verification code. Please try again shortly.'
        });
    }
};

const requestPasswordResetOtp = async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    if (!email || email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({
            code: 'EMAIL_INVALID',
            message: 'Enter a valid email address.'
        });
    }

    try {
        const user = await User.findOne({ email }).select(PASSWORD_RESET_FIELDS);
        if (!user) {
            return res.status(404).json({
                code: 'ACCOUNT_NOT_FOUND',
                message: 'No account exists for this email. Please create an account first.'
            });
        }

        if (user.passwordResetOtpLastSentAt) {
            const elapsed = Date.now() - user.passwordResetOtpLastSentAt.getTime();
            if (elapsed < OTP_RESEND_COOLDOWN_MS) {
                return res.status(429).json({
                    code: 'OTP_RESEND_TOO_SOON',
                    retryAfterSeconds: Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000),
                    message: 'Please wait before requesting another password reset code.'
                });
            }
        }

        const otp = createOtp();
        const now = new Date();
        user.passwordResetOtpHash = await hashOtp(otp);
        user.passwordResetOtpExpiresAt = new Date(now.getTime() + OTP_TTL_MS);
        user.passwordResetOtpAttempts = 0;
        user.passwordResetOtpLastSentAt = now;
        user.passwordResetTokenHash = null;
        user.passwordResetTokenExpiresAt = null;
        await user.save();

        try {
            const text = 'Your INZEMT password reset code is: ' + otp + '\n\nThis code is valid for 10 minutes and can only be used once. If you did not request a password reset, ignore this email and do not share the code.';
            const html = getOTPTemplate(user.name || 'there', otp, {
                purpose: 'registered account email',
                action: 'reset your password',
                eyebrow: 'PASSWORD RESET',
                heading: 'RESET YOUR PASSWORD.',
                validMinutes: OTP_TTL_MS / 60000
            });
            await sendEmail(user.email, 'INZEMT | Password Reset', text, html);
        } catch (error) {
            clearPasswordResetOtp(user, true);
            user.passwordResetTokenHash = null;
            user.passwordResetTokenExpiresAt = null;
            await user.save();
            console.error('Password reset email request failed:', error.code || error.name);
            return res.status(502).json({
                code: 'PASSWORD_RESET_EMAIL_FAILED',
                message: 'We could not send a password reset code. Please try again shortly.'
            });
        }

        return res.status(200).json({
            code: 'PASSWORD_RESET_OTP_SENT',
            expiresInSeconds: OTP_TTL_MS / 1000,
            retryAfterSeconds: OTP_RESEND_COOLDOWN_MS / 1000,
            message: 'A password reset code was sent to your registered email address.'
        });
    } catch (error) {
        console.error('Password reset OTP request failed:', error.code || error.name);
        return res.status(500).json({
            code: 'PASSWORD_RESET_REQUEST_FAILED',
            message: 'We could not request a password reset code. Please try again.'
        });
    }
};

const verifyPasswordResetOtp = async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const otp = String(req.body?.otp || '').trim();
    if (!email || !/^\d{6}$/.test(otp)) {
        return res.status(400).json({
            code: 'OTP_REQUIRED',
            message: 'Enter your email and the 6-digit password reset code.'
        });
    }

    try {
        const user = await User.findOne({ email }).select(PASSWORD_RESET_FIELDS);
        if (!user) {
            return res.status(404).json({
                code: 'ACCOUNT_NOT_FOUND',
                message: 'No account exists for this email. Please create an account first.'
            });
        }
        if (!user.passwordResetOtpHash || !user.passwordResetOtpExpiresAt) {
            return res.status(400).json({
                code: 'OTP_NOT_AVAILABLE',
                message: 'No active password reset code was found. Request a new code.'
            });
        }

        const expiresAt = new Date(user.passwordResetOtpExpiresAt).getTime();
        if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
            clearPasswordResetOtp(user);
            await user.save();
            return res.status(400).json({
                code: 'OTP_EXPIRED',
                message: 'This password reset code has expired. Request a new code.'
            });
        }
        if (Number(user.passwordResetOtpAttempts || 0) >= MAX_OTP_ATTEMPTS) {
            clearPasswordResetOtp(user);
            await user.save();
            return res.status(429).json({
                code: 'OTP_TOO_MANY_ATTEMPTS',
                message: 'Too many incorrect attempts. Request a new password reset code.'
            });
        }

        const matches = await verifyOtpHash(otp, user.passwordResetOtpHash);
        if (!matches) {
            user.passwordResetOtpAttempts = Number(user.passwordResetOtpAttempts || 0) + 1;
            const attemptsLeft = MAX_OTP_ATTEMPTS - user.passwordResetOtpAttempts;
            if (attemptsLeft <= 0) {
                clearPasswordResetOtp(user);
                await user.save();
                return res.status(429).json({
                    code: 'OTP_TOO_MANY_ATTEMPTS',
                    message: 'Too many incorrect attempts. Request a new password reset code.'
                });
            }
            await user.save();
            return res.status(400).json({
                code: 'OTP_INCORRECT',
                attemptsLeft,
                message: 'Incorrect verification code. Check your email and try again.'
            });
        }

        const resetToken = crypto.randomBytes(32).toString('hex');
        user.passwordResetOtpHash = null;
        user.passwordResetOtpExpiresAt = null;
        user.passwordResetOtpAttempts = 0;
        user.passwordResetTokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
        user.passwordResetTokenExpiresAt = new Date(Date.now() + PASSWORD_RESET_TOKEN_TTL_MS);
        await user.save();

        return res.status(200).json({
            code: 'PASSWORD_RESET_OTP_VERIFIED',
            resetToken,
            expiresInSeconds: PASSWORD_RESET_TOKEN_TTL_MS / 1000,
            message: 'Email verified. Create a new password to finish resetting your account.'
        });
    } catch (error) {
        console.error('Password reset OTP verification failed:', error.code || error.name);
        return res.status(500).json({
            code: 'PASSWORD_RESET_VERIFICATION_FAILED',
            message: 'We could not verify the code. Please try again.'
        });
    }
};

const resetPassword = async (req, res) => {
    const resetToken = String(req.body?.resetToken || '').trim();
    const password = String(req.body?.password || '');
    const confirmPassword = String(req.body?.confirmPassword || '');

    if (password.length < 8) {
        return res.status(400).json({
            code: 'PASSWORD_TOO_SHORT',
            message: 'Create a password with at least 8 characters.'
        });
    }
    if (password !== confirmPassword) {
        return res.status(400).json({
            code: 'PASSWORDS_DO_NOT_MATCH',
            message: 'The passwords do not match.'
        });
    }
    if (!/^[a-f0-9]{64}$/i.test(resetToken)) {
        return res.status(401).json({
            code: 'PASSWORD_RESET_SESSION_EXPIRED',
            message: 'Verify your email with a new code before resetting your password.'
        });
    }

    try {
        const passwordResetTokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
        const passwordHash = await bcrypt.hash(password, 10);
        const user = await User.findOneAndUpdate({
            passwordResetTokenHash,
            passwordResetTokenExpiresAt: { $gt: new Date() }
        }, {
            $set: {
                password: passwordHash,
                verified: true,
                passwordResetOtpHash: null,
                passwordResetOtpExpiresAt: null,
                passwordResetOtpAttempts: 0,
                passwordResetOtpLastSentAt: null,
                passwordResetTokenHash: null,
                passwordResetTokenExpiresAt: null,
                otpHash: null,
                otpExpiresAt: null,
                otpAttempts: 0,
                otpLastSentAt: null
            }
        }, { new: true, runValidators: true });

        if (!user) {
            return res.status(401).json({
                code: 'PASSWORD_RESET_SESSION_EXPIRED',
                message: 'Your password reset session expired. Verify your email with a new code.'
            });
        }

        return res.status(200).json({
            code: 'PASSWORD_RESET',
            message: 'Your password has been reset. Sign in with your new password.'
        });
    } catch (error) {
        console.error('Password reset failed:', error.code || error.name);
        return res.status(500).json({
            code: 'PASSWORD_RESET_FAILED',
            message: 'We could not save your new password. Please try again.'
        });
    }
};

const completeRegistration = async (req, res) => {
    if (req.authPurpose !== 'registration' || !req.registrationEmail) {
        return res.status(403).json({
            code: 'EMAIL_VERIFICATION_REQUIRED',
            message: 'Verify your email before creating your account.'
        });
    }

    const name = String(req.body.name || '').trim();
    const password = String(req.body.password || '');
    const confirmPassword = String(req.body.confirmPassword || '');
    const email = normalizeEmail(req.registrationEmail);

    if (!name || name.length > 100) {
        return res.status(400).json({ code: 'NAME_REQUIRED', message: 'Enter your name.' });
    }
    if (password.length < 8) {
        return res.status(400).json({
            code: 'PASSWORD_TOO_SHORT',
            message: 'Create a password with at least 8 characters.'
        });
    }
    if (password !== confirmPassword) {
        return res.status(400).json({
            code: 'PASSWORDS_DO_NOT_MATCH',
            message: 'The passwords do not match.'
        });
    }

    try {
        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(409).json({
                code: 'USER_ALREADY_EXISTS',
                message: 'This email is already registered. Sign in instead.'
            });
        }

        const user = await User.create({
            name,
            email,
            password: await bcrypt.hash(password, 10),
            role: 'user',
            verified: true,
            profileComplete: false
        });

        return res.status(201).json({
            message: 'Your account was created successfully. Welcome to Inzemt!',
            ...sessionResponse(user)
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                code: 'USER_ALREADY_EXISTS',
                message: 'This email is already registered. Sign in instead.'
            });
        }
        return res.status(500).json({
            code: 'REGISTRATION_FAILED',
            message: 'We could not finish creating your account. Please try again.'
        });
    }
};

const activateAdmin = async (req, res) => res.status(403).json({
    code: 'ADMIN_ACCESS_DATABASE_MANAGED',
    message: 'Administrator access is assigned by the store owner.'
});

const requestPhoneChangeOtp = async (req, res) => {
    const phone = normalizeIndianPhone(req.body.phone);
    if (!phone) {
        return res.status(400).json({
            code: 'PHONE_INVALID',
            message: 'Enter a valid 10-digit Indian mobile number.'
        });
    }

    try {
        const user = await User.findById(req.user._id).select(PHONE_CHANGE_OTP_FIELDS);
        if (!user) return res.status(401).json({ code: 'NOT_AUTHENTICATED', message: 'Please sign in again.' });
        if (!user.verified) {
            return res.status(403).json({
                code: 'EMAIL_NOT_VERIFIED',
                message: 'Verify your account email before changing your mobile number.'
            });
        }

        if (normalizeIndianPhone(user.phone) === phone) {
            return res.status(200).json({
                code: 'PHONE_UNCHANGED',
                message: 'This is already the mobile number saved on your account.'
            });
        }

        const activeShippedOrder = await Order.exists({
            user: user._id,
            orderStatus: { $in: ['shipping', 'shipped', 'out_for_delivery'] }
        });
        if (activeShippedOrder) {
            return res.status(409).json({
                code: 'PHONE_CHANGE_LOCKED_BY_SHIPPED_ORDER',
                message: 'You can change your profile number after the in-transit order is delivered.'
            });
        }

        const usedByAnotherUser = await User.exists({
            phoneNormalized: phone,
            _id: { $ne: user._id }
        });
        if (usedByAnotherUser) {
            return res.status(409).json({
                code: 'PHONE_ALREADY_IN_USE',
                message: 'This mobile number is already being used by another account.'
            });
        }

        if (user.phoneChangeOtpLastSentAt) {
            const elapsed = Date.now() - user.phoneChangeOtpLastSentAt.getTime();
            if (elapsed < OTP_RESEND_COOLDOWN_MS) {
                return res.status(429).json({
                    code: 'OTP_RESEND_TOO_SOON',
                    retryAfterSeconds: Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000),
                    message: 'Please wait before requesting another email verification code.'
                });
            }
        }

        const otp = createOtp();
        const now = new Date();
        const otpHash = await hashOtp(otp);
        const cooldownCutoff = new Date(now.getTime() - OTP_RESEND_COOLDOWN_MS);
        const reservedUser = await User.findOneAndUpdate({
            _id: user._id,
            verified: true,
            $or: [
                { phoneChangeOtpLastSentAt: null },
                { phoneChangeOtpLastSentAt: { $lte: cooldownCutoff } }
            ]
        }, {
            $set: {
                pendingPhoneChange: phone,
                phoneChangeOtpHash: otpHash,
                phoneChangeOtpExpiresAt: new Date(now.getTime() + OTP_TTL_MS),
                phoneChangeOtpAttempts: 0,
                phoneChangeOtpLastSentAt: now
            }
        }, { new: true });
        if (!reservedUser) {
            return res.status(429).json({
                code: 'OTP_RESEND_TOO_SOON',
                retryAfterSeconds: OTP_RESEND_COOLDOWN_MS / 1000,
                message: 'Please wait before requesting another email verification code.'
            });
        }

        try {
            const text = `You requested a mobile number change for your INZEMT account.\n\nYour email verification code is: ${otp}\n\nThis code is valid for 10 minutes and can only be used once. If you did not request this change, ignore this email and do not share the code.`;
            const html = getOTPTemplate(reservedUser.name || 'there', otp, {
                purpose: 'verified account email',
                action: 'confirm your mobile number change',
                eyebrow: 'ACCOUNT SECURITY',
                heading: 'CONFIRM YOUR NUMBER CHANGE.',
                validMinutes: OTP_TTL_MS / 60000
            });
            await sendEmail(
                reservedUser.email,
                'INZEMT | Confirm mobile number change',
                text,
                html
            );
        } catch (error) {
            await User.findOneAndUpdate({
                _id: user._id,
                phoneChangeOtpHash: otpHash
            }, { $set: { ...CLEARED_PHONE_CHANGE_OTP_FIELDS, phoneChangeOtpLastSentAt: null } });
            return res.status(503).json({
                code: 'EMAIL_OTP_SEND_FAILED',
                message: 'We could not send the verification email. Please try again shortly.'
            });
        }

        return res.status(200).json({
            code: 'EMAIL_OTP_SENT',
            expiresInSeconds: OTP_TTL_MS / 1000,
            retryAfterSeconds: OTP_RESEND_COOLDOWN_MS / 1000,
            message: 'A verification code was sent to your verified account email. Enter it to save your new mobile number.'
        });
    } catch (error) {
        console.error('Phone change email code request failed:', error.code || error.name);
        return res.status(500).json({ code: 'PHONE_CHANGE_REQUEST_FAILED', message: 'We could not request a verification code. Please try again.' });
    }
};

const verifyPhoneChangeOtp = async (req, res) => {
    const otp = String(req.body.otp || '').trim();
    if (!/^\d{6}$/.test(otp)) {
        return res.status(400).json({ code: 'OTP_REQUIRED', message: 'Enter the 6-digit code sent to your verified email.' });
    }

    try {
        const user = await User.findById(req.user._id).select(PHONE_CHANGE_OTP_FIELDS);
        if (!user || !user.pendingPhoneChange || !user.phoneChangeOtpHash || !user.phoneChangeOtpExpiresAt) {
            return res.status(400).json({ code: 'OTP_NOT_AVAILABLE', message: 'No active email verification code was found. Request a new code.' });
        }
        if (!user.verified) {
            return res.status(403).json({ code: 'EMAIL_NOT_VERIFIED', message: 'Verify your account email before changing your mobile number.' });
        }
        if (user.phoneChangeOtpExpiresAt.getTime() <= Date.now()) {
            clearPhoneChangeOtp(user);
            await user.save();
            return res.status(400).json({ code: 'OTP_EXPIRED', message: 'This email verification code has expired. Request a new code.' });
        }
        if (user.phoneChangeOtpAttempts >= MAX_OTP_ATTEMPTS) {
            clearPhoneChangeOtp(user);
            await user.save();
            return res.status(429).json({ code: 'OTP_TOO_MANY_ATTEMPTS', message: 'Too many incorrect attempts. Request a new email code after the cooldown.' });
        }

        const matches = await verifyOtpHash(otp, user.phoneChangeOtpHash);
        if (!matches) {
            const attempt = await User.findOneAndUpdate({
                _id: user._id,
                pendingPhoneChange: user.pendingPhoneChange,
                phoneChangeOtpHash: user.phoneChangeOtpHash,
                phoneChangeOtpExpiresAt: { $gt: new Date() },
                phoneChangeOtpAttempts: { $lt: MAX_OTP_ATTEMPTS }
            }, { $inc: { phoneChangeOtpAttempts: 1 } }, { new: true });
            if (!attempt) {
                return res.status(409).json({
                    code: 'OTP_NOT_AVAILABLE',
                    message: 'This verification code was already used or is no longer active. Request a new code.'
                });
            }
            if (attempt.phoneChangeOtpAttempts >= MAX_OTP_ATTEMPTS) {
                await User.findOneAndUpdate({
                    _id: user._id,
                    phoneChangeOtpHash: user.phoneChangeOtpHash,
                    phoneChangeOtpAttempts: { $gte: MAX_OTP_ATTEMPTS }
                }, { $set: CLEARED_PHONE_CHANGE_OTP_FIELDS });
                return res.status(429).json({ code: 'OTP_TOO_MANY_ATTEMPTS', message: 'Too many incorrect attempts. Request a new email code after the cooldown.' });
            }
            const attemptsLeft = MAX_OTP_ATTEMPTS - attempt.phoneChangeOtpAttempts;
            return res.status(400).json({
                code: 'OTP_INCORRECT',
                attemptsLeft,
                message: 'Incorrect verification code. Check your email and try again.'
            });
        }

        const activeShippedOrder = await Order.exists({
            user: user._id,
            orderStatus: { $in: ['shipping', 'shipped', 'out_for_delivery'] }
        });
        if (activeShippedOrder) {
            clearPhoneChangeOtp(user);
            await user.save();
            return res.status(409).json({
                code: 'PHONE_CHANGE_LOCKED_BY_SHIPPED_ORDER',
                message: 'You can change your profile number after the in-transit order is delivered.'
            });
        }

        const usedByAnotherUser = await User.exists({
            phoneNormalized: user.pendingPhoneChange,
            _id: { $ne: user._id }
        });
        if (usedByAnotherUser) {
            clearPhoneChangeOtp(user);
            await user.save();
            return res.status(409).json({
                code: 'PHONE_ALREADY_IN_USE',
                message: 'This mobile number is already being used by another account.'
            });
        }

        const phone = user.pendingPhoneChange;
        const savedUser = await User.findOneAndUpdate({
            _id: user._id,
            pendingPhoneChange: phone,
            phoneChangeOtpHash: user.phoneChangeOtpHash,
            phoneChangeOtpExpiresAt: { $gt: new Date() },
            phoneChangeOtpAttempts: { $lt: MAX_OTP_ATTEMPTS }
        }, {
            $set: {
                phone,
                phoneNormalized: phone,
                profileComplete: Boolean(normalizeIndianPhone(phone) && hasCompleteAddress(user.address)),
                ...CLEARED_PHONE_CHANGE_OTP_FIELDS
            }
        }, { new: true, runValidators: true });
        if (!savedUser) {
            return res.status(409).json({
                code: 'OTP_NOT_AVAILABLE',
                message: 'This verification code was already used or is no longer active. Request a new code.'
            });
        }
        return res.status(200).json({ message: 'Email code verified. Your mobile number has been saved.', ...sessionResponse(savedUser) });
    } catch (error) {
        if (error.code === 11000 && (error.keyPattern?.phoneNormalized || error.keyValue?.phoneNormalized)) {
            return res.status(409).json({
                code: 'PHONE_ALREADY_IN_USE',
                message: 'This mobile number is already being used by another account.'
            });
        }
        return res.status(500).json({ code: 'OTP_VERIFICATION_FAILED', message: 'We could not verify the phone code.' });
    }
};

const cancelPhoneChangeOtp = async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select(PHONE_CHANGE_OTP_FIELDS);
        if (!user) return res.status(401).json({ code: 'NOT_AUTHENTICATED', message: 'Please sign in again.' });
        clearPhoneChangeOtp(user);
        await user.save();
        const elapsed = user.phoneChangeOtpLastSentAt ? Date.now() - user.phoneChangeOtpLastSentAt.getTime() : OTP_RESEND_COOLDOWN_MS;
        return res.status(200).json({
            code: 'PHONE_CHANGE_CANCELLED',
            retryAfterSeconds: Math.max(0, Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000)),
            message: 'The pending number change was cancelled. Your saved mobile number was not changed.'
        });
    } catch (error) {
        return res.status(500).json({ code: 'PHONE_CHANGE_CANCEL_FAILED', message: 'We could not cancel this verification request.' });
    }
};

const completeProfile = async (req, res) => {
    if (!['profile_setup', 'session'].includes(req.authPurpose) || !req.user) {
        return res.status(403).json({
            code: 'PROFILE_SESSION_REQUIRED',
            message: 'Sign in before setting up your profile.'
        });
    }

    const name = String(req.body.name || '').trim();
    const requestedPhone = req.body.phone === undefined || String(req.body.phone).trim() === ''
        ? null
        : normalizeIndianPhone(req.body.phone);
    const profileImageUrl = String(req.body.profileImageUrl || '').trim();
    const addressInput = req.body.address || {};
    const address = {
        apartment: String(addressInput.apartment || '').trim(),
        street: String(addressInput.street || '').trim(),
        landmark: String(addressInput.landmark || '').trim(),
        city: String(addressInput.city || '').trim(),
        state: String(addressInput.state || '').trim(),
        postalCode: String(addressInput.postalCode || '').trim(),
        country: 'India'
    };

    if (!name || name.length > 100) {
        return res.status(400).json({ code: 'NAME_REQUIRED', message: 'Enter your name.' });
    }
    if (req.body.phone !== undefined && String(req.body.phone).trim() !== '' && !requestedPhone) {
        return res.status(400).json({ code: 'PHONE_INVALID', message: 'Enter a valid 10-digit Indian mobile number.' });
    }
    try {
        const user = await User.findById(req.user._id);
        if (!user || !user.verified) {
            return res.status(403).json({
                code: 'EMAIL_NOT_VERIFIED',
                message: 'Verify your email before saving your profile.'
            });
        }
        if (profileImageUrl && profileImageUrl !== user.profileImageUrl) {
            return res.status(400).json({
                code: 'PROFILE_IMAGE_UPLOAD_REQUIRED',
                message: 'Upload the profile image through the profile image endpoint.'
            });
        }
        const currentPhone = normalizeIndianPhone(user.phone);
        if (requestedPhone && requestedPhone !== currentPhone) {
            return res.status(409).json({
                code: 'PHONE_CHANGE_EMAIL_VERIFICATION_REQUIRED',
                message: 'Verify the code sent to your account email before saving a new mobile number.'
            });
        }
        user.name = name;
        user.address = address;
        user.profileComplete = Boolean(currentPhone && hasCompleteAddress(address));
        await user.save();

        return res.status(200).json({
            message: 'Profile saved successfully.',
            ...sessionResponse(user)
        });
    } catch (error) {
        return res.status(500).json({
            code: 'PROFILE_SAVE_FAILED',
            message: 'We could not save your profile. Please try again.'
        });
    }
};

const loginUser = async (req, res) => {
    const { password } = req.body;
    const email = normalizeEmail(req.body.email);

    if (!email || !password) {
        return res.status(400).json({
            code: 'LOGIN_FIELDS_REQUIRED',
            message: 'Email and password are required.'
        });
    }

    try {
        const user = await User.findOne({ email });
        if (!user) {
            return res.status(404).json({
                code: 'ACCOUNT_NOT_FOUND',
                email,
                message: 'No account exists for this email. Please create an account first.'
            });
        }
        if (!(await bcrypt.compare(password, user.password))) {
            return res.status(401).json({
                code: 'INVALID_CREDENTIALS',
                message: 'Invalid email or password.'
            });
        }

        if (!user.verified && user.role !== 'admin') {
            return res.status(403).json({
                code: 'EMAIL_NOT_VERIFIED',
                email: user.email,
                message: 'Verify your email with a one-time code before signing in.'
            });
        }
        await LoginEvent.create({ userId: user._id });
        return res.status(200).json(sessionResponse(user));
    } catch (error) {
        return res.status(500).json({
            code: 'LOGIN_FAILED',
            message: 'Please try again later.'
        });
    }
};

const getUsers = async (req, res) => {
    try {
        const users = await User.find({}).select('-password');
        return res.json(users);
    } catch (error) {
        return res.status(500).json({ message: 'Server error' });
    }
};

module.exports = {
    registerUser,
    verifyOtp,
    requestLoginOtp,
    resendOtp,
    requestPasswordResetOtp,
    verifyPasswordResetOtp,
    resetPassword,
    completeRegistration,
    requestPhoneChangeOtp,
    verifyPhoneChangeOtp,
    cancelPhoneChangeOtp,
    completeProfile,
    loginUser,
    activateAdmin,
    getUsers
};
