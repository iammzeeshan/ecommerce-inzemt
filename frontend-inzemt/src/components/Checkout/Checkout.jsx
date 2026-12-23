import { useEffect, useLayoutEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useCart } from "../../context/useCart";
import { useAuth } from "../../context/AuthContext";
import { invalidateProductsCache, useProducts } from "../../data/useProducts";
import "./Checkout.css";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const money = (value) => "₹" + Number(value).toLocaleString("en-IN");
const OBJECT_ID = /^[a-f\d]{24}$/i;
const normalizeTitle = (value) => String(value || "").trim().replace(/[.\s]+$/, "").replace(/\s+/g, " ").toLowerCase();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let razorpayScriptPromise;

// Loads Razorpay's checkout.js once. Gives up after 15 s so a blocked or very
// slow network shows a clear error instead of an endless spinner.
function loadRazorpayScript() {
    if (window.Razorpay) return Promise.resolve();
    if (!razorpayScriptPromise) {
        razorpayScriptPromise = new Promise((resolve, reject) => {
            const script = document.createElement("script");
            const fail = () => {
                razorpayScriptPromise = null;
                script.remove();
                reject(new Error("Razorpay could not be loaded. Check your internet connection, or disable any ad-blocker / VPN for this site, then retry."));
            };
            const timer = setTimeout(fail, 15000);
            script.src = "https://checkout.razorpay.com/v1/checkout.js";
            script.async = true;
            script.onload = () => { clearTimeout(timer); resolve(); };
            script.onerror = () => { clearTimeout(timer); fail(); };
            document.body.appendChild(script);
        });
    }
    return razorpayScriptPromise;
}

async function api(path, token, { method = "GET", body } = {}) {
    let response;
    try {
        response = await fetch(`${API_BASE_URL}${path}`, {
            method,
            headers: {
                ...(body ? { "Content-Type": "application/json" } : {}),
                Authorization: `Bearer ${token}`,
            },
            body: body ? JSON.stringify(body) : undefined,
        });
    } catch {
        const error = new Error("Cannot reach the store server. Check that the backend is running and your internet is on.");
        error.network = true;
        throw error;
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        const error = new Error(data.message || `Request failed (${response.status}).`);
        error.status = response.status;
        throw error;
    }
    return data;
}

// Asks OUR backend (which asks Razorpay) what happened to this order.
// Stops as soon as the answer is final ("paid" or "failed").
async function confirmPaymentStatus(token, orderId, { attempts = 6, delay = 2000 } = {}) {
    let last = { paymentStatus: "unknown" };
    for (let attempt = 0; attempt < attempts; attempt += 1) {
        try {
            last = await api(`/api/payments/status/${orderId}`, token);
        } catch (error) {
            last = { paymentStatus: "unknown", message: error.message };
        }
        if (last.paymentStatus === "paid" || last.paymentStatus === "failed") return last;
        if (attempt < attempts - 1) await sleep(delay);
    }
    return last;
}

export default function Checkout() {
    const navigate = useNavigate();
    const { items, removePurchasedItems } = useCart();
    const { session } = useAuth();
    const [step, setStep] = useState("delivery");
    const [customer, setCustomer] = useState(() => {
        const user = session?.user || {};
        const address = user.address || {};
        return {
            fullName: user.name || "",
            phone: (user.phone || "").replace(/^\+91/, ""),
            email: user.email || "",
            address: [address.apartment, address.street].filter(Boolean).join(", "),
            landmark: address.landmark || "",
            city: address.city || "",
            state: address.state || "",
            pincode: address.postalCode || "",
        };
    });
    const [notice, setNotice] = useState("");
    const [loading, setLoading] = useState(false);
    const [retryAvailable, setRetryAvailable] = useState(false);
    const [serverAmount, setServerAmount] = useState(null);
    const [order, setOrder] = useState(null);
    const [processing, setProcessing] = useState("");
    const [failure, setFailure] = useState(null);
    const [pending, setPending] = useState(null);
    const [testPaymentEnabled, setTestPaymentEnabled] = useState(false);
    const checkoutView = processing ? "processing" : pending ? "pending" : failure ? "failure" : step;
    useLayoutEffect(() => {
        window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }, [checkoutView]);
    const { products: catalog } = useProducts();
    const amount = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const displayAmount = serverAmount ?? amount;
    const count = items.reduce((sum, item) => sum + item.quantity, 0);
    const savedAddress = session?.user?.address || {};
    const profileReady = Boolean(
        session?.user?.profileComplete &&
        /^[6-9]\d{9}$/.test(String(session?.user?.phone || "")) &&
        savedAddress.apartment && savedAddress.street && savedAddress.city &&
        savedAddress.state && /^\d{6}$/.test(String(savedAddress.postalCode || ""))
    );

    useEffect(() => {
        if (!session?.token) return undefined;
        let active = true;
        api("/api/payments/test-mode", session.token)
            .then((result) => { if (active) setTestPaymentEnabled(Boolean(result.enabled)); })
            .catch(() => { if (active) setTestPaymentEnabled(false); });
        return () => { active = false; };
    }, [session?.token]);

    if (!items.length && !order && !failure && !pending && step !== "complete") return <Navigate to="/shop" replace />;

    if (!session) {
        return (
            <main className="min-h-[70vh] bg-[#f6f6f4] px-4 py-10 text-[#272727] sm:py-16">
                <section className="mx-auto w-full max-w-lg border border-gray-200 bg-white p-6 text-center shadow-sm sm:p-10">
                    <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-orange-50 text-2xl text-[#e98b22]"><i className="ri-user-line" aria-hidden="true" /></span>
                    <p className="mt-5 text-[10px] font-bold tracking-[.16em] text-gray-500">INZEMT · YOUR ORDER</p>
                    <h1 className="mt-2 text-3xl font-semibold">Sign in to continue</h1>
                    <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-gray-600">Your cart is saved. Sign in or create an account to continue to checkout.</p>
                    <div className="mt-7 grid gap-3 sm:grid-cols-2">
                        <button type="button" onClick={() => navigate("/profile", { state: { returnTo: "/checkout", authMode: "login" } })} className="min-h-12 bg-[#292929] px-5 text-sm font-semibold text-white hover:bg-[#e98b22]">Sign in</button>
                        <button type="button" onClick={() => navigate("/profile", { state: { returnTo: "/checkout", authMode: "register" } })} className="min-h-12 border border-[#292929] px-5 text-sm font-semibold text-[#292929] hover:border-[#e98b22] hover:text-[#e98b22]">Create account</button>
                    </div>
                </section>
            </main>
        );
    }

    if (!profileReady) {
        return (
            <main className="min-h-[70vh] bg-[#f6f6f4] px-4 py-10 text-[#272727] sm:py-16">
                <section className="mx-auto w-full max-w-lg border border-gray-200 bg-white p-6 text-center shadow-sm sm:p-10">
                    <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-orange-50 text-2xl text-[#e98b22]"><i className="ri-map-pin-user-line" aria-hidden="true" /></span>
                    <p className="mt-5 text-[10px] font-bold tracking-[.16em] text-gray-500">INZEMT · DELIVERY PROFILE</p>
                    <h1 className="mt-2 text-3xl font-semibold">Finish your profile first</h1>
                    <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-gray-600">Save a mobile number and delivery address in your profile. Changing a saved number requires a code sent to your verified email.</p>
                    <button type="button" onClick={() => navigate("/profile", { state: { returnTo: "/checkout" } })} className="mt-7 min-h-12 w-full bg-[#292929] px-5 text-sm font-semibold text-white hover:bg-[#e98b22]">Complete profile</button>
                </section>
            </main>
        );
    }

    function updateCustomer(event) {
        const { name, value } = event.target;
        setCustomer((current) => ({ ...current, [name]: value }));
    }

    function previewConfirmation() {
        setOrder({ orderId: "INZ-PREVIEW", amount, paymentStatus: "preview", preview: true });
        setNotice("");
        setStep("complete");
    }

    // Old carts saved the shop's legacy ids (1-4). Swap them for the real
    // database id when the product can be found by name.
    function resolveProductId(item) {
        if (OBJECT_ID.test(String(item.id))) return item.id;
        const match = catalog.find((product) => OBJECT_ID.test(String(product.id)) && normalizeTitle(product.title) === normalizeTitle(item.title));
        return match ? match.id : item.id;
    }

    function checkoutPayload() {
        return {
            shippingAddress: {
                name: customer.fullName,
                phone: customer.phone,
                email: customer.email,
                address: customer.address,
                landmark: customer.landmark,
                city: customer.city,
                state: customer.state,
                postalCode: customer.pincode,
            },
            items: items.map((item) => ({
                productId: resolveProductId(item),
                name: item.title,
                quantity: item.quantity,
            })),
        };
    }

    async function startTestPayment(outcome) {
        const purchasedItems = items.map((item) => ({ ...item }));
        setLoading(true);
        setNotice("");
        setFailure(null);
        setRetryAvailable(false);
        try {
            const result = await api("/api/payments/test-order", session.token, {
                method: "POST",
                body: { ...checkoutPayload(), outcome },
            });
            setServerAmount(result.amount);
            if (result.paymentStatus === "paid") paymentSucceeded(result, purchasedItems);
            else paymentFailed(result.orderId, "The payment was simulated as failed. Your cart is unchanged.", { testMode: true });
        } catch (error) {
            setLoading(false);
            setRetryAvailable(true);
            setNotice(`${error.message} Your cart is unchanged.`);
        }
    }

    function paymentSucceeded(result, purchasedItems) {
        // Refresh inventory the next time the shop is opened after backend
        // confirmation; pending/failed payments never invalidate stock data.
        const testMode = result.paymentProvider === "test";
        if (!testMode) invalidateProductsCache();
        setOrder({
            orderId: result.orderId,
            amount: result.amount,
            paymentStatus: "paid",
            paymentProvider: result.paymentProvider || "razorpay",
            testMode,
            paymentId: result.paymentId,
            paymentMethod: result.paymentMethod,
            paymentReference: result.paymentReference,
            paymentReferenceType: result.paymentReferenceType,
            preview: false,
        });
        setNotice("");
        setFailure(null);
        setPending(null);
        setProcessing("");
        setLoading(false);
        setStep("complete");
        removePurchasedItems(purchasedItems || []);
    }

    function paymentFailed(orderId, reason, details = {}) {
        setProcessing("");
        setLoading(false);
        setRetryAvailable(true);
        setNotice("");
        setFailure({ orderId, reason: reason || "The payment could not be completed.", ...details });
    }

    function paymentPending(orderId, purchasedItems, details = {}) {
        setProcessing("");
        setLoading(false);
        setPending({ orderId, purchasedItems, ...details });
    }

    async function recheckPending() {
        if (!pending) return;
        setProcessing("Checking your payment with the bank…");
        const status = await confirmPaymentStatus(session.token, pending.orderId, { attempts: 3, delay: 1500 });
        if (status.paymentStatus === "paid" && status.orderStatus === "cancelled") {
            if (status.refundStatus === "processed") paymentFailed(pending.orderId, status.failureReason, { refunded: true });
            else setPending((current) => ({ ...current, refundPending: true }));
        } else if (status.paymentStatus === "paid") paymentSucceeded(status, pending.purchasedItems);
        else if (status.paymentStatus === "failed") { setPending(null); paymentFailed(pending.orderId, status.failureReason); }
        else setProcessing("");
    }

    async function startGatewayPayment() {
        const purchasedItems = items.map((item) => ({ ...item }));
        setLoading(true);
        setNotice("");
        setFailure(null);
        setRetryAvailable(false);

        // ---- Step 1: load Razorpay + create the order on our server ----
        let created;
        try {
            await loadRazorpayScript();
            created = await api("/api/payments/create-order", session.token, {
                method: "POST",
                body: checkoutPayload(),
            });
        } catch (error) {
            setLoading(false);
            setRetryAvailable(true);
            setNotice(`${error.message} Your cart is unchanged.`);
            return;
        }
        setServerAmount(created.amount / 100);

        // ---- Step 2: open the Razorpay window ----
        let handled = false;      // true once Razorpay hands us a payment (success path)

        const payment = new window.Razorpay({
            key: created.keyId,
            amount: created.amount,
            currency: created.currency,
            name: "INZEMT",
            description: "Order payment",
            order_id: created.razorpayOrderId,
            prefill: {
                name: customer.fullName,
                email: customer.email,
                contact: customer.phone,
            },
            theme: { color: "#e98b22" },
            modal: {
                ondismiss: async () => {
                    if (handled) return;
                    // The window was closed. Money may still have moved (e.g. UPI approval
                    // finished late), so ask the backend before saying anything.
                    setProcessing("Checking your payment status…");
                    const status = await confirmPaymentStatus(session.token, created.orderId, { attempts: 1 });
                    if (status.paymentStatus === "paid" && status.orderStatus === "cancelled") {
                        if (status.refundStatus === "processed") return paymentFailed(created.orderId, status.failureReason, { refunded: true });
                        return paymentPending(created.orderId, purchasedItems, { refundPending: true });
                    }
                    if (status.paymentStatus === "paid") return paymentSucceeded(status, purchasedItems);
                    setProcessing("");
                    setLoading(false);
                    setRetryAvailable(true);
                    if (status.paymentStatus === "failed") {
                        return paymentFailed(created.orderId, status.failureReason);
                    }
                    if (status.paymentStatus === "processing" || status.reconciled === false) {
                        return paymentPending(created.orderId, purchasedItems);
                    }
                    setNotice("Payment was cancelled. Your cart is unchanged; you can retry when ready.");
                },
            },
            // ---- Step 3: payment done in the window -> backend verifies it ----
            handler: async (paymentResponse) => {
                handled = true;
                setProcessing("Payment received. Verifying with the bank — please don’t close this page…");
                try {
                    const verified = await api("/api/payments/verify", session.token, {
                        method: "POST",
                        body: {
                            orderId: created.orderId,
                            razorpay_order_id: paymentResponse.razorpay_order_id,
                            razorpay_payment_id: paymentResponse.razorpay_payment_id,
                            razorpay_signature: paymentResponse.razorpay_signature,
                        },
                    });
                    if (verified.paymentStatus !== "paid") throw new Error("Payment could not be verified.");
                    if (verified.orderStatus === "cancelled") {
                        if (verified.refundStatus === "processed") return paymentFailed(created.orderId, verified.failureReason, { refunded: true });
                        return paymentPending(created.orderId, purchasedItems, { refundPending: true });
                    }
                    paymentSucceeded(verified, purchasedItems);
                } catch {
                    // Reconcile with the backend after every verification error before
                    // showing failure; the gateway callback alone is not final evidence.
                    const status = await confirmPaymentStatus(session.token, created.orderId);
                    if (status.paymentStatus === "paid" && status.orderStatus === "cancelled") {
                        if (status.refundStatus === "processed") return paymentFailed(created.orderId, status.failureReason, { refunded: true });
                        return paymentPending(created.orderId, purchasedItems, { refundPending: true });
                    }
                    if (status.paymentStatus === "paid") return paymentSucceeded(status, purchasedItems);
                    if (status.paymentStatus === "failed") return paymentFailed(created.orderId, status.failureReason);
                    paymentPending(created.orderId, purchasedItems);
                }
            },
        });

        try {
            payment.open();
        } catch (error) {
            setLoading(false);
            setRetryAvailable(true);
            setNotice(`Razorpay could not open: ${error.message}. Your cart is unchanged.`);
        }
    }

    const processingOverlay = processing ? (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-white/90 px-4" role="status" aria-live="polite">
            <div className="max-w-sm text-center">
                <span className="mx-auto block h-12 w-12 animate-spin rounded-full border-4 border-orange-100 border-t-[#e98b22]" aria-hidden="true" />
                <h2 className="mt-5 text-lg font-semibold">Processing payment</h2>
                <p className="mt-2 text-sm leading-6 text-gray-600">{processing}</p>
            </div>
        </div>
    ) : null;

    if (pending) {
        return (
            <main className="min-h-[70vh] bg-[#f6f6f4] px-4 py-12 text-[#272727]">
                {processingOverlay}
                <section className="mx-auto mt-6 max-w-xl border border-gray-200 bg-white p-7 text-center shadow-sm sm:p-11">
                    <span className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-full bg-amber-50 text-3xl text-amber-600"><i className="ri-time-line" aria-hidden="true" /></span>
                    <p className="text-[10px] font-bold tracking-[.16em] text-gray-500">PAYMENT PROCESSING</p>
                    <h1 className="mt-2 text-3xl font-semibold">We’re confirming your payment</h1>
                    <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-gray-600">
                        {pending.refundPending
                            ? <>Payment was received, but the store could not reserve the requested stock. A full refund has been requested. Please <strong>don’t pay again</strong>; the refund update will appear here when Razorpay confirms it.</>
                            : <>We have not received the final result from the bank yet. Please <strong>don’t pay again</strong>. If the payment succeeded, your order is confirmed automatically and you’ll get an email. If it failed, any deducted amount is refunded by your bank within 5–7 working days.</>}
                    </p>
                    <div className="my-6 space-y-3 bg-gray-50 p-4 text-left text-sm">
                        <div className="flex justify-between gap-4"><span className="text-gray-500">Order reference</span><strong className="break-all">{pending.orderId}</strong></div>
                        {pending.refundPending && <div className="flex justify-between gap-4"><span className="text-gray-500">Refund status</span><strong className="text-amber-800">Awaiting Razorpay confirmation</strong></div>}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <button type="button" onClick={recheckPending} className="min-h-12 bg-[#292929] px-5 text-sm font-semibold text-white hover:bg-[#e98b22]">Check status again</button>
                        <button type="button" onClick={() => navigate("/profile")} className="min-h-12 border border-[#292929] px-5 text-sm font-semibold text-[#292929] hover:border-[#e98b22] hover:text-[#e98b22]">View my orders</button>
                    </div>
                </section>
            </main>
        );
    }

    if (failure) {
        return (
            <main className="min-h-[70vh] bg-[#f6f6f4] px-4 py-12 text-[#272727]">
                <section className="mx-auto mt-6 max-w-xl border border-gray-200 bg-white p-7 text-center shadow-sm sm:p-11">
                    <span className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-full bg-red-50 text-3xl text-red-600"><i className="ri-close-line" aria-hidden="true" /></span>
                    <p className="text-[10px] font-bold tracking-[.16em] text-gray-500">{failure.testMode ? "LOCAL TEST · PAYMENT FAILED" : failure.refunded ? "ORDER CANCELLED · REFUND CONFIRMED" : "PAYMENT FAILED"}</p>
                    <h1 className="mt-2 text-3xl font-semibold">{failure.refunded ? "Your order was cancelled and refunded" : "Your payment didn’t go through"}</h1>
                    <p role="alert" className="mx-auto mt-3 max-w-md text-sm leading-6 text-gray-600">{failure.reason}</p>
                    <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-gray-500">{failure.testMode ? "No money was charged. Your cart is unchanged." : failure.refunded ? "Razorpay confirmed the refund request. Your bank may take 5–7 working days to return the money." : "Your cart is saved. If money was deducted, your bank returns it after the payment is confirmed as failed."}</p>
                    <div className="my-6 space-y-3 bg-gray-50 p-4 text-left text-sm">
                        <div className="flex justify-between gap-4"><span className="text-gray-500">Order reference</span><strong className="break-all">{failure.orderId}</strong></div>
                        <div className="flex justify-between gap-4"><span className="text-gray-500">Payment status</span><strong className={failure.refunded ? "text-green-700" : "text-red-700"}>{failure.refunded ? "REFUNDED" : "FAILED"}</strong></div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <button type="button" onClick={() => { setFailure(null); setStep("payment"); }} className="min-h-12 bg-[#292929] px-5 text-sm font-semibold text-white hover:bg-[#e98b22]">Try payment again</button>
                        <button type="button" onClick={() => failure.testMode ? navigate(`/orders/${failure.orderId}`) : navigate("/shop")} className="min-h-12 border border-[#292929] px-5 text-sm font-semibold text-[#292929] hover:border-[#e98b22] hover:text-[#e98b22]">{failure.testMode ? "View failed test order" : "Back to shop"}</button>
                    </div>
                </section>
            </main>
        );
    }

    if (step === "complete" && order) {
        return (
            <main className="min-h-[70vh] bg-[#f6f6f4] px-4 py-12 text-[#272727]">
                <section className="mx-auto mt-6 max-w-xl border border-gray-200 bg-white p-7 text-center shadow-sm sm:p-11">
                    <span className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-full bg-orange-50 text-3xl text-[#ef922a]">
                        <i className={order.preview ? "ri-eye-line" : "ri-check-line"} aria-hidden="true" />
                    </span>
                    <p className="text-[10px] font-bold tracking-[.16em] text-gray-500">{order.preview ? "CHECKOUT PREVIEW" : order.testMode ? "LOCAL TEST · PAID" : "PAYMENT SUCCESSFUL"}</p>
                    <h1 className="mt-2 text-3xl font-semibold">{order.preview ? "Confirmation screen" : "Thank you for your order"}</h1>
                    <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-gray-600">
                        {order.preview
                            ? "This is only a preview; no order was placed and no payment was taken."
                            : order.testMode
                                ? "The test order is recorded as paid. No money was charged, inventory was not changed, and this order cannot create a real courier booking."
                                : order.paymentStatus === "paid"
                                    ? "Your payment was verified and your order is confirmed. A confirmation email is on its way."
                                : "Your order request is received. Payment is pending store verification."}
                    </p>
                    <div className="my-6 space-y-3 bg-gray-50 p-4 text-left text-sm">
                        <div className="flex justify-between gap-4"><span className="text-gray-500">Order reference</span><strong className="break-all">{order.orderId}</strong></div>
                        {order.paymentId && <div className="flex justify-between gap-4"><span className="text-gray-500">Payment ID</span><strong className="break-all">{order.paymentId}</strong></div>}
                        {order.paymentReference && <div className="flex justify-between gap-4"><span className="text-gray-500">{order.paymentReferenceType === "rrn" ? "RRN / UTR" : order.paymentReferenceType === "utr" ? "UTR" : order.paymentReferenceType === "arn" ? "ARN" : order.paymentReferenceType === "bank_transaction_id" ? "Bank transaction ID" : order.paymentReferenceType === "upi_transaction_id" ? "UPI transaction ID" : "Payment reference"}</span><strong className="break-all">{order.paymentReference}</strong></div>}
                        <div className="flex justify-between gap-4"><span className="text-gray-500">Products total</span><strong>{money(order.amount)}</strong></div>
                        <div className="flex justify-between gap-4"><span className="text-gray-500">Payment status</span><strong>{order.preview ? "PREVIEW ONLY" : order.paymentStatus === "paid" ? order.testMode ? "PAID · TEST" : "PAID" : "CHECKING PAYMENT"}</strong></div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                        {!order.preview && <button type="button" onClick={() => navigate(`/orders/${order.orderId}`)} className="min-h-12 border border-[#292929] px-5 text-sm font-semibold text-[#292929] hover:border-[#e98b22] hover:text-[#e98b22]">View order / track shipment</button>}
                        <button type="button" onClick={() => navigate("/shop")} className="inline-flex min-h-12 items-center justify-center gap-2 bg-[#292929] px-7 text-sm font-semibold text-white hover:bg-[#e98b22]">
                            Continue shopping <i className="ri-arrow-right-line" aria-hidden="true" />
                        </button>
                    </div>
                </section>
            </main>
        );
    }

    return (
        <main className="min-h-screen bg-[#f6f6f4] px-4 py-10 text-[#272727] sm:py-14">
            {processingOverlay}
            <div className="mx-auto max-w-6xl">
                <div className="mb-7">
                    <p className="text-[10px] font-bold tracking-[.16em] text-gray-500">INZEMT · YOUR ORDER</p>
                    <h1 className="mt-1 text-4xl font-semibold tracking-tight">Checkout</h1>
                    <div className="mt-6 flex max-w-xl items-center gap-3 text-xs text-gray-400">
                        <span className={step === "delivery" ? "flex items-center gap-2 font-semibold text-gray-900" : "flex items-center gap-2 text-[#d78320]"}><b className="grid h-6 w-6 place-items-center rounded-full border border-[#fb9f36] bg-[#fb9f36] text-white">1</b>Delivery</span>
                        <i className="h-px flex-1 bg-gray-300" />
                        <span className={step === "payment" ? "flex items-center gap-2 font-semibold text-gray-900" : "flex items-center gap-2"}><b className="grid h-6 w-6 place-items-center rounded-full border border-gray-300">2</b>Payment</span>
                        <i className="h-px flex-1 bg-gray-300" />
                        <span className="flex items-center gap-2"><b className="grid h-6 w-6 place-items-center rounded-full border border-gray-300">3</b>Done</span>
                    </div>
                </div>

                <div className="grid items-stretch gap-5 lg:grid-cols-[minmax(0,1fr)_350px]">
                    <section className="h-full border border-gray-200 bg-white p-5 shadow-sm sm:p-8">
                        {step === "delivery" ? (
                            <>
                                <div className="mb-6 flex gap-3">
                                    <span className="grid h-8 w-8 place-items-center rounded-full bg-orange-50 text-sm font-bold text-[#e98b22]">01</span>
                                    <div><h2 className="text-xl font-semibold">Delivery details</h2><p className="mt-1 text-xs text-gray-500">Where should we send your soaps?</p></div>
                                </div>
                                <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); setNotice(""); setStep("payment"); }}>
                                    <div className="grid gap-4 sm:grid-cols-2">
                                        <label className="checkout-field">Full name<input name="fullName" value={customer.fullName} onChange={updateCustomer} autoComplete="name" required placeholder="Your name" /></label>
                                        <label className="checkout-field">Phone number<input name="phone" type="tel" value={customer.phone} autoComplete="tel" inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength="10" required readOnly aria-readonly="true" className="bg-gray-50" placeholder="10-digit mobile number" /></label>
                                    </div>
                                    <p className="-mt-2 text-xs text-gray-500 sm:col-span-2">This order will keep this delivery number. To change it for future orders, <button type="button" onClick={() => navigate("/profile", { state: { returnTo: "/checkout" } })} className="font-semibold text-[#9b5c19] underline">edit your profile</button>.</p>
                                    <label className="checkout-field"><span className="flex items-center gap-2">Email address <small>OPTIONAL</small></span><input name="email" type="email" value={customer.email} onChange={updateCustomer} autoComplete="email" placeholder="you@example.com" /></label>
                                    <label className="checkout-field">House / flat / street address<input name="address" value={customer.address} onChange={updateCustomer} autoComplete="street-address" required placeholder="Flat, house number, building and street" /></label>
                                    <label className="checkout-field"><span className="flex items-center gap-2">Area or landmark <small>OPTIONAL</small></span><input name="landmark" value={customer.landmark} onChange={updateCustomer} placeholder="Nearby landmark" /></label>
                                    <div className="grid gap-4 sm:grid-cols-3">
                                        <label className="checkout-field">City<input name="city" value={customer.city} onChange={updateCustomer} autoComplete="address-level2" required placeholder="City" /></label>
                                        <label className="checkout-field">State<input name="state" value={customer.state} onChange={updateCustomer} autoComplete="address-level1" required placeholder="State" /></label>
                                        <label className="checkout-field">PIN code<input name="pincode" value={customer.pincode} onChange={updateCustomer} autoComplete="postal-code" inputMode="numeric" pattern="[0-9]{6}" maxLength="6" required placeholder="6 digits" /></label>
                                    </div>
                                    <button className="mt-2 inline-flex min-h-12 w-full items-center justify-center gap-2 bg-[#292929] px-5 text-sm font-semibold text-white hover:bg-[#e98b22]">
                                        Continue to payment <i className="ri-arrow-right-line" aria-hidden="true" />
                                    </button>
                                </form>
                            </>
                        ) : (
                            <>
                                <div className="mb-6 flex gap-3">
                                    <span className="grid h-8 w-8 place-items-center rounded-full bg-orange-50 text-sm font-bold text-[#e98b22]">02</span>
                                    <div><h2 className="text-xl font-semibold">Choose payment</h2><p className="mt-1 text-xs text-gray-500">Choose a payment option for this order.</p></div>
                                </div>
                                <div className="border border-gray-200 bg-[#fcfcfb] p-6 text-center">
                                    <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-orange-50 text-2xl text-[#e98b22]"><i className="ri-shield-check-line" aria-hidden="true" /></span>
                                    <h3 className="mt-3 text-base font-semibold">Secure online payment</h3>
                                    <p className="mx-auto mt-2 max-w-sm text-xs leading-5 text-gray-600">Pay by card, UPI app, or net banking through Razorpay Checkout.</p>
                                    <div className="my-4 flex flex-wrap justify-center gap-2 text-[9px] font-bold text-gray-500"><span className="border bg-white px-3 py-2">UPI</span><span className="border bg-white px-3 py-2">VISA</span><span className="border bg-white px-3 py-2">RuPay</span><span className="border bg-white px-3 py-2">NET BANKING</span></div>
                                    <button type="button" onClick={startGatewayPayment} disabled={loading} className="inline-flex min-h-12 w-full max-w-sm items-center justify-center gap-2 bg-[#292929] px-5 text-sm font-semibold text-white hover:bg-[#e98b22] disabled:cursor-not-allowed disabled:opacity-50">
                                        {loading ? "Payment in progress..." : retryAvailable ? "Retry payment" : "Continue to secure payment"} <i className="ri-arrow-right-line" aria-hidden="true" />
                                    </button>
                                    <p className="mx-auto mt-3 max-w-sm text-[10px] leading-5 text-gray-500">Your order is confirmed only after the payment provider verifies payment.</p>
                                </div>

                                {testPaymentEnabled && <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4">
                                    <p className="text-xs font-bold uppercase tracking-wide text-amber-900">Local test payment</p>
                                    <p className="mt-1 text-xs leading-5 text-amber-900">No money is charged. This creates a clearly marked test order and does not book a real courier.</p>
                                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                                        <button type="button" onClick={() => startTestPayment("paid")} disabled={loading} className="min-h-11 rounded bg-green-700 px-3 py-2 text-xs font-semibold text-white hover:bg-green-800 disabled:opacity-50">{loading ? "Saving test order…" : "Simulate successful payment"}</button>
                                        <button type="button" onClick={() => startTestPayment("failed")} disabled={loading} className="min-h-11 rounded border border-red-300 bg-white px-3 py-2 text-xs font-semibold text-red-800 hover:bg-red-50 disabled:opacity-50">{loading ? "Saving test order…" : "Simulate failed payment"}</button>
                                    </div>
                                </div>}

                                {notice && <p role="alert" className="mt-4 border border-red-200 bg-red-50 p-3 text-xs leading-5 text-red-800"><i className="ri-information-line mr-2" aria-hidden="true" />{notice}</p>}
                                {import.meta.env.DEV && <button type="button" className="mx-auto mt-4 block text-[10px] text-[#a76518] underline underline-offset-4" onClick={previewConfirmation}>Preview confirmation screen (no order or payment)</button>}
                                <button type="button" onClick={() => { setNotice(""); setStep("delivery"); }} className="mt-4 inline-flex items-center gap-2 text-xs text-gray-500 hover:text-gray-900">
                                    <i className="ri-arrow-left-line" aria-hidden="true" /> Back to delivery
                                </button>
                            </>
                        )}
                    </section>

                    <aside className="h-full border border-gray-200 bg-white p-5 shadow-sm">
                        <div className="flex items-center justify-between border-b border-gray-200 pb-4">
                            <h2 className="text-base font-semibold">Order summary</h2><span className="text-[10px] text-gray-500">{count} items</span>
                        </div>
                        <div className="max-h-64 overflow-auto">
                            {items.map((item) => (
                                <div key={item.id} className="flex items-center gap-3 border-b border-gray-100 py-3">
                                    <span className="relative grid h-14 w-12 shrink-0 place-items-center bg-[#f7f6f3]"><img src={item.image} alt="" className="h-full w-full object-contain" /><b className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-[#fb9f36] text-[9px] text-white">{item.quantity}</b></span>
                                    <span className="min-w-0 flex-1"><strong className="block truncate text-[10px]">{item.title}</strong><small className="mt-1 block text-[9px] text-gray-500">{money(item.price)} each</small></span>
                                    <strong className="text-[10px]">{money(item.price * item.quantity)}</strong>
                                </div>
                            ))}
                        </div>
                        <div className="space-y-3 py-4 text-xs">
                            <div className="flex justify-between text-gray-600"><span>Subtotal</span><strong className="text-gray-900">{money(displayAmount)}</strong></div>
                            <div className="flex justify-between gap-2 text-gray-600"><span>Delivery</span><strong className="text-right text-[10px] font-medium text-amber-700">Confirmed by store</strong></div>
                            <div className="flex justify-between border-t border-gray-200 pt-3 text-sm font-bold"><span>Products total</span><strong>{money(displayAmount)}</strong></div>
                            <p className="text-[10px] leading-5 text-gray-500">Delivery charge, if any, will be confirmed before dispatch.</p>
                        </div>
                        <div className="flex gap-2 bg-gray-50 p-3 text-[10px] leading-5 text-gray-600"><i className="ri-lock-2-line mt-0.5 text-sm text-green-700" aria-hidden="true" /><span>Contact details are used to process delivery for this order.</span></div>
                    </aside>
                </div>
            </div>
        </main>
    );
}
