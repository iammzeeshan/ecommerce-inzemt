const cloudinary = require('../config/cloudinary');
const User = require('../model/User');

const uploadImage = (req, res) => {
    if (!req.file) {
        return res.status(400).json({ message: 'Attach an image in the "image" form field' });
    }

    const folder = process.env.CLOUDINARY_UPLOAD_FOLDER || 'inzemt/site';

    const uploadStream = cloudinary.uploader.upload_stream(
        { folder, resource_type: 'image' },
        (error, result) => {
            if (error) {
                const code = error.http_code || error.code || 'UNKNOWN';
                console.error(`Cloudinary image upload failed (${code})`);
                return res.status(502).json({ message: 'Image upload failed' });
            }

            return res.status(201).json({
                secure_url: result.secure_url,
                public_id: result.public_id
            });
        }
    );

    uploadStream.end(req.file.buffer);
};

const readPublicIdFromUrl = (imageUrl) => {
    if (!imageUrl) return '';

    try {
        const parsedUrl = new URL(imageUrl);
        const cloudName = cloudinary.config().cloud_name;
        const expectedPrefix = `/${cloudName}/image/upload/`;
        if (parsedUrl.hostname !== 'res.cloudinary.com' || !parsedUrl.pathname.startsWith(expectedPrefix)) return '';

        const uploadedPath = parsedUrl.pathname.slice(expectedPrefix.length);
        const parts = uploadedPath.split('/');
        const versionIndex = parts.findIndex((part) => /^v\d+$/.test(part));
        const publicParts = versionIndex >= 0 ? parts.slice(versionIndex + 1) : parts;
        if (!publicParts.length) return '';
        publicParts[publicParts.length - 1] = publicParts[publicParts.length - 1].replace(/\.[^.]+$/, '');
        return publicParts.join('/');
    } catch {
        return '';
    }
};

const uploadProfileImage = async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ message: 'Attach an image in the "image" form field' });
    }
    const buffer = req.file.buffer;
    const isJpeg = buffer?.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isPng = buffer?.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    if (!isJpeg && !isPng) {
        return res.status(400).json({ message: 'Choose a valid JPG or PNG image.' });
    }

    let uploadedPublicId = '';
    let previousPublicId = '';
    let profileSaved = false;

    try {
        const user = await User.findById(req.user._id).select('+profileImagePublicId');
        if (!user) return res.status(401).json({ message: 'Please sign in again.' });

        const folder = process.env.CLOUDINARY_PROFILE_FOLDER || 'inzemt/profiles';
        const publicId = `profile_${user._id}`;
        const result = await new Promise((resolve, reject) => {
            const uploadStream = cloudinary.uploader.upload_stream({
                folder,
                public_id: publicId,
                overwrite: true,
                invalidate: true,
                resource_type: 'image'
            }, (error, uploadedImage) => {
                if (error) return reject(error);
                return resolve(uploadedImage);
            });
            uploadStream.end(buffer);
        });
        uploadedPublicId = result.public_id;

        previousPublicId = user.profileImagePublicId || readPublicIdFromUrl(user.profileImageUrl);
        user.profileImageUrl = result.secure_url;
        user.profileImagePublicId = result.public_id;
        await user.save();
        profileSaved = true;

        if (previousPublicId && previousPublicId !== result.public_id) {
            try {
                await cloudinary.uploader.destroy(previousPublicId, { resource_type: 'image', invalidate: true });
            } catch (cleanupError) {
                const code = cleanupError.http_code || cleanupError.code || 'UNKNOWN';
                console.error(`Previous profile image cleanup failed (${code})`);
            }
        }

        return res.status(200).json({ profileImageUrl: user.profileImageUrl });
    } catch (error) {
        if (!profileSaved && uploadedPublicId && uploadedPublicId !== previousPublicId) {
            try {
                await cloudinary.uploader.destroy(uploadedPublicId, { resource_type: 'image', invalidate: true });
            } catch {
                // Keep the save error response stable if Cloudinary cleanup also fails.
            }
        }
        const code = error.http_code || error.code || 'UNKNOWN';
        console.error(`Profile image save failed (${code})`);
        return res.status(502).json({ message: 'Profile image could not be saved. Please try again.' });
    }
};

module.exports = { uploadImage, uploadProfileImage };
