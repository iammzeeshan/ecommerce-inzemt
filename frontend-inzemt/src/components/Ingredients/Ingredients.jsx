
import { Link } from 'react-router-dom'

import { cloudinaryImages } from '../../data/cloudinaryImages'

const ingredientsData = [
    {
        name: "ROSE",
        subtitle: "THE ROSE ELEGANCE.",
        description: "Inspired by the delicate beauty of roses, thoughtfully blended with nourishing botanical ingredients.",
        image: cloudinaryImages.ingredients.rose,
        ingredients: [
            "Glycerin",
            "Aqua",
            "Goat Milk",
            "Cocos Nucifera Oil",
            "Butyrospermum Parkii Butter",
            "Rosa Damascena Flower Powder",
            "Rosa Damascena Flower Water",
            "Rosa Damascena Flower Oil",
            "Prunus Amygdalus Dulcis Oil",
            "Curcuma Aromatica Root Powder",
            "Tocopherol"
        ]
    },
    {
        name: "PAPAYA",
        subtitle: "THE PAPAYA GLOW.",
        description: "Inspired by the natural goodness of papaya, combined with botanical extracts and nourishing oils.",
        image: cloudinaryImages.ingredients.papaya,
        ingredients: [
            "Glycerin",
            "Aqua",
            "Goat Milk",
            "Cocos Nucifera Oil",
            "Butyrospermum Parkii Butter",
            "Carica Papaya Fruit Extract",
            "Carica Papaya Fruit Powder",
            "Citrus Limon Peel Oil",
            "Curcuma Aromatica Root Powder",
            "Curcuma Longa Root Powder",
            "Tocopherol"
        ]
    },
    {
        name: "ORANGE",
        subtitle: "THE CITRUS RADIANCE.",
        description: "A refreshing blend of orange-derived ingredients, enriched with nourishing oils and botanical goodness.",
        image: cloudinaryImages.ingredients.orange,
        ingredients: [
            "Glycerin",
            "Aqua",
            "Goat Milk",
            "Cocos Nucifera Oil",
            "Butyrospermum Parkii Butter",
            "Citrus Aurantium Dulcis Peel Powder",
            "Citrus Sinensis Peel Oil",
            "Citrus Aurantium Dulcis Fruit Water",
            "Prunus Amygdalus Dulcis Oil",
            "Curcuma Aromatica Root Powder",
            "Tocopherol"
        ]
    },
    {
        name: "CHANDAN",
        subtitle: "THE SANDAL SERENITY.",
        description: "Inspired by the timeless essence of sandalwood, blended with carefully selected botanical ingredients.",
        image: cloudinaryImages.ingredients.sandal,
        ingredients: [
            "Glycerin",
            "Aqua",
            "Goat Milk",
            "Cocos Nucifera Oil",
            "Butyrospermum Parkii Butter",
            "Santalum Album Powder",
            "Santalum Album Oil",
            "Curcuma Aromatica Root Powder",
            "Prunus Amygdalus Dulcis Oil",
            "Tocopherol"
        ]
    }
]

function Ingredients() {
    return (
        <main className="w-full bg-white">

            {/* HERO SECTION */}
            <section className="w-full px-6 py-16 md:py-24">

                <div className="max-w-6xl mx-auto px-4 md:px-10 lg:px-16 text-center">

                    <p className="text-[12px] md:text-[14px] font-semibold tracking-[4px] text-[#FB9F36] mb-5">
                        INZEMT · BOTANICAL SKINCARE
                    </p>

                    <h1 className="text-[34px] sm:text-[42px] md:text-[60px] font-bold leading-tight tracking-tight text-black">
                        THE POWER OF NATURE.
                    </h1>

                    <p className="max-w-2xl mx-auto mt-6 text-[14px] md:text-[16px] leading-relaxed text-[#666666]">
                        Discover the thoughtfully selected ingredients behind
                        every INZEMT soap. Nature-inspired blends created to
                        make your everyday skincare ritual special.
                    </p>

                    <div className="w-16 h-[3px] bg-[#FB9F36] mx-auto mt-8" />

                </div>
            </section>


            {/* INGREDIENTS SECTION */}
            <section className="w-full px-6 pb-20 md:pb-28">

                <div className="max-w-6xl mx-auto px-4 md:px-10 lg:px-16">

                    {/* SECTION HEADING */}
                    <div className="text-center mb-12 md:mb-20">

                        <p className="text-[11px] md:text-[13px] tracking-[3px] font-semibold text-[#FB9F36] mb-3">
                            WHAT GOES INTO OUR SOAPS
                        </p>

                        <h2 className="text-[25px] md:text-[36px] font-bold text-black">
                            INGREDIENTS THAT DEFINE US.
                        </h2>

                    </div>


                    {/* PRODUCT INGREDIENT CARDS */}
                    <div className="space-y-12 md:space-y-16">

                        {ingredientsData.map((item, index) => (

                            <div
                                key={item.name}
                                className="grid grid-cols-1 md:grid-cols-2 items-center gap-8 md:gap-12 border-b border-gray-200 pb-12 md:pb-16 last:border-b-0"
                            >

                                {/* SOAP IMAGE */}
                                <div
                                    className={`w-full flex justify-center items-center ${index % 2 !== 0
                                            ? "md:order-2"
                                            : "md:order-1"
                                        }`}
                                >
                                    <div className="w-full max-w-[280px] h-[260px] md:max-w-[340px] md:h-[340px] flex items-center justify-center">

                                        <img
                                            src={item.image}
                                            alt={`INZEMT ${item.name} Soap`}
                                            className="w-full h-full object-contain"
                                        />

                                    </div>
                                </div>


                                {/* INGREDIENT CONTENT */}
                                <div
                                    className={`w-full ${index % 2 !== 0
                                            ? "md:order-1"
                                            : "md:order-2"
                                        }`}
                                >

                                    <p className="text-[11px] md:text-[12px] tracking-[3px] font-semibold text-[#FB9F36] mb-3">
                                        {item.name} COLLECTION
                                    </p>

                                    <h3 className="text-[23px] md:text-[30px] font-bold text-black leading-tight">
                                        {item.subtitle}
                                    </h3>

                                    <p className="text-[13px] md:text-[15px] leading-relaxed text-[#666666] mt-4 mb-7">
                                        {item.description}
                                    </p>


                                    {/* INGREDIENTS HEADING */}
                                    <div className="flex items-center justify-between border-b border-gray-200 pb-3 mb-5">

                                        <h4 className="text-[13px] md:text-[15px] font-bold tracking-wide text-black">
                                            KEY INGREDIENTS
                                        </h4>

                                        <span className="text-[11px] md:text-[12px] text-[#999999]">
                                            {item.ingredients.length} INGREDIENTS
                                        </span>

                                    </div>


                                    {/* INGREDIENT LIST */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">

                                        {item.ingredients.map((ingredient) => (

                                            <div
                                                key={ingredient}
                                                className="flex items-start gap-3"
                                            >

                                                <span className="w-[6px] h-[6px] rounded-full bg-[#FB9F36] mt-[7px] shrink-0" />

                                                <p className="text-[12px] md:text-[13px] text-[#555555] leading-relaxed break-words">
                                                    {ingredient}
                                                </p>

                                            </div>

                                        ))}

                                    </div>

                                </div>

                            </div>

                        ))}

                    </div>

                </div>

            </section>


            {/* BRAND PROMISE SECTION */}
            <section className="w-full bg-[#F8F6F1] px-6 py-16 md:py-20">

                <div className="max-w-4xl mx-auto text-center">

                    <p className="text-[11px] md:text-[13px] tracking-[4px] font-semibold text-[#FB9F36] mb-4">
                        THE INZEMT PROMISE
                    </p>

                    <h2 className="text-[25px] md:text-[38px] font-bold text-black leading-tight">
                        CARE INSPIRED BY NATURE.
                    </h2>

                    <p className="max-w-2xl mx-auto text-[13px] md:text-[15px] text-[#666666] leading-relaxed mt-5">
                        Every INZEMT collection brings together carefully
                        selected ingredients and nature-inspired care,
                        making everyday cleansing a beautiful ritual.
                    </p>

                    <Link
                        to="/shop"
                        className="inline-block mt-8 bg-[#FB9F36] text-white px-8 py-3.5 rounded-sm text-[13px] md:text-[15px] font-semibold shadow-md hover:bg-orange-500 transition-all duration-300"
                    >
                        EXPLORE OUR COLLECTION
                    </Link>

                </div>

            </section>

        </main>
    )
}

export default Ingredients


