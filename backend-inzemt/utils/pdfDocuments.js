const PDFDocument = require('pdfkit');

const INR = (paise) => `INR ${(Number(paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const safeText = (value) => String(value || '').replace(/[\r\n]+/g, ', ').trim();

function toBuffer(draw) {
    return new Promise((resolve, reject) => {
        const doc = new PDFDocument({ size: 'A4', margin: 44, bufferPages: true });
        const chunks = [];
        doc.on('data', (chunk) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);
        try {
            draw(doc);
            doc.end();
        } catch (error) {
            reject(error);
        }
    });
}

function header(doc, title, subtitle = '') {
    doc.fillColor('#15352c').font('Helvetica-Bold').fontSize(21).text('INZEMT');
    doc.fillColor('#b36a1c').fontSize(9).text(title.toUpperCase(), { align: 'right', continued: false });
    doc.moveDown(0.4).strokeColor('#d8d1c8').lineWidth(1).moveTo(44, doc.y).lineTo(551, doc.y).stroke();
    doc.moveDown(0.7);
    if (subtitle) doc.fillColor('#817a72').font('Helvetica').fontSize(9).text(subtitle);
    doc.fillColor('#292929');
}

function pair(doc, label, value, x, y, width = 245) {
    doc.fillColor('#817a72').font('Helvetica').fontSize(8).text(label.toUpperCase(), x, y, { width });
    doc.fillColor('#292929').font('Helvetica-Bold').fontSize(9).text(safeText(value) || '—', x, y + 12, { width, lineGap: 2 });
}

function renderInvoicePdf(invoice) {
    return toBuffer((doc) => {
        header(doc, 'GST Tax Invoice', `Invoice ${invoice.invoiceNumber} · Financial year ${invoice.financialYear}`);
        const top = doc.y;
        pair(doc, 'Supplier', `${invoice.seller.tradeName || 'INZEMT'} · ${invoice.seller.name}`, 44, top, 250);
        pair(doc, 'GSTIN', invoice.seller.gstin, 44, top + 40, 250);
        pair(doc, 'Invoice date', new Date(invoice.issuedAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }), 320, top, 230);
        pair(doc, 'Order ID', String(invoice.order), 320, top + 40, 230);
        doc.y = top + 82;
        doc.font('Helvetica').fontSize(8).fillColor('#4b4742')
            .text(safeText(invoice.seller.address), 44, doc.y, { width: 500, lineGap: 2 });
        doc.moveDown(1.3);

        const buyerTop = doc.y;
        pair(doc, 'Bill to', invoice.recipient.name, 44, buyerTop, 250);
        pair(doc, 'Place of supply', `${invoice.placeOfSupply} (${invoice.placeOfSupplyCode})`, 320, buyerTop, 230);
        doc.font('Helvetica').fontSize(8).fillColor('#4b4742')
            .text(safeText(invoice.recipient.address), 44, buyerTop + 28, { width: 245, lineGap: 2 });
        if (invoice.recipient.gstin) pair(doc, 'Customer GSTIN', invoice.recipient.gstin, 320, buyerTop + 28, 230);
        if (invoice.recipient.email) doc.font('Helvetica').fontSize(8).fillColor('#4b4742').text(safeText(invoice.recipient.email), 44, buyerTop + 62, { width: 245 });
        doc.y = buyerTop + 88;

        doc.moveDown(0.3);
        doc.fillColor('#15352c').font('Helvetica-Bold').fontSize(8);
        const columns = { product: 44, hsn: 290, qty: 365, taxable: 410, tax: 493 };
        doc.text('PRODUCT', columns.product, doc.y, { width: 230 });
        doc.text('HSN', columns.hsn, doc.y, { width: 64 });
        doc.text('QTY', columns.qty, doc.y, { width: 40, align: 'right' });
        doc.text('TAXABLE', columns.taxable, doc.y, { width: 75, align: 'right' });
        doc.text('GST', columns.tax, doc.y, { width: 58, align: 'right' });
        doc.moveDown(0.55).strokeColor('#d8d1c8').moveTo(44, doc.y).lineTo(551, doc.y).stroke();
        doc.moveDown(0.45);
        for (const item of invoice.items) {
            const y = doc.y;
            doc.fillColor('#292929').font('Helvetica').fontSize(8).text(safeText(item.name), columns.product, y, { width: 230, lineGap: 2 });
            doc.text(item.hsnCode, columns.hsn, y, { width: 64 });
            doc.text(String(item.quantity), columns.qty, y, { width: 40, align: 'right' });
            doc.text(INR(item.taxableValuePaise), columns.taxable, y, { width: 75, align: 'right' });
            doc.text(`${item.gstRate}%\n${INR(item.totalTaxPaise)}`, columns.tax, y, { width: 58, align: 'right' });
            doc.moveDown(0.8);
            doc.fillColor('#817a72').fontSize(7).text(`Unit price (tax included): ${INR(item.unitPricePaise)} · Line total: ${INR(item.lineTotalPaise)}`, columns.product, doc.y, { width: 500 });
            doc.moveDown(0.6);
            doc.strokeColor('#eee8de').moveTo(44, doc.y).lineTo(551, doc.y).stroke();
            doc.moveDown(0.45);
            if (doc.y > 700) {
                doc.addPage();
                doc.y = 50;
            }
        }
        const totalStart = Math.max(doc.y + 6, 480);
        doc.font('Helvetica').fontSize(9).fillColor('#4b4742');
        doc.text(`Taxable value: ${INR(invoice.taxableValuePaise)}`, 310, totalStart, { width: 241, align: 'right' });
        if (invoice.supplyType === 'intra-state') {
            doc.text(`CGST: ${INR(invoice.cgstPaise)}`, 310, doc.y + 5, { width: 241, align: 'right' });
            doc.text(`SGST: ${INR(invoice.sgstPaise)}`, 310, doc.y + 5, { width: 241, align: 'right' });
        } else {
            doc.text(`IGST: ${INR(invoice.igstPaise)}`, 310, doc.y + 5, { width: 241, align: 'right' });
        }
        doc.moveDown(1.1);
        doc.font('Helvetica-Bold').fontSize(12).fillColor('#15352c')
            .text(`Total payable: ${INR(invoice.totalPaise)}`, 285, doc.y, { width: 266, align: 'right' });
        doc.moveDown(1.2);
        doc.font('Helvetica-Bold').fontSize(8).fillColor('#292929').text('AMOUNT IN WORDS');
        doc.font('Helvetica').fontSize(9).text(invoice.amountInWords, { width: 500 });
        doc.moveDown(0.7);
        doc.font('Helvetica-Bold').fontSize(8).text('PAYMENT');
        doc.font('Helvetica').fontSize(8).text([
            `Status: Paid · Method: ${invoice.paymentMethod || 'Razorpay'}`,
            `Razorpay payment ID: ${invoice.paymentId}`,
            invoice.paymentReference ? `${String(invoice.paymentReferenceType || 'Payment reference').toUpperCase()}: ${invoice.paymentReference}` : ''
        ].filter(Boolean).join('\n'));
        doc.moveDown(1.4);
        doc.fillColor('#817a72').fontSize(8).text('Thank you for shopping with INZEMT.', { align: 'center' });
    });
}

function renderPackingSlipPdf(order, customer = null) {
    return toBuffer((doc) => {
        header(doc, 'Packing Slip', `Order #${String(order._id)} · ${new Date(order.createdAt || Date.now()).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}`);
        const address = order.shippingAddress || {};
        doc.font('Helvetica-Bold').fontSize(10).fillColor('#15352c').text('DELIVER TO');
        doc.moveDown(0.35);
        doc.font('Helvetica-Bold').fontSize(11).fillColor('#292929').text(safeText(address.name || customer?.name || 'Customer'));
        doc.font('Helvetica').fontSize(9).fillColor('#4b4742').text([
            address.phone,
            address.address,
            address.landmark,
            [address.city, address.state, address.postalCode].filter(Boolean).join(', '),
            address.country || 'India'
        ].filter(Boolean).map(safeText).join('\n'), { width: 500, lineGap: 3 });
        doc.moveDown(1.4);
        doc.font('Helvetica-Bold').fontSize(9).fillColor('#15352c').text('ITEMS IN THIS PARCEL');
        doc.moveDown(0.5).strokeColor('#d8d1c8').moveTo(44, doc.y).lineTo(551, doc.y).stroke();
        doc.moveDown(0.5);
        for (const item of order.items || []) {
            doc.font('Helvetica-Bold').fontSize(10).fillColor('#292929').text(safeText(item.name), 48, doc.y, { width: 410 });
            doc.font('Helvetica').fontSize(10).text(`Quantity: ${Number(item.quantity)}`, 460, doc.y - 12, { width: 90, align: 'right' });
            doc.moveDown(0.9).strokeColor('#eee8de').moveTo(44, doc.y).lineTo(551, doc.y).stroke();
            doc.moveDown(0.6);
        }
        doc.moveDown(1.5);
        doc.font('Helvetica').fontSize(10).fillColor('#817a72').text('Thank you for choosing INZEMT. We hope you enjoy your order.', { align: 'center' });
        // A packing slip intentionally contains no payment or bank details.
    });
}

module.exports = { renderInvoicePdf, renderPackingSlipPdf };
