const FIELD_LIMITS = {
    endpoint: 80,
    eventId: 200,
    eventType: 80,
    status: 80,
    orderId: 80,
    reason: 80
};

function safeField(key, value) {
    if (value === undefined || value === null) return undefined;
    if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return value;
    const limit = FIELD_LIMITS[key];
    if (!limit) return undefined;
    return String(value).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, limit);
}

function logWebhook(provider, outcome, fields = {}) {
    const level = outcome === 'failed' ? 'error' : ['rejected', 'unmatched', 'busy'].includes(outcome) ? 'warn' : 'info';
    const entry = {
        timestamp: new Date().toISOString(),
        level,
        component: 'webhook',
        provider,
        outcome
    };
    for (const [key, value] of Object.entries(fields)) {
        const safe = safeField(key, value);
        if (safe !== undefined) entry[key] = safe;
    }
    console[level](JSON.stringify(entry));
}

module.exports = { logWebhook };
