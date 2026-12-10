const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { createOrder, verifyPayment, getPaymentStatus } = require('../controller/paymentController');

const router = express.Router();

router.post('/create-order', protect, createOrder);
router.post('/order', protect, createOrder);
router.post('/verify', protect, verifyPayment);
router.get('/status/:orderId', protect, getPaymentStatus);

module.exports = router;
