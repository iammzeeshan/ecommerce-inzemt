import { Link } from "react-router-dom";
import { cloudinaryImages } from "../../data/cloudinaryImages";

const CONTAINER = "w-full max-w-6xl mx-auto px-5 sm:px-8 lg:px-12";
const SECTION_Y = "py-14 sm:py-16 md:py-20 lg:py-24";

const EYEBROW =
    "text-[#FB9F36] text-[11px] sm:text-[13px] font-semibold tracking-[3px] mb-4 sm:mb-5";
const BODY = "text-[14px] sm:text-[15px] md:text-[16px] leading-7 text-[#666666]";

const VALUES = [
    {
        number: "01",
        title: "INSPIRED BY NATURE",
        description:
            "Nature inspires our approach to personal care. We explore botanical ingredients and their place in everyday skincare.",
    },
    {
        number: "02",
        title: "THOUGHTFUL FORMULATION",
        description:
            "We value carefully selected ingredients, attention to formulation and a consistent focus on product quality.",
    },
    {
        number: "03",
        title: "EVERYDAY LUXURY",
        description:
            "We believe even the simplest daily skincare routine can become a beautiful experience.",
    },
    {
        number: "04",
        title: "CONTINUOUS INNOVATION",
        description:
            "We continue to explore new ideas, improve our approach and grow with changing skincare needs.",
    },
];

const HIGHLIGHTS = [
    { title: "SKINCARE", text: "Thoughtful everyday essentials" },
    { title: "INNOVATION", text: "Ideas that inspire progress" },
    { title: "QUALITY", text: "Care in every detail" },
];

function About() {
    return (
        <main className="w-full  overflow-x-hidden bg-white text-black">

            {/* HERO */}
            <section className="min-h-[calc(100vh-80px)] w-full flex items-center justify-center px-6 py-12">
                <div className="w-full max-w-6xl mx-auto px-4 md:px-10 lg:px-16 grid grid-cols-1 md:grid-cols-2 items-center justify-items-center gap-10 md:gap-12">
                    <div className="w-full max-w-135 text-left">
                        <p className={EYEBROW}>THE STORY BEHIND INZEMT</p>

                        <h1 className="text-[42px] sm:text-[50px] md:text-[58px] lg:text-[68px] font-bold leading-[1.08] tracking-tight">
                            MORE THAN
                            <br />
                            <span className="text-[#FB9F36]">SKINCARE.</span>
                            <br />
                            A WAY OF CARE.
                        </h1>

                        <p className="max-w-xl mt-6 sm:mt-8 text-[14px] sm:text-[15px] md:text-[17px] leading-7 text-[#666666]">
                            We believe that everyday skincare should be thoughtful,
                            enjoyable and inspired by nature. At INZEMT, we are
                            building a brand around the beauty of simple, meaningful
                            care.
                        </p>
                    </div>

                    {/* Hero image */}
                    <div className="w-full flex justify-center items-center md:translate-x-6">
                        <img
                            src={cloudinaryImages.hero}
                            alt="INZEMT Botanical Skincare"
                            className="block w-full h-auto max-w-[320px] sm:max-w-100 md:max-w-115 lg:max-w-140 object-contain"
                        />
                    </div>
                </div>
            </section>


            {/* OUR STORY */}
            <section className={`w-full bg-[#FAFAFA] ${SECTION_Y}`}>
                <div className={CONTAINER}>
                    <div className="max-w-3xl mx-auto text-center">

                        <p className={EYEBROW}>01 — OUR STORY</p>

                        <h2 className="text-[28px] sm:text-[34px] md:text-[42px] lg:text-[46px] font-bold leading-tight">
                            A THOUGHTFUL BEGINNING.
                        </h2>

                        <div className={`mt-6 sm:mt-8 space-y-5 ${BODY}`}>
                            <p>
                                INZEMT started with a simple idea: to create personal
                                care products that bring together inspiration from
                                nature and thoughtful product development.
                            </p>
                            <p>
                                What began as a vision to create botanical soaps is
                                growing into something bigger. We want to make everyday
                                personal care feel more meaningful through products
                                designed with attention and purpose.
                            </p>
                            <p>
                                Every step of our journey reflects our passion for
                                skincare, creativity and continuous improvement.
                            </p>
                        </div>

                    </div>
                </div>
            </section>


            {/* PHILOSOPHY */}
            <section className={`w-full ${SECTION_Y}`}>
                <div className={CONTAINER}>

                    <div className="max-w-2xl mx-auto text-center mb-10 sm:mb-14 md:mb-16">
                        <p className={EYEBROW}>02 — OUR PHILOSOPHY</p>

                        <h2 className="text-[28px] sm:text-[36px] md:text-[42px] lg:text-[46px] font-bold leading-tight">
                            WHAT DEFINES US.
                        </h2>

                        <p className={`mt-4 sm:mt-5 ${BODY}`}>
                            The principles that shape our thinking, our products and
                            our journey.
                        </p>
                    </div>

                    {/* Values list */}
                    <div className="max-w-4xl mx-auto border-b border-gray-200">
                        {VALUES.map((item) => (
                            <div
                                key={item.number}
                                className="flex flex-col items-center gap-3 py-7 sm:py-9 border-t border-gray-200 text-center"
                            >
                                <span className="text-[#FB9F36] text-[20px] sm:text-[24px] md:text-[28px] font-semibold leading-none">
                                    {item.number}
                                </span>

                                <div className="w-full min-w-0">
                                    <h3 className="text-[16px] sm:text-[18px] md:text-[21px] font-bold leading-snug">
                                        {item.title}
                                    </h3>
                                    <p className="max-w-2xl mx-auto mt-2 sm:mt-3 text-[13px] sm:text-[14px] md:text-[15px] leading-6 sm:leading-7 text-[#666666]">
                                        {item.description}
                                    </p>
                                </div>
                            </div>
                        ))}
                    </div>

                </div>
            </section>


            {/* VISION */}
            <section className={`w-full bg-[#FAFAFA] ${SECTION_Y}`}>
                <div className={CONTAINER}>

                    <div className="max-w-3xl mx-auto text-center">
                        <p className={EYEBROW}>03 — OUR VISION</p>

                        <h2 className="text-[28px] sm:text-[36px] md:text-[46px] lg:text-[50px] font-bold leading-tight">
                            BUILDING A BRAND
                            <br />
                            BEYOND BOUNDARIES.
                        </h2>

                        <div className={`mt-6 sm:mt-8 space-y-5 ${BODY}`}>
                            <p>
                                Our ambition is to grow INZEMT into a trusted personal
                                care and cosmetics brand. Beginning with botanical
                                soaps, our journey aims to expand into moisturizers,
                                sunscreens and other everyday skincare essentials.
                            </p>
                            <p>
                                We envision a future where thoughtful formulations,
                                quality and nature-inspired ideas come together to
                                create a distinctive personal care experience.
                            </p>
                        </div>
                    </div>

                    {/* Highlights */}
                    <div className="max-w-4xl mx-auto mt-10 sm:mt-14 md:mt-16 grid grid-cols-1 sm:grid-cols-3 gap-0 sm:gap-8 text-center border-b border-gray-200 sm:border-b-0">
                        {HIGHLIGHTS.map((item) => (
                            <div
                                key={item.title}
                                className="py-6 border-t border-gray-200"
                            >
                                <h3 className="text-[17px] sm:text-[19px] md:text-[20px] font-bold">
                                    {item.title}
                                </h3>
                                <p className="mt-2 text-[13px] text-[#777777]">
                                    {item.text}
                                </p>
                            </div>
                        ))}
                    </div>

                </div>
            </section>


            {/* CLOSING */}
            <section className="w-full py-16 sm:py-20 md:py-24 lg:py-28">
                <div className={CONTAINER}>
                    <div className="max-w-3xl mx-auto text-center">

                        <p className="text-[#FB9F36] text-[12px] sm:text-[13px] font-semibold tracking-[4px] mb-5 sm:mb-6">
                            INZEMT
                        </p>

                        <h2 className="text-[32px] sm:text-[44px] md:text-[56px] lg:text-[62px] font-bold leading-tight">
                            CARE INSPIRED
                            <br />
                            BY NATURE.
                        </h2>

                        <p className={`max-w-lg mx-auto mt-5 sm:mt-6 ${BODY}`}>
                            Thoughtfully inspired. Naturally envisioned. Made for
                            everyday care.
                        </p>

                        <div className="flex justify-center mt-8 sm:mt-10">
                            <Link
                                to="/shop"
                                className="inline-flex items-center justify-center bg-[#FB9F36] text-white px-8 sm:px-10 py-3.5 rounded-sm text-[13px] sm:text-[14px] font-semibold shadow-md hover:bg-orange-500 transition-colors duration-300"
                            >
                                EXPLORE OUR PRODUCTS
                            </Link>
                        </div>

                    </div>
                </div>
            </section>

        </main>
    );
}

export default About;

