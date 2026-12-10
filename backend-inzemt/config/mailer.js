const nodemailer = require("nodemailer");
const path = require("path");
const fs = require("fs");

let transporter;
let logoBuffer; // undefined = not loaded yet, null = no logo available

const logoPath = path.join(__dirname, "../assets/email/inzemt.webp");

const readBoolean = (name, fallback) => {
    const value = process.env[name];

    if (value === undefined || value.trim() === "") {
        return fallback;
    }

    if (value.trim().toLowerCase() === "true") return true;
    if (value.trim().toLowerCase() === "false") return false;

    throw new Error(`${name} must be true or false`);
};

// Env values are trimmed so stray spaces/quotes/CRs in .env cannot break auth.
// Gmail app passwords are shown as "abcd efgh ijkl mnop"; the spaces must go.
const cleanEnv = (value) =>
    String(value || "").trim().replace(/^["']|["']$/g, "");

const getTransporter = () => {
    if (transporter) return transporter;

    const host = cleanEnv(process.env.SMTP_HOST) || "smtp.gmail.com";
    const port = Number(cleanEnv(process.env.SMTP_PORT) || 465);
    const secure = readBoolean("SMTP_SECURE", port === 465);
    const family = Number(cleanEnv(process.env.SMTP_FAMILY) || 4);

    const user = cleanEnv(process.env.SMTP_USER || process.env.EMAIL_USER);
    const pass = cleanEnv(process.env.SMTP_PASS || process.env.EMAIL_PASS).replace(/\s/g, "");

    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error("Invalid SMTP port");
    }
    if (![0, 4, 6].includes(family)) {
        throw new Error("SMTP_FAMILY must be 0, 4, or 6");
    }

    if (!user || !pass) {
        throw new Error("SMTP credentials are missing (set SMTP_USER and SMTP_PASS)");
    }

    transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        family,

        auth: { user, pass },

        pool: true,
        maxConnections: 3,
        maxMessages: 100,

        connectionTimeout: 30000,
        greetingTimeout: 10000,
        socketTimeout: 30000,

        requireTLS: !secure,

        tls: {
            minVersion: "TLSv1.2"
        },

        // Nodemailer must never read local files or URLs on its own. The logo is
        // therefore loaded once below and attached as an in-memory Buffer.
        // (Using `path:` for an attachment together with disableFileAccess
        // fails with EFILEACCESS and made every email fail.)
        disableFileAccess: true,
        disableUrlAccess: true
    });

    return transporter;
};

const getLogo = () => {
    if (logoBuffer !== undefined) return logoBuffer;

    try {
        logoBuffer = fs.readFileSync(logoPath);
    } catch (error) {
        logoBuffer = null;
        console.warn("INZEMT email logo not found; emails will be sent without it.");
    }

    return logoBuffer;
};

const describeSmtpError = (error) => {
    if (error.code === "EAUTH" || error.responseCode === 535) {
        return "SMTP login was rejected. For Gmail use a 16-character App Password " +
            "(Google Account > Security > 2-Step Verification > App passwords) " +
            "for SMTP_USER, not the normal account password.";
    }
    if (error.code === "ESOCKET" || error.code === "ETIMEDOUT" || error.code === "ECONNECTION") {
        return "Could not reach the SMTP server. Check SMTP_HOST / SMTP_PORT / SMTP_SECURE " +
            "(Gmail: smtp.gmail.com, 465, true) and that outbound SMTP is not blocked.";
    }
    return "";
};

const sendEmail = async (to, subject, text, html, extraAttachments = []) => {
    const from =
        cleanEnv(process.env.EMAIL_FROM) ||
        cleanEnv(process.env.SMTP_USER) ||
        cleanEnv(process.env.EMAIL_USER);

    try {
        const attachments = [];

        // Embed the INZEMT logo inline (referenced as cid:inzemtLogo in the template)
        const logo = html ? getLogo() : null;
        if (logo) {
            attachments.push({
                filename: "inzemt.webp",
                content: logo,
                contentType: "image/webp",
                cid: "inzemtLogo",
                contentDisposition: "inline"
            });
        }

        if (Array.isArray(extraAttachments)) {
            attachments.push(...extraAttachments.filter((attachment) =>
                attachment && Buffer.isBuffer(attachment.content) && attachment.filename && attachment.contentType
            ));
        }

        const info = await getTransporter().sendMail({
            from,
            to,
            subject,
            text,
            html,
            attachments
        });

        return { messageId: info.messageId };
    } catch (error) {
        // Log what is needed to debug, but never credentials or full stack dumps.
        console.error("INZEMT email error:", {
            code: error.code,
            responseCode: error.responseCode,
            command: error.command,
            message: error.message
        });
        const hint = describeSmtpError(error);
        if (hint) console.error("INZEMT email hint:", hint);

        throw error;
    }
};

// Optional startup check so a bad SMTP login is visible immediately in the console.
const verifyMailer = async () => {
    try {
        await getTransporter().verify();
        console.log("SMTP ready: email login verified");
        return true;
    } catch (error) {
        console.error("SMTP check failed:", error.code || "", error.message);
        const hint = describeSmtpError(error);
        if (hint) console.error("SMTP hint:", hint);
        return false;
    }
};

module.exports = sendEmail;
module.exports.verifyMailer = verifyMailer;
