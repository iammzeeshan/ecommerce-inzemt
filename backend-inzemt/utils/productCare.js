// These descriptions follow the existing INZEMT catalogue copy. Inspired-by
// names describe the experience and do not assert a full ingredient formula.
const catalogueHighlights = {
    'the citrus radiance': [
        { ingredient: 'Orange extracts', effect: 'Give the bar its fresh citrus character for an everyday cleanse.' },
        { ingredient: 'Shea butter', effect: 'Helps leave skin feeling soft after washing.' }
    ],
    'the rose elegance': [
        { ingredient: 'Rose blend', effect: 'Adds a delicate floral character to the cleansing experience.' },
        { ingredient: 'Botanical blend', effect: 'Supports the gentle, nourishing feel described for this bar.' }
    ],
    'the papaya glow': [
        { ingredient: 'Papaya-inspired blend', effect: 'Gives the bar its bright, fresh character for everyday cleansing.' }
    ],
    'the sandal serenity': [
        { ingredient: 'Sandalwood-inspired blend', effect: 'Gives the bathing experience a warm, comforting character.' }
    ]
};

function productHighlights(product) {
    if (Array.isArray(product.benefits) && product.benefits.length) return product.benefits;
    const name = String(product.name || '').trim().toLowerCase().replace(/\.+$/, '').trim();
    return catalogueHighlights[name] || [];
}

module.exports = { productHighlights };
