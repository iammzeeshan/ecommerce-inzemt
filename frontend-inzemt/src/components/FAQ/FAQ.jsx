
import { useState } from 'react';

function FAQ() {
    const [activeIndex, setActiveIndex] = useState(null);

    const faqs = [
        {
            question: "How will my personal information be used?",
            answer: (
                <>
                    At INZEMT, we respect your privacy and are committed to
                    protecting your personal information. Your information
                    may be used to process orders, provide customer support,
                    improve our services, and communicate important updates.
                    We do not sell your personal information to third parties.
                </>
            )
        },
        {
            question: "How does INZEMT use cookies?",
            answer: (
                <>
                    Our website may use cookies to improve your browsing
                    experience, remember your preferences, understand website
                    traffic, and make our services better. You can manage or
                    disable cookies through your browser settings.
                </>
            )
        },
        {
            question: "Are INZEMT soaps suitable for all skin types?",
            answer: (
                <>
                    Our soap variants are designed for different skincare
                    preferences. Please check the product description and
                    ingredients before use. If you have sensitive skin,
                    we recommend performing a patch test before regular use.
                </>
            )
        },
        {
            question: "What ingredients are used in INZEMT soaps?",
            answer: (
                <>
                    All four INZEMT soap variants share a common base formula
                    containing Glycerin, Aqua & Goat Milk, Coconut Oil,
                    Shea Butter, Vitamin E, Turmeric Root Powder,
                    Sweet Almond Oil and other carefully selected ingredients.

                    Each variant has its own botanical powder and fragrance,
                    such as Orange, Papaya, Rose or Sandalwood.

                    Please refer to the individual product page for the
                    complete ingredient list.
                </>
            )
        },
        {
            question: "How should I store my INZEMT soap?",
            answer: (
                <>
                    Keep your soap in a cool, dry place away from direct
                    sunlight. After use, place it on a well-drained soap
                    dish to help it dry and last longer.
                </>
            )
        },
        {
            question: "Can I use INZEMT soap every day?",
            answer: (
                <>
                    You can use the soap according to your personal skincare
                    routine and skin tolerance. If you experience irritation
                    or discomfort, discontinue use.
                </>
            )
        },
        {
            question: "How can I contact INZEMT for support?",
            answer: (
                <>
                    For product-related questions, order assistance, or
                    general enquiries, you can contact our team through
                    our Contact Us page or email us at
                    <a
                        href="mailto:support@inzemt.info"
                        className="text-[#FB9F36] hover:underline ml-1 pl-1"
                    >
                        support@inzemt.info
                    </a>.
                </>
            )
        }
    ];

    const handleToggle = (index) => {
        setActiveIndex(activeIndex === index ? null : index);
    };

    return (
        <section className="bg-white py-16 px-5 flex items-center justify-around">
            <div className="max-w-4xl mx-auto">

                {/* Heading */}
                <div className="text-center">
                    <h1 className="text-4xl md:text-5xl font-bold text-gray-900 pt-4">
                        Frequently Asked Questions
                    </h1>
                    <p className="text-gray-500 pt-4">
                        Everything you need to know about INZEMT and our products.
                    </p>
                </div>

                {/* FAQ Accordion */}
                <div className="space-y-4">

                    {faqs.map((faq, index) => {
                        const isOpen = activeIndex === index;

                        return (
                            <div
                                key={index}
                                className={`border rounded-2xl transition-colors duration-300 overflow-hidden
                                ${isOpen
                                        ? 'border-orange-200 bg-[#FFFCF9]'
                                        : 'border-gray-200 bg-white'
                                    }`}
                            >

                                {/* Question */}
                                <button
                                    type="button"
                                    onClick={() => handleToggle(index)}
                                    aria-expanded={isOpen}
                                    className="w-full flex items-center justify-between gap-4 p-5 md:p-6 text-left"
                                >
                                    <h2 className="text-base md:text-lg font-semibold text-gray-900">
                                        {index + 1}. {faq.question}
                                    </h2>

                                    {/* Plus / Minus Icon */}
                                    <span
                                        className={`shrink-0 w-8 h-8 flex items-center justify-center rounded-full text-xl transition-all duration-300
                                        ${isOpen
                                                ? 'bg-[#FB9F36] text-white rotate-180'
                                                : 'bg-gray-100 text-[#555555]'
                                            }`}
                                    >
                                        {isOpen ? '−' : '+'}
                                    </span>
                                </button>

                                {/* Animated Answer */}
                                <div
                                    className="grid transition-[grid-template-rows] duration-500 ease-in-out"
                                    style={{
                                        gridTemplateRows: isOpen ? '1fr' : '0fr'
                                    }}
                                >
                                    <div className="overflow-hidden">
                                        <div
                                            className={`px-5 md:px-6 text-[#555555] text-sm md:text-base leading-7 transition-all duration-500 ease-in-out
                                            ${isOpen
                                                    ? 'pb-6 opacity-100 translate-y-0'
                                                    : 'pb-0 opacity-0 -translate-y-2'
                                                }`}
                                        >
                                            {faq.answer}
                                        </div>
                                    </div>
                                </div>

                            </div>
                        );
                    })}

                </div>

            </div>
        </section>
    );
}

export default FAQ;
