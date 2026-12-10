
const getOTPTemplate = (name, otp, options = {}) => {

    // Prevent HTML injection
    const escapeHTML = (value) => {
        return String(value).replace(/[&<>"']/g, (char) => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        }[char]));
    };

    const safeName = escapeHTML(name);
    const safeOTP = escapeHTML(otp);
    const safePurpose = escapeHTML(options.purpose || 'account email');
    const safeAction = escapeHTML(options.action || 'verify your account');
    const safeEyebrow = escapeHTML(options.eyebrow || 'EMAIL VERIFICATION');
    const safeHeading = escapeHTML(options.heading || 'WELCOME TO INZEMT.');
    const validMinutes = Number.isInteger(options.validMinutes) && options.validMinutes > 0 ? options.validMinutes : 10;

    return `
    <!DOCTYPE html>
    <html lang="en">

    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">

        <title>INZEMT - Verification Code</title>
    </head>

    <body style="
        margin: 0;
        padding: 30px 12px;
        background-color: #F7F6F2;
        font-family: Arial, Helvetica, sans-serif;
        color: #171717;
    ">

        <table width="100%" cellpadding="0" cellspacing="0"
            border="0" role="presentation"
            style="background-color: #F7F6F2;">

            <tr>
                <td align="center">

                    <table width="100%" cellpadding="0"
                        cellspacing="0" border="0"
                        role="presentation"
                        style="
                            max-width: 540px;
                            background-color: #FFFFFF;
                            border: 1px solid #EEEEEA;
                            border-radius: 8px;
                            overflow: hidden;
                        ">

                        <!-- HEADER / LOGO -->

                        <tr>
                            <td align="center" style="
                                padding: 30px 20px;
                            ">

                                <img
                                    src="cid:inzemtLogo"
                                    alt="INZEMT"
                                    width="130"
                                    style="
                                        display: block;
                                        width: 130px;
                                        max-width: 100%;
                                        height: auto;
                                        margin: 0 auto;
                                        border: 0;
                                    "
                                />

                                <p style="
                                    margin: 10px 0 0;
                                    color: #999999;
                                    font-size: 10px;
                                    letter-spacing: 3px;
                                ">
                                    BOTANICAL SKINCARE
                                </p>

                            </td>
                        </tr>

                        <!-- DIVIDER -->

                        <tr>
                            <td style="
                                border-top: 1px solid #EEEEEA;
                            "></td>
                        </tr>

                        <!-- MAIN CONTENT -->

                        <tr>
                            <td style="
                                padding: 38px 30px 20px;
                            ">

                                <p style="
                                    margin: 0 0 16px;
                                    color: #C68A36;
                                    font-size: 11px;
                                    font-weight: 600;
                                    letter-spacing: 2px;
                                ">
                                    ${safeEyebrow}
                                </p>

                                <h1 style="
                                    margin: 0 0 22px;
                                    color: #111111;
                                    font-size: 29px;
                                    line-height: 1.25;
                                    font-weight: 700;
                                ">
                                    ${safeHeading}
                                </h1>

                                <p style="
                                    margin: 0 0 12px;
                                    color: #333333;
                                    font-size: 15px;
                                ">
                                    Hello ${safeName},
                                </p>

                                <p style="
                                    margin: 0;
                                    color: #666666;
                                    font-size: 14px;
                                    line-height: 1.8;
                                ">
                                    Use the one-time password sent to your ${safePurpose}
                                    to ${safeAction}.
                                </p>

                            </td>
                        </tr>

                        <!-- OTP BOX -->

                        <tr>
                            <td style="
                                padding: 18px 30px 28px;
                            ">

                                <table width="100%" cellpadding="0"
                                    cellspacing="0" border="0"
                                    role="presentation"
                                    style="
                                        background-color: #FAF9F6;
                                        border: 1px solid #EAE8E2;
                                        border-radius: 8px;
                                    ">

                                    <tr>
                                        <td align="center" style="
                                            padding: 30px 15px;
                                        ">

                                            <p style="
                                                margin: 0 0 20px;
                                                color: #777777;
                                                font-size: 11px;
                                                font-weight: 600;
                                                letter-spacing: 2px;
                                            ">
                                                YOUR ONE-TIME PASSWORD
                                            </p>

                                            <!-- OTP -->

                                            <div style="
                                                color: #171717;
                                                font-family: Arial, sans-serif;
                                                font-size: 34px;
                                                font-weight: 700;
                                                letter-spacing: 9px;
                                                user-select: all;
                                            ">
                                                ${safeOTP}
                                            </div>

                                            <!-- EXPIRY -->

                                            <p style="
                                                margin: 22px 0 0;
                                                color: #C68A36;
                                                font-size: 11px;
                                                font-weight: 700;
                                                letter-spacing: 1px;
                                            ">
                                                VALID FOR ${validMinutes} MINUTES
                                            </p>

                                            <p style="
                                                margin: 12px 0 0;
                                                color: #888888;
                                                font-size: 12px;
                                                line-height: 1.6;
                                            ">
                                                Select and copy the code above
                                                to ${safeAction}.
                                            </p>

                                        </td>
                                    </tr>

                                </table>

                            </td>
                        </tr>

                        <!-- SECURITY NOTICE -->

                        <tr>
                            <td style="
                                padding: 0 30px 32px;
                            ">

                                <p style="
                                    margin: 0;
                                    color: #777777;
                                    font-size: 12px;
                                    line-height: 1.8;
                                ">
                                    For your security, never share this
                                    verification code with anyone.

                                    <br><br>

                                    If you didn't request this email,
                                    you can safely ignore it.
                                </p>

                            </td>
                        </tr>

                        <!-- FOOTER -->

                        <tr>
                            <td align="center" style="
                                border-top: 1px solid #EEEEEA;
                                padding: 28px 15px 30px;
                            ">

                                <img
                                    src="cid:inzemtLogo"
                                    alt="INZEMT"
                                    width="100"
                                    style="
                                        display: block;
                                        width: 100px;
                                        max-width: 100%;
                                        height: auto;
                                        margin: 0 auto;
                                        border: 0;
                                    "
                                />

                                <p style="
                                    margin: 12px 0 18px;
                                    color: #888888;
                                    font-size: 12px;
                                    font-style: italic;
                                ">
                                    Care Inspired by Nature.
                                </p>

                                <p style="
                                    margin: 0;
                                    color: #AAAAAA;
                                    font-size: 10px;
                                ">
                                    © 2026 INZEMT.
                                    All rights reserved.
                                </p>

                            </td>
                        </tr>

                    </table>

                </td>
            </tr>

        </table>

    </body>
    </html>
    `;
};

module.exports = getOTPTemplate;
