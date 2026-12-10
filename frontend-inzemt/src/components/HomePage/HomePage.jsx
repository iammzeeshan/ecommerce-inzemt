
import { cloudinaryImages } from '../../data/cloudinaryImages'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

function HomePage() {
    const { session } = useAuth()
    const user = session?.user
    const address = user?.address || {}
    const needsPhoneNumber = !user?.phone
    const needsDeliveryAddress = !(
        address.apartment &&
        address.street &&
        address.city &&
        address.state &&
        /^\d{6}$/.test(String(address.postalCode || ""))
    )
    const needsProfileSetup = Boolean(session && (needsPhoneNumber || needsDeliveryAddress))
    const profilePrompt = needsPhoneNumber && needsDeliveryAddress
        ? "Add a mobile number and delivery address before checkout."
        : needsPhoneNumber
            ? "Add a mobile number to finish your profile."
            : "Add your delivery address before checkout."
    const profileAction = needsPhoneNumber && needsDeliveryAddress
        ? "Complete profile"
        : needsPhoneNumber
            ? "Add phone number"
            : "Add delivery address"

    return (
        <main className="bg-white">

            {needsProfileSetup && (
                <section className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-5 pt-6 sm:flex-row sm:items-center sm:justify-between md:px-10">
                    <div className="rounded-xl border border-[#f4d7b3] bg-[#fff8ef] p-5 sm:flex-1">
                        <p className="text-xs font-bold uppercase tracking-[.14em] text-[#c3751d]">Welcome to Inzemt, {user.name}</p>
                        <p className="mt-1 text-sm leading-6 text-[#565454]">{profilePrompt}</p>
                    </div>
                    <Link to="/profile" className="inline-flex min-h-12 items-center justify-center rounded-full bg-[#FB9F36] px-6 text-sm font-semibold text-white shadow-md transition hover:bg-[#e88922]">{profileAction}</Link>
                </section>
            )}

            {/* HERO SECTION */}
            <section className="min-h-[calc(100vh-80px)] w-full flex items-center justify-center px-6 py-18">

                <div className="w-full max-w-6xl mx-auto px-4 md:px-10 lg:px-16 grid grid-cols-1 md:grid-cols-2 items-center justify-items-center gap-12">
                    {/* LEFT CONTENT */}
                    <div className="w-full max-w-135 text-left md:-translate-y-12">

                        <h1 className="text-[48px] md:text-[58px] lg:text-[72px] font-bold leading-[1.08] tracking-tight text-black">
                            THE LUXURY
                            <br />
                            OF NATURE.
                        </h1>

                        <div className="pt-12 space-y-4 text-[14px] md:text-[18px] leading-normal text-[#565454]">
                            <p>
                                Inspired by nature's finest botanicals, INZEMT brings together
                                the refreshing essence of Orange, the goodness of Papaya,
                                the delicate charm of Rose and the timeless warmth of Sandal.
                            </p>
                            <br />
                            <p>
                                Thoughtfully crafted to make everyday skincare a beautiful
                                ritual of cleansing, care and indulgence.
                            </p>
                        </div>

                        <div className="flex flex-row justify-around md:justify-start items-center gap-10 sm:gap-8 md:gap-6 pt-8  sm:pt-10 md:pt-12">

                            <Link
                                to="/shop"
                                className="bg-[#FB9F36] text-white px-7 py-3.5 sm:px-7 sm:py-3 md:px-8 md:py-3 rounded-sm text-[13px] sm:text-[15px] md:text-[16px] font-semibold shadow-md hover:bg-orange-500 transition-all duration-300 text-center"
                            >
                                BUY NOW
                            </Link>

                            <Link
                                to="/about"
                                className="bg-[#555555] text-white px-7 py-3.5 sm:px-7 sm:py-3 md:px-8 md:py-3 rounded-sm text-[13px] sm:text-[15px] md:text-[16px] font-semibold shadow-md hover:bg-black transition-all duration-300 text-center"
                            >
                                EXPLORE
                            </Link>

                        </div>

                    </div>

                    {/* RIGHT SOAP IMAGE */}
                    <div className="w-full flex justify-center items-center md:translate-x-18 md:translate-y-18">
                        <img
                            src={cloudinaryImages.hero}
                            alt="INZEMT Herbal Soap"
                            className="w-full max-w-112.5 lg:max-w-162.5 object-contain"
                        />
                    </div>

                </div>

            </section>

            {/*DISCOVER SECTIONS. */}


            <section className="w-full bg-white">

                <div
                    id="discovertag"
                    className=" mx-auto px-12 md:px-50 py-8 md:py-25"
                >

                    {/* SECTION HEADING */}
                    <h1 className="text-center text-[28px] md:text-[36px] font-bold text-black mb-16 md:mb-40">
                        DISCOVER OUR COLLECTION.
                    </h1>

                    <div className="pt-20 space-y-16 md:space-y-20 mb-20">

                        {/* ORANGE SOAP */}
                        <div className="flex flex-col md:flex-row items-center gap-8 md:gap-10">

                            {/* IMAGE PLACEHOLDER */}
                            <div className="w-full max-w-65 md:max-w-60 h-60 shrink-0 mx-auto">
                                <img src={cloudinaryImages.ingredients.orange}
                                    alt="Orange Soap" />
                            </div>

                            {/* CONTENT */}
                            <div className="flex-1 w-full text-left space-y-4">

                                <h2 className="text-[18px] font-bold text-black">
                                    THE CITRUS RADIANCE.
                                </h2>

                                <p className="text-[14px] md:text-[15px] leading-normal text-[#666666]">
                                    A refreshing blend of orange extracts, enriched with Shea Butter,
                                    Goat Milk and Vitamin E. Thoughtfully crafted to cleanse,
                                    nourish and leave your skin feeling fresh, soft and beautifully cared for.
                                </p>

                                <br />
                                <p className="text-[14px]  font-semibold text-[#555555] pb-8">
                                    <span className="text-[#FB9F36]">ORANGE</span>
                                    <span className="mx-2">·</span>
                                    VITAMINE C SOAP
                                </p>

                            </div>
                        </div>


                        {/* PAPAYA SOAP */}
                        <div className="flex flex-col md:flex-row-reverse items-center gap-8 md:gap-10">

                            {/* IMAGE PLACEHOLDER */}
                            <div className="w-full  max-w-65 md:max-w-60 h-60 shrink-0 mx-auto">
                                <img
                                    src={cloudinaryImages.ingredients.papaya}
                                    alt="Papaya Soap" />
                            </div>

                            {/* CONTENT */}
                            <div className="flex-1 w-full text-left space-y-4">

                                <h2 className="text-[18px] font-bold text-black">
                                    THE PAPAYA GLOW.
                                </h2>

                                <p className="text-[14px] md:text-[15px] leading-normal text-[#666666]">
                                    Inspired by the natural goodness of Papaya, blended with Goat Milk,
                                    Shea Butter, Turmeric and Vitamin E. Thoughtfully crafted to cleanse,
                                    nourish and leave your skin feeling soft, fresh and beautifully cared for.
                                </p>
                                <br />
                                <p className="text-[14px] font-semibold text-[#555555] pb-8">
                                    <span className="text-[#FB9F36]">PAPAYA</span>
                                    <span className="mx-2">·</span>
                                    BOTANICAL COLLECTION
                                </p>

                            </div>
                        </div>


                        {/* ROSE SOAP */}
                        <div className="flex flex-col md:flex-row items-center gap-8 md:gap-10">

                            {/* IMAGE PLACEHOLDER */}
                            <div className="w-full max-w-65 md:max-w-60 h-60nk-0 mx-auto">
                                <img src={cloudinaryImages.ingredients.rose}
                                    alt="Rose Soap" />
                            </div>

                            {/* CONTENT */}
                            <div className="flex-1 w-full text-left space-y-4">
                                <h2 className="text-[18px] font-bold text-black">
                                    THE ROSE ELEGANCE.
                                </h2>

                                <p className="text-[14px] md:text-[15px] leading-normal text-[#666666]">
                                    Inspired by the delicate beauty of roses, enriched with Goat Milk,
                                    Shea Butter, Rose Oil and Sweet Almond Oil. Thoughtfully crafted
                                    to cleanse, nourish and leave your skin feeling soft, smooth and refreshed.
                                </p>
                                <br />
                                <p className="text-[14px] font-semibold text-[#555555] pb-8">
                                    <span className="text-[#FB9F36]">ROSE</span>
                                    <span className="mx-2">·</span>
                                    BOTANICAL COLLECTION
                                </p>

                            </div>
                        </div>


                        {/* SANDAL SOAP */}
                        <div className="flex flex-col md:flex-row-reverse items-center gap-8 md:gap-10">

                            <div className="w-full max-w-65 md:max-w-60 h-60 shrink-0 mx-auto">
                                <img src={cloudinaryImages.ingredients.sandal}
                                    alt="Sandal Soap" />
                            </div>

                            {/* CONTENT */}
                            <div className="flex-1 w-full text-left space-y-10">

                                <h2 className="text-[18px] font-bold text-black">
                                    THE SANDAL SERENITY.
                                </h2>

                                <p className="text-[14px] md:text-[15px] leading-normal text-[#666666]">
                                    Inspired by the timeless essence of sandalwood, blended with
                                    Multani Mitti, Goat Milk, Shea Butter and nourishing botanical oils.
                                    Thoughtfully crafted to cleanse and leave your skin feeling soft,
                                    fresh and naturally cared for.
                                </p>
                                <br />
                                <p className="text-[14px] font-semibold text-[#555555] pb-8">
                                    <span className="text-[#FB9F36]">SANDAL</span>
                                    <span className="mx-2">·</span>
                                    BOTANICAL COLLECTION
                                </p>

                            </div>
                        </div>

                    </div>


                    {/* STATISTICS SECTION */}
                    <section className="w-full mt-16 md:mt-24 pt-8">

                        <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 items-center gap-10 md:gap-16">

                            {/* GRAPH */}
                            <div className="w-full max-w-md mx-auto h-40 md:h-48 flex items-center justify-center">

                                <svg
                                    viewBox="0 0 318 180"
                                    className="w-full h-full"
                                    preserveAspectRatio="xMidYMid meet"
                                >
                                    <defs>
                                        <linearGradient id="graphFill" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="0%" stopColor="#22c55e" stopOpacity="0.35" />
                                            <stop offset="100%" stopColor="#22c55e" stopOpacity="0.02" />
                                        </linearGradient>

                                        <filter id="graphGlow">
                                            <feGaussianBlur stdDeviation="7" />
                                        </filter>
                                    </defs>

                                    {/* Glow */}
                                    <path
                                        d="M0 160 L15 159 L67 134 L106 61 L165 90 L210 62 L266 90 L314 23 L318 23 L318 180 L0 180 Z"
                                        fill="#22c55e"
                                        opacity="0.2"
                                        filter="url(#graphGlow)"
                                    />

                                    {/* Gradient Area */}
                                    <path
                                        d="M0 160 L15 159 L67 134 L106 61 L165 90 L210 62 L266 90 L314 23 L318 23 L318 180 L0 180 Z"
                                        fill="url(#graphFill)"
                                    />

                                    {/* Graph Line */}
                                    <polyline
                                        points="0,160 15,159 67,134 106,61 165,90 210,62 266,90 314,23"
                                        fill="none"
                                        stroke="#16c34a"
                                        strokeWidth="1.5"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />

                                    {/* Graph Points */}
                                    {[
                                        [15, 159],
                                        [67, 134],
                                        [106, 61],
                                        [165, 90],
                                        [210, 62],
                                        [266, 90]
                                    ].map(([x, y], i) => (
                                        <circle
                                            key={i}
                                            cx={x}
                                            cy={y}
                                            r="2.5"
                                            fill="#16c34a"
                                        />
                                    ))}

                                    {/* Last Highlight Point */}
                                    <circle cx="314" cy="23" r="5" fill="#16c34a" />

                                </svg>

                            </div>


                            {/* STATISTICS TABLE */}
                            <div className="w-full grid grid-cols-3 items-center text-center border-y border-gray-200 py-6">

                                {/* CUSTOMERS */}
                                <div className="flex flex-col items-center justify-center border-r border-gray-200 px-2">
                                    <h2 className="text-[26px] md:text-[42px] font-bold text-[#FB9F36]">
                                        10+
                                    </h2>

                                    <p className="text-[10px] md:text-[14px] font-semibold text-[#555555] tracking-wide">
                                        CUSTOMERS
                                    </p>
                                </div>

                                {/* COLLECTION */}
                                <div className="flex flex-col items-center justify-center border-r border-gray-200 px-2">
                                    <h2 className="text-[26px] md:text-[42px] font-bold text-[#FB9F36]">
                                        4+
                                    </h2>

                                    <p className="text-[10px] md:text-[14px] font-semibold text-[#555555] tracking-wide">
                                        COLLECTION
                                    </p>
                                </div>

                                {/* SOAPS SOLD */}
                                <div className="flex flex-col items-center justify-center px-2">
                                    <h2 className="text-[26px] md:text-[42px] font-bold text-[#FB9F36]">
                                        100+
                                    </h2>

                                    <p className="text-[10px] md:text-[14px] font-semibold text-[#555555] tracking-wide">
                                        SOAPS SOLD
                                    </p>
                                </div>

                            </div>

                        </div>

                    </section>



                </div>

            </section>



        </main>

    )
}

export default HomePage


