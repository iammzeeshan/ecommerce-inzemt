const mongoose = require('mongoose');

const loginEventSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    loggedInAt: {
        type: Date,
        required: true,
        default: Date.now
    }
}, { versionKey: false });

loginEventSchema.index({ userId: 1, loggedInAt: -1 });

module.exports = mongoose.model('LoginEvent', loginEventSchema, 'login_events');
