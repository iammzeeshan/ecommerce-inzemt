const mongoose = require('mongoose');
const Product = require('../model/Product');
const Review = require('../model/Review');
const { uploadUniqueImage } = require('../utils/cloudinaryImage');
const { productHighlights } = require('../utils/productCare');
const fs = require('fs');

async function uploadToCloudinary(file, product) {
    try {
        const buffer = await fs.promises.readFile(file.path);
        const productTag = String(product.name || 'new-product')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '')
            .slice(0, 45);
        const result = await uploadUniqueImage(buffer, {
            folder: process.env.CLOUDINARY_PRODUCT_FOLDER || 'inzemt/products',
            tags: ['inzemt', 'product-image', `product-${productTag}`]
        });
        return result.secureUrl;
    } finally {
        await fs.promises.unlink(file.path).catch(() => {});
    }
}

async function cleanTempFile(file) {
    if (file?.path) await fs.promises.unlink(file.path).catch(() => {});
}

function validateProductInput(input, { partial = false } = {}) {
    const fields = ['name', 'description', 'price', 'category', 'stock', 'hsnCode', 'gstRate'];
    const values = {};
    for (const field of fields) {
        if (partial && input[field] === undefined) continue;
        const value = input[field];
        if (field === 'price' || field === 'stock' || field === 'gstRate') {
            const numericText = String(value ?? '').trim();
            const hasValidPrecision = field !== 'price' || /^\d+(?:\.\d{1,2})?$/.test(numericText);
            if (!numericText || !Number.isFinite(Number(numericText)) || !hasValidPrecision) {
                throw Object.assign(new Error(`${field === 'price' ? 'Price' : 'Stock'} must be a valid number.`), { status: 400 });
            }
            values[field] = Number(value);
        } else {
            values[field] = String(value ?? '').trim();
        }
    }

    if (values.name !== undefined && (!values.name || values.name.length > 160)) {
        throw Object.assign(new Error('Product name is required and must be 160 characters or fewer.'), { status: 400 });
    }
    if (values.description !== undefined && (!values.description || values.description.length > 2000)) {
        throw Object.assign(new Error('Description is required and must be 2,000 characters or fewer.'), { status: 400 });
    }
    if (values.category !== undefined && (!values.category || values.category.length > 120)) {
        throw Object.assign(new Error('Category is required and must be 120 characters or fewer.'), { status: 400 });
    }
    if (values.hsnCode !== undefined && !/^\d{4,8}$/.test(values.hsnCode)) {
        throw Object.assign(new Error('HSN code must contain 4 to 8 digits.'), { status: 400 });
    }
    if (values.gstRate !== undefined && (values.gstRate < 0 || values.gstRate > 100)) {
        throw Object.assign(new Error('GST rate must be from 0 to 100 percent.'), { status: 400 });
    }
    if (values.price !== undefined && (values.price < 1 || values.price > 10000000)) {
        throw Object.assign(new Error('Price must be between ₹1 and ₹10,000,000 with at most two decimal places.'), { status: 400 });
    }
    if (values.stock !== undefined && (!Number.isInteger(values.stock) || values.stock < 0 || values.stock > 1000000)) {
        throw Object.assign(new Error('Stock must be a whole number from 0 to 1,000,000.'), { status: 400 });
    }
    for (const field of ['benefits', 'galleryImages']) {
        if (input[field] === undefined) continue;
        let list;
        try { list = typeof input[field] === 'string' ? JSON.parse(input[field]) : input[field]; }
        catch { throw Object.assign(new Error(`${field} must be a valid list.`), { status: 400 }); }
        const maximum = field === 'benefits' ? 12 : 6;
        if (!Array.isArray(list) || list.length > maximum) {
            throw Object.assign(new Error(`${field} must contain at most ${maximum} entries.`), { status: 400 });
        }
        if (field === 'benefits') {
            values.benefits = list.map((entry) => {
                const ingredient = typeof entry?.ingredient === 'string' ? entry.ingredient.trim() : '';
                const effect = typeof entry?.effect === 'string' ? entry.effect.trim() : '';
                if (!ingredient || ingredient.length > 100 || !effect || effect.length > 350) {
                    throw Object.assign(new Error('Each benefit needs an ingredient or highlight (up to 100 characters) and its effect (up to 350 characters).'), { status: 400 });
                }
                return { ingredient, effect };
            });
        } else {
            const urls = list.map((url) => typeof url === 'string' ? imageUrlFromInput(url) : '');
            if (urls.some((url) => !url || url.length > 2048)) {
                throw Object.assign(new Error('Gallery images must be secure URLs from this account’s Cloudinary library.'), { status: 400 });
            }
            values.galleryImages = [...new Set(urls)];
        }
    }
    return values;
}

function imageUrlFromInput(value) {
    const imageUrl = String(value ?? '').trim();
    if (!imageUrl) return '';
    try {
        const url = new URL(imageUrl);
        const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || '').trim();
        const expectedPath = `/${cloudName}/image/upload/`;
        return cloudName && url.protocol === 'https:' && url.hostname === 'res.cloudinary.com' && url.pathname.startsWith(expectedPath)
            ? url.toString()
            : '';
    } catch {
        return '';
    }
}

function sendProductError(res, error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    if (error.name === 'ValidationError') return res.status(400).json({ message: error.message });
    if (error.code === 11000) return res.status(409).json({ message: 'A product with those details already exists.' });
    console.error('Product operation failed:', error.message);
    return res.status(500).json({ message: 'The product could not be saved. Please try again.' });
}

async function getProducts(req, res) {
    try {
        const products = await Product.find({ isActive: { $ne: false } }).sort({ createdAt: -1 });
        const summaries = await Review.aggregate([
            { $match: { product: { $in: products.map((product) => product._id) }, visibility: { $ne: 'hidden' }, withdrawnAt: null } },
            { $group: { _id: '$product', rating: { $avg: '$rating' }, numReviews: { $sum: 1 } } }
        ]);
        const byProduct = new Map(summaries.map((summary) => [String(summary._id), summary]));
        return res.status(200).json(products.map((product) => {
            const summary = byProduct.get(String(product._id));
            return { ...product.toObject(), rating: summary?.rating || 0, numReviews: summary?.numReviews || 0 };
        }));
    } catch (error) {
        console.error('Could not list products:', error.message);
        return res.status(500).json({ message: 'Products could not be loaded.' });
    }
}

async function getAdminProducts(req, res) {
    try {
        const products = await Product.find().sort({ createdAt: -1 });
        return res.status(200).json(products);
    } catch (error) {
        console.error('Could not list admin products:', error.message);
        return res.status(500).json({ message: 'Products could not be loaded.' });
    }
}

async function getProductById(req, res) {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Product not found.' });
    try {
        const product = await Product.findById(req.params.id);
        if (!product || product.isActive === false) return res.status(404).json({ message: 'Product not found.' });
        return res.status(200).json({ ...product.toObject(), benefits: productHighlights(product) });
    } catch (error) {
        console.error('Could not load product:', error.message);
        return res.status(500).json({ message: 'Product could not be loaded.' });
    }
}

async function createProduct(req, res) {
    try {
        const values = validateProductInput(req.body);
        const product = new Product(values);
        const imageUrl = req.file ? await uploadToCloudinary(req.file, product) : imageUrlFromInput(req.body.imageUrl);
        if (!imageUrl) throw Object.assign(new Error('Upload a product image to Cloudinary, or provide a Cloudinary URL from this account.'), { status: 400 });
        product.imageUrl = imageUrl;
        await product.save();
        return res.status(201).json(product);
    } catch (error) {
        await cleanTempFile(req.file);
        return sendProductError(res, error);
    }
}

async function updateProduct(req, res) {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Product not found.' });
    try {
        const values = validateProductInput(req.body, { partial: true });
        const product = await Product.findById(req.params.id);
        if (!product) return res.status(404).json({ message: 'Product not found.' });
        Object.assign(product, values);
        if (req.file) product.imageUrl = await uploadToCloudinary(req.file, product);
        else if (req.body.imageUrl !== undefined) {
            const imageUrl = imageUrlFromInput(req.body.imageUrl);
            if (!imageUrl) throw Object.assign(new Error("Image URL must come from this account's Cloudinary library."), { status: 400 });
            product.imageUrl = imageUrl;
        }
        await product.save();
        return res.status(200).json(product);
    } catch (error) {
        await cleanTempFile(req.file);
        return sendProductError(res, error);
    }
}

async function deleteProduct(req, res) {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Product not found.' });
    try {
        const product = await Product.findByIdAndUpdate(req.params.id, { $set: { isActive: false } }, { new: true });
        if (!product) return res.status(404).json({ message: 'Product not found.' });
        return res.status(200).json({ message: 'Product removed from the shop.' });
    } catch (error) {
        console.error('Could not delete product:', error.message);
        return res.status(500).json({ message: 'Product could not be deleted.' });
    }
}

async function restoreProduct(req, res) {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Product not found.' });
    try {
        const product = await Product.findByIdAndUpdate(req.params.id, { $set: { isActive: true } }, { new: true, runValidators: true });
        if (!product) return res.status(404).json({ message: 'Product not found.' });
        return res.status(200).json(product);
    } catch (error) {
        return sendProductError(res, error);
    }
}

module.exports = { getProducts, getAdminProducts, getProductById, createProduct, updateProduct, deleteProduct, restoreProduct };
