const express = require("express");
const router = express.Router();
const multer = require("multer");
const jwt = require("jsonwebtoken");
const {
    registerUser,
    verifyOtp,
    requestLoginOtp,
    resendOtp,
    requestPasswordResetOtp,
    verifyPasswordResetOtp,
    resetPassword,
    completeRegistration,
    requestPhoneChangeOtp,
    verifyPhoneChangeOtp,
    cancelPhoneChangeOtp,
    completeProfile,
    loginUser,
    activateAdmin,
    getUsers
} = require("../controller/authController");
const { protect } = require("../middleware/authMiddleware.js");
const { admin } = require("../middleware/adminMiddleware.js");
const { uploadProfileImage } = require("../controller/uploadController");

const registrationTokenRequired = (req, res, next) => {
    const authorization = req.headers.authorization || "";
    if (!authorization.startsWith("Bearer ")) {
        return res.status(401).json({ code: "REGISTRATION_TOKEN_REQUIRED", message: "Verify your email before continuing." });
    }

    try {
        const decoded = jwt.verify(authorization.slice(7), process.env.JWT_SECRET);
        if (decoded.purpose !== "registration" || !decoded.email) {
            return res.status(403).json({ code: "REGISTRATION_TOKEN_INVALID", message: "Verify your email before continuing." });
        }
        req.authPurpose = decoded.purpose;
        req.registrationEmail = decoded.email;
        return next();
    } catch (error) {
        return res.status(401).json({ code: "REGISTRATION_TOKEN_INVALID", message: "Your verification session expired. Request a new code." });
    }
};

const allowedImageTypes = new Set(["image/jpeg", "image/png"]);
const profileImageUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 2 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, callback) => {
        if (!allowedImageTypes.has(file.mimetype) || !/\.(jpe?g|png)$/i.test(file.originalname)) {
            return callback(new Error("Only JPG and PNG profile images are allowed"));
        }
        return callback(null, true);
    }
});

const parseProfileImage = (req, res, next) => {
    profileImageUpload.single("image")(req, res, (error) => {
        if (!error) return next();
        const tooLarge = error.code === "LIMIT_FILE_SIZE";
        return res.status(tooLarge ? 413 : 400).json({
            code: tooLarge ? "PROFILE_IMAGE_TOO_LARGE" : "PROFILE_IMAGE_INVALID",
            message: tooLarge
                ? "Profile image must be 2 MB or smaller."
                : "Choose a JPG or PNG image."
        });
    });
};

router.post("/register", registerUser);
router.post("/request-login-otp", requestLoginOtp);
router.post("/verify-otp", verifyOtp);
router.post("/resend-otp", resendOtp);
router.post("/forgot-password/request-otp", requestPasswordResetOtp);
router.post("/forgot-password/verify-otp", verifyPasswordResetOtp);
router.post("/forgot-password/reset", resetPassword);
router.post("/complete-registration", registrationTokenRequired, completeRegistration);
router.post("/profile/phone/change/request", protect, requestPhoneChangeOtp);
router.post("/profile/phone/change/verify", protect, verifyPhoneChangeOtp);
router.post("/profile/phone/change/cancel", protect, cancelPhoneChangeOtp);
router.put("/profile", protect, completeProfile);
router.post("/profile/image", protect, parseProfileImage, uploadProfileImage);
router.post("/login", loginUser);
router.post("/admin/activate", protect, activateAdmin);
router.get("/users", protect, admin, getUsers);

module.exports = router;
