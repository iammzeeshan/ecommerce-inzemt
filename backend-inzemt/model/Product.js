const mongoose = require("mongoose");

const benefitSchema = new mongoose.Schema({
    ingredient: { type: String, required: true, trim: true, maxlength: 100 },
    effect: { type: String, required: true, trim: true, maxlength: 350 }
}, { _id: false });

const productSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    price: { type: Number, required: true, min: 1, max: 10000000 },
    category: { type: String, required: true, trim: true, maxlength: 120 },
    hsnCode: { type: String, required: true, trim: true, default: '3401', match: /^\d{4,8}$/ },
    gstRate: { type: Number, required: true, default: 5, min: 0, max: 100 },
    stock: { type: Number, required: true, min: 0, max: 1000000, validate: Number.isInteger },
    imageUrl: { type: String, required: true, trim: true, maxlength: 2048 },
    galleryImages: { type: [{ type: String, trim: true, maxlength: 2048 }], default: [] },
    benefits: { type: [benefitSchema], default: [] },
    isActive: { type: Boolean, default: true, index: true },
    createdAt: { type: Date, default: Date.now },
    rating: { type: Number, default: 0 },
    numReviews: { type: Number, default: 0 }
}, {
    timestamps: true
});

const Product = mongoose.model("Product", productSchema);

module.exports = Product;
