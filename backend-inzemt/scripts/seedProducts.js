// Puts the four INZEMT soaps into MongoDB so the shop and checkout use real
// database products (their prices and stock are what customers are charged).
//
//   cd backend-inzemt
//   npm run seed:products
//
// Safe to run again: existing products (matched by name) are updated, not duplicated.
// Stock is only set when a product is first created; edit stock/price afterwards
// from the admin API or MongoDB Atlas.
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const mongoose = require("mongoose");
const Product = require("../model/Product");
const cloudinaryImages = require("../../cloudinary-image-manifest.json");

const SOAPS = [
    {
        name: "THE CITRUS RADIANCE.",
        description: "A refreshing blend of orange extracts, enriched with Shea Butter.",
        category: "ORANGE · VITAMIN C",
        imageUrl: cloudinaryImages.products.citrus,
    },
    {
        name: "THE ROSE ELEGANCE.",
        description: "A delicate rose blend with nourishing botanicals for a gentle, everyday cleanse.",
        category: "ROSE · BOTANICAL COLLECTION",
        imageUrl: cloudinaryImages.products.rose,
    },
    {
        name: "THE PAPAYA GLOW.",
        description: "A bright papaya-inspired bar made for a fresh, feel-good cleansing ritual.",
        category: "PAPAYA · BOTANICAL COLLECTION",
        imageUrl: cloudinaryImages.products.papaya,
    },
    {
        name: "THE SANDAL SERENITY.",
        description: "A warm sandalwood-inspired blend for a comforting, everyday bathing ritual.",
        category: "SANDAL · BOTANICAL COLLECTION",
        imageUrl: cloudinaryImages.products.sandal,
    },
];

const PRICE = 99;
const INITIAL_STOCK = 100;

async function main() {
    if (!process.env.MONGO_URI) throw new Error("MONGO_URI is missing in backend-inzemt/.env");
    await mongoose.connect(process.env.MONGO_URI);

    for (const soap of SOAPS) {
        const existing = await Product.findOne({ name: soap.name });
        if (existing) {
            existing.description = soap.description;
            existing.category = soap.category;
            if (!existing.imageUrl) existing.imageUrl = soap.imageUrl;
            await existing.save();
            console.log(`updated   ${soap.name}  (_id ${existing._id}, price ₹${existing.price}, stock ${existing.stock})`);
        } else {
            const created = await Product.create({ ...soap, price: PRICE, stock: INITIAL_STOCK });
            console.log(`created   ${soap.name}  (_id ${created._id}, price ₹${PRICE}, stock ${INITIAL_STOCK})`);
        }
    }
    console.log("Done.");
}

main()
    .catch((error) => {
        console.error("Seeding failed:", error.message);
        process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
