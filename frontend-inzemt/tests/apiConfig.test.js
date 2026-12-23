import test from "node:test";
import assert from "node:assert/strict";
import { normalizeApiBaseUrl, validateProductionApiUrl } from "../src/apiConfig.js";

test("normalizes trailing slashes and duplicate API path suffixes", () => {
    assert.equal(normalizeApiBaseUrl(" https://api.example.com/api/api/// "), "https://api.example.com");
});

test("requires a public HTTPS API URL in production", () => {
    assert.equal(validateProductionApiUrl("https://api.example.com/api/"), "https://api.example.com");
    assert.throws(() => validateProductionApiUrl(""), /VITE_API_URL must be set/);
    assert.throws(() => validateProductionApiUrl("http://localhost:5001"), /public HTTPS backend URL/);
    assert.throws(() => validateProductionApiUrl("api.example.com"), /absolute URL/);
});
