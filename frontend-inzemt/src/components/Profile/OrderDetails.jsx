import { useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const money = (paise) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(paise || 0) / 100);
const formatStatus = (value = "") => String(value).replaceAll("_", " ");

function isSafeOfficialTrackingUrl(value) {
    try {
        const url = new URL(String(value || ""));
        return url.protocol === "https:" && !url.username && !url.password;
    } catch {
        return false;
    }
}

function isCourierScanEvent(event) {
    if (!event || event.verified === false) return false;
    return !["shipment_booked", "awb_assigned", "label_generated", "pickup_scheduled", "pickup_queued", "out_for_pickup", "manifest_generated"].includes(event.status);
}

function paymentLabel(order) {
    if (order.paymentProvider === "test") return order.paymentStatus === "paid" ? "Paid · local test" : "Failed · local test";
    if (order.paymentStatus === "paid") return "Paid";
    if (order.paymentStatus === "failed") return "Failed";
    return "Checking payment";
}

function currentOrderLabel(order) {
    if (order.paymentStatus === "failed") return "Payment failed";
    if (["created", "processing"].includes(order.paymentStatus)) return "Checking payment";
    if (["pending", "confirmed"].includes(order.orderStatus)) return "Order placed";
    return formatStatus(order.orderStatus || "Order placed");
}

function eventLabel(status = "") {
    const labels = {
        shipment_booked: "Shipment booked", awb_assigned: "Tracking ID assigned", label_generated: "Label generated",
        pickup_scheduled: "Pickup scheduled", picked_up: "Picked up by courier", handed_to_courier: "Picked up by courier",
        in_transit: "In transit", destination_hub: "Reached destination hub", out_for_delivery: "Out for delivery",
        delivered: "Delivered", delayed: "Delivery delayed", delivery_failed: "Delivery attempt failed",
        rto_initiated: "Return to origin started", rto_in_transit: "Return in transit", rto_delivered: "Return delivered",
        pickup_failed: "Pickup failed", pickup_exception: "Pickup exception", cancelled: "Shipment cancelled"
    };
    return labels[status] || formatStatus(status);
}

export default function OrderDetails() {
    const { id } = useParams();
    const { session } = useAuth();
    const [order, setOrder] = useState(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState("");
    const [trackingCopyMessage, setTrackingCopyMessage] = useState("");
    const [reload, setReload] = useState(0);

    useEffect(() => {
        if (!session?.token || !id) return undefined;
        let active = true;
        const load = async () => {
            try {
                const response = await fetch(`${API_BASE_URL}/api/orders/${encodeURIComponent(id)}`, {
                    headers: { Authorization: `Bearer ${session.token}` }
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(data.message || "This order could not be loaded.");
                if (active) {
                    setOrder(data.order);
                    setError("");
                }

                if (["created", "processing"].includes(data.order?.paymentStatus) && data.order?.razorpayOrderId) {
                    try {
                        await fetch(`${API_BASE_URL}/api/payments/status/${encodeURIComponent(id)}`, {
                            headers: { Authorization: `Bearer ${session.token}` }
                        });
                        const latestResponse = await fetch(`${API_BASE_URL}/api/orders/${encodeURIComponent(id)}`, {
                            headers: { Authorization: `Bearer ${session.token}` }
                        });
                        const latest = await latestResponse.json().catch(() => ({}));
                        if (active && latestResponse.ok && latest.order) setOrder(latest.order);
                    } catch {
                        // Keep the last order snapshot and label payment as checking.
                    }
                }
            } catch (requestError) {
                if (active) setError(requestError.message || "This order could not be loaded.");
            } finally {
                if (active) {
                    setLoading(false);
                    setRefreshing(false);
                }
            }
        };
        load();
        return () => { active = false; };
    }, [id, reload, session?.token]);

    const shouldPollOrder = Boolean(order?.paymentStatus === "paid" && !["delivered", "cancelled"].includes(order?.orderStatus));

    useEffect(() => {
        if (!shouldPollOrder) return undefined;
        const timer = window.setInterval(() => setReload((current) => current + 1), 30000);
        return () => window.clearInterval(timer);
    }, [shouldPollOrder]);

    if (!session) return <Navigate to="/profile" replace state={{ authMode: "login", returnTo: `/orders/${id}` }} />;

    function refresh() {
        setRefreshing(true);
        setReload((current) => current + 1);
    }

    async function copyTrackingId() {
        try {
            if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable.");
            await navigator.clipboard.writeText(String(order?.shipment?.awb || ""));
            setTrackingCopyMessage("Tracking ID copied.");
        } catch {
            setTrackingCopyMessage("Copy is unavailable here. Select the tracking ID above and copy it.");
        }
    }

    const testOrder = order?.paymentProvider === "test";
    const trackUrl = !testOrder && isSafeOfficialTrackingUrl(order?.shipment?.trackingUrl)
        ? order.shipment.trackingUrl
        : "";
    const history = (order?.shipment?.trackingHistory || []).filter((event) => event.verified !== false);
    const latestCourierScan = history.filter(isCourierScanEvent).sort((a, b) =>
        new Date(a.eventAt || a.observedAt || 0).getTime() - new Date(b.eventAt || b.observedAt || 0).getTime()
    ).at(-1);
    const expectedDeliveryAt = order?.shipment?.expectedDeliveryAt && !Number.isNaN(new Date(order.shipment.expectedDeliveryAt).getTime())
        ? new Date(order.shipment.expectedDeliveryAt)
        : null;

    return (
        <main className="min-h-[70vh] bg-[#f7f5f1] px-4 py-10 text-[#34312d] sm:py-14">
            <section className="mx-auto max-w-3xl rounded-2xl border border-[#eee8de] bg-white p-5 shadow-sm sm:p-8">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#eee8de] pb-5">
                    <div>
                        <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#817a72]">INZEMT · ORDER TRACKING</p>
                        <h1 className="mt-2 break-all text-2xl font-semibold">Order #{id}</h1>
                        {order?.createdAt && <time dateTime={order.createdAt} className="mt-1 block text-xs text-[#817a72]">Placed {new Date(order.createdAt).toLocaleString("en-IN")}</time>}
                    </div>
                    <button type="button" onClick={refresh} disabled={loading || refreshing} className="min-h-10 rounded-lg border border-[#d8d1c8] px-4 py-2 text-xs font-semibold hover:border-[#FB9F36] disabled:opacity-50">{refreshing ? "Refreshing…" : "Refresh status"}</button>
                </div>

                {loading ? <p className="py-8 text-sm text-[#6b665f]" role="status">Loading this order…</p> : error ? <div className="mt-5 rounded-lg bg-red-50 p-4 text-sm text-red-800" role="alert">{error}</div> : order && <>
                    {testOrder && <p className="mt-5 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">Local test order: no real payment or courier booking was made. Blue Dart and the tracking ID are simulated.</p>}
                    <div className="mt-5 grid gap-3 sm:grid-cols-3">
                        <div className="rounded-xl bg-[#faf8f4] p-4"><p className="text-xs text-[#817a72]">Order status</p><p className="mt-1 font-semibold capitalize">{currentOrderLabel(order)}</p></div>
                        <div className="rounded-xl bg-[#faf8f4] p-4"><p className="text-xs text-[#817a72]">Payment</p><p className="mt-1 font-semibold capitalize">{paymentLabel(order)}</p></div>
                        <div className="rounded-xl bg-[#faf8f4] p-4"><p className="text-xs text-[#817a72]">Order total</p><p className="mt-1 font-semibold">{money(order.amount)}</p></div>
                    </div>

                    <section className="mt-6 rounded-xl border border-[#eee8de] p-4 sm:p-5" aria-labelledby="shipment-title">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div><h2 id="shipment-title" className="font-semibold">Shipment</h2><p className="mt-1 text-sm capitalize text-[#6b665f]">{order.shipment?.status ? formatStatus(order.shipment.status) : "Not shipped yet"}</p></div>
                            {(order.shipment?.courierName || testOrder) && <span className="rounded-full bg-[#fff1df] px-3 py-1.5 text-xs font-semibold text-[#9b5c19]">{order.shipment?.courierName || "Blue Dart (test)"}</span>}
                        </div>
                        {order.shipment?.awb && <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-[#6b665f]"><p className="break-all">Tracking ID: <strong className="select-all text-[#34312d]">{order.shipment.awb}</strong></p>{!trackUrl && !testOrder && <button type="button" onClick={copyTrackingId} className="min-h-9 rounded-lg border border-[#d8d1c8] px-3 py-1.5 text-xs font-semibold text-[#514a40] hover:border-[#FB9F36]">Copy tracking ID</button>}</div>}
                        {trackUrl && <a href={trackUrl} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex min-h-10 items-center rounded-lg bg-[#292929] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e98b22]">Track with {order.shipment.courierName || "courier"}</a>}
                        {!testOrder && order.shipment?.awb && !trackUrl && <p className="mt-2 text-xs text-[#817a72]">The courier has not provided a valid official tracking link. You can use the tracking ID on the courier’s website.</p>}
                        {trackingCopyMessage && <p className="mt-2 text-xs text-[#6b665f]" role="status">{trackingCopyMessage}</p>}
                        {expectedDeliveryAt && <p className="mt-3 text-sm text-[#6b665f]">Estimated delivery (courier estimate): <strong className="text-[#34312d]">{expectedDeliveryAt.toLocaleDateString("en-IN")}</strong></p>}
                        {order.shipment?.lastSyncedAt && <p className="mt-3 text-xs text-[#817a72]">Last checked with the courier: {new Date(order.shipment.lastSyncedAt).toLocaleString("en-IN")}</p>}
                        {order.shipment?.awb && latestCourierScan && <p className="mt-2 text-xs text-[#817a72]">Latest courier update: {new Date(latestCourierScan.eventAt || latestCourierScan.observedAt).toLocaleString("en-IN")}</p>}
                        {order.shipment?.awb && !latestCourierScan && <p className="mt-3 text-xs text-[#817a72]">Waiting for the courier’s first pickup scan. The latest courier update will appear here once received.</p>}
                        {order.shipment?.awb && latestCourierScan && !["delivered", "rto_delivered", "cancelled"].includes(order.shipment?.status) && <p className="mt-2 text-xs text-[#817a72]">Waiting for the courier’s next tracking update.</p>}
                        {order.shipment?.lastSyncError && <p className="mt-3 text-xs text-amber-800">The latest courier update could not be checked. We’ll keep retrying automatically.</p>}
                        {order.paymentStatus === "paid" && !order.shipment?.awb && <p className="mt-3 text-xs text-[#817a72]">Tracking details appear after the store hands the paid order to a courier.</p>}
                    </section>

                    <section className="mt-6" aria-labelledby="timeline-title">
                        <h2 id="timeline-title" className="font-semibold">Order timeline</h2>
                        <ol className="mt-3 space-y-4 border-l border-[#eadfce] pl-4">
                            {order.createdAt && <li className="relative"><span className="absolute -left-[21px] top-1 h-3 w-3 rounded-full bg-[#FB9F36]" /><p className="text-sm font-semibold">Order placed</p><time dateTime={order.createdAt} className="text-xs text-[#817a72]">{new Date(order.createdAt).toLocaleString("en-IN")}</time></li>}
                            {order.paymentStatus !== "failed" && order.paymentStatus !== "created" && order.paymentStatus !== "processing" && <li className="relative"><span className="absolute -left-[21px] top-1 h-3 w-3 rounded-full bg-green-600" /><p className="text-sm font-semibold">Payment {order.paymentStatus === "paid" ? "paid" : formatStatus(order.paymentStatus)}</p>{order.paidAt && <time dateTime={order.paidAt} className="text-xs text-[#817a72]">{new Date(order.paidAt).toLocaleString("en-IN")}</time>}</li>}
                            {order.paymentStatus === "failed" && <li className="relative"><span className="absolute -left-[21px] top-1 h-3 w-3 rounded-full bg-red-600" /><p className="text-sm font-semibold text-red-700">Payment failed</p>{order.failureReason && <p className="mt-1 text-xs text-[#6b665f]">{order.failureReason}</p>}</li>}
                            {history.map((event, index) => <li key={event.eventKey || `${event.status}-${index}`} className="relative"><span className="absolute -left-[21px] top-1 h-3 w-3 rounded-full bg-[#FB9F36]" /><p className="text-sm font-semibold">{eventLabel(event.status)}</p><time dateTime={event.eventAt || event.observedAt} className="text-xs text-[#817a72]">{new Date(event.eventAt || event.observedAt).toLocaleString("en-IN")}</time>{event.location && <p className="mt-1 text-xs text-[#6b665f]">{event.location}</p>}{event.description && <p className="mt-1 text-xs text-[#6b665f]">{event.description}</p>}</li>)}
                        </ol>
                    </section>

                    <section className="mt-6 border-t border-[#eee8de] pt-5" aria-labelledby="items-title">
                        <h2 id="items-title" className="font-semibold">Items</h2>
                        <ul className="mt-3 space-y-3">{(order.items || []).map((item, index) => <li key={`${item.product}-${index}`} className="flex justify-between gap-3 text-sm"><span>{item.name} × {item.quantity}
                            {item.product && !testOrder && order.paymentStatus === "paid" && order.orderStatus !== "cancelled" && ["none", "failed", undefined].includes(order.refundStatus) && !Number(order.refundedAmount) && <Link to={`/shop/${item.product}#reviews`} className="mt-1 block text-xs font-semibold text-[#a9510b] underline">Review this product</Link>}
                        </span><strong>{money(Number(item.price) * Number(item.quantity) * 100)}</strong></li>)}</ul>
                    </section>
                </>}
                <Link to="/profile" className="mt-7 inline-flex text-sm font-semibold text-[#89571e] underline underline-offset-4">Back to my orders</Link>
            </section>
        </main>
    );
}
