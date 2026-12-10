const crypto = require('crypto');
const cloudinary = require('../config/cloudinary');

function cleanCloudinaryFolder(value, fallback) {
    const folder = String(value || fallback).trim().replace(/^\/+|\/+$/g, '');
    if (!/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(folder)) {
        throw new Error('Cloudinary folder path is invalid.');
    }
    return folder;
}

function uploadStream(buffer, options) {
    return new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(options, (error, result) => {
            if (error) return reject(error);
            return resolve(result);
        });
        stream.end(buffer);
    });
}

async function findAsset(publicId) {
    try {
        return await cloudinary.api.resource(publicId, { resource_type: 'image', type: 'upload' });
    } catch (error) {
        if ((error.http_code ?? error.error?.http_code) === 404) return null;
        throw error;
    }
}

async function uploadUniqueImage(buffer, { folder, tags = [] } = {}) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        throw new Error('The image file is empty.');
    }

    const safeFolder = cleanCloudinaryFolder(folder, process.env.CLOUDINARY_PRODUCT_FOLDER || 'inzemt/products');
    const contentHash = crypto.createHash('sha256').update(buffer).digest('hex');
    const publicId = `sha256-${contentHash}`;
    const fullPublicId = `${safeFolder}/${publicId}`;
    const existing = await findAsset(fullPublicId);
    if (existing) {
        return { secureUrl: existing.secure_url, publicId: existing.public_id, bytes: existing.bytes, reused: true };
    }

    try {
        const uploaded = await uploadStream(buffer, {
            folder: safeFolder,
            public_id: publicId,
            unique_filename: false,
            overwrite: false,
            resource_type: 'image',
            tags
        });
        return { secureUrl: uploaded.secure_url, publicId: uploaded.public_id, bytes: uploaded.bytes, reused: false };
    } catch (error) {
        // Parallel uploads of the same file can race. If one won, use its asset.
        if ((error.http_code ?? error.error?.http_code) === 409) {
            const racedAsset = await findAsset(fullPublicId);
            if (racedAsset) {
                return { secureUrl: racedAsset.secure_url, publicId: racedAsset.public_id, bytes: racedAsset.bytes, reused: true };
            }
        }
        throw error;
    }
}

module.exports = { cleanCloudinaryFolder, uploadUniqueImage };
