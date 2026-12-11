const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { admin } = require('../middleware/adminMiddleware');
const { getOrders, getOrderById, updateOrderStatus, cancelOrder, reconcileRefund, getAnalytics } = require('../controller/orderController');
const { syncOrderTracking, advanceTestShipment, requestPickup, createManifest, createShiprocketInvoice, cancelShiprocketShipment } = require('../controller/shipmentController');

const router = express.Router();

router.get('/', protect, getOrders);
router.get('/admin/analytics', protect, admin, getAnalytics);
router.patch('/admin/:orderId/test-shipment', protect, admin, advanceTestShipment);
router.post('/admin/:orderId/tracking/sync', protect, admin, syncOrderTracking);
router.post('/admin/:orderId/shipping/pickup', protect, admin, requestPickup);
router.post('/admin/:orderId/shipping/manifest', protect, admin, createManifest);
router.post('/admin/:orderId/shipping/invoice', protect, admin, createShiprocketInvoice);
router.post('/admin/:orderId/shipping/cancel', protect, admin, cancelShiprocketShipment);
router.post('/:id/cancel', protect, admin, cancelOrder);
router.post('/:id/reconcile-refund', protect, admin, reconcileRefund);
router.patch('/:id/status', protect, admin, updateOrderStatus);
router.get('/:id', protect, getOrderById);

module.exports = router;
