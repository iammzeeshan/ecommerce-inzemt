const User = require('../model/User');

const cleanItem = (item, includeQuantity) => {
    const id = String(item?.id ?? '').trim();
    const title = String(item?.title ?? '').trim();
    const price = Number(item?.price);
    const quantity = includeQuantity ? Number(item?.quantity) : 1;

    if (!id || id.length > 100 || !title || title.length > 200 ||
        !Number.isFinite(price) || price < 0 ||
        !Number.isInteger(quantity) || quantity < 1 || quantity > 1000000) {
        return null;
    }

    return {
        id,
        title,
        description: String(item?.description ?? '').slice(0, 1000),
        image: String(item?.image ?? '').slice(0, 2048),
        category: String(item?.category ?? '').slice(0, 120),
        price,
        quantity
    };
};

const getCart = (req, res) => res.status(200).json({ items: req.user.cart || [] });
const getWishlist = (req, res) => res.status(200).json({ items: req.user.wishlist || [] });

const saveItems = (field, includeQuantity) => async (req, res) => {
    if (!Array.isArray(req.body.items) || req.body.items.length > 100) {
        return res.status(400).json({ code: 'ITEMS_INVALID', message: 'The saved items could not be read.' });
    }

    const items = req.body.items.map((item) => cleanItem(item, includeQuantity));
    if (items.some((item) => !item)) {
        return res.status(400).json({ code: 'ITEM_INVALID', message: 'One or more saved items are invalid.' });
    }

    const uniqueIds = new Set(items.map((item) => item.id));
    if (uniqueIds.size !== items.length) {
        return res.status(400).json({ code: 'ITEM_DUPLICATE', message: 'Saved products must be unique.' });
    }

    try {
        const user = await User.findByIdAndUpdate(
            req.user._id,
            { $set: { [field]: items } },
            { new: true, runValidators: true }
        ).select(field);

        if (!user) return res.status(401).json({ message: 'Please sign in again.' });
        return res.status(200).json({ items: user[field] });
    } catch (error) {
        return res.status(500).json({ code: 'ITEMS_SAVE_FAILED', message: 'Your saved items could not be updated.' });
    }
};

module.exports = {
    getCart,
    saveCart: saveItems('cart', true),
    getWishlist,
    saveWishlist: saveItems('wishlist', false)
};
