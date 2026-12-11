const DEFAULT_BASE_URL = 'https://apiv2.shiprocket.in/v1/external';
const TOKEN_RENEW_AFTER_MS = 9 * 24 * 60 * 60 * 1000;
let tokenCache = { token: '', renewAt: 0 };

function shiprocketError(status, message, code = '') {
    return Object.assign(new Error(message), { status, code });
}

function coreConfig() {
    const email = String(process.env.SHIPROCKET_EMAIL || '').trim();
    const password = String(process.env.SHIPROCKET_PASSWORD || '').trim();
    const baseUrl = String(process.env.SHIPROCKET_BASE_URL || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
    let parsed;
    try { parsed = new URL(baseUrl); } catch { throw shiprocketError(503, 'SHIPROCKET_BASE_URL must be a valid HTTPS URL.'); }
    if (parsed.protocol !== 'https:' || !/(^|\.)shiprocket\.in$/i.test(parsed.hostname)) {
        throw shiprocketError(503, 'SHIPROCKET_BASE_URL must use the official Shiprocket HTTPS host.');
    }
    if (!email || !password) {
        throw shiprocketError(503, 'Shiprocket is not configured. Add SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD to the backend environment.');
    }
    return { email, password, baseUrl };
}

function requiredConfig() {
    const config = coreConfig();
    const pickupLocation = String(process.env.SHIPROCKET_PICKUP_LOCATION || '').trim();
    const pickupPostcode = String(process.env.SHIPROCKET_PICKUP_POSTCODE || '').trim();
    const channelId = String(process.env.SHIPROCKET_CHANNEL_ID || '13263932').trim();
    if (!pickupLocation) throw shiprocketError(503, 'Set SHIPROCKET_PICKUP_LOCATION to an existing saved Shiprocket pickup address.');
    if (!/^\d{6}$/.test(pickupPostcode)) throw shiprocketError(503, 'Set SHIPROCKET_PICKUP_POSTCODE to the six digit pickup postcode.');
    if (!/^\d+$/.test(channelId)) throw shiprocketError(503, 'SHIPROCKET_CHANNEL_ID must be numeric.');
    return { ...config, pickupLocation, pickupPostcode, channelId };
}

async function readResponse(response) {
    if (response.status === 204) return {};
    return response.json().catch(() => ({}));
}

async function authenticateShiprocket(force = false) {
    const { email, password, baseUrl } = coreConfig();
    if (!force && tokenCache.token && tokenCache.renewAt > Date.now()) return tokenCache.token;
    let response;
    try {
        response = await fetch(`${baseUrl}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password }),
            signal: AbortSignal.timeout(20000)
        });
    } catch {
        throw shiprocketError(502, 'Shiprocket authentication could not be reached. The request can be retried.');
    }
    const data = await readResponse(response);
    if (!response.ok || typeof data.token !== 'string' || !data.token) {
        throw shiprocketError(response.status === 401 ? 503 : 502, 'Shiprocket authentication failed. Check the API user credentials and retry.');
    }
    tokenCache = { token: data.token, renewAt: Date.now() + TOKEN_RENEW_AFTER_MS };
    return tokenCache.token;
}

async function apiRequest(path, { method = 'GET', body, query } = {}, retried = false) {
    const { baseUrl } = coreConfig();
    const url = new URL(`${baseUrl}/${String(path).replace(/^\/+/, '')}`);
    if (query) Object.entries(query).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
    });
    const token = await authenticateShiprocket();
    let response;
    try {
        response = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
            signal: AbortSignal.timeout(25000)
        });
    } catch {
        throw shiprocketError(502, 'Shiprocket could not be reached. The request can be retried.');
    }
    if (response.status === 401 && !retried) {
        tokenCache = { token: '', renewAt: 0 };
        await authenticateShiprocket(true);
        return apiRequest(path, { method, body, query }, true);
    }
    const data = await readResponse(response);
    if (!response.ok) {
        const code = String(data.code || data.error_code || '').slice(0, 40);
        const message = response.status === 401
            ? 'Shiprocket rejected its API token. Check the API user credentials.'
            : response.status === 429 || response.status >= 500
                ? `Shiprocket is temporarily unavailable (HTTP ${response.status}). Retry later.`
                : `Shiprocket rejected the request (HTTP ${response.status}). Check the order, pickup, postcode, and parcel details.`;
        const providerReason = shiprocketResponseReason(data);
        throw shiprocketError(
            response.status === 401 ? 503 : response.status >= 500 || response.status === 429 ? 502 : 422,
            providerReason ? `${message} Shiprocket response: ${providerReason}` : message,
            code
        );
    }
    return data;
}

function positiveDimension(value, name) {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0 || number > 300) {
        throw shiprocketError(400, `Enter the measured parcel ${name}; it must be above 0 and no more than 300.`);
    }
    return number;
}

function personName(fullName = '') {
    const parts = String(fullName).trim().split(/\s+/).filter(Boolean);
    return { first: parts.shift() || 'Customer', last: parts.join(' ') };
}

function istOrderDate(date) {
    return new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).format(date).replace('T', ' ');
}

function responseData(data) {
    return data?.response?.data || data?.response || data?.data || data || {};
}

function safeProviderText(value) {
    if (typeof value !== 'string') return '';
    return value
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email redacted]')
        .replace(/\b(?:\+?91[-\s]?)?[6-9]\d{9}\b/g, '[phone redacted]')
        .replace(/\b\d{6}\b/g, '[postcode redacted]')
        .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
        .replace(/\b(password|token|secret)\s*[:=]\s*\S+/gi, '$1=[redacted]')
        .trim()
        .slice(0, 180);
}

function shiprocketResponseReason(data) {
    const result = responseData(data);
    return [
        data?.message, result?.message, data?.error, result?.error,
        result?.error_message, result?.awb_assign_error, result?.remarks
    ].map(safeProviderText).find(Boolean) || '';
}

function awbFailureMessage(data, context) {
    const result = responseData(data);
    const providerReason = shiprocketResponseReason(data) || safeProviderText(result?.awb_assign_message);
    const assignmentStatus = data?.awb_assign_status ?? result?.awb_assign_status;
    const statusNote = assignmentStatus === undefined ? '' : ` (AWB assignment status: ${String(assignmentStatus).slice(0, 20)}).`;
    return `${context}${providerReason ? ` Shiprocket response: ${providerReason}` : statusNote}`;
}

function extractAwb(data) {
    const result = responseData(data);
    return result.awb_code || data.awb_code || '';
}

function extractCourier(data) {
    const result = responseData(data);
    return result.courier_name || data.courier_name || '';
}

function extractUrl(data, ...keys) {
    const result = responseData(data);
    for (const key of keys) {
        const value = result[key] || data?.[key];
        if (typeof value === 'string' && /^https:\/\//i.test(value)) return value;
    }
    return '';
}

async function checkServiceability(order, dimensions) {
    const { pickupPostcode } = requiredConfig();
    const weight = positiveDimension(dimensions.weightKg, 'weight (kg)');
    const length = positiveDimension(dimensions.lengthCm, 'length (cm)');
    const breadth = positiveDimension(dimensions.breadthCm, 'breadth (cm)');
    const height = positiveDimension(dimensions.heightCm, 'height (cm)');
    if (!/^\d{6}$/.test(String(order.shippingAddress?.postalCode || ''))) {
        throw shiprocketError(400, 'The order must have a valid delivery postcode before checking couriers.');
    }
    const data = await apiRequest('courier/serviceability/', {
        query: {
            pickup_postcode: pickupPostcode,
            delivery_postcode: order.shippingAddress.postalCode,
            cod: 0,
            weight,
            length,
            breadth,
            height,
            declared_value: Number(order.amount) / 100,
            is_return: 0
        }
    });
    const result = responseData(data);
    const rows = result.available_courier_companies || data.available_courier_companies || [];
    const couriers = rows.filter((row) => row && (row.courier_company_id || row.id)).map((row) => ({
        courierId: String(row.courier_company_id || row.id),
        name: String(row.courier_name || row.name || 'Courier').slice(0, 120),
        rate: Number.isFinite(Number(row.freight_charge ?? row.rate)) ? Number(row.freight_charge ?? row.rate) : null,
        etd: String(row.etd || row.estimated_delivery_days || '').slice(0, 80),
        rating: Number.isFinite(Number(row.rating)) ? Number(row.rating) : null
    }));
    if (!couriers.length) throw shiprocketError(409, 'Shiprocket did not return an available prepaid courier for this postcode and parcel.');
    return { couriers, dimensions: { weightKg: weight, lengthCm: length, breadthCm: breadth, heightCm: height } };
}

function lowestRateCourier(couriers) {
    return [...couriers].sort((a, b) => {
        if (a.rate === null) return b.rate === null ? 0 : 1;
        if (b.rate === null) return -1;
        return a.rate - b.rate;
    })[0];
}

async function createShipmentForOrder(order, dimensions, courierId = '') {
    if (order.paymentStatus !== 'paid' || !order.razorpayPaymentId) {
        throw shiprocketError(409, 'Only Razorpay payments verified by the backend can be sent to Shiprocket.');
    }
    if (order.orderStatus === 'cancelled') throw shiprocketError(409, 'A cancelled order cannot be sent to Shiprocket.');
    if (['creation_unknown', 'awb_assignment_unknown'].includes(order.shipment?.status)) {
        throw shiprocketError(409, 'This Shiprocket request needs manual reconciliation before retrying to avoid a duplicate shipment.');
    }
    const { pickupLocation, channelId } = requiredConfig();

    const { couriers, dimensions: measured } = await checkServiceability(order, dimensions);
    const selected = courierId
        ? couriers.find((courier) => courier.courierId === String(courierId))
        : lowestRateCourier(couriers);
    if (!selected) throw shiprocketError(400, 'Choose a courier returned by the latest Shiprocket serviceability check.');

    if (!order.shipment) order.shipment = { provider: 'shiprocket' };
    if (order.shipment.shiprocketOrderId && order.shipment.shipmentId) {
        if (!order.shipment.awb) {
            let awbResponse;
            try {
                awbResponse = await apiRequest('courier/assign/awb', {
                    method: 'POST', body: { shipment_id: Number(order.shipment.shipmentId), courier_id: Number(selected.courierId) }
                });
            } catch (error) {
                const rejected = error.status === 422 || error.status === 400;
                order.shipment.status = rejected ? 'awb_assignment_failed' : 'awb_assignment_unknown';
                order.shipment.syncStatus = rejected ? 'failed' : 'manual_required';
                order.shipment.lastSyncError = rejected
                    ? String(error.message || 'Shiprocket rejected AWB assignment. Correct the issue and retry.').slice(0, 300)
                    : 'AWB assignment needs Shiprocket reconciliation before retry.';
                await order.save().catch(() => {});
                throw error;
            }
            const awb = extractAwb(awbResponse);
            if (!awb) {
                order.shipment.status = 'awb_assignment_failed';
                order.shipment.syncStatus = 'failed';
                order.shipment.lastSyncError = awbFailureMessage(awbResponse, 'Shiprocket has the order record but did not return an AWB.');
                await order.save();
                throw shiprocketError(502, `${order.shipment.lastSyncError} Check the Shiprocket wallet and courier assignment settings, then retry.`);
            }
            order.shipment.awb = String(awb);
            order.shipment.courierName = String(extractCourier(awbResponse) || selected.name).slice(0, 120);
            order.shipment.status = 'awb_assigned';
            order.shipment.awbAssignedAt = new Date();
            await order.save();
        }
    } else {
        const name = personName(order.shippingAddress.name);
        order.shipment.status = 'creating_order';
        order.shipment.syncStatus = 'syncing';
        order.shipment.weightKg = measured.weightKg;
        order.shipment.lengthCm = measured.lengthCm;
        order.shipment.breadthCm = measured.breadthCm;
        order.shipment.heightCm = measured.heightCm;
        await order.save();

        let response;
        try {
            response = await apiRequest('orders/create/adhoc', {
                method: 'POST',
                body: {
                    order_id: String(order._id),
                    order_date: istOrderDate(order.createdAt || new Date()),
                    pickup_location: pickupLocation,
                    channel_id: Number(channelId),
                    comment: `INZEMT order ${order._id}`,
                    billing_customer_name: name.first,
                    billing_last_name: name.last,
                    billing_address: order.shippingAddress.address,
                    billing_address_2: order.shippingAddress.landmark || '',
                    billing_city: order.shippingAddress.city,
                    billing_pincode: order.shippingAddress.postalCode,
                    billing_state: order.shippingAddress.state,
                    billing_country: order.shippingAddress.country || 'India',
                    billing_email: order.shippingAddress.email,
                    billing_phone: order.shippingAddress.phone,
                    shipping_is_billing: true,
                    order_items: order.items.map((item) => ({
                        name: item.name,
                        sku: String(item.product),
                        units: item.quantity,
                        selling_price: Number(item.price).toFixed(2),
                        discount: 0,
                        tax: '',
                        hsn: item.hsnCode || '3401'
                    })),
                    payment_method: 'Prepaid',
                    shipping_charges: 0,
                    giftwrap_charges: 0,
                    transaction_charges: 0,
                    total_discount: 0,
                    sub_total: (Number(order.amount) / 100).toFixed(2),
                    length: measured.lengthCm,
                    breadth: measured.breadthCm,
                    height: measured.heightCm,
                    weight: measured.weightKg
                }
            });
        } catch (error) {
            // The API may have accepted a create request before the connection failed.
            // Never blindly retry an ambiguous create and risk a duplicate live order.
            order.shipment.status = 'creation_unknown';
            order.shipment.syncStatus = 'manual_required';
            order.shipment.lastSyncError = 'Shiprocket order creation needs manual reconciliation before retry.';
            await order.save().catch(() => {});
            throw error;
        }
        const responseOrder = responseData(response);
        if (!responseOrder.order_id || !responseOrder.shipment_id) {
            order.shipment.status = 'creation_unknown';
            order.shipment.syncStatus = 'manual_required';
            order.shipment.lastSyncError = 'Shiprocket did not return a complete order and shipment reference.';
            await order.save();
            throw shiprocketError(502, 'Shiprocket did not return order and shipment IDs. Reconcile this order in the admin panel before retrying.');
        }
        order.shipment.shiprocketOrderId = String(responseOrder.order_id);
        order.shipment.shipmentId = String(responseOrder.shipment_id);
        order.shipment.channelId = channelId;
        order.shipment.pickupLocation = pickupLocation;
        order.shipment.courierName = selected.name;
        order.shipment.createdAt = new Date();
        order.shipment.status = 'order_created';
        await order.save();

        let awbResponse;
        try {
            awbResponse = await apiRequest('courier/assign/awb', {
                method: 'POST', body: { shipment_id: Number(order.shipment.shipmentId), courier_id: Number(selected.courierId) }
            });
        } catch (error) {
            const rejected = error.status === 422 || error.status === 400;
            order.shipment.status = rejected ? 'awb_assignment_failed' : 'awb_assignment_unknown';
            order.shipment.syncStatus = rejected ? 'failed' : 'manual_required';
            order.shipment.lastSyncError = rejected
                ? String(error.message || 'Shiprocket rejected AWB assignment. Correct the issue and retry.').slice(0, 300)
                : 'AWB assignment needs Shiprocket reconciliation before retry.';
            await order.save().catch(() => {});
            throw error;
        }
        const awb = extractAwb(awbResponse);
        if (!awb) {
            order.shipment.status = 'awb_assignment_failed';
            order.shipment.syncStatus = 'failed';
            order.shipment.lastSyncError = awbFailureMessage(awbResponse, 'Shiprocket created the order but did not return an AWB.');
            await order.save();
            throw shiprocketError(502, `${order.shipment.lastSyncError} Check the Shiprocket wallet and courier assignment settings, then retry.`);
        }
        order.shipment.awb = String(awb);
        order.shipment.courierName = String(extractCourier(awbResponse) || selected.name).slice(0, 120);
        order.shipment.status = 'awb_assigned';
        order.shipment.awbAssignedAt = new Date();
        await order.save();
    }

    order.shipment.weightKg = measured.weightKg;
    order.shipment.lengthCm = measured.lengthCm;
    order.shipment.breadthCm = measured.breadthCm;
    order.shipment.heightCm = measured.heightCm;
    if (!order.shipment.labelUrl) {
        const labelResponse = await apiRequest('courier/generate/label', {
            method: 'POST', body: { shipment_id: [Number(order.shipment.shipmentId)] }
        });
        const labelUrl = extractUrl(labelResponse, 'label_url');
        if (!labelUrl) throw shiprocketError(502, 'Shiprocket assigned an AWB but did not return an official label URL. Use Continue shipment to retry.');
        order.shipment.labelUrl = labelUrl;
        order.shipment.status = 'label_ready';
        order.shipment.labelGeneratedAt = new Date();
    }
    order.shipment.syncStatus = 'synced';
    order.shipment.lastSyncError = '';
    await order.save();
    return order;
}

async function schedulePickup(shipmentId) {
    if (!/^\d+$/.test(String(shipmentId || ''))) throw shiprocketError(400, 'A valid Shiprocket shipment ID is required.');
    return apiRequest('courier/generate/pickup', { method: 'POST', body: { shipment_id: Number(shipmentId) } });
}

async function generateManifest(shipmentId) {
    if (!/^\d+$/.test(String(shipmentId || ''))) throw shiprocketError(400, 'A valid Shiprocket shipment ID is required.');
    const data = await apiRequest('manifests/generate', { method: 'POST', body: { shipment_id: [Number(shipmentId)] } });
    return extractUrl(data, 'manifest_url');
}

async function generateShiprocketInvoice(shiprocketOrderId) {
    if (!/^\d+$/.test(String(shiprocketOrderId || ''))) throw shiprocketError(400, 'A valid Shiprocket order ID is required.');
    const data = await apiRequest('orders/print/invoice', { method: 'POST', body: { ids: [Number(shiprocketOrderId)] } });
    return extractUrl(data, 'invoice_url');
}

async function cancelShipment(awb) {
    if (!String(awb || '').trim()) throw shiprocketError(400, 'A valid AWB number is required.');
    return apiRequest('orders/cancel/shipment/awbs', { method: 'POST', body: { awbs: [String(awb).trim()] } });
}

async function getTrackingByAwb(awb) {
    if (!String(awb || '').trim()) throw shiprocketError(400, 'A valid AWB number is required.');
    return apiRequest(`courier/track/awb/${encodeURIComponent(String(awb).trim())}`);
}

function resetTokenCacheForTests() {
    tokenCache = { token: '', renewAt: 0 };
}

module.exports = {
    DEFAULT_BASE_URL,
    authenticateShiprocket,
    cancelShipment,
    checkServiceability,
    createShipmentForOrder,
    generateManifest,
    generateShiprocketInvoice,
    getTrackingByAwb,
    lowestRateCourier,
    positiveDimension,
    requiredConfig,
    resetTokenCacheForTests,
    schedulePickup
};
