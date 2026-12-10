const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware.js');
const {
    getCart,
    saveCart,
    getWishlist,
    saveWishlist
} = require('../controller/customerDataController');

router.get('/cart', protect, getCart);
router.put('/cart', protect, saveCart);
router.get('/wishlist', protect, getWishlist);
router.put('/wishlist', protect, saveWishlist);

module.exports = router;
