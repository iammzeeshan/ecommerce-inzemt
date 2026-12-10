require('dotenv').config();
const mongoose = require('mongoose');
const Product = require('../model/Product');
const images = require('../../cloudinary-image-manifest.json');

const migrations = [
    { name: 'THE CITRUS RADIANCE.', oldUrl: '/shop-product/orange-image.png', newUrl: images.products.citrus },
    { name: 'THE ROSE ELEGANCE.', oldUrl: '/shop-product/rose-image.png', newUrl: images.products.rose },
    { name: 'THE PAPAYA GLOW.', oldUrl: '/shop-product/papaya-image.png', newUrl: images.products.papaya },
    { name: 'THE SANDAL SERENITY.', oldUrl: '/shop-product/sandal-soap.webp', newUrl: images.products.sandal }
];

async function main() {
    if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing in backend-inzemt/.env.');
    const apply = process.argv.includes('--apply');
    await mongoose.connect(process.env.MONGO_URI);
    for (const item of migrations) {
        const match = { name: item.name, imageUrl: item.oldUrl };
        const count = await Product.countDocuments(match);
        if (!count) {
            console.log(`${apply ? 'unchanged' : 'would skip'} ${item.name} (no exact legacy image match)`);
            continue;
        }
        if (!apply) {
            console.log(`would update ${item.name}`);
            continue;
        }
        const result = await Product.updateOne(match, { $set: { imageUrl: item.newUrl } });
        console.log(`updated ${item.name}: ${result.modifiedCount}`);
    }
}

main().catch((error) => {
    console.error('Product image migration failed:', error.message);
    process.exitCode = 1;
}).finally(() => mongoose.disconnect());
