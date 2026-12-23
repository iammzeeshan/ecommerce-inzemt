import { cloudinaryImages } from "./cloudinaryImages";

// Add future soaps here; the shop and search results both read this catalogue.
export const products = [
    {
        id: 1,
        title: "THE CITRUS RADIANCE.",
        description: "A refreshing blend of orange extracts, enriched with Shea Butter.",
        image: cloudinaryImages.products.citrus,
        category: "ORANGE · VITAMIN C",
        price: 99,
    },
    {
        id: 2,
        title: "THE ROSE ELEGANCE.",
        description: "A delicate rose blend with nourishing botanicals for a gentle, everyday cleanse.",
        image: cloudinaryImages.products.rose,
        category: "ROSE · BOTANICAL COLLECTION",
        price: 99,
    },
    {
        id: 3,
        title: "THE PAPAYA GLOW.",
        description: "A bright papaya-inspired bar made for a fresh, feel-good cleansing ritual.",
        image: cloudinaryImages.products.papaya,
        category: "PAPAYA · BOTANICAL COLLECTION",
        price: 99,
    },
    {
        id: 4,
        title: "THE SANDAL SERENITY.",
        description: "A warm sandalwood-inspired blend for a comforting, everyday bathing ritual.",
        image: cloudinaryImages.products.sandal,
        category: "SANDAL · BOTANICAL COLLECTION",
        price: 99,
    },
];
