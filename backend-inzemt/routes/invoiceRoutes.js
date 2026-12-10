const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { admin } = require('../middleware/adminMiddleware');
const { downloadInvoice, downloadPackingSlip, getAdminInvoices, resendInvoice, createShiprocketShipment } = require('../controller/invoiceController');
const { getCourierServiceability } = require('../controller/shipmentController');

const router = express.Router();

router.get('/admin', protect, admin, getAdminInvoices);
router.get('/admin/order/:orderId/packing-slip.pdf', protect, admin, downloadPackingSlip);
router.post('/admin/order/:orderId/resend', protect, admin, resendInvoice);
router.post('/admin/order/:orderId/shiprocket', protect, admin, createShiprocketShipment);
router.post('/admin/order/:orderId/shiprocket/serviceability', protect, admin, getCourierServiceability);
router.get('/order/:orderId/pdf', protect, downloadInvoice);

module.exports = router;
