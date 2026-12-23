export function normalizeApiBaseUrl(value) {
    return String(value || "")
        .trim()
        .replace(/\/+$/, "")
        .replace(/(?:\/api)+$/i, "");
}

export function validateProductionApiUrl(value) {
    const baseUrl = normalizeApiBaseUrl(value);
    if (!baseUrl) throw new Error("VITE_API_URL must be set to the public Render backend URL for production.");

    let parsedUrl;
    try {
        parsedUrl = new URL(baseUrl);
    } catch {
        throw new Error("VITE_API_URL must be an absolute URL to the backend API.");
    }

    if (parsedUrl.protocol !== "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(parsedUrl.hostname)) {
        throw new Error("VITE_API_URL must use the public HTTPS backend URL in production.");
    }
    return baseUrl;
}
