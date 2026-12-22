import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { invalidateProductsCache } from "../../data/useProducts";
import AdminAnalyticsCharts from "./AdminAnalyticsCharts";
import ReviewModeration from "./ReviewModeration";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const ORDER_STATUSES = ["pending", "shipped", "delivered", "cancelled"];
const TEST_SHIPMENT_STEPS = [
    ["shipment_booked", "Order booked"], ["awb_assigned", "Tracking ID assigned"],
    ["pickup_scheduled", "Pickup scheduled"], ["picked_up", "Picked up"],
    ["in_transit", "In transit"], ["out_for_delivery", "Out for delivery"], ["delivered", "Delivered"],
];
const LEGACY_ORDER_STATUS_MAP = {
    confirmed: "pending",
    processing: "pending",
    packed: "pending",
    shipping: "shipped",
    out_for_delivery: "shipped",
    fulfilled: "delivered",
};
const EMPTY_PRODUCT = { name: "", description: "", price: "", category: "", stock: "0", imageUrl: "", hsnCode: "3401", gstRate: "5", benefitsText: "", galleryImagesText: "" };
const ADMIN_SECTIONS = [
    { id: "analytics", title: "Sales & analytics", description: "Sales, refunds, order status, and trends." },
    { id: "products", title: "Products & inventory", description: "Product listings, pricing, and stock." },
    { id: "orders", title: "Orders & fulfillment", description: "Customer orders, shipping, and refunds." },
    { id: "reviews", title: "Customer reviews", description: "Review visibility and moderation." },
];
const formatINR = (paise) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format((Number(paise) || 0) / 100);
const formatStatus = (status = "") => status.replaceAll("_", " ");
const referenceLabel = (type) => ({ rrn: "RRN / UTR", utr: "UTR", arn: "ARN", bank_transaction_id: "Bank transaction ID", upi_transaction_id: "UPI transaction ID" })[type] || "Payment reference";
const todayIndia = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const dateOffsetIndia = (days) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(Date.now() - days * 86400000);
const dateInIndia = (value) => {
    if (!value) return "";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(date);
};
const formatOrderDateHeading = (date) => new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long", year: "numeric",
}).format(new Date(`${date}T00:00:00.000Z`));
const ORDER_DATE_PRESETS = [
    { id: "today", label: "Today" },
    { id: "7days", label: "Last 7 days" },
    { id: "30days", label: "Last 30 days" },
    { id: "all", label: "All dates" },
    { id: "custom", label: "Custom range" },
];

async function request(path, token, options = {}) {
    const form = options.body instanceof FormData;
    const response = await fetch(`${API_BASE_URL}${path}`, {
        method: options.method || "GET",
        headers: {
            ...(!form && options.body ? { "Content-Type": "application/json" } : {}),
            Authorization: `Bearer ${token}`,
        },
        body: options.body ? (form ? options.body : JSON.stringify(options.body)) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || `Request failed (${response.status}).`);
    return data;
}

function StatCard({ label, value, detail, tone = "dark" }) {
    const tones = tone === "orange" ? "border-[#f6d4ab] bg-[#fff8ef]" : tone === "red" ? "border-red-100 bg-red-50" : "border-[#eee8de] bg-white";
    return <article className={`rounded-xl border p-4 shadow-sm ${tones}`}><p className="text-xs font-medium text-[#817a72]">{label}</p><p className="mt-2 text-2xl font-semibold text-[#292929]">{value}</p>{detail && <p className="mt-1 text-[11px] text-[#817a72]">{detail}</p>}</article>;
}

export default function AdminDashboard() {
    const { session } = useAuth();
    const [searchParams] = useSearchParams();
    const requestedSection = searchParams.get("section");
    const activeSection = ADMIN_SECTIONS.some(({ id }) => id === requestedSection) ? requestedSection : "analytics";
    const [products, setProducts] = useState([]);
    const [orders, setOrders] = useState([]);
    const [analytics, setAnalytics] = useState(null);
    const [from, setFrom] = useState(() => dateOffsetIndia(29));
    const [to, setTo] = useState(todayIndia);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [search, setSearch] = useState("");
    const [orderDatePreset, setOrderDatePreset] = useState("all");
    const [customOrderFrom, setCustomOrderFrom] = useState("");
    const [customOrderTo, setCustomOrderTo] = useState("");
    const [orderStatusFilter, setOrderStatusFilter] = useState("all");
    const [productForm, setProductForm] = useState(EMPTY_PRODUCT);
    const [editingId, setEditingId] = useState("");
    const [imageFile, setImageFile] = useState(null);
    const [documentOrderId, setDocumentOrderId] = useState("");
    const [resendingInvoiceId, setResendingInvoiceId] = useState("");
    const [shiprocketOrderId, setShiprocketOrderId] = useState("");
    const [serviceabilityDrafts, setServiceabilityDrafts] = useState({});
    const [trackingSyncOrderId, setTrackingSyncOrderId] = useState("");
    const [testShipmentOrderId, setTestShipmentOrderId] = useState("");

    useEffect(() => {
        if (!session?.token || session.user.role !== "admin") return undefined;
        let active = true;
        Promise.all([
            request("/api/products/admin", session.token),
            request("/api/orders", session.token),
            request(`/api/orders/admin/analytics?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, session.token),
        ])
            .then(([savedProducts, orderData, stats]) => {
                if (!active) return;
                setProducts(Array.isArray(savedProducts) ? savedProducts : []);
                setOrders(Array.isArray(orderData.orders) ? orderData.orders : []);
                setAnalytics(stats);
            })
            .catch((loadError) => { if (active) setError(loadError.message || "The admin dashboard could not be loaded."); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [session?.token, session?.user?.role, from, to]);

    useEffect(() => {
        if (!session?.token || session.user.role !== "admin") return undefined;
        let active = true;
        let inFlight = false;
        const timer = window.setInterval(async () => {
            if (!active || inFlight || document.visibilityState !== "visible") return;
            inFlight = true;
            try {
                const [ordersResult, analyticsResult] = await Promise.allSettled([
                    request("/api/orders", session.token),
                    request("/api/orders/admin/analytics?from=" + encodeURIComponent(from) + "&to=" + encodeURIComponent(to), session.token),
                ]);
                if (!active) return;
                if (ordersResult.status === "fulfilled") {
                    setOrders(Array.isArray(ordersResult.value.orders) ? ordersResult.value.orders : []);
                }
                if (analyticsResult.status === "fulfilled") setAnalytics(analyticsResult.value);
            } finally {
                inFlight = false;
            }
        }, 30000);
        return () => {
            active = false;
            window.clearInterval(timer);
        };
    }, [session?.token, session?.user?.role, from, to]);

    const orderDateStart = orderDatePreset === "today" ? todayIndia()
        : orderDatePreset === "7days" ? dateOffsetIndia(6)
            : orderDatePreset === "30days" ? dateOffsetIndia(29)
                : orderDatePreset === "custom" ? customOrderFrom : "";
    const orderDateEnd = orderDatePreset === "custom" ? customOrderTo : orderDatePreset === "all" ? "" : todayIndia();
    const visibleOrders = useMemo(() => {
        const term = search.trim().toLowerCase();
        return orders.filter((order) => {
            const orderDate = dateInIndia(order.createdAt);
            const status = LEGACY_ORDER_STATUS_MAP[order.orderStatus] || order.orderStatus || "pending";
            if (orderDateStart && (!orderDate || orderDate < orderDateStart)) return false;
            if (orderDateEnd && (!orderDate || orderDate > orderDateEnd)) return false;
            if (orderStatusFilter !== "all" && status !== orderStatusFilter) return false;
            if (!term) return true;
            return [
                order._id, order.invoiceNumber, order.user?.name, order.user?.email, order.shippingAddress?.name,
                order.shippingAddress?.phone, order.orderStatus, order.paymentStatus,
            ].some((value) => String(value || "").toLowerCase().includes(term));
        });
    }, [orders, search, orderDateStart, orderDateEnd, orderStatusFilter]);
    const groupedVisibleOrders = useMemo(() => {
        const sorted = [...visibleOrders].sort((left, right) => new Date(right.createdAt || 0) - new Date(left.createdAt || 0));
        const groups = new Map();
        sorted.forEach((order) => {
            const date = dateInIndia(order.createdAt) || "unknown";
            if (!groups.has(date)) groups.set(date, []);
            groups.get(date).push(order);
        });
        return Array.from(groups, ([date, dayOrders]) => ({ date, orders: dayOrders }));
    }, [visibleOrders]);

    if (!session) return <Navigate to="/profile" replace state={{ authMode: "login", returnTo: "/admin" }} />;
    if (session.user.role !== "admin") return <Navigate to="/profile" replace />;

    function updateProductField(event) {
        const { name, value } = event.target;
        setProductForm((current) => ({ ...current, [name]: value }));
    }

    function updateAnalyticsDate(setter, value) {
        setLoading(true);
        setError("");
        setter(value);
    }

    function editProduct(product) {
        setEditingId(String(product._id));
        setProductForm({
            name: product.name || "", description: product.description || "", price: String(product.price ?? ""),
            category: product.category || "", stock: String(product.stock ?? 0), imageUrl: product.imageUrl || "",
            hsnCode: product.hsnCode || "3401", gstRate: String(product.gstRate ?? 5),
            benefitsText: (product.benefits || []).map(({ ingredient, effect }) => `${ingredient} | ${effect}`).join("\n"),
            galleryImagesText: (product.galleryImages || []).join("\n"),
        });
        setImageFile(null);
        setNotice("");
        setError("");
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    function resetProductForm() {
        setEditingId("");
        setProductForm(EMPTY_PRODUCT);
        setImageFile(null);
    }

    async function saveProduct(event) {
        event.preventDefault();
        setError("");
        setNotice("");
        if (!editingId && !imageFile) {
            setError("Choose a product image to upload to Cloudinary.");
            return;
        }
        if (imageFile && imageFile.size > 5 * 1024 * 1024) {
            setError("Product images must be 5 MB or smaller.");
            return;
        }
        const benefits = productForm.benefitsText.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
            const separator = line.indexOf("|");
            return separator < 0 ? null : { ingredient: line.slice(0, separator).trim(), effect: line.slice(separator + 1).trim() };
        });
        if (benefits.length > 12 || benefits.some((item) => !item?.ingredient || !item?.effect || item.ingredient.length > 100 || item.effect.length > 350)) {
            setError("Enter up to 12 benefits, one per line, as Ingredient | What it does.");
            return;
        }
        const galleryImages = productForm.galleryImagesText.split("\n").map((line) => line.trim()).filter(Boolean);
        if (galleryImages.length > 6) { setError("Add up to 6 gallery image URLs."); return; }
        setSaving(true);
        const body = new FormData();
        Object.entries(productForm).filter(([key]) => key !== "benefitsText" && key !== "galleryImagesText").forEach(([key, value]) => body.append(key, value));
        body.append("benefits", JSON.stringify(benefits));
        body.append("galleryImages", JSON.stringify(galleryImages));
        if (imageFile) body.append("image", imageFile);
        try {
            await request(editingId ? `/api/products/${editingId}` : "/api/products", session.token, {
                method: editingId ? "PUT" : "POST", body,
            });
            invalidateProductsCache();
            setProductForm(EMPTY_PRODUCT);
            setEditingId("");
            setImageFile(null);
            const freshProducts = await request("/api/products/admin", session.token);
            setProducts(Array.isArray(freshProducts) ? freshProducts : []);
            setNotice(editingId ? "Product updated." : "Product created and added to the shop.");
        } catch (saveError) {
            setError(saveError.message || "Product could not be saved.");
        } finally {
            setSaving(false);
        }
    }

    async function deleteProduct(product) {
        if (!window.confirm(`Remove “${product.name}” from the shop? Existing order records will remain and inventory can be restored later.`)) return;
        setError("");
        setNotice("");
        try {
            await request(`/api/products/${product._id}`, session.token, { method: "DELETE" });
            invalidateProductsCache();
            setProducts((current) => current.filter((item) => item._id !== product._id));
            setNotice(`${product.name} was removed from the shop.`);
            if (editingId === String(product._id)) resetProductForm();
        } catch (deleteError) {
            setError(deleteError.message || "Product could not be deleted.");
        }
    }

    async function restoreProduct(product) {
        setError("");
        setNotice("");
        try {
            await request(`/api/products/${product._id}/restore`, session.token, { method: "PATCH" });
            invalidateProductsCache();
            setProducts((current) => current.map((item) => item._id === product._id ? { ...item, isActive: true } : item));
            setNotice(`${product.name} is visible in the shop again.`);
        } catch (restoreError) {
            setError(restoreError.message || "Product could not be restored.");
        }
    }

    async function changeOrderStatus(order, status) {
        setError("");
        setNotice("");
        try {
            const data = await request(`/api/orders/${order._id}/status`, session.token, { method: "PATCH", body: { status } });
            setOrders((current) => current.map((item) => item._id === order._id ? { ...item, ...data.order } : item));
            setNotice(`Order #${String(order._id).slice(-8)} moved to ${formatStatus(status)}.`);
        } catch (statusError) {
            setError(statusError.message || "Order status could not be updated.");
        }
    }

    async function cancelOrder(order) {
        const paid = order.paymentStatus === "paid";
        const amount = formatINR(order.amount);
        const message = paid
            ? `Cancel order #${String(order._id).slice(-8)} and request a full Razorpay refund of ${amount}?`
            : `Cancel unpaid order #${String(order._id).slice(-8)}?`;
        if (!window.confirm(message)) return;
        setError("");
        setNotice("");
        try {
            const result = await request(`/api/orders/${order._id}/cancel`, session.token, {
                method: "POST", body: { reason: "Cancelled by store administrator" },
            });
            setNotice(result.message || "Order cancellation was updated.");
            await reloadDashboard();
        } catch (cancelError) {
            setError(cancelError.message || "Order could not be cancelled.");
        }
    }

    async function reconcileRefund(order) {
        setError("");
        setNotice("");
        try {
            const result = await request(`/api/orders/${order._id}/reconcile-refund`, session.token, { method: "POST" });
            setNotice(result.message || "Refund status refreshed.");
            await reloadDashboard();
        } catch (refundError) {
            setError(refundError.message || "Refund status could not be refreshed.");
        }
    }

    async function downloadOrderDocument(order, kind) {
        setError("");
        setNotice("");
        setDocumentOrderId(`${order._id}:${kind}`);
        const path = kind === "invoice"
            ? `/api/invoices/order/${order._id}/pdf`
            : `/api/invoices/admin/order/${order._id}/packing-slip.pdf`;
        try {
            const response = await fetch(`${API_BASE_URL}${path}`, { headers: { Authorization: `Bearer ${session.token}` } });
            if (!response.ok) {
                const data = await response.json().catch(() => ({}));
                throw new Error(data.message || `Document download failed (${response.status}).`);
            }
            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = kind === "invoice"
                ? `${String(order.invoiceNumber || `invoice-${order._id}`).replace(/[^A-Za-z0-9_-]/g, "_")}.pdf`
                : `packing-slip-${order._id}.pdf`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);
            if (kind === "invoice" && !order.invoiceNumber) await reloadDashboard();
            setNotice(kind === "invoice" ? "GST invoice downloaded." : "Packing slip downloaded.");
        } catch (downloadError) {
            setError(downloadError.message || "The document could not be downloaded.");
        } finally {
            setDocumentOrderId("");
        }
    }

    async function resendInvoice(order) {
        setError("");
        setNotice("");
        setResendingInvoiceId(String(order._id));
        try {
            const result = await request(`/api/invoices/admin/order/${order._id}/resend`, session.token, { method: "POST" });
            setNotice(result.message || "Invoice email sent.");
        } catch (emailError) {
            setError(emailError.message || "Invoice email could not be sent.");
        } finally {
            setResendingInvoiceId("");
        }
    }

    async function checkShiprocketCouriers(order) {
        const weightKg = window.prompt("Parcel weight in kg (weigh the packed parcel; do not estimate):");
        if (weightKg === null || !weightKg.trim()) return;
        const lengthCm = window.prompt("Packed parcel length in cm:");
        if (lengthCm === null || !lengthCm.trim()) return;
        const breadthCm = window.prompt("Packed parcel breadth in cm:");
        if (breadthCm === null || !breadthCm.trim()) return;
        const heightCm = window.prompt("Packed parcel height in cm:");
        if (heightCm === null || !heightCm.trim()) return;
        setError("");
        setNotice("");
        setShiprocketOrderId(String(order._id));
        try {
            const dimensions = { weightKg, lengthCm, breadthCm, heightCm };
            const result = await request(`/api/invoices/admin/order/${order._id}/shiprocket/serviceability`, session.token, {
                method: "POST", body: dimensions,
            });
            setServiceabilityDrafts((current) => ({
                ...current,
                [order._id]: { ...dimensions, couriers: result.couriers || [], courierId: result.couriers?.[0]?.courierId || "" },
            }));
            setNotice(`${result.couriers?.length || 0} prepaid courier option(s) found. Choose one before creating a carrier order.`);
        } catch (shiprocketError) {
            setError(shiprocketError.message || "Shiprocket courier serviceability could not be checked.");
        } finally {
            setShiprocketOrderId("");
        }
    }

    async function createShiprocketLabel(order) {
        const draft = serviceabilityDrafts[order._id];
        if (!draft?.courierId) { setError("Check courier serviceability and choose a courier first."); return; }
        const hasExistingShipment = Boolean(order.shipment?.shipmentId);
        const confirmation = hasExistingShipment
            ? order.shipment?.awb
                ? "This retries label generation for the existing Shiprocket shipment. It will not create another Shiprocket order. Continue?"
                : "This retries AWB assignment for the existing Shiprocket shipment. It will not create another Shiprocket order. A real courier booking may be created. Continue?"
            : "This creates a live Shiprocket order, assigns an AWB, and generates a label for this paid order. Pickup is scheduled only if the separate store approval gate is enabled. Continue?";
        if (!window.confirm(confirmation)) return;
        setError("");
        setNotice("");
        setShiprocketOrderId(String(order._id));
        try {
            const result = await request(`/api/invoices/admin/order/${order._id}/shiprocket`, session.token, {
                method: "POST", body: { ...draft, courierId: draft.courierId },
            });
            setOrders((current) => current.map((item) => item._id === order._id ? { ...item, ...result.order } : item));
            setServiceabilityDrafts((current) => { const next = { ...current }; delete next[order._id]; return next; });
            setNotice(result.message || "Shiprocket AWB and label are ready. The parcel is not dispatched until pickup is confirmed.");
        } catch (shiprocketError) {
            setError(shiprocketError.message || "Shiprocket could not prepare this shipment.");
            await reloadDashboard();
        } finally {
            setShiprocketOrderId("");
        }
    }

    async function syncShipmentTracking(order) {
        setError("");
        setNotice("");
        setTrackingSyncOrderId(String(order._id));
        try {
            const result = await request(`/api/orders/admin/${order._id}/tracking/sync`, session.token, { method: "POST" });
            setOrders((current) => current.map((item) => item._id === order._id ? { ...item, ...result.order } : item));
            setNotice(`Tracking synchronized. ${result.addedEvents || 0} new event(s).`);
        } catch (syncError) {
            setError(syncError.message || "Tracking could not be synchronized.");
            await reloadDashboard();
        } finally {
            setTrackingSyncOrderId("");
        }
    }

    async function advanceTestShipment(order) {
        const currentIndex = TEST_SHIPMENT_STEPS.findIndex(([status]) => status === order.shipment?.status);
        const nextStep = TEST_SHIPMENT_STEPS[currentIndex + 1];
        if (!nextStep) return;
        setError("");
        setNotice("");
        setTestShipmentOrderId(String(order._id));
        try {
            const result = await request(`/api/orders/admin/${order._id}/test-shipment`, session.token, {
                method: "PATCH",
                body: { status: nextStep[0] },
            });
            setOrders((current) => current.map((item) => String(item._id) === String(order._id) ? { ...result.order, user: item.user } : item));
            setNotice(`Local test shipment updated: ${nextStep[1]}.`);
        } catch (shipmentError) {
            setError(shipmentError.message || "The simulated shipment could not be updated.");
        } finally {
            setTestShipmentOrderId("");
        }
    }

    async function requestShipmentPickup(order) {
        if (!window.confirm(`Send a courier pickup request for order #${String(order._id).slice(-8)}? Shiprocket will arrange pickup for the saved AWB.`)) return;
        setError("");
        setNotice("");
        setShiprocketOrderId(String(order._id));
        try {
            const result = await request(`/api/orders/admin/${order._id}/shipping/pickup`, session.token, { method: "POST" });
            setOrders((current) => current.map((item) => item._id === order._id ? { ...item, ...result.order } : item));
            setNotice("Pickup request was accepted. The order remains undispatched until Shiprocket confirms courier handover.");
        } catch (pickupError) {
            setError(pickupError.message || "Pickup could not be requested.");
            await reloadDashboard();
        } finally {
            setShiprocketOrderId("");
        }
    }

    async function createShipmentDocument(order, kind) {
        const labels = { manifest: "manifest", invoice: "carrier invoice" };
        setError("");
        setNotice("");
        try {
            const result = await request(`/api/orders/admin/${order._id}/shipping/${kind}`, session.token, { method: "POST" });
            setOrders((current) => current.map((item) => item._id === order._id ? { ...item, ...result.order } : item));
            setNotice(`Shiprocket ${labels[kind]} generated.`);
        } catch (documentError) {
            setError(documentError.message || `Shiprocket ${labels[kind]} could not be generated.`);
        }
    }

    async function cancelCarrierShipment(order) {
        if (!window.confirm(`Request cancellation of the Shiprocket AWB for order #${String(order._id).slice(-8)}? This only works before courier pickup.`)) return;
        setError("");
        setNotice("");
        try {
            const result = await request(`/api/orders/admin/${order._id}/shipping/cancel`, session.token, { method: "POST" });
            setOrders((current) => current.map((item) => item._id === order._id ? { ...item, ...result.order } : item));
            setNotice("Shipment cancellation was accepted by Shiprocket.");
        } catch (cancelError) {
            setError(cancelError.message || "Shipment cancellation could not be confirmed.");
        }
    }

    async function reloadDashboard() {
        try {
            const [orderData, stats] = await Promise.all([
                request("/api/orders", session.token),
                request(`/api/orders/admin/analytics?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, session.token),
            ]);
            setOrders(Array.isArray(orderData.orders) ? orderData.orders : []);
            setAnalytics(stats);
        } catch (loadError) {
            setError(loadError.message || "The dashboard could not refresh.");
        }
    }

    const summary = analytics?.summary || {};
    const maxDailyRevenue = Math.max(1, ...(analytics?.daily || []).map((day) => Number(day.netRevenuePaise) || 0));

    return (
        <main className="min-h-screen bg-[#f7f6f3] px-4 py-8 text-[#292929] sm:px-7 lg:px-10">
            <div className="mx-auto max-w-7xl">
                <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <p className="text-[10px] font-bold tracking-[.2em] text-[#b36a1c]">INZEMT STORE MANAGEMENT</p>
                        <h1 className="mt-2 text-3xl font-semibold">Admin dashboard</h1>
                        <p className="mt-1 text-sm text-[#817a72]">Signed in as {session.user.name} · {session.user.email}</p>
                    </div>
                    <Link to="/shop" className="rounded-lg border border-[#d8d1c8] bg-white px-4 py-2.5 text-sm font-semibold hover:border-[#FB9F36]">View storefront</Link>
                </header>

                <nav aria-label="Admin sections" className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {ADMIN_SECTIONS.map((item) => {
                        const selected = activeSection === item.id;
                        return <Link key={item.id} to={`/admin?section=${item.id}`} aria-current={selected ? "page" : undefined} className={`rounded-xl border p-4 transition-colors ${selected ? "border-[#f6d4ab] bg-[#fff8ef] shadow-sm" : "border-[#eee8de] bg-white hover:border-[#f6d4ab]"}`}>
                            <span className="block text-sm font-semibold">{item.title}</span>
                            <span className="mt-1 block text-xs leading-5 text-[#817a72]">{item.description}</span>
                        </Link>;
                    })}
                </nav>

                {error && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
                {notice && <p role="status" className="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">{notice}</p>}

                {activeSection === "reviews" && <ReviewModeration token={session.token} />}

                {activeSection === "analytics" && <section aria-labelledby="analytics-title" className="mb-10">
                    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                        <div><h2 id="analytics-title" className="text-xl font-semibold">Sales & order analytics</h2><p className="mt-1 text-xs text-[#817a72]">Revenue is captured payments minus completed refunds.</p></div>
                        <div className="flex flex-wrap items-center gap-2 text-xs"><label>From <input type="date" value={from} max={to} onChange={(event) => updateAnalyticsDate(setFrom, event.target.value)} className="ml-1 rounded border border-[#d8d1c8] bg-white px-2 py-2" /></label><label>To <input type="date" value={to} min={from} max={todayIndia()} onChange={(event) => updateAnalyticsDate(setTo, event.target.value)} className="ml-1 rounded border border-[#d8d1c8] bg-white px-2 py-2" /></label></div>
                    </div>
                    {loading ? <p className="rounded-xl bg-white p-5 text-sm text-[#817a72]">Loading store metrics…</p> : (
                        <>
                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
                                <StatCard label="Orders" value={summary.totalOrders || 0} />
                                <StatCard label="Paid orders" value={summary.paidOrders || 0} detail={(summary.totalOrders ? ((Number(summary.paidOrders) || 0) / summary.totalOrders * 100).toFixed(1) : "0.0") + "% of orders"} tone="orange" />
                                <StatCard label="Cancelled" value={summary.cancelledOrders || 0} tone="red" />
                                <StatCard label="Awaiting payment" value={summary.pendingOrders || 0} />
                                <StatCard label="Captured" value={formatINR(summary.capturedAmountPaise)} detail="Payments received" />
                                <StatCard label="Avg. paid order" value={formatINR(summary.averagePaidOrderPaise)} />
                                <StatCard label="Net revenue" value={formatINR(summary.netRevenuePaise)} detail="After processed refunds" tone="orange" />
                                <StatCard label="Refunded" value={formatINR(summary.refundedAmountPaise)} detail="Completed refunds" tone="red" />
                            </div>
                            <AdminAnalyticsCharts analytics={analytics} />
                            <div className="mt-4 rounded-xl border border-[#eee8de] bg-white p-4 shadow-sm">
                                <h3 className="font-semibold">Daily orders and revenue</h3>
                                {!analytics?.daily?.length ? <p className="mt-3 text-sm text-[#817a72]">No orders in this date range.</p> : (
                                    <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[560px] text-left text-xs"><thead className="text-[#817a72]"><tr><th className="pb-2">Date</th><th className="pb-2">Orders</th><th className="pb-2">Paid</th><th className="pb-2">Cancelled</th><th className="pb-2">Net revenue</th><th className="w-1/4 pb-2">Revenue chart</th></tr></thead><tbody>{analytics.daily.map((day) => <tr key={day.date} className="border-t border-[#f0ece6]"><td className="py-2.5 font-medium">{day.date}</td><td>{day.orders}</td><td>{day.paid}</td><td>{day.cancelled}</td><td>{formatINR(day.netRevenuePaise)}</td><td><div className="h-2 rounded-full bg-[#f3eee7]"><div className="h-2 rounded-full bg-[#FB9F36]" style={{ width: `${Math.max(2, (day.netRevenuePaise / maxDailyRevenue) * 100)}%` }} /></div></td></tr>)}</tbody></table></div>
                                )}
                            </div>
                        </>
                    )}
                </section>}

                {activeSection === "products" && <section aria-labelledby="products-title" className="mb-10">
                    <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h2 id="products-title" className="text-xl font-semibold">Products & inventory</h2><p className="mt-1 text-xs text-[#817a72]">Prices are entered in rupees; checkout totals are calculated from saved products.</p></div><span className="rounded-full bg-white px-3 py-1.5 text-xs text-[#6b665f]">{products.length} products</span></div>
                    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,360px)]">
                        <div className="overflow-hidden rounded-xl border border-[#eee8de] bg-white shadow-sm">
                            {loading ? <p className="p-5 text-sm text-[#817a72]">Loading products…</p> : products.length === 0 ? <p className="p-5 text-sm text-[#817a72]">No products yet. Add your first item from the form.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="bg-[#faf8f4] text-[11px] uppercase tracking-wide text-[#817a72]"><tr><th className="px-4 py-3">Product</th><th className="px-3 py-3">Price</th><th className="px-3 py-3">Stock</th><th className="px-3 py-3">Category</th><th className="px-4 py-3 text-right">Actions</th></tr></thead><tbody>{products.map((product) => <tr key={product._id} className="border-t border-[#f0ece6]"><td className="px-4 py-3"><div className="flex items-center gap-3"><img src={product.imageUrl} alt="" className="h-12 w-12 rounded bg-[#f8f6f2] object-contain" /><span className="min-w-0"><strong className="block max-w-64 truncate text-xs">{product.name}{product.isActive === false ? " · hidden" : ""}</strong><small className="block max-w-64 truncate text-[10px] text-[#817a72]">{product.description}</small></span></div></td><td className="px-3 py-3 text-xs">{formatINR(Math.round(Number(product.price) * 100))}</td><td className="px-3 py-3"><span className={Number(product.stock) < 5 ? "rounded-full bg-amber-50 px-2 py-1 text-xs text-amber-800" : "text-xs"}>{product.stock}</span></td><td className="px-3 py-3 text-xs">{product.category}</td><td className="px-4 py-3"><div className="flex justify-end gap-2"><button type="button" onClick={() => editProduct(product)} className="rounded border border-[#d8d1c8] px-2.5 py-1.5 text-xs font-semibold hover:border-[#FB9F36]">Edit / stock</button>{product.isActive === false ? <button type="button" onClick={() => restoreProduct(product)} className="rounded border border-green-200 px-2.5 py-1.5 text-xs font-semibold text-green-700 hover:bg-green-50">Restore</button> : <button type="button" onClick={() => deleteProduct(product)} className="rounded border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50">Remove</button>}</div></td></tr>)}</tbody></table></div>}
                        </div>
                        <form onSubmit={saveProduct} className="space-y-3 rounded-xl border border-[#eee8de] bg-white p-4 shadow-sm">
                            <h3 className="font-semibold">{editingId ? "Edit product" : "Create product"}</h3>
                            <label className="block text-xs font-medium">Product name<input name="name" value={productForm.name} onChange={updateProductField} required maxLength={160} className="mt-1 w-full rounded border border-[#d8d1c8] px-3 py-2.5 text-sm" /></label>
                            <label className="block text-xs font-medium">Description<textarea name="description" value={productForm.description} onChange={updateProductField} required maxLength={2000} rows={3} className="mt-1 w-full resize-y rounded border border-[#d8d1c8] px-3 py-2.5 text-sm" /></label>
                            <label className="block text-xs font-medium">Ingredients & benefits<textarea name="benefitsText" value={productForm.benefitsText} onChange={updateProductField} rows={4} maxLength={5600} placeholder="Ingredient | What it does" className="mt-1 w-full resize-y rounded border border-[#d8d1c8] px-3 py-2.5 text-sm" /><span className="mt-1 block font-normal text-[#817a72]">One verified ingredient and its effect per line, separated by |. Leave blank when details are unavailable.</span></label>
                            <label className="block text-xs font-medium">Additional gallery images<textarea name="galleryImagesText" value={productForm.galleryImagesText} onChange={updateProductField} rows={3} maxLength={12300} placeholder="One Cloudinary image URL per line" className="mt-1 w-full resize-y rounded border border-[#d8d1c8] px-3 py-2.5 text-sm" /><span className="mt-1 block font-normal text-[#817a72]">Add up to 6 images from this account’s Cloudinary library.</span></label>
                            <div className="grid grid-cols-2 gap-3"><label className="block text-xs font-medium">Price (₹)<input type="number" name="price" value={productForm.price} onChange={updateProductField} required min="1" step="0.01" className="mt-1 w-full rounded border border-[#d8d1c8] px-3 py-2.5 text-sm" /></label><label className="block text-xs font-medium">Stock quantity<input type="number" name="stock" value={productForm.stock} onChange={updateProductField} required min="0" max="1000000" step="1" className="mt-1 w-full rounded border border-[#d8d1c8] px-3 py-2.5 text-sm" /></label></div>
                            <label className="block text-xs font-medium">Category<input name="category" value={productForm.category} onChange={updateProductField} required maxLength={120} className="mt-1 w-full rounded border border-[#d8d1c8] px-3 py-2.5 text-sm" /></label>
                            <div className="grid grid-cols-2 gap-3"><label className="block text-xs font-medium">HSN code<input name="hsnCode" value={productForm.hsnCode} onChange={updateProductField} required inputMode="numeric" pattern="[0-9]{4,8}" maxLength={8} className="mt-1 w-full rounded border border-[#d8d1c8] px-3 py-2.5 text-sm" /></label><label className="block text-xs font-medium">GST rate (%)<input type="number" name="gstRate" value={productForm.gstRate} onChange={updateProductField} required min="0" max="100" step="0.01" className="mt-1 w-full rounded border border-[#d8d1c8] px-3 py-2.5 text-sm" /></label></div>
                            <p className="text-[10px] leading-4 text-[#817a72]">Current skin/bath soap bars use HSN 3401 at 5%. Check the correct classification before adding other goods.</p>
                            {editingId && productForm.imageUrl && <div className="flex items-center gap-3 rounded border border-[#eee8de] bg-[#faf8f4] p-2"><img src={productForm.imageUrl} alt="Current product" className="h-12 w-12 rounded object-contain" /><span className="text-xs text-[#6b665f]">Current product image</span></div>}
                            <label className="block text-xs font-medium">{editingId ? "Replace product image (optional)" : "Product image"}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" required={!editingId} onChange={(event) => { const file = event.target.files?.[0] || null; if (file && file.size > 5 * 1024 * 1024) { event.target.value = ""; setImageFile(null); setError("Product images must be 5 MB or smaller."); return; } setImageFile(file); setError(""); }} className="mt-1 block w-full text-xs" /><span className="mt-1 block font-normal text-[#817a72]">Upload JPEG, PNG, WebP, or AVIF up to 5 MB. The backend stores it in Cloudinary `inzemt/products` and saves the secure URL with this product.</span></label>
                            <div className="flex gap-2 pt-1"><button type="submit" disabled={saving} className="min-h-10 flex-1 rounded bg-[#292929] px-4 text-sm font-semibold text-white hover:bg-[#e98b22] disabled:opacity-60">{saving ? "Saving…" : editingId ? "Save changes" : "Create product"}</button>{editingId && <button type="button" onClick={resetProductForm} className="rounded border border-[#d8d1c8] px-3 text-sm">Cancel</button>}</div>
                        </form>
                    </div>
                </section>}

                {activeSection === "orders" && <section aria-labelledby="orders-title" className="mb-10">
                    <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h2 id="orders-title" className="text-xl font-semibold">Orders & fulfilment</h2><p className="mt-1 text-xs text-[#817a72]">Filter the latest {orders.length} loaded orders by placed date and status. Paid cancellations request a full Razorpay refund.</p></div><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search order, customer, status…" className="w-full max-w-sm rounded-lg border border-[#d8d1c8] bg-white px-3 py-2.5 text-sm" /></div>
                    <div className="mb-4 rounded-xl border border-[#eee8de] bg-white p-4 shadow-sm">
                        <div role="group" aria-label="Filter orders by date" className="flex flex-wrap items-center gap-2">
                            <span className="mr-1 text-xs font-semibold">Order date</span>
                            {ORDER_DATE_PRESETS.map(({ id, label }) => <button key={id} type="button" aria-pressed={orderDatePreset === id} onClick={() => setOrderDatePreset(id)} className={`rounded-full border px-3 py-2 text-xs font-medium transition-colors ${orderDatePreset === id ? "border-[#e9a24c] bg-[#fff5e8] text-[#774510]" : "border-[#e5dfd6] text-[#625c54] hover:border-[#e9a24c]"}`}>{label}</button>)}
                        </div>
                        {orderDatePreset === "custom" && <div className="mt-3 flex flex-wrap gap-3">
                            <label className="text-xs font-medium">From <input type="date" value={customOrderFrom} max={customOrderTo || todayIndia()} onChange={(event) => setCustomOrderFrom(event.target.value)} className="ml-1 rounded border border-[#d8d1c8] bg-white px-2 py-2" /></label>
                            <label className="text-xs font-medium">To <input type="date" value={customOrderTo} min={customOrderFrom || undefined} max={todayIndia()} onChange={(event) => setCustomOrderTo(event.target.value)} className="ml-1 rounded border border-[#d8d1c8] bg-white px-2 py-2" /></label>
                        </div>}
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                            <label className="text-xs font-medium">Order status <select value={orderStatusFilter} onChange={(event) => setOrderStatusFilter(event.target.value)} className="ml-1 rounded border border-[#d8d1c8] bg-white px-3 py-2"><option value="all">All statuses</option>{ORDER_STATUSES.map((status) => <option key={status} value={status}>{formatStatus(status)}</option>)}</select></label>
                            <p className="text-xs text-[#817a72]" aria-live="polite">Showing {visibleOrders.length} of {orders.length} loaded orders</p>
                        </div>
                    </div>
                    {loading ? <p className="rounded-xl bg-white p-5 text-sm text-[#817a72]">Loading orders…</p> : visibleOrders.length === 0 ? <p className="rounded-xl border border-[#eee8de] bg-white p-5 text-sm text-[#817a72]">No orders match this search.</p> : <div className="space-y-6">{groupedVisibleOrders.map(({ date, orders: dayOrders }) => <section key={date} aria-label={date === "unknown" ? "Orders with no date" : `Orders from ${formatOrderDateHeading(date)}`}>
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-[#e8e1d7] pb-2"><h3 className="text-sm font-semibold">{date === "unknown" ? "Date unavailable" : formatOrderDateHeading(date)}</h3><span className="text-xs text-[#817a72]">{dayOrders.length} {dayOrders.length === 1 ? "order" : "orders"}</span></div>
                        <div className="space-y-3">{dayOrders.map((order) => {
                        const customerName = order.user?.name || order.shippingAddress?.name || "Customer";
                        const testOrder = order.paymentProvider === "test";
                        const retryRefund = order.paymentStatus === "paid" && order.orderStatus === "cancelled" && order.refundStatus === "failed";
                        const dispatched = ["shipped", "out_for_delivery", "delivered", "fulfilled"].includes(order.orderStatus);
                        const canCancel = !testOrder && !dispatched && (retryRefund || (order.orderStatus !== "cancelled" && order.refundStatus !== "pending" && order.refundStatus !== "processed"));
                        const canFulfill = order.paymentStatus === "paid" && !testOrder;
                        const selectedFulfillmentStatus = LEGACY_ORDER_STATUS_MAP[order.orderStatus] || order.orderStatus || "pending";
                        const statusTone = selectedFulfillmentStatus === "delivered" ? "bg-green-100 text-green-800" : selectedFulfillmentStatus === "cancelled" ? "bg-red-100 text-red-800" : selectedFulfillmentStatus === "shipped" ? "bg-blue-100 text-blue-800" : "bg-amber-100 text-amber-900";
                        const terminalOrder = testOrder || ["delivered", "fulfilled", "cancelled"].includes(order.orderStatus);
                        const shipmentDraft = serviceabilityDrafts[order._id];
                        const testShipmentIndex = TEST_SHIPMENT_STEPS.findIndex(([status]) => status === order.shipment?.status);
                        const nextTestShipmentStep = TEST_SHIPMENT_STEPS[testShipmentIndex + 1];
                        return <article key={order._id} className="rounded-xl border border-[#eee8de] bg-white p-4 shadow-sm">
                            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#eee8de] pb-3"><div><p className="text-[10px] font-semibold uppercase tracking-wide text-[#817a72]">Order #{String(order._id).slice(-8)}<span className={`ml-2 rounded-full px-2 py-1 text-[9px] font-semibold capitalize ${statusTone}`}>{formatStatus(selectedFulfillmentStatus)}</span>{testOrder && <span className="ml-2 rounded-full bg-amber-100 px-2 py-1 text-[9px] font-bold uppercase text-amber-900">Local test</span>}</p><p className="mt-1 text-sm font-semibold">{customerName}</p><p className="text-xs text-[#817a72]">{order.user?.email || order.shippingAddress?.email || ""} {order.createdAt ? `· ${new Date(order.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}` : ""}</p></div><div className="text-right"><strong className="text-base">{formatINR(order.amount)}</strong><p className="mt-1 text-xs capitalize text-[#817a72]">Payment: {order.paymentStatus === "failed" ? "failed" : `${formatStatus(order.paymentStatus)}${testOrder ? " (test)" : ""}`}{order.refundStatus && order.refundStatus !== "none" ? ` · refund ${formatStatus(order.refundStatus)}` : ""}</p></div></div>
                            {testOrder && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Test order: no real payment, stock change, customer email, invoice, or courier booking was made.</p>}
                            {order.razorpayPaymentId && <p className="mt-2 break-all text-xs text-[#6b665f]">Payment ID: <strong className="font-medium text-[#34312d]">{order.razorpayPaymentId}</strong></p>}{order.paymentMethod && <p className="mt-1 text-xs text-[#6b665f]">Method: <strong className="capitalize text-[#34312d]">{formatStatus(order.paymentMethod)}</strong></p>}{order.paymentReference && <p className="mt-1 break-all text-xs text-[#6b665f]">{referenceLabel(order.paymentReferenceType)}: <strong className="font-medium text-[#34312d]">{order.paymentReference}</strong></p>}{order.refundReference && <p className="mt-1 break-all text-xs text-[#6b665f]">Refund {referenceLabel(order.refundReferenceType)}: <strong className="font-medium text-[#34312d]">{order.refundReference}</strong></p>}<div className="grid gap-4 py-3 text-xs md:grid-cols-[1fr_1fr_auto]"><div><p className="font-semibold">Items</p><ul className="mt-1 space-y-1 text-[#6b665f]">{(order.items || []).map((item, index) => <li key={`${item.product}-${index}`}>{item.name} × {item.quantity} — {formatINR(Math.round(Number(item.price) * Number(item.quantity) * 100))}</li>)}</ul></div><div><p className="font-semibold">Delivery address</p><p className="mt-1 leading-5 text-[#6b665f]">{[order.shippingAddress?.phone, order.shippingAddress?.address, order.shippingAddress?.landmark, order.shippingAddress?.city, order.shippingAddress?.state, order.shippingAddress?.postalCode].filter(Boolean).join(", ")}</p></div><div className="flex flex-col items-stretch gap-2 md:items-end"><label className="text-[10px] font-medium text-[#817a72]">Fulfilment status<select value={selectedFulfillmentStatus} onChange={(event) => event.target.value === "cancelled" ? cancelOrder(order) : changeOrderStatus(order, event.target.value)} disabled={terminalOrder} className="mt-1 block w-full rounded border border-[#d8d1c8] bg-white px-2 py-2 text-xs text-[#292929] disabled:opacity-60">{ORDER_STATUSES.map((status) => <option key={status} value={status} disabled={(["shipped", "delivered"].includes(status)) || (status === "cancelled" && order.paymentStatus === "paid")}>{formatStatus(status)}</option>)}</select></label>{order.orderStatus !== "cancelled" && <p className="max-w-48 text-[10px] leading-4 text-[#817a72]">Dispatch and delivery change only from verified courier tracking.</p>}{canCancel && <button type="button" onClick={() => cancelOrder(order)} className="rounded border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50">{retryRefund ? "Retry refund" : order.paymentStatus === "paid" ? "Cancel & refund" : "Cancel order"}</button>}{order.refundStatus === "pending" && <button type="button" onClick={() => reconcileRefund(order)} className="rounded border border-amber-200 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-50">Check refund</button>}{order.refundStatus === "processed" && !order.inventoryRestocked && <button type="button" onClick={() => reconcileRefund(order)} className="rounded border border-amber-200 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-50">Sync inventory</button>}</div></div>
                            {order.shipment && <div className="grid gap-2 rounded-lg bg-[#faf8f4] p-3 text-xs sm:grid-cols-2 lg:grid-cols-4"><p>{testOrder ? "Shipment mode" : "Shiprocket sync"}: <strong className="capitalize">{testOrder ? "local simulation" : formatStatus(order.shipment.syncStatus || "idle")}</strong></p><p>Courier: <strong>{order.shipment.courierName || "Not assigned"}</strong></p><p className="break-all">{testOrder ? "Tracking ID" : "AWB"}: <strong>{order.shipment.awb || "Not assigned"}</strong></p><p>Shipment: <strong>{formatStatus(order.shipment.status || "not shipped yet")}</strong></p>{!testOrder && <p>Pickup scheduling: <strong>{formatStatus(order.shipment.pickupScheduleStatus || (order.shipment.pickupScheduledAt ? "scheduled" : "idle"))}</strong></p>}{order.shipment.shipmentId && <p>Shipment ID: <strong>{order.shipment.shipmentId}</strong></p>}{order.shipment.shiprocketOrderId && <p>Shiprocket order: <strong>{order.shipment.shiprocketOrderId}</strong></p>}<p>Last updated: <strong>{order.shipment.lastSyncedAt ? new Date(order.shipment.lastSyncedAt).toLocaleString("en-IN") : "Not yet"}</strong></p>{order.shipment.lastSyncError && <p className="text-red-700 sm:col-span-2 lg:col-span-4">Sync error: {order.shipment.lastSyncError}</p>}{order.shipment.pickupScheduleError && <p className="text-red-700 sm:col-span-2 lg:col-span-4">Pickup error: {order.shipment.pickupScheduleError}</p>}{order.shipment.trackingHistory?.length > 0 && <ol className="space-y-1 sm:col-span-2 lg:col-span-4" aria-label="Shipment tracking history">{[...order.shipment.trackingHistory].reverse().slice(0, 8).map((event, index) => <li key={event.eventKey || `${event.status}-${index}`} className="flex flex-wrap gap-x-2 text-[#514a40]"><time dateTime={event.eventAt || event.observedAt} className="text-[#817a72]">{new Date(event.eventAt || event.observedAt).toLocaleString("en-IN")}</time><strong className="capitalize">{formatStatus(event.status)}</strong>{event.location && <span>· {event.location}</span>}{event.description && <span>· {event.description}</span>}</li>)}</ol>}</div>}
                            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#eee8de] pt-3">
                                {testOrder && order.paymentStatus === "paid" ? <>
                                    {nextTestShipmentStep ? <button type="button" onClick={() => advanceTestShipment(order)} disabled={testShipmentOrderId === String(order._id)} className="rounded bg-[#292929] px-3 py-2 text-xs font-semibold text-white hover:bg-[#e98b22] disabled:opacity-50">{testShipmentOrderId === String(order._id) ? "Updating test shipment…" : `Advance simulated shipment · ${nextTestShipmentStep[1]}`}</button> : <p className="text-xs font-semibold text-green-800">Test shipment delivered.</p>}
                                    <span className="basis-full text-[10px] text-[#817a72]">Blue Dart and any TEST tracking ID are simulated. No real carrier link is available.</span>
                                </> : canFulfill ? <>
                                    <button type="button" onClick={() => downloadOrderDocument(order, "invoice")} disabled={documentOrderId === `${order._id}:invoice`} className="rounded bg-[#292929] px-3 py-2 text-xs font-semibold text-white hover:bg-[#e98b22] disabled:opacity-60">{documentOrderId === `${order._id}:invoice` ? "Preparing invoice…" : `GST invoice${order.invoiceNumber ? ` · ${order.invoiceNumber}` : ""}`}</button>
                                    <button type="button" onClick={() => downloadOrderDocument(order, "packing")} disabled={documentOrderId === `${order._id}:packing`} className="rounded border border-[#d8d1c8] px-3 py-2 text-xs font-semibold hover:border-[#FB9F36] disabled:opacity-60">{documentOrderId === `${order._id}:packing` ? "Preparing slip…" : "Packing slip"}</button>
                                    <button type="button" onClick={() => resendInvoice(order)} disabled={resendingInvoiceId === String(order._id)} className="rounded border border-[#d8d1c8] px-3 py-2 text-xs font-semibold hover:border-[#FB9F36] disabled:opacity-60">{resendingInvoiceId === String(order._id) ? "Sending…" : "Resend invoice email"}</button>
                                    {order.shipment?.labelUrl && <a href={order.shipment.labelUrl} target="_blank" rel="noreferrer" className="rounded border border-green-200 px-3 py-2 text-xs font-semibold text-green-800 hover:bg-green-50">Open official shipping label</a>}
                                    {order.shipment?.manifestUrl && <a href={order.shipment.manifestUrl} target="_blank" rel="noreferrer" className="rounded border border-[#d8d1c8] px-3 py-2 text-xs font-semibold hover:border-[#FB9F36]">Open manifest</a>}
                                    {order.shipment?.invoiceUrl && <a href={order.shipment.invoiceUrl} target="_blank" rel="noreferrer" className="rounded border border-[#d8d1c8] px-3 py-2 text-xs font-semibold hover:border-[#FB9F36]">Open carrier invoice</a>}
                                    {order.shipment?.awb && <button type="button" onClick={() => syncShipmentTracking(order)} disabled={trackingSyncOrderId === String(order._id)} className="rounded border border-[#d8d1c8] px-3 py-2 text-xs font-semibold hover:border-[#FB9F36] disabled:opacity-50">{trackingSyncOrderId === String(order._id) ? "Syncing…" : "Sync tracking now"}</button>}
                                    {order.shipment?.awb && !["picked_up", "in_transit", "out_for_delivery", "delivered", "rto_initiated", "rto_in_transit", "rto_delivered", "cancelled"].includes(order.shipment.status) && <button type="button" onClick={() => cancelCarrierShipment(order)} className="rounded border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50">Cancel Shiprocket shipment</button>}
                                    {order.shipment?.labelUrl && !order.shipment?.pickupScheduledAt && <button type="button" onClick={() => requestShipmentPickup(order)} disabled={shiprocketOrderId === String(order._id) || ["syncing", "manual_required"].includes(order.shipment?.pickupScheduleStatus)} className="rounded border border-amber-200 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-50 disabled:opacity-50">{order.shipment?.pickupScheduleStatus === "manual_required" ? "Reconcile pickup in Shiprocket" : "Request courier pickup"}</button>}
                                    {order.shipment?.pickupScheduledAt && !order.shipment?.manifestUrl && <button type="button" onClick={() => createShipmentDocument(order, "manifest")} className="rounded border border-[#d8d1c8] px-3 py-2 text-xs font-semibold hover:border-[#FB9F36]">Generate manifest</button>}
                                    {order.shipment?.shiprocketOrderId && !order.shipment?.invoiceUrl && <button type="button" onClick={() => createShipmentDocument(order, "invoice")} className="rounded border border-[#d8d1c8] px-3 py-2 text-xs font-semibold hover:border-[#FB9F36]">Generate carrier invoice</button>}
                                    {!order.shipment?.labelUrl && <button type="button" onClick={() => checkShiprocketCouriers(order)} disabled={shiprocketOrderId === String(order._id) || order.shipment?.processing || ["creation_unknown", "awb_assignment_unknown"].includes(order.shipment?.status)} className="rounded border border-[#d8d1c8] px-3 py-2 text-xs font-semibold hover:border-[#FB9F36] disabled:cursor-not-allowed disabled:opacity-50">{shiprocketOrderId === String(order._id) ? "Checking couriers…" : ["creation_unknown", "awb_assignment_unknown"].includes(order.shipment?.status) ? "Reconcile in Shiprocket before retrying" : order.shipment?.shipmentId ? "Check couriers to continue" : "Check available couriers"}</button>}
                                    {shipmentDraft && <div className="flex w-full flex-wrap items-end gap-2 rounded-lg bg-[#fff8ef] p-3"><label className="min-w-56 flex-1 text-[10px] font-semibold text-[#6b665f]">Choose courier<select value={shipmentDraft.courierId} onChange={(event) => setServiceabilityDrafts((current) => ({ ...current, [order._id]: { ...current[order._id], courierId: event.target.value } }))} className="mt-1 block w-full rounded border border-[#d8d1c8] bg-white px-2 py-2 text-xs">{shipmentDraft.couriers.map((courier) => <option key={courier.courierId} value={courier.courierId}>{courier.name}{courier.rate !== null ? ` · ₹${courier.rate}` : ""}{courier.etd ? ` · ${courier.etd}` : ""}</option>)}</select></label><button type="button" onClick={() => createShiprocketLabel(order)} disabled={shiprocketOrderId === String(order._id)} className="rounded bg-[#292929] px-3 py-2 text-xs font-semibold text-white hover:bg-[#e98b22] disabled:opacity-50">{order.shipment?.shipmentId ? order.shipment?.awb ? "Generate label" : "Retry AWB + label" : "Create Shiprocket order + label"}</button></div>}
                                    <span className="basis-full text-[10px] text-[#817a72]">Pickup scheduling is separate from AWB and label creation. Only verified carrier tracking marks an order dispatched.</span>
                                </> : <p className="text-[11px] text-[#817a72]">{testOrder ? "Failed test payments cannot be fulfilled." : "Invoice and packing slip unlock after Razorpay verifies payment."}</p>}
                            </div>
                        </article>;
                    })}</div></section>)}</div>}
                    <p className="mt-3 text-[11px] text-[#817a72]">The list is capped at the latest 200 orders returned by the existing backend. Analytics cover the full selected date range.</p>
                </section>}
            </div>
        </main>
    );
}
