const test = require('node:test');
const assert = require('node:assert/strict');
const User = require('../model/User');
const { normalizeIndianPhone } = require('../utils/phoneUtils');

test('Indian phone numbers normalize to one 10-digit key', () => {
    assert.equal(normalizeIndianPhone('98765 43210'), '9876543210');
    assert.equal(normalizeIndianPhone('+91 98765-43210'), '9876543210');
    assert.equal(normalizeIndianPhone('09876543210'), '9876543210');
    assert.equal(normalizeIndianPhone('1234567890'), null);
    assert.equal(normalizeIndianPhone('987654321'), null);
});

test('User schema enforces unique phone claims in the existing collection', () => {
    const phoneIndex = User.schema.indexes().find(([keys]) => keys.phoneNormalized === 1);
    assert.ok(phoneIndex);
    assert.equal(phoneIndex[1].unique, true);
    assert.deepEqual(phoneIndex[1].partialFilterExpression, { phoneNormalized: { $type: 'string' } });
});
