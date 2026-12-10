const bcrypt = require('bcryptjs');

const OTP_SALT_ROUNDS = 10;

const hashOtp = (otp) => bcrypt.hash(String(otp), OTP_SALT_ROUNDS);

const verifyOtp = (otp, hash) => {
    if (typeof hash !== 'string' || !/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash)) {
        return Promise.resolve(false);
    }
    return bcrypt.compare(String(otp), hash);
};

module.exports = { hashOtp, verifyOtp };
