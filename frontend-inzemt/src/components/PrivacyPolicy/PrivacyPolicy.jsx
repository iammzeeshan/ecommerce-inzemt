
import { Link } from "react-router-dom";

const PrivacyPolicy = () => {
    const sections = [
        {
            title: "1. Information We Collect",
            content: (
                <>
                    When you visit or shop through INZEMT, we may collect
                    certain personal information, including:
                    <ul className="list-disc pl-6 mt-5 space-y-3">
                        <li>Your name and email address.</li>
                        <li>Your mobile or contact number.</li>
                        <li>Billing and shipping address for order delivery.</li>
                        <li>Order details, purchase history and transaction status.</li>
                        <li>Information shared through contact forms or customer support.</li>
                    </ul>
                </>
            )
        },
        {
            title: "2. How We Use Your Information",
            content: (
                <>
                    INZEMT uses your personal information to provide a smooth
                    and reliable shopping experience. This information may be
                    used to:
                    <ul className="list-disc pl-6 mt-5 space-y-3">
                        <li>Process and manage your orders.</li>
                        <li>Arrange shipping and product delivery.</li>
                        <li>Send order confirmations and important updates.</li>
                        <li>Respond to customer enquiries and support requests.</li>
                        <li>Improve our website, products and customer experience.</li>
                        <li>Prevent fraudulent or unauthorized transactions.</li>
                    </ul>
                </>
            )
        },
        {
            title: "3. Payment Information",
            content: (
                <>
                    When you make a purchase through INZEMT, payments may be
                    processed through secure third-party payment gateways.
                    Your payment information is handled according to the
                    payment provider's privacy and security practices.
                    INZEMT does not intentionally store complete payment
                    credentials such as card security codes or UPI PINs.
                </>
            )
        },
        {
            title: "4. Sharing of Personal Information",
            content: (
                <>
                    We respect your privacy and do not sell your personal
                    information to third parties. However, certain information
                    may be shared with trusted service providers when necessary:
                    <ul className="list-disc pl-6 mt-5 space-y-3">
                        <li>Payment gateways for processing payments.</li>
                        <li>Delivery and logistics partners for shipping orders.</li>
                        <li>Technical service providers for maintaining our website.</li>
                        <li>Government authorities when required by applicable law.</li>
                    </ul>
                    <p className="mt-5">
                        These parties receive only the information necessary
                        to perform their respective services.
                    </p>
                </>
            )
        },
        {
            title: "5. Cookies and Tracking Technologies",
            content: (
                <>
                    Our website may use cookies and similar technologies to
                    improve your browsing experience, remember your preferences
                    and understand how visitors interact with our website.
                    Analytics or other tracking tools may be used if enabled.
                    You can manage or disable cookies through your browser
                    settings. However, disabling certain cookies may affect
                    some website functionalities.
                </>
            )
        },
        {
            title: "6. Data Security",
            content: (
                <>
                    We take reasonable measures to protect your personal
                    information against unauthorized access, misuse, loss
                    or disclosure. We aim to work with appropriate service
                    providers and security practices to protect customer data.
                    However, no method of online transmission or electronic
                    storage can guarantee absolute security.
                </>
            )
        },
        {
            title: "7. Data Retention",
            content: (
                <>
                    We retain personal information only for as long as
                    reasonably necessary to fulfil the purposes described
                    in this policy, including order processing, customer
                    support, legal compliance and resolving disputes.
                    Information may be retained for longer periods where
                    required by applicable laws.
                </>
            )
        },
        {
            title: "8. Your Privacy Rights",
            content: (
                <>
                    Depending on applicable privacy laws, you may have the
                    right to request access to your personal information,
                    correction of inaccurate details, deletion of eligible
                    information, or withdrawal of consent where processing
                    is based on consent.
                    You may contact us using the details provided below
                    to make a privacy-related request.
                </>
            )
        },
        {
            title: "9. Third-Party Websites",
            content: (
                <>
                    Our website may contain links to third-party websites,
                    services or platforms. These external websites operate
                    independently and have their own privacy policies.
                    INZEMT is not responsible for the privacy practices
                    or content of those external websites.
                </>
            )
        },
        {
            title: "10. Children's Privacy",
            content: (
                <>
                    Our website and online shopping services are not intended
                    to knowingly collect personal information directly from
                    children without appropriate parental or guardian
                    involvement. If you believe that a child has provided
                    personal information to us inappropriately, please
                    contact us so that we can review the matter.
                </>
            )
        },
        {
            title: "11. Changes to This Privacy Policy",
            content: (
                <>
                    INZEMT may update this Privacy Policy from time to time
                    to reflect changes in our website, business practices
                    or applicable legal requirements. Any updates will be
                    published on this page along with the revised
                    Last Updated date.
                </>
            )
        },
        {
            title: "12. Contact Us",
            content: (
                <>
                    If you have any questions, concerns or requests regarding
                    this Privacy Policy or the way your personal information
                    is handled, you can contact the INZEMT team through email:
                    <div className="mt-5">
                        <a
                            href="mailto:support@inzemt.info"
                            className="inline-block text-[#FB9F36] font-semibold hover:underline"
                        >
                            support@inzemt.info
                        </a>
                    </div>
                </>
            )
        }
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
                        INZEMT · Your privacy matters
                    </p>

                    <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold tracking-tight text-gray-900">
                        Privacy Policy<span className="text-[#FB9F36]">.</span>
                    </h1>

                    <p className="mt-7 max-w-3xl text-sm md:text-base leading-8 text-gray-500">
                        At INZEMT, earning and protecting your trust is as
                        important as creating effective skincare. This policy
                        explains what personal information we collect, how we
                        use it, and the choices available to you.
                    </p>

                    <div className="mt-9 flex flex-wrap items-center gap-4">

                        <span className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm text-gray-600">
                            <i className="ri-calendar-line text-[#FB9F36]"></i>
                            Updated December 2, 2026
                        </span>

                        <span className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm text-gray-600">
                            <i className="ri-shield-check-line text-[#FB9F36]"></i>
                            Customer privacy
                        </span>

                    </div>
                </header>

                {/* Introduction */}
                <section className="mt-16 flex  flex-col items-center justify-around md:mt-20 mb-12 md:mb-16">

                    <h2 className="pt-18 text-2xl md:text-3xl font-semibold text-gray-900">
                        Your Privacy, Our Responsibility.
                    </h2>

                    <p className="pt-5 pb-5 max-w-4xl text-sm md:text-base text-gray-600 leading-8">
                        This policy applies to all visitors and customers
                        interacting with the INZEMT website. By using our
                        website and services, you acknowledge that your
                        information may be handled as described in this
                        Privacy Policy, subject to applicable laws.
                    </p>

                </section>

                {/* Policy Sections */}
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
                <section className="mt-16 md:mt-20 flex  flex-col rounded-4xl bg-[#F8F8F8] px-7 py-12 md:px-12 md:py-16 text-center items-center ">

                    <p className="text-[#FB9F36] uppercase tracking-[0.25em] text-xs font-semibold mb-5">
                        INZEMT · CARE INSPIRED BY NATURE
                    </p>

                    <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold text-gray-900">
                        Thank You for Trusting INZEMT.
                    </h2>

                    <p className="max-w-2xl mx-auto text-gray-500 text-sm md:text-base mt-5 leading-8">
                        Your privacy and trust are important to us.
                        We are committed to providing a thoughtful
                        and transparent shopping experience.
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

export default PrivacyPolicy;

