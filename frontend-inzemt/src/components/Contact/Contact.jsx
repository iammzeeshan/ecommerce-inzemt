import { useRef, useState } from "react";
import emailjs from "@emailjs/browser";
import "./Contact.css";

const EMAILJS_SERVICE_ID = import.meta.env.VITE_EMAILJS_SERVICE_ID;
const EMAILJS_TEMPLATE_ID = import.meta.env.VITE_EMAILJS_TEMPLATE_ID;
const EMAILJS_PUBLIC_KEY = import.meta.env.VITE_EMAILJS_PUBLIC_KEY;

function Contact() {
    const formRef = useRef(null);
    const [isSending, setIsSending] = useState(false);
    const [feedback, setFeedback] = useState(null);

    async function sendMessage(event) {
        event.preventDefault();
        setFeedback(null);

        if (!EMAILJS_SERVICE_ID || !EMAILJS_TEMPLATE_ID || !EMAILJS_PUBLIC_KEY) {
            setFeedback({
                type: "error",
                message: "Email is not connected yet. Please email support@inzemt.info for now.",
            });
            return;
        }

        setIsSending(true);
        try {
            await emailjs.sendForm(
                EMAILJS_SERVICE_ID,
                EMAILJS_TEMPLATE_ID,
                formRef.current,
                { publicKey: EMAILJS_PUBLIC_KEY },
            );
            formRef.current.reset();
            setFeedback({
                type: "success",
                message: "Thanks for reaching out. Your message has been sent.",
            });
        } catch {
            setFeedback({
                type: "error",
                message: "We couldn't send your message right now. Please try again or email support@inzemt.info.",
            });
        } finally {
            setIsSending(false);
        }
    }

    return (
        <main className="min-h-[70vh] bg-[#f7f7f5] px-4 py-12 text-[#282828] sm:px-6 sm:py-16">
            <div className="mx-auto max-w-6xl">
                <div className="mb-9 text-center sm:mb-12">
                    <p className="text-[10px] font-bold tracking-[.2em] text-[#d88420]">INZEMT · WE’RE HERE FOR YOU</p>
                    <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">Let’s talk.</h1>
                    <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-gray-600">
                        Questions about an order, our ingredients, or choosing a soap? Send us a note.
                    </p>
                </div>

                <div className="grid overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm lg:grid-cols-[.85fr_1.15fr]">
                    <aside className="bg-[#252a26] p-7 text-white sm:p-10">
                        <p className="text-[10px] font-bold tracking-[.18em] text-[#ffc277]">CONTACT INZEMT</p>
                        <h2 className="mt-4 max-w-sm text-3xl font-medium leading-tight sm:text-4xl">
                            A little care starts with a conversation.
                        </h2>
                        <p className="mt-4 max-w-sm text-sm leading-6 text-white/70">
                            Our team is happy to help with product questions, order updates, or anything else you need.
                        </p>

                        <div className="mt-10 space-y-6">
                            <a href="mailto:support@inzemt.info" className="flex items-start gap-3 text-sm hover:text-[#ffc277]">
                                <i className="ri-mail-line mt-0.5 text-lg text-[#ffc277]" aria-hidden="true" />
                                <span><small className="mb-1 block text-[10px] uppercase tracking-wider text-white/50">Email us</small>support@inzemt.info</span>
                            </a>
                            <a href="tel:+918229866583" className="flex items-start gap-3 text-sm hover:text-[#ffc277]">
                                <i className="ri-phone-line mt-0.5 text-lg text-[#ffc277]" aria-hidden="true" />
                                <span><small className="mb-1 block text-[10px] uppercase tracking-wider text-white/50">Call us</small>+91 82298 66583</span>
                            </a>
                        </div>

                        <div className="mt-10 border-t border-white/15 pt-5">
                            <p className="text-xs leading-5 text-white/60">We usually reply within 1–2 business days.</p>
                            <div className="mt-4 flex gap-4 text-lg">
                                <a href="https://www.instagram.com/inzemtofficial" target="_blank" rel="noreferrer" aria-label="INZEMT on Instagram" className="hover:text-[#ffc277]"><i className="ri-instagram-line" /></a>
                                <a href="https://www.youtube.com/inzemtofficial" target="_blank" rel="noreferrer" aria-label="INZEMT on YouTube" className="hover:text-[#ffc277]"><i className="ri-youtube-line" /></a>
                            </div>
                        </div>
                    </aside>

                    <section className="p-6 sm:p-10">
                        <div className="mb-6">
                            <p className="text-[10px] font-bold tracking-[.16em] text-gray-500">SEND A MESSAGE</p>
                            <h2 className="mt-1 text-2xl font-semibold">How can we help?</h2>
                        </div>

                        <form ref={formRef} onSubmit={sendMessage} className="space-y-4">
                            <div className="grid gap-4 sm:grid-cols-2">
                                <label className="contact-field">
                                    Your name
                                    <input type="text" name="from_name" autoComplete="name" required maxLength="100" placeholder="Name" />
                                </label>
                                <label className="contact-field">
                                    Your email
                                    <input type="email" name="reply_to" autoComplete="email" required maxLength="160" placeholder="you@example.com" />
                                </label>
                            </div>
                            <label className="contact-field">
                                Subject
                                <input type="text" name="subject" required maxLength="120" placeholder="What can we help with?" />
                            </label>
                            <label className="contact-field">
                                Message
                                <textarea name="message" required minLength="10" maxLength="3000" rows="6" placeholder="Write your message here..." />
                            </label>

                            {feedback && (
                                <div
                                    className={feedback.type === "success" ? "contact-feedback contact-feedback--success" : "contact-feedback contact-feedback--error"}
                                    role={feedback.type === "success" ? "status" : "alert"}
                                >
                                    <i className={feedback.type === "success" ? "ri-checkbox-circle-line" : "ri-error-warning-line"} aria-hidden="true" />
                                    <span>{feedback.message}</span>
                                </div>
                            )}

                            <button
                                type="submit"
                                disabled={isSending}
                                className="inline-flex min-h-12 w-full items-center justify-center gap-2 bg-[#FB9F36] px-6 text-sm font-semibold text-white transition hover:bg-[#e88922] disabled:cursor-wait disabled:opacity-60 sm:w-auto"
                            >
                                {isSending ? "Sending..." : "Send message"}
                                {!isSending && <i className="ri-arrow-right-line" aria-hidden="true" />}
                            </button>
                            <p className="text-[10px] leading-5 text-gray-500">Your email is used so our team can reply to your message.</p>
                        </form>
                    </section>
                </div>
            </div>
        </main>
    );
}

export default Contact;
