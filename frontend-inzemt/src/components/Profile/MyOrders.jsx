import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

function formatINR(amountPaise) {
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
    }).format(amountPaise / 100);
}

function formatStatus(status = "") {
    return status.replaceAll("_", " ");
}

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

function hasCourierScan(order) {
    return (order.shipment?.trackingHistory || []).some(isCourierScanEvent);
}

function paymentLabel(order) {
    if (order.paymentProvider === "test" && order.paymentStatus === "paid") return "Paid · test";
    if (["created", "processing"].includes(order.paymentStatus)) return "Checking payment";
    if (order.paymentStatus === "failed") return "Failed";
    return formatStatus(order.paymentStatus || "unknown");
}

function orderLabel(order) {
    if (order.paymentStatus === "failed") return "Payment failed";
    if (["created", "processing"].includes(order.paymentStatus)) return "Checking payment";
    if (["pending", "confirmed"].includes(order.orderStatus)) return "Order placed";
    return formatStatus(order.orderStatus || "Order placed");
}

function referenceLabel(type) {
    return ({ rrn: "RRN / UTR", utr: "UTR", arn: "ARN", bank_transaction_id: "Bank transaction ID", upi_transaction_id: "UPI transaction ID" })[type] || "Payment reference";
}

function buildTrackingTimeline(order) {
    const entries = [];
    if (order.createdAt) entries.push({ label: "Order placed", at: order.createdAt, complete: true, key: "placed" });
    if (order.paymentStatus === "paid") entries.push({ label: "Payment confirmed", at: order.paidAt, complete: true, key: "paid" });
    if (["confirmed", "processing", "packed", "shipping", "shipped", "out_for_delivery", "delivered", "fulfilled"].includes(order.orderStatus)) {
        entries.push({ label: "Order processing", at: null, complete: true, key: "processing" });
    }
    if (order.orderStatus === "packed" || order.shipment?.status === "label_ready") {
        entries.push({ label: "Ready to ship", at: order.shipment?.labelGeneratedAt, complete: true, key: "ready" });
    }
    for (const event of order.shipment?.trackingHistory || []) {
        if (event.verified === false) continue;
        const labels = {
            shipment_booked: "Shipment booked", awb_assigned: "Tracking ID assigned", label_generated: "Label generated",
            pickup_scheduled: "Pickup scheduled", picked_up: "Picked up", handed_to_courier: "Picked up",
            in_transit: "In transit", destination_hub: "Reached destination hub", out_for_delivery: "Out for delivery",
            delivered: "Delivered", delayed: "Delivery delayed", delivery_failed: "Delivery attempt failed",
            rto_initiated: "Return to origin started", rto_in_transit: "Return in transit", rto_delivered: "Return delivered",
            pickup_failed: "Pickup failed", pickup_exception: "Pickup exception", cancelled: "Shipment cancelled"
        };
        entries.push({
            label: labels[event.status] || formatStatus(event.status),
            at: event.eventAt || event.observedAt,
            location: event.location,
            detail: event.description,
            complete: true,
            key: event.eventKey || `${event.status}-${event.eventAt || event.observedAt}`
        });
    }
    return entries;
}

export default function MyOrders({ token }) {
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [reload, setReload] = useState(0);
    const [activeTab, setActiveTab] = useState("active");
    const [downloadingInvoiceId, setDownloadingInvoiceId] = useState("");
    const [pastOrdersToShow, setPastOrdersToShow] = useState(5);

    const pastStatuses = new Set(["delivered", "fulfilled", "cancelled"]);
    const activeOrders = orders.filter((order) => !pastStatuses.has(String(order.orderStatus || "").toLowerCase()));
    const pastOrders = orders.filter((order) => pastStatuses.has(String(order.orderStatus || "").toLowerCase()));
    const visibleOrders = activeTab === "active" ? activeOrders : pastOrders.slice(0, pastOrdersToShow);
    const hasActiveShipments = orders.some((order) => order.shipment?.awb && !["delivered", "rto_delivered", "cancelled"].includes(order.shipment?.status));

    useEffect(() => {
        let active = true;

        fetch(`${API_BASE_URL}/api/orders`, {
            headers: { Authorization: `Bearer ${token}` },
        })
            .then(async (response) => {
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(data.message || "Your order history could not be loaded.");
                return Array.isArray(data.orders) ? data.orders : [];
            })
            .then((savedOrders) => {
                if (!active) return;
                setOrders(savedOrders);
                setError("");

                const needsPaymentCheck = savedOrders.filter((order) =>
                    ["created", "processing"].includes(order.paymentStatus) && order.razorpayOrderId
                );
                if (needsPaymentCheck.length) {
                    Promise.all(needsPaymentCheck.map(async (order) => {
                        try {
                            const response = await fetch(`${API_BASE_URL}/api/payments/status/${order._id}`, {
                                headers: { Authorization: `Bearer ${token}` },
                            });
                            if (!response.ok) return null;
                            const status = await response.json();
                            return [String(order._id), status];
                        } catch {
                            return null;
                        }
                    })).then((results) => {
                        if (!active) return;
                        const statusByOrder = new Map(results.filter(Boolean));
                        if (!statusByOrder.size) return;
                        setOrders((current) => current.map((order) => {
                            const status = statusByOrder.get(String(order._id));
                            return status ? {
                                ...order,
                                paymentStatus: status.paymentStatus || order.paymentStatus,
                                orderStatus: status.orderStatus || order.orderStatus,
                                razorpayPaymentId: status.paymentId || order.razorpayPaymentId,
                                paymentMethod: status.paymentMethod || order.paymentMethod,
                                paymentReference: status.paymentReference || order.paymentReference,
                                paymentReferenceType: status.paymentReferenceType || order.paymentReferenceType,
                                refundStatus: status.refundStatus || order.refundStatus,
                                failureReason: status.failureReason || order.failureReason,
                            } : order;
                        }));
                    });
                }
            })
            .catch((requestError) => {
                if (active) setError(requestError.message || "Your order history could not be loaded.");
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => { active = false; };
    }, [reload, token]);

    useEffect(() => {
        if (!hasActiveShipments || !token) return undefined;
        let active = true;
        let inFlight = false;
        const timer = window.setInterval(async () => {
            if (!active || inFlight || document.visibilityState !== "visible") return;
            inFlight = true;
            try {
                const response = await fetch(`${API_BASE_URL}/api/orders`, { headers: { Authorization: `Bearer ${token}` } });
                const data = await response.json().catch(() => ({}));
                if (active && response.ok && Array.isArray(data.orders)) setOrders(data.orders);
            } catch {
                // Keep the last server-confirmed timeline visible during brief network errors.
            } finally {
                inFlight = false;
            }
        }, 60000);
        return () => { active = false; window.clearInterval(timer); };
    }, [hasActiveShipments, token]);

    async function downloadInvoice(order) {
        setError("");
        setDownloadingInvoiceId(String(order._id));
        try {
            const response = await fetch(`${API_BASE_URL}/api/invoices/order/${order._id}/pdf`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            if (!response.ok) {
                const data = await response.json().catch(() => ({}));
                throw new Error(data.message || `Invoice download failed (${response.status}).`);
            }
            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `${String(order.invoiceNumber || `invoice-${order._id}`).replace(/[^A-Za-z0-9_-]/g, "_")}.pdf`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);
        } catch (downloadError) {
            setError(downloadError.message || "The invoice could not be downloaded.");
        } finally {
            setDownloadingInvoiceId("");
        }
    }

    return (
        <section className="mb-7 rounded-xl border border-[#eee8de] bg-white p-4 sm:p-5" aria-labelledby="my-orders-title">
            <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                    <h2 id="my-orders-title" className="text-lg font-semibold text-[#34312d]">My orders</h2>
                    <p className="mt-1 text-xs text-[#817a72]">Your order history and delivery updates.</p>
                </div>
                {!loading && (
                    <button
                        type="button"
                        onClick={() => { setLoading(true); setReload((current) => current + 1); }}
                        className="min-h-9 rounded-lg border border-[#d8d1c8] px-3 text-xs font-semibold text-[#514a40] hover:border-[#FB9F36]"
                    >
                        Refresh
                    </button>
                )}
            </div>

            {loading ? (
                <p className="rounded-lg bg-[#f8f6f2] px-4 py-5 text-sm text-[#6b665f]" role="status">Loading your orders…</p>
            ) : error ? (
                <div className="rounded-lg bg-red-50 px-4 py-4 text-sm text-red-800" role="alert">
                    <p>{error}</p>
                    <button type="button" onClick={() => { setLoading(true); setReload((current) => current + 1); }} className="mt-3 font-semibold underline underline-offset-2">
                        Try again
                    </button>
                </div>
            ) : (
                <>
                    <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl bg-[#f8f6f2] p-1" role="tablist" aria-label="Order history">
                        <button
                            id="active-orders-tab"
                            type="button"
                            role="tab"
                            aria-selected={activeTab === "active"}
                            aria-controls="orders-panel"
                            onClick={() => setActiveTab("active")}
                            className={activeTab === "active"
                                ? "min-h-11 rounded-lg bg-white px-3 text-sm font-semibold text-[#34312d] shadow-sm"
                                : "min-h-11 rounded-lg px-3 text-sm font-medium text-[#6b665f] hover:text-[#34312d]"}
                        >
                            Active orders <span className="ml-1 text-xs">({activeOrders.length})</span>
                        </button>
                        <button
                            id="past-orders-tab"
                            type="button"
                            role="tab"
                            aria-selected={activeTab === "past"}
                            aria-controls="orders-panel"
                            onClick={() => setActiveTab("past")}
                            className={activeTab === "past"
                                ? "min-h-11 rounded-lg bg-white px-3 text-sm font-semibold text-[#34312d] shadow-sm"
                                : "min-h-11 rounded-lg px-3 text-sm font-medium text-[#6b665f] hover:text-[#34312d]"}
                        >
                            Past orders <span className="ml-1 text-xs">({pastOrders.length})</span>
                        </button>
                    </div>

                    <div
                        id="orders-panel"
                        role="tabpanel"
                        aria-labelledby={activeTab === "active" ? "active-orders-tab" : "past-orders-tab"}
                        className="space-y-4"
                    >
                    {visibleOrders.length === 0 ? (
                        <p className="rounded-lg bg-[#f8f6f2] px-4 py-5 text-sm text-[#6b665f]">
                            {activeTab === "active"
                                ? "No active orders. New orders will appear here until they are delivered or cancelled."
                                : "Delivered and cancelled orders will appear here."}
                        </p>
                    ) : visibleOrders.map((order) => (
                        <article key={order._id} className="rounded-xl border border-[#eee8de] p-4">
                            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#eee8de] pb-3">
                                <div>
                                    <p className="text-[10px] font-semibold uppercase tracking-[.14em] text-[#817a72]">Order number</p>
                                    <p className="mt-1 break-all text-sm font-semibold text-[#34312d]">#{order._id}</p>
                                    {order.createdAt && (
                                        <time dateTime={order.createdAt} className="mt-1 block text-xs text-[#817a72]">
                                            {new Date(order.createdAt).toLocaleString("en-IN")}
                                        </time>
                                    )}
                                </div>
                                <span className="rounded-full bg-[#fff1df] px-3 py-1.5 text-xs font-semibold capitalize text-[#9b5c19]">
                                    {order.paymentStatus === "paid" ? orderLabel(order) : paymentLabel(order)}
                                </span>
                            </div>

                            {order.paymentProvider === "test" && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Local test order · no money was charged · shipment statuses are simulated.</p>}
                            <Link to={`/orders/${order._id}`} className="mt-3 inline-flex min-h-9 items-center rounded-lg border border-[#d8d1c8] px-3 py-2 text-xs font-semibold text-[#514a40] hover:border-[#FB9F36]">View order / track shipment</Link>

                            <div className="grid gap-3 py-3 text-sm sm:grid-cols-2">
                                <p className="text-[#6b665f]">Payment: <strong className="capitalize text-[#34312d]">{paymentLabel(order)}{order.refundStatus && order.refundStatus !== "none" ? ` · refund ${formatStatus(order.refundStatus)}` : ""}</strong></p>
                                <p className="text-[#6b665f]">Total: <strong className="text-[#34312d]">{formatINR(Number(order.amount))}</strong></p>
                                {order.razorpayPaymentId && (
                                    <p className="break-all text-[#6b665f] sm:col-span-2">
                                        Payment ID: <strong className="font-medium text-[#34312d]">{order.razorpayPaymentId}</strong>
                                    </p>
                                )}
                                {order.paymentMethod && <p className="text-[#6b665f]">Method: <strong className="capitalize text-[#34312d]">{formatStatus(order.paymentMethod)}</strong></p>}
                                {order.paymentReference && <p className="break-all text-[#6b665f]">{referenceLabel(order.paymentReferenceType)}: <strong className="font-medium text-[#34312d]">{order.paymentReference}</strong></p>}
                                {order.refundReference && <p className="break-all text-[#6b665f] sm:col-span-2">Refund {referenceLabel(order.refundReferenceType)}: <strong className="font-medium text-[#34312d]">{order.refundReference}</strong></p>}
                                {order.shipment?.status && <p className="text-[#6b665f]">Shipping status: <strong className="capitalize text-[#34312d]">{formatStatus(order.shipment.status)}</strong></p>}
                                {order.paymentStatus === "paid" && !order.shipment?.status && <p className="text-[#6b665f]">Shipping status: <strong className="text-[#34312d]">Not shipped yet</strong></p>}
                                {order.shipment?.awb && <p className="break-all text-[#6b665f] sm:col-span-2">Courier: <strong className="font-medium text-[#34312d]">{order.shipment.courierName || "Courier"}</strong> · AWB <strong className="font-medium text-[#34312d]">{order.shipment.awb}</strong>{isSafeOfficialTrackingUrl(order.shipment.trackingUrl) && <> · <a href={order.shipment.trackingUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#9b5c19] underline">Track shipment</a></>}</p>}
                                {order.shipment?.expectedDeliveryAt && !Number.isNaN(new Date(order.shipment.expectedDeliveryAt).getTime()) && <p className="text-[#6b665f] sm:col-span-2">Estimated delivery (courier estimate): <strong className="text-[#34312d]">{new Date(order.shipment.expectedDeliveryAt).toLocaleDateString("en-IN")}</strong></p>}
                            </div>

                            <div className="border-t border-[#eee8de] pt-3">
                                <h3 className="text-xs font-semibold text-[#34312d]">Items</h3>
                                <ul className="mt-2 space-y-2">
                                    {(order.items || []).map((item, index) => (
                                        <li key={`${item.product}-${index}`} className="flex items-center justify-between gap-3 text-xs text-[#6b665f]">
                                            <span className="flex min-w-0 items-center gap-2">{item.image && <img src={item.image} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded bg-[#f8f6f2] object-contain" />}<span>{item.name} × {item.quantity}</span></span>
                                            <span className="shrink-0">{formatINR(Number(item.price) * Number(item.quantity) * 100)}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>

                            {order.paymentStatus === "paid" && <section className="mt-3 border-t border-[#eee8de] pt-3" aria-label="Order tracking timeline"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-xs font-semibold text-[#34312d]">Delivery timeline</h3>{order.shipment?.lastSyncedAt && <p className="text-[10px] text-[#817a72]">Last checked {new Date(order.shipment.lastSyncedAt).toLocaleString("en-IN")}</p>}</div>{order.shipment?.syncStatus === "not_configured" && <p className="mt-2 text-xs text-[#817a72]">Courier tracking will appear after the store configures its shipping service.</p>}<ol className="mt-3 space-y-3">{buildTrackingTimeline(order).map((entry) => <li key={entry.key} className="flex gap-3 text-xs"><span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-[#fff1df] text-[10px] text-[#9b5c19]" aria-hidden="true">✓</span><div className="min-w-0"><p className="font-semibold capitalize text-[#34312d]">{entry.label}</p>{entry.at && <time dateTime={entry.at} className="mt-0.5 block text-[10px] text-[#817a72]">{new Date(entry.at).toLocaleString("en-IN")}</time>}{entry.location && <p className="mt-0.5 text-[#6b665f]">{entry.location}</p>}{entry.detail && entry.detail !== entry.label && <p className="mt-0.5 break-words text-[#6b665f]">{entry.detail}</p>}</div></li>)}</ol>{order.shipment?.awb && !hasCourierScan(order) && <p className="mt-3 text-xs text-[#817a72]">Waiting for the courier’s first scan. We’ll show its latest update here when received.</p>}{order.shipment?.awb && hasCourierScan(order) && !["delivered", "rto_delivered", "cancelled"].includes(order.shipment?.status) && <p className="mt-3 text-xs text-[#817a72]">Waiting for the courier’s next tracking update.</p>}{order.shipment?.lastSyncError && <p className="mt-3 text-xs text-amber-800">The latest courier update could not be checked. We’ll keep retrying automatically.</p>}</section>}

                            {order.shippingAddress && (
                                <div className="mt-3 border-t border-[#eee8de] pt-3">
                                    <h3 className="text-xs font-semibold text-[#34312d]">Shipping address</h3>
                                    <p className="mt-1 text-xs leading-5 text-[#6b665f]">
                                        {[
                                            order.shippingAddress.name,
                                            order.shippingAddress.phone,
                                            order.shippingAddress.address,
                                            order.shippingAddress.landmark,
                                            order.shippingAddress.city,
                                            order.shippingAddress.state,
                                            order.shippingAddress.postalCode,
                                            order.shippingAddress.country,
                                        ].filter(Boolean).join(", ")}
                                    </p>
                                </div>
                            )}
                            {order.paymentProvider !== "test" && order.paymentStatus === "paid" && order.orderStatus === "delivered" && (
                                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#eee8de] pt-3">
                                    <button type="button" onClick={() => downloadInvoice(order)} disabled={downloadingInvoiceId === String(order._id)} className="min-h-9 rounded-lg bg-[#292929] px-3 py-2 text-xs font-semibold text-white hover:bg-[#e98b22] disabled:opacity-60">
                                        {downloadingInvoiceId === String(order._id) ? "Preparing invoice…" : `Download GST invoice${order.invoiceNumber ? ` · ${order.invoiceNumber}` : ""}`}
                                    </button>
                                    {order.invoiceNumber && <span className="text-[11px] text-[#817a72]">Payment verified · {formatStatus(order.paymentStatus)}</span>}
                                </div>
                            )}
                            {order.paymentProvider !== "test" && order.paymentStatus === "paid" && !["delivered", "cancelled"].includes(order.orderStatus) && (
                                <p className="mt-3 border-t border-[#eee8de] pt-3 text-xs text-[#817a72]">GST invoice will be available after delivery.</p>
                            )}
                        </article>
                    ))}
                    {activeTab === "past" && pastOrders.length > 0 && (
                        <div className="flex justify-center pt-2">
                            {visibleOrders.length < pastOrders.length ? (
                                <button
                                    type="button"
                                    onClick={() => setPastOrdersToShow((current) => Math.min(current + 5, pastOrders.length))}
                                    className="min-h-10 rounded-lg border border-[#d8d1c8] px-5 text-sm font-semibold text-[#514a40] hover:border-[#FB9F36]"
                                >
                                    Show more past orders
                                </button>
                            ) : (
                                <p className="text-xs text-[#817a72]">No more past orders.</p>
                            )}
                        </div>
                    )}
                    </div>
                </>
            )}
        </section>
    );
}
