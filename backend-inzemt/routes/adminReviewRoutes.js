const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { admin } = require('../middleware/adminMiddleware');
const { adminReviews, moderateReview } = require('../controller/reviewController');

const router = express.Router();
router.use(protect, admin);
router.get('/', adminReviews);
router.patch('/:id/visibility', moderateReview);
module.exports = router;
