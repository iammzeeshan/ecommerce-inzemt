const express = require('express');
const { protect } = require('../middleware/authMiddleware.js');
const { admin } = require('../middleware/adminMiddleware');
const { getProducts, getAdminProducts, getProductById, createProduct, updateProduct, deleteProduct, restoreProduct } = require('../controller/productController.js');
const multer = require('multer');
const os = require('os');
const upload = multer({
    dest: os.tmpdir(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter(req, file, callback) {
        if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.mimetype)) {
            const error = new Error('Upload a JPEG, PNG, WebP, or AVIF product image.');
            error.status = 400;
            return callback(error);
        }
        return callback(null, true);
    }
});
const router = express.Router();

router.get('/admin', protect, admin, getAdminProducts);
router.patch('/:id/restore', protect, admin, restoreProduct);
router.route('/').get(getProducts).post(protect, admin, upload.single('image'), createProduct);
router.route('/:id').get(getProductById).put(protect, admin, upload.single('image'), updateProduct).delete(protect, admin, deleteProduct);

module.exports = router;
