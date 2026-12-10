require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../model/User');
const { normalizeIndianPhone } = require('../utils/phoneUtils');

async function main() {
    if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing in backend-inzemt/.env.');
    await mongoose.connect(process.env.MONGO_URI);
    await User.init();

    const users = await User.find({ phone: { $type: 'string', $ne: '' } }).select('phone +phoneNormalized');
    const normalizedByUser = users.map((user) => ({ user, phone: normalizeIndianPhone(user.phone) }));
    const counts = new Map();
    for (const entry of normalizedByUser) {
        if (entry.phone) counts.set(entry.phone, (counts.get(entry.phone) || 0) + 1);
    }
    const duplicateGroups = [...counts.values()].filter((count) => count > 1).length;
    if (duplicateGroups) {
        throw new Error(`Phone normalization found ${duplicateGroups} duplicate number groups. Resolve them before enabling phone uniqueness.`);
    }

    let updated = 0;
    let skippedInvalid = 0;
    for (const { user, phone } of normalizedByUser) {
        if (!phone) {
            skippedInvalid += 1;
            if (user.phoneNormalized) {
                user.phoneNormalized = null;
                await user.save();
                updated += 1;
            }
            continue;
        }
        if (user.phoneNormalized !== phone) {
            user.phoneNormalized = phone;
            await user.save();
            updated += 1;
        }
    }

    console.log(JSON.stringify({ usersScanned: users.length, normalizedPhoneClaims: counts.size, updated, skippedInvalid, duplicateGroups }));
}

main().catch((error) => {
    console.error('Phone-number migration failed:', error.message);
    process.exitCode = 1;
}).finally(() => mongoose.disconnect());
