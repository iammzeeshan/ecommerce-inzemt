const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { createOrder, createTestOrder, getTestPaymentMode, verifyPayment, getPaymentStatus } = require('../controller/paymentController');

const router = express.Router();

router.post('/create-order', protect, createOrder);
router.post('/order', protect, createOrder);
router.get('/test-mode', protect, getTestPaymentMode);
router.post('/test-order', protect, createTestOrder);
router.post('/verify', protect, verifyPayment);
router.get('/status/:orderId', protect, getPaymentStatus);

module.exports = router;
