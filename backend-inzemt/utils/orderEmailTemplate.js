function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[character]));
}

function getOrderEmailTemplate({
    customerName,
    statusMessage,
    orderNumber,
    orderStatus,
    items,
    totalAmount,
    invoiceNumber,
    paymentId,
    refundLabel,
    shippingAddress,
    shipmentDetails
}) {
    const itemRows = items.map((item) => `
        <tr>
            <td style="padding:12px 10px;border-bottom:1px solid #EAE8E2;color:#333333;font-size:13px;">
                ${escapeHTML(item.name)}
            </td>
            <td align="center" style="padding:12px 10px;border-bottom:1px solid #EAE8E2;color:#666666;font-size:13px;">
                ${escapeHTML(item.quantity)}
            </td>
            <td align="right" style="padding:12px 10px;border-bottom:1px solid #EAE8E2;color:#333333;font-size:13px;white-space:nowrap;">
                ${escapeHTML(item.unitPrice)}
            </td>
            <td align="right" style="padding:12px 10px;border-bottom:1px solid #EAE8E2;color:#333333;font-size:13px;white-space:nowrap;">
                ${escapeHTML(item.lineTotal)}
            </td>
        </tr>`).join('');
    const address = shippingAddress.map((line) => escapeHTML(line)).join('<br>');
    const shipmentRows = shipmentDetails ? [
        shipmentDetails.courierName ? `<p style="margin:0;color:#333333;font-size:13px;line-height:1.7;">Courier: <strong>${escapeHTML(shipmentDetails.courierName)}</strong></p>` : '',
        shipmentDetails.awb ? `<p style="margin:6px 0 0;color:#333333;font-size:13px;line-height:1.7;">AWB / tracking ID: <strong>${escapeHTML(shipmentDetails.awb)}</strong></p>` : '',
        shipmentDetails.expectedDeliveryAt ? `<p style="margin:6px 0 0;color:#333333;font-size:13px;line-height:1.7;">Estimated delivery (courier estimate): <strong>${escapeHTML(shipmentDetails.expectedDeliveryAt.toLocaleDateString('en-IN'))}</strong></p>` : '',
        shipmentDetails.deliveredAt ? `<p style="margin:6px 0 0;color:#333333;font-size:13px;line-height:1.7;">Delivered at: <strong>${escapeHTML(shipmentDetails.deliveredAt.toLocaleString('en-IN'))}</strong></p>` : '',
        shipmentDetails.trackingPageUrl ? `<p style="margin:12px 0 0;"><a href="${escapeHTML(shipmentDetails.trackingPageUrl)}" style="color:#89571e;font-size:13px;font-weight:700;">Track your order on INZEMT</a></p>` : '',
        shipmentDetails.contactPageUrl ? `<p style="margin:8px 0 0;"><a href="${escapeHTML(shipmentDetails.contactPageUrl)}" style="color:#89571e;font-size:13px;">Contact support</a></p>` : `<p style="margin:8px 0 0;"><a href="mailto:${escapeHTML(shipmentDetails.supportEmail)}" style="color:#89571e;font-size:13px;">Contact support</a></p>`
    ].filter(Boolean).join('') : '';

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>INZEMT - Order update</title>
</head>
<body style="margin:0;padding:30px 12px;background-color:#F7F6F2;font-family:Arial,Helvetica,sans-serif;color:#171717;">
    <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background-color:#F7F6F2;">
        <tr><td align="center">
            <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:540px;background-color:#FFFFFF;border:1px solid #EEEEEA;border-radius:8px;overflow:hidden;">
                <tr><td align="center" style="padding:30px 20px;">
                    <p style="margin:10px 0 0;color:#999999;font-size:10px;letter-spacing:3px;">BOTANICAL SKINCARE</p>
                </td></tr>
                <tr><td style="border-top:1px solid #EEEEEA;"></td></tr>
                <tr><td style="padding:34px 30px 20px;">
                    <p style="margin:0 0 14px;color:#C68A36;font-size:11px;font-weight:600;letter-spacing:2px;">ORDER UPDATE</p>
                    <h1 style="margin:0 0 20px;color:#111111;font-size:27px;line-height:1.25;font-weight:700;">YOUR ORDER ${escapeHTML(statusMessage.heading)}.</h1>
                    <p style="margin:0 0 12px;color:#333333;font-size:15px;">Hello ${escapeHTML(customerName)},</p>
                    <p style="margin:0;color:#666666;font-size:14px;line-height:1.8;">${escapeHTML(statusMessage.message)}</p>
                </td></tr>
                <tr><td style="padding:0 30px 24px;">
                    <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background-color:#FAF9F6;border:1px solid #EAE8E2;border-radius:8px;">
                        <tr><td style="padding:18px;">
                            <p style="margin:0;color:#777777;font-size:10px;font-weight:600;letter-spacing:2px;">ORDER NUMBER</p>
                            <p style="margin:7px 0 0;color:#171717;font-size:16px;font-weight:700;">#${escapeHTML(orderNumber)}</p>
                    ${invoiceNumber ? `<p style="margin:8px 0 0;color:#666666;font-size:12px;">GST invoice: <strong>${escapeHTML(invoiceNumber)}</strong> (PDF attached)</p>` : ''}
                        </td></tr>
                        <tr><td style="padding:0 18px 18px;">
                            <span style="display:inline-block;padding:7px 11px;background-color:#FFF1DF;border-radius:20px;color:#9B5C19;font-size:11px;font-weight:700;text-transform:uppercase;">
                                ${escapeHTML(orderStatus)}
                            </span>
                        </td></tr>
                    </table>
                </td></tr>
                ${shipmentDetails ? `<tr><td style="padding:0 30px 24px;">
                    <h2 style="margin:0 0 10px;color:#171717;font-size:15px;">Shipment update</h2>
                    <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background-color:#FAF9F6;border:1px solid #EAE8E2;border-radius:8px;">
                        <tr><td style="padding:16px 18px;">${shipmentRows}</td></tr>
                    </table>
                </td></tr>` : ''}
                <tr><td style="padding:0 30px 24px;">
                    <h2 style="margin:0 0 10px;color:#171717;font-size:15px;">Order items</h2>
                    <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="border:1px solid #EAE8E2;border-radius:6px;border-collapse:collapse;">
                        <thead><tr style="background-color:#FAF9F6;">
                            <th align="left" style="padding:10px;color:#777777;font-size:10px;font-weight:600;">ITEM</th>
                            <th align="center" style="padding:10px;color:#777777;font-size:10px;font-weight:600;">QTY</th>
                            <th align="right" style="padding:10px;color:#777777;font-size:10px;font-weight:600;">PRICE</th>
                            <th align="right" style="padding:10px;color:#777777;font-size:10px;font-weight:600;">TOTAL</th>
                        </tr></thead>
                        <tbody>${itemRows}</tbody>
                    </table>
                    <p style="margin:16px 0 0;padding-top:14px;border-top:1px solid #EAE8E2;text-align:right;color:#171717;font-size:15px;font-weight:700;">
                        Total amount: ${escapeHTML(totalAmount)}
                    </p>
                </td></tr>
                <tr><td style="padding:0 30px 24px;">
                    <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background-color:#FAF9F6;border:1px solid #EAE8E2;border-radius:8px;">
                        <tr><td style="padding:16px 18px;">
                            <p style="margin:0 0 8px;color:#777777;font-size:10px;font-weight:600;letter-spacing:2px;">PAYMENT</p>
                            <p style="margin:0;color:#333333;font-size:13px;line-height:1.7;">Payment ID: <strong>${escapeHTML(paymentId)}</strong></p>
                            ${refundLabel ? `<p style="margin:8px 0 0;color:#333333;font-size:13px;line-height:1.7;">${escapeHTML(refundLabel)}</p>` : ''}
                        </td></tr>
                    </table>
                </td></tr>
                <tr><td style="padding:0 30px 30px;">
                    <h2 style="margin:0 0 9px;color:#171717;font-size:15px;">Shipping address</h2>
                    <p style="margin:0;padding:15px;background-color:#FAF9F6;border:1px solid #EAE8E2;border-radius:8px;color:#555555;font-size:13px;line-height:1.8;">${address}</p>
                </td></tr>
                <tr><td align="center" style="border-top:1px solid #EEEEEA;padding:26px 15px 28px;">
                    <p style="margin:12px 0 0;color:#888888;font-size:12px;font-style:italic;">Care Inspired by Nature.</p>
                    <p style="margin:17px 0 0;color:#AAAAAA;font-size:10px;">© 2026 INZEMT. All rights reserved.</p>
                </td></tr>
            </table>
        </td></tr>
    </table>
</body>
</html>`;
}

module.exports = getOrderEmailTemplate;
