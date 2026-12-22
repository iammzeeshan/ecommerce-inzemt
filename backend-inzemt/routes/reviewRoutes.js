const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { listReviews, myReview, saveReview, deleteReview } = require('../controller/reviewController');

const router = express.Router({ mergeParams: true });
router.get('/', listReviews);
router.route('/me').get(protect, myReview).put(protect, saveReview).delete(protect, deleteReview);

module.exports = router;
