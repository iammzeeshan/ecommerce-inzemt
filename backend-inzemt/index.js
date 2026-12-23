// Load environment variables first, before anything reads process.env
const path = require("path");
const dotenv = require("dotenv");
dotenv.config({ path: path.join(__dirname, ".env") });

const fs = require("fs");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const { verifyMailer } = require("./config/mailer");
const { webhook } = require("./controller/paymentController");
const { shiprocketWebhook } = require("./controller/shipmentController");
const { startShipmentWorkers } = require("./utils/shipmentWorkers");

const app = express();
// Render terminates public traffic at its proxy. Trust exactly that hop so
// per-IP rate limits see the visitor's address without trusting all headers.
if (process.env.RENDER === 'true') app.set('trust proxy', 1);

const authRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 100,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'Too many account requests. Please wait and try again.' }
});
const paymentRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 60,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'Too many payment requests. Please wait and try again.' }
});
const carrierWebhookRateLimit = rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'Too many carrier webhook requests.' }
});

// Print Razorpay setup problems at start-up instead of failing silently at checkout.
function checkRazorpayConfig() {
    const { RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: keySecret, RAZORPAY_WEBHOOK_SECRET: webhookSecret } = process.env;
    if (!keyId || !keySecret || /replace|placeholder|<|>/i.test(`${keyId || ''}${keySecret || ''}`)) {
        console.warn("[Razorpay] RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET missing in .env - checkout will not open.");
        return;
    }
    console.log(`[Razorpay] ${keyId.startsWith("rzp_live_") ? "LIVE" : "TEST"} mode is configured.`);
    if (!webhookSecret || /^x+$/i.test(webhookSecret) || /replace|placeholder|<|>/i.test(webhookSecret)) {
        console.warn("[Razorpay] RAZORPAY_WEBHOOK_SECRET is a placeholder - webhooks will be rejected. Payments still confirm through /api/payments/verify and /api/payments/status.");
    }
}

// Middleware
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            baseUri: ["'self'"],
            objectSrc: ["'none'"],
            scriptSrc: ["'self'", 'https://checkout.razorpay.com', 'https://cdn.jsdelivr.net'],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://cdn.jsdelivr.net'],
            fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com', 'https://cdn.jsdelivr.net'],
            imgSrc: ["'self'", 'data:', 'https:'],
            connectSrc: ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com'],
            frameSrc: ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com'],
            upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null
        }
    },
    crossOriginEmbedderPolicy: false
}));
const configuredOrigins = [
    ...(process.env.CORS_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
    "https://ecommerce-inzemt.inzemtsupport.workers.dev"
];
app.use(cors({
    origin(origin, callback) {
        if (!origin || configuredOrigins.includes(origin)) return callback(null, true);
        const error = new Error("This website is not allowed to access the API.");
        error.status = 403;
        return callback(error);
    }
}));
app.post("/api/payments/webhook", express.raw({ type: "application/json", limit: "1mb" }), webhook);
app.post("/api/webhooks/razorpay", express.raw({ type: "application/json", limit: "1mb" }), webhook);
// Shiprocket's webhook token is sent in x-api-key. Keep this callback URL
// free of carrier brand words per the official webhook setup guidance.
app.post("/api/webhooks/carrier-events", carrierWebhookRateLimit, express.json({ limit: "64kb" }), shiprocketWebhook);
// Compatibility endpoint for callers that use the documented integration path.
// Shiprocket's dashboard must point to /api/webhooks/carrier-events because it
// rejects callback URLs containing its brand name.
app.post("/api/webhooks/shiprocket", carrierWebhookRateLimit, express.json({ limit: "64kb" }), shiprocketWebhook);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

// API routes
app.use('/api/auth', authRateLimit);
app.use('/api/payments', paymentRateLimit);
app.use("/api/auth", require("./routes/authRoutes.js"));
app.use("/api/customer-data", require("./routes/customerDataRoutes.js"));
app.use("/api/upload", require("./routes/uploadRoutes.js"));
app.use("/api/reviews/admin", require("./routes/adminReviewRoutes.js"));
app.use("/api/products/:productId/reviews", require("./routes/reviewRoutes.js"));
app.use("/api/products", require("./routes/productRoutes.js"));
app.use("/api/payments", require("./routes/paymentRoutes.js"));
app.use("/api/orders", require("./routes/orderRoutes.js"));
app.use("/api/invoices", require("./routes/invoiceRoutes.js"));

app.get("/api/health", (req, res) => res.json({
    status: "ok",
    database: mongoose.connection.readyState === 1 ? "connected" : "disconnected"
}));

// Unknown /api paths must answer with JSON (not the website's index.html)
app.use("/api", (req, res) => {
    res.status(404).json({ message: `API route not found: ${req.method} ${req.originalUrl}` });
});

// Serve the built React frontend (created by `npm run build`)
const frontendDist = path.join(__dirname, "..", "frontend-inzemt", "dist");
const frontendIndex = path.join(frontendDist, "index.html");

if (fs.existsSync(frontendIndex)) {
    app.use(express.static(frontendDist));

    // Single-page-app fallback so /shop, /profile, /checkout ... work on refresh
    app.use((req, res, next) => {
        if (req.method !== "GET" && req.method !== "HEAD") return next();
        return res.sendFile(frontendIndex);
    });
} else {
    app.get("/", (req, res) => {
        res.send("INZEMT Backend is running, but the frontend is not built yet. Run: npm run build");
    });
}

// Final error handler (multer/body-parser/etc.) - always JSON
app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status || err.statusCode || (err.code === 'LIMIT_FILE_SIZE' ? 413 : err.code?.startsWith('LIMIT_') ? 400 : 500);
    if (status >= 500) console.error("Unhandled error:", err.message);
    res.status(status).json({ message: status >= 500 ? "Server error" : err.message });
});

// Server and Database Connection
const PORT = process.env.PORT || 5001;

const startServer = async () => {
    try {
        if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required. Copy .env.example to .env and configure the database.');
        if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || /replace|placeholder|changeme/i.test(process.env.JWT_SECRET)) {
            throw new Error('JWT_SECRET must be a private random value with at least 32 characters.');
        }
        await connectDB();
        checkRazorpayConfig();
        startShipmentWorkers();

        app.listen(PORT, () => {
            console.log(`INZEMT is running on http://localhost:${PORT}`);
        });

        // Non-blocking: tells you right away if the email login is wrong
        verifyMailer();
    } catch (error) {
        console.error("Server startup failed:", error.message);
        process.exit(1);
    }
};

if (require.main === module) startServer();

module.exports = { app, startServer };
