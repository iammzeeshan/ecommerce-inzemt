const express = require('express');
const multer = require('multer');
const { protect } = require('../middleware/authMiddleware.js');
const { admin } = require('../middleware/adminMiddleware');
const { uploadImage } = require('../controller/uploadController');

const router = express.Router();
const allowedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);

const imageUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, callback) => {
        if (!allowedImageTypes.has(file.mimetype)) {
            return callback(new Error('Only JPEG, PNG, WEBP, or AVIF images are allowed'));
        }
        return callback(null, true);
    }
});

const parseImage = (req, res, next) => {
    imageUpload.single('image')(req, res, (error) => {
        if (!error) return next();

        const tooLarge = error.code === 'LIMIT_FILE_SIZE';
        return res.status(tooLarge ? 413 : 400).json({
            message: tooLarge
                ? 'Image must be 5 MB or smaller'
                : 'Only JPEG, PNG, WEBP, or AVIF images are allowed'
        });
    });
};

router.post('/image', protect, admin, parseImage, uploadImage);

module.exports = router;
