const mongoose = require('mongoose');
const Invoice = require('../model/Invoice');
const Order = require('../model/Order');
const User = require('../model/User');
const { getOrCreateInvoice } = require('../utils/invoiceUtils');
const { renderInvoicePdf, renderPackingSlipPdf } = require('../utils/pdfDocuments');
const sendEmail = require('../config/mailer');
const { createShipmentForOrder, requiredConfig } = require('../utils/shiprocketClient');
const { queuePickupSchedule } = require('../utils/shipmentWorkers');

function safeFilename(value) {
    return String(value || 'invoice').replace(/[^A-Za-z0-9_-]/g, '_');
}

async function invoiceOrder(orderId, requester, { requireDelivered = false } = {}) {
    if (!mongoose.isValidObjectId(orderId)) return { status: 404, message: 'Order not found.' };
    const query = { _id: orderId };
    if (requester.role !== 'admin') query.user = requester._id;
    const order = await Order.findOne(query).select('-razorpaySignature');
    if (!order) return { status: 404, message: 'Order not found.' };
    if (requireDelivered && order.orderStatus !== 'delivered') return { status: 409, message: 'The GST invoice will be available after the order is delivered.' };
    if (order.paymentStatus !== 'paid' || !order.razorpayPaymentId) return { status: 409, message: 'An invoice is available only after payment is verified.' };
    const existingInvoice = await Invoice.findOne({ order: order._id });
    if (order.orderStatus === 'cancelled' && !existingInvoice) {
        return { status: 409, message: 'A cancelled order without an issued invoice cannot receive a new invoice.' };
    }
    const customer = await User.findById(order.user).select('name email gstin');
    if (!customer) return { status: 404, message: 'Order customer not found.' };
    const invoice = existingInvoice || await getOrCreateInvoice(order, customer);
    if (order.invoiceNumber !== invoice.invoiceNumber) {
        order.invoiceNumber = invoice.invoiceNumber;
        order.invoiceCreatedAt = invoice.issuedAt;
        await order.save();
    }
    return { order, customer, invoice };
}

async function downloadInvoice(req, res) {
    try {
        const result = await invoiceOrder(req.params.orderId, req.user, { requireDelivered: req.user.role !== 'admin' });
        if (result.status) return res.status(result.status).json({ message: result.message });
        const pdf = await renderInvoicePdf(result.invoice);
        res.set({ 'Content-Type': 'application/pdf', 'Content-Length': String(pdf.length), 'Content-Disposition': `attachment; filename="${safeFilename(result.invoice.invoiceNumber)}.pdf"`, 'Cache-Control': 'private, no-store' });
        return res.send(pdf);
    } catch (error) {
        console.error('Could not generate invoice PDF:', error.message);
        return res.status(500).json({ message: 'Invoice could not be generated. Please retry or contact support.' });
    }
}

async function downloadPackingSlip(req, res) {
    try {
        if (!mongoose.isValidObjectId(req.params.orderId)) return res.status(404).json({ message: 'Order not found.' });
        const order = await Order.findById(req.params.orderId).select('-razorpaySignature');
        if (!order) return res.status(404).json({ message: 'Order not found.' });
        if (order.paymentStatus !== 'paid' || !order.razorpayPaymentId) return res.status(409).json({ message: 'A packing slip is available only after payment is verified.' });
        const customer = await User.findById(order.user).select('name');
        const pdf = await renderPackingSlipPdf(order, customer);
        res.set({ 'Content-Type': 'application/pdf', 'Content-Length': String(pdf.length), 'Content-Disposition': `attachment; filename="packing-slip-${safeFilename(order._id)}.pdf"`, 'Cache-Control': 'private, no-store' });
        return res.send(pdf);
    } catch (error) {
        console.error('Could not generate packing slip:', error.message);
        return res.status(500).json({ message: 'Packing slip could not be generated. Please retry.' });
    }
}

async function getAdminInvoices(req, res) {
    try {
        const query = {};
        if (req.query.q) {
            const term = String(req.query.q).trim().slice(0, 100);
            const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const matchingOrders = mongoose.isValidObjectId(term) ? [term] : [];
            query.$or = [{ invoiceNumber: new RegExp(escaped, 'i') }, ...(matchingOrders.length ? [{ order: { $in: matchingOrders } }] : [])];
        }
        if (req.query.from || req.query.to) {
            const issuedAt = {};
            if (req.query.from) issuedAt.$gte = new Date(`${req.query.from}T00:00:00+05:30`);
            if (req.query.to) issuedAt.$lte = new Date(`${req.query.to}T23:59:59.999+05:30`);
            if (Object.values(issuedAt).some((date) => Number.isNaN(date.getTime()))) return res.status(400).json({ message: 'Choose valid invoice dates.' });
            query.issuedAt = issuedAt;
        }
        const invoices = await Invoice.find(query).sort({ issuedAt: -1 }).limit(200)
            .populate('order', 'paymentStatus orderStatus amount')
            .populate('customer', 'name email');
        return res.status(200).json({ invoices });
    } catch (error) {
        console.error('Could not list invoices:', error.message);
        return res.status(500).json({ message: 'Invoices could not be loaded.' });
    }
}

async function resendInvoice(req, res) {
    try {
        const result = await invoiceOrder(req.params.orderId, req.user);
        if (result.status) return res.status(result.status).json({ message: result.message });
        if (!result.invoice.recipient.email) return res.status(409).json({ message: 'The customer email address is missing.' });
        const pdf = await renderInvoicePdf(result.invoice);
        try {
            await sendEmail(
                result.invoice.recipient.email,
                `INZEMT | GST invoice ${result.invoice.invoiceNumber}`,
                `Your GST invoice ${result.invoice.invoiceNumber} for order #${result.order._id} is attached.`,
                `<p>Your GST invoice <strong>${result.invoice.invoiceNumber}</strong> for order <strong>#${result.order._id}</strong> is attached.</p><p>Thank you for shopping with INZEMT.</p>`,
                [{ filename: `${safeFilename(result.invoice.invoiceNumber)}.pdf`, content: pdf, contentType: 'application/pdf' }]
            );
        } catch (error) {
            result.invoice.events.push({ action: 'email_failed', actor: req.user._id, detail: String(error.code || 'email delivery error').slice(0, 120) });
            await result.invoice.save();
            throw error;
        }
        result.invoice.events.push({ action: 'emailed', actor: req.user._id, detail: 'Admin resent the GST invoice.' });
        await result.invoice.save();
        return res.status(200).json({ message: `Invoice sent to ${result.invoice.recipient.email}.` });
    } catch (error) {
        console.error('Could not resend invoice:', error.message);
        return res.status(502).json({ message: 'Invoice email could not be sent. The saved invoice remains available to download.' });
    }
}

async function createShiprocketShipment(req, res) {
    if (!mongoose.isValidObjectId(req.params.orderId)) return res.status(404).json({ message: 'Order not found.' });
    try {
        requiredConfig();
        const order = await Order.findOneAndUpdate(
            { _id: req.params.orderId, paymentProvider: { $ne: 'test' }, paymentStatus: 'paid', razorpayPaymentId: { $nin: [null, ''] }, orderStatus: { $ne: 'cancelled' }, 'shipment.processing': { $ne: true }, 'shipment.status': { $nin: ['creation_unknown', 'awb_assignment_unknown'] } },
            { $set: { 'shipment.processing': true, 'shipment.processingStartedAt': new Date() } },
            { new: true }
        ).select('-razorpaySignature');
        if (!order) {
            const existing = await Order.findById(req.params.orderId).select('-razorpaySignature');
            if (!existing) return res.status(404).json({ message: 'Order not found.' });
            if (existing.paymentStatus !== 'paid') return res.status(409).json({ message: 'Only verified paid orders can be sent to Shiprocket.' });
            if (existing.orderStatus === 'cancelled') return res.status(409).json({ message: 'A cancelled order cannot be sent to Shiprocket.' });
            if (existing.shipment?.processing) return res.status(409).json({ message: 'Shiprocket is already processing this order.' });
            return res.status(409).json({ message: 'Shiprocket order creation needs manual reconciliation. Check the manual channel before retrying to avoid a duplicate shipment.' });
        }
        order.shipment = order.shipment || {};
        try {
            const updated = await createShipmentForOrder(order, req.body || {}, req.body?.courierId || '');
            updated.shipment.processing = false;
            updated.shipment.processingStartedAt = null;
            await queuePickupSchedule(updated);
            await updated.save();
            return res.status(200).json({ message: 'Shiprocket AWB and official label are ready.', order: updated });
        } catch (error) {
            order.shipment.processing = false;
            order.shipment.processingStartedAt = null;
            if (!order.shipment.shiprocketOrderId && order.shipment.status === 'creating_order') {
                order.shipment.status = 'creation_unknown';
                order.shipment.syncStatus = 'manual_required';
            } else if (order.shipment.syncStatus !== 'manual_required') {
                order.shipment.syncStatus = 'failed';
            }
            order.shipment.lastSyncError = String(error.message || 'Shiprocket synchronization failed.').slice(0, 300);
            await order.save().catch((saveError) => console.error('Could not save Shiprocket retry state:', saveError.message));
            throw error;
        }
    } catch (error) {
        const status = error.status || 502;
        if (status >= 500) console.error('Shiprocket shipment request failed:', String(error.message).slice(0, 200));
        return res.status(status).json({ message: status >= 500 ? error.message || 'Shiprocket could not create this shipment. Check the order in Shiprocket before retrying.' : error.message });
    }
}

module.exports = { downloadInvoice, downloadPackingSlip, getAdminInvoices, resendInvoice, createShiprocketShipment };
