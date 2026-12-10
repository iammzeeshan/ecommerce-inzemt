
import { Link } from "react-router-dom";

const TermsConditions = () => {
    const sections = [
        {
            title: "1. About INZEMT",
            content: (
                <>
                    INZEMT is a botanical skincare brand inspired by
                    the beauty and goodness of nature. Our collection
                    includes Orange, Papaya, Rose and Sandal herbal soaps.

                    This website provides information about our brand,
                    products, ingredients and available offerings.
                </>
            ),
        },
        {
            title: "2. Website Usage",
            content: (
                <>
                    By accessing and using the INZEMT website, you agree
                    to comply with these Terms and Conditions.

                    You must use this website only for lawful purposes.
                    Any attempt to misuse, damage, disrupt or gain
                    unauthorized access to the website is prohibited.
                </>
            ),
        },
        {
            title: "3. Product Information",
            content: (
                <>
                    We make reasonable efforts to ensure that product
                    descriptions, ingredients, images and other
                    information displayed on our website are accurate.

                    However, slight variations in product appearance,
                    colour or packaging may occur.

                    Customers are advised to carefully review the
                    ingredient information and product labels before use.
                </>
            ),
        },
        {
            title: "4. Orders and Enquiries",
            content: (
                <>
                    The INZEMT website currently operates as a product
                    catalogue and does not offer a direct online
                    checkout facility.

                    Customers interested in purchasing our products
                    may contact us through our official communication
                    channels.

                    An order will be considered confirmed only after
                    the order details have been communicated and
                    accepted by INZEMT.
                </>
            ),
        },
        {
            title: "5. Pricing and Payments",
            content: (
                <>
                    Product prices and availability may change
                    without prior notice.

                    Payments must be made only through payment
                    methods officially communicated by INZEMT.

                    Customers should verify payment details before
                    completing a transaction. INZEMT will not be
                    responsible for payments made to unauthorized
                    accounts or individuals.
                </>
            ),
        },
        {
            title: "6. Shipping and Delivery",
            content: (
                <>
                    INZEMT aims to provide product delivery across
                    India, subject to service availability and
                    order confirmation.

                    Delivery timelines may vary depending on the
                    destination, courier availability and other
                    circumstances beyond our control.

                    Customers are responsible for providing
                    accurate shipping information.

                    Any applicable shipping charges will be
                    communicated before order confirmation.
                </>
            ),
        },
        {
            title: "7. Returns, Refunds and Replacements",
            content: (
                <>
                    INZEMT does not accept returns or exchanges
                    simply because a customer changes their mind.

                    However, if a product is received damaged,
                    defective or incorrect, customers should
                    contact us with relevant details and
                    supporting photographs.

                    Such complaints will be reviewed individually.
                    Applicable consumer protection rights and
                    remedies will remain unaffected by this policy.
                </>
            ),
        },
        {
            title: "8. Product Usage and Disclaimer",
            content: (
                <>
                    INZEMT products are intended for external
                    skincare use only.

                    Customers should review the ingredients
                    before use and discontinue use if irritation
                    or discomfort occurs.

                    Individual skin responses may vary.
                    Product descriptions are provided for
                    general informational purposes and do not
                    constitute medical advice or guarantee
                    specific skincare results.
                </>
            ),
        },
        {
            title: "9. Intellectual Property",
            content: (
                <>
                    All website content, including the INZEMT
                    name, logo, product descriptions, photographs,
                    graphics and designs, is owned by INZEMT
                    or used with appropriate authorization.

                    No content may be copied, reproduced,
                    distributed or commercially used without
                    prior written permission from the
                    respective rights holder.
                </>
            ),
        },
        {
            title: "10. Privacy and Personal Information",
            content: (
                <>
                    We respect the privacy of our customers.
                    Personal information shared through our
                    website or communication channels will
                    be handled in accordance with our
                    Privacy Policy and applicable laws.

                    Please review our Privacy Policy to
                    understand how your information is
                    collected and used.
                </>
            ),
        },
        {
            title: "11. Third-Party Links",
            content: (
                <>
                    Our website may contain links to third-party
                    websites, services or platforms.

                    These external websites operate independently
                    and have their own terms and policies.
                    INZEMT is not responsible for their content,
                    availability or practices.
                </>
            ),
        },
        {
            title: "12. Limitation of Liability",
            content: (
                <>
                    To the extent permitted by applicable law,
                    INZEMT shall not be liable for indirect
                    losses arising from the use of this website
                    or temporary interruptions in its availability.

                    Nothing in these Terms excludes or limits
                    any liability or consumer rights that
                    cannot legally be excluded or limited.
                </>
            ),
        },
        {
            title: "13. Changes to These Terms",
            content: (
                <>
                    INZEMT reserves the right to update or
                    modify these Terms and Conditions when
                    necessary.

                    Any revised version will be published
                    on this page along with the updated date.

                    Customers are encouraged to review
                    this page periodically.
                </>
            ),
        },
        {
            title: "14. Governing Law and Jurisdiction",
            content: (
                <>
                    These Terms and Conditions shall be
                    governed by the applicable laws of India.

                    Subject to applicable law, courts having
                    jurisdiction in Madhubani, Bihar, India,
                    shall have jurisdiction over disputes
                    arising in connection with these terms.
                </>
            ),
        },
        {
            title: "15. Contact Information",
            content: (
                <>
                    For questions, concerns or enquiries
                    regarding these Terms and Conditions,
                    please contact the INZEMT team.

                    <div className="mt-5 space-y-3">
                        <p>
                            <strong>Brand:</strong> INZEMT
                        </p>

                        <p>
                            <strong>Email:</strong>{" "}
                            <a
                                href="mailto:support@inzemt.info"
                                className="text-[#FB9F36] font-semibold hover:underline"
                            >
                                support@inzemt.info
                            </a>
                        </p>

                        <p>
                            <strong>Address:</strong> W-30,
                            Stadium Road, Madhubani,
                            Bihar - 847212, India.
                        </p>
                    </div>
                </>
            ),
        },
    ];

    return (
        <main className="w-full min-h-screen bg-white text-gray-800">

            <div className="w-full px-5 sm:px-8 lg:px-16 xl:px-30 py-12 md:py-16">

                {/* Back Navigation */}
                <Link
                    to="/"
                    className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-[#FB9F36] transition-colors duration-300"
                >
                    <i className="ri-arrow-left-line"></i>
                    Back to Home
                </Link>

                {/* Hero Section */}
                <header className="mt-10 md:mt-14 rounded-4xl bg-[#F8F8F8] px-7 py-12 md:px-14 md:py-16">

                    <p className="mb-6 text-xs md:text-sm font-semibold uppercase tracking-[0.25em] text-[#FB9F36]">
                        INZEMT · Our Terms of Service
                    </p>

                    <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold tracking-tight text-gray-900">
                        Terms & Conditions<span className="text-[#FB9F36]">.</span>
                    </h1>

                    <p className="mt-7 max-w-3xl text-sm md:text-base leading-8 text-gray-500">
                        Welcome to INZEMT. These Terms and Conditions
                        explain the guidelines for accessing and using
                        our website, exploring our products and
                        interacting with our brand.
                    </p>

                    <div className="mt-9 flex flex-wrap items-center gap-4">

                        <span className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm text-gray-600">
                            <i className="ri-calendar-line text-[#FB9F36]"></i>
                            Updated December 3, 2026
                        </span>

                        <span className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm text-gray-600">
                            <i className="ri-file-list-3-line text-[#FB9F36]"></i>
                            Website Guidelines
                        </span>

                    </div>
                </header>

                {/* Introduction */}
                <section className="mt-16 flex flex-col items-center justify-around md:mt-20 mb-12 md:mb-16">

                    <h2 className="pt-8 text-2xl md:text-3xl font-semibold text-gray-900">
                        A Clear Understanding of Our Terms.
                    </h2>

                    <p className="pt-5 pb-5 max-w-4xl text-sm md:text-base text-gray-600 leading-8">
                        These Terms and Conditions apply to all visitors
                        and customers interacting with the INZEMT website.
                        By accessing our website, you acknowledge and
                        agree to follow the guidelines outlined below,
                        subject to applicable laws.
                    </p>

                </section>

                {/* Terms Sections */}
                <div className="flex flex-col gap-6 md:gap-7">

                    {sections.map((section, index) => (
                        <section
                            key={index}
                            className="w-full rounded-2xl border border-gray-100 bg-white p-6 md:p-9 lg:p-10 hover:border-orange-200 transition-all duration-300"
                        >

                            <h2 className="text-lg md:text-xl lg:text-2xl font-semibold text-gray-900">
                                {section.title}
                            </h2>

                            <div className="mt-5 text-sm md:text-base leading-8 md:leading-9 text-gray-600">
                                {section.content}
                            </div>

                        </section>
                    ))}

                </div>

                {/* Bottom Section */}
                <section className="mt-16 md:mt-20 flex flex-col rounded-4xl bg-[#F8F8F8] px-7 py-12 md:px-12 md:py-16 text-center items-center">

                    <p className="text-[#FB9F36] uppercase tracking-[0.25em] text-xs font-semibold mb-5">
                        INZEMT · CARE INSPIRED BY NATURE
                    </p>

                    <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold text-gray-900">
                        Thank You for Choosing INZEMT.
                    </h2>

                    <p className="max-w-2xl mx-auto text-gray-500 text-sm md:text-base mt-5 leading-8">
                        We appreciate your interest in INZEMT.
                        Our commitment is to provide a thoughtful,
                        transparent and enjoyable experience
                        inspired by the goodness of nature.
                    </p>

                    <Link
                        to="/"
                        className="inline-flex items-center gap-2 mt-8 bg-[#FB9F36] text-white px-8 py-4 rounded-full text-sm font-semibold hover:bg-orange-700 transition-colors duration-300"
                    >
                        Explore INZEMT
                        <i className="ri-arrow-right-line"></i>
                    </Link>

                </section>

            </div>
        </main>
    );
};

export default TermsConditions;

