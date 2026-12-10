const crypto = require('crypto');

const CODE_TO_STATUS = new Map([
    [1, 'awb_assigned'], [2, 'label_generated'], [3, 'pickup_scheduled'], [4, 'pickup_queued'],
    [5, 'manifest_generated'], [6, 'picked_up'], [7, 'delivered'], [8, 'cancelled'],
    [9, 'rto_initiated'], [10, 'rto_delivered'], [12, 'lost'], [13, 'pickup_failed'],
    [14, 'rto_acknowledged'], [15, 'pickup_rescheduled'], [16, 'cancellation_requested'],
    [17, 'out_for_delivery'], [18, 'in_transit'], [19, 'out_for_pickup'], [20, 'pickup_exception'],
    [21, 'delivery_failed'], [22, 'delayed'], [23, 'partially_delivered'], [24, 'destroyed'],
    [25, 'damaged'], [26, 'delivered'], [27, 'pickup_scheduled'], [38, 'destination_hub'],
    [39, 'misrouted'], [40, 'rto_ndr'], [41, 'rto_out_for_delivery'], [42, 'picked_up'],
    [45, 'cancelled'], [46, 'rto_in_transit'], [48, 'reached_warehouse'], [50, 'in_transit'],
    [51, 'handed_to_courier'], [52, 'shipment_booked'], [78, 'rto_delivered']
]);

const TEXT_TO_STATUS = [
    [/\bRTO\b.*\bDELIVERED\b|\bRETURN.*DELIVERED\b/, 'rto_delivered'],
    [/\bRTO\b.*\bINITIAT|\bRETURN.*INITIAT/, 'rto_initiated'],
    [/\bRTO\b.*\bTRANSIT/, 'rto_in_transit'],
    [/\bOUT\s*FOR\s*DELIVERY\b|\bOFD\b/, 'out_for_delivery'],
    [/\bDELIVERED\b/, 'delivered'],
    [/\bPICKED\s*UP\b|\bPICKUP\s*DONE\b|\bHANDED\s*OVER\b/, 'picked_up'],
    [/\bIN\s*TRANSIT\b|\bTRANSIT\b|\bIN\s*FLIGHT\b/, 'in_transit'],
    [/\bDESTINATION\s*HUB\b|\bREACHED\s*AT\s*DESTINATION\b/, 'destination_hub'],
    [/\bDELAY/, 'delayed'],
    [/\bUNDELIVERED\b|\bDELIVERY\s*FAILED\b|\bDELIVERY\s*ATTEMPT/, 'delivery_failed'],
    [/\bPICKUP\s*(ERROR|EXCEPTION|FAILED)\b/, 'pickup_failed'],
    [/\bPICKUP\s*(SCHEDULED|BOOKED|GENERATED)\b/, 'pickup_scheduled'],
    [/\bOUT\s*FOR\s*PICKUP\b/, 'out_for_pickup'],
    [/\bCANCELLED|\bCANCELED/, 'cancelled'],
    [/\bAWB\s*ASSIGNED\b/, 'awb_assigned'],
    [/\bLABEL\s*GENERATED\b/, 'label_generated'],
    [/\bMANIFEST\s*GENERATED\b/, 'manifest_generated']
];

const PROGRESS_RANK = new Map([
    ['shipment_booked', 1], ['awb_assigned', 2], ['label_generated', 3], ['pickup_scheduled', 4],
    ['pickup_queued', 4], ['out_for_pickup', 5], ['picked_up', 6], ['handed_to_courier', 6],
    ['in_transit', 7], ['destination_hub', 8], ['out_for_delivery', 9], ['delivered', 10]
]);

function normalizeStatus(value, statusCode) {
    const code = Number(statusCode);
    if (Number.isInteger(code) && CODE_TO_STATUS.has(code)) return CODE_TO_STATUS.get(code);
    const text = String(value || '').trim().replace(/[_-]+/g, ' ').toUpperCase();
    for (const [pattern, status] of TEXT_TO_STATUS) if (pattern.test(text)) return status;
    return text.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 80);
}

function parseEventDate(value) {
    if (value === undefined || value === null || value === '') return null;
    const raw = String(value);
    const indiaLocal = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(raw);
    const normalized = indiaLocal ? `${raw.replace(' ', 'T')}+05:30` : value;
    const date = new Date(normalized);
    return Number.isNaN(date.getTime()) ? null : date;
}

function eventKey(event) {
    const source = [event.status, event.statusCode ?? '', event.eventAt?.toISOString?.() || '', event.location, event.description]
        .map((part) => String(part).trim().toLowerCase()).join('|');
    return crypto.createHash('sha256').update(source).digest('hex').slice(0, 64);
}

function text(value, max = 500) {
    return String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

function trackingParts(payload) {
    const tracking = payload?.tracking_data || payload?.data?.tracking_data || payload?.data || payload || {};
    const track = Array.isArray(tracking.shipment_track) ? tracking.shipment_track[0] : tracking.shipment_track;
    const activities = tracking.shipment_track_activities || tracking.track_activities || tracking.activities || [];
    const events = (Array.isArray(activities) ? activities : []).map((row) => {
        const statusCode = Number(row.shipment_status_id ?? row.status_id ?? row.status_code);
        return {
            status: normalizeStatus(row.shipment_status || row.current_status || row.status || row.activity, statusCode),
            statusCode: Number.isInteger(statusCode) ? statusCode : null,
            description: text(row.activity || row.description || row.status || row.current_status),
            location: text(row.location || row.city || row.current_location, 180),
            eventAt: parseEventDate(row.date || row.event_time || row.timestamp || row.created_at)
        };
    }).filter((row) => row.status);

    const currentCode = Number(tracking.shipment_status_id ?? track?.shipment_status_id ?? tracking.current_status_id ?? track?.current_status_id);
    const currentText = tracking.shipment_status || track?.shipment_status || tracking.current_status || track?.current_status || tracking.status;
    const currentStatus = normalizeStatus(currentText, currentCode);
    const snapshotEvent = currentStatus ? {
        status: currentStatus,
        statusCode: Number.isInteger(currentCode) ? currentCode : null,
        description: text(track?.current_status || tracking.current_status || tracking.shipment_status || currentStatus),
        location: text(track?.current_location || track?.location, 180),
        eventAt: parseEventDate(track?.updated_at || track?.updated_on || tracking.updated_at || tracking.last_update)
    } : null;
    if (snapshotEvent && !events.some((row) => row.status === snapshotEvent.status && row.eventAt?.getTime() === snapshotEvent.eventAt?.getTime())) {
        events.push(snapshotEvent);
    }
    const etd = parseEventDate(track?.etd || track?.expected_delivery_date || tracking.etd || tracking.expected_delivery_date);
    const trackUrl = text(tracking.track_url || track?.track_url || tracking.tracking_url, 500);
    return { currentStatus, currentCode: Number.isInteger(currentCode) ? currentCode : null, events, etd, trackUrl };
}

function orderStatusForShipment(status) {
    if (['picked_up', 'handed_to_courier', 'in_transit', 'destination_hub'].includes(status)) return 'shipped';
    if (status === 'out_for_delivery') return 'out_for_delivery';
    if (status === 'delivered') return 'delivered';
    return '';
}

function mergeTracking(order, incomingEvents, { currentStatus = '', currentCode = null, source = 'tracking_api', verified = true, now = new Date() } = {}) {
    if (!order.shipment) order.shipment = { provider: 'shiprocket' };
    const shipment = order.shipment;
    const existing = Array.isArray(shipment.trackingHistory) ? shipment.trackingHistory : [];
    const known = new Set(existing.map((event) => event.eventKey));
    const added = [];
    for (const item of incomingEvents || []) {
        const normalized = {
            status: normalizeStatus(item.status, item.statusCode),
            statusCode: Number.isInteger(Number(item.statusCode)) ? Number(item.statusCode) : null,
            description: text(item.description),
            location: text(item.location, 180),
            eventAt: parseEventDate(item.eventAt),
            source,
            verified: Boolean(verified)
        };
        if (!normalized.status) continue;
        normalized.eventKey = eventKey(normalized);
        if (known.has(normalized.eventKey)) continue;
        known.add(normalized.eventKey);
        normalized.observedAt = now;
        added.push(normalized);
    }
    if (added.length) {
        shipment.trackingHistory.push(...added);
        shipment.trackingHistory.sort((a, b) => {
            const aTime = new Date(a.eventAt || a.observedAt || 0).getTime();
            const bTime = new Date(b.eventAt || b.observedAt || 0).getTime();
            return aTime - bTime;
        });
    }

    let candidate = normalizeStatus(currentStatus, currentCode);
    let candidateEvent = null;
    if (!candidate && added.length) {
        candidateEvent = [...added].sort((a, b) => new Date(b.eventAt || b.observedAt).getTime() - new Date(a.eventAt || a.observedAt).getTime())[0];
        candidate = candidateEvent.status;
    } else if (candidate) {
        candidateEvent = [...existing, ...added]
            .filter((event) => event.status === candidate)
            .sort((a, b) => new Date(b.eventAt || b.observedAt || 0).getTime() - new Date(a.eventAt || a.observedAt || 0).getTime())[0] || null;
    }

    let changedOrderStatus = '';
    if (candidate && verified) {
        const eventTime = candidateEvent?.eventAt || candidateEvent?.observedAt || now;
        const currentTime = shipment.statusUpdatedAt ? new Date(shipment.statusUpdatedAt) : null;
        const newer = !currentTime || eventTime.getTime() >= currentTime.getTime();
        const currentRank = PROGRESS_RANK.get(shipment.status) ?? -1;
        const candidateRank = PROGRESS_RANK.get(candidate) ?? -1;
        const sameWindowForward = currentTime && eventTime.getTime() === currentTime.getTime() && candidateRank > currentRank;
        if (newer || sameWindowForward) {
            if (candidate !== shipment.status) {
                shipment.status = candidate;
                shipment.statusUpdatedAt = eventTime;
            }
            const nextOrderStatus = orderStatusForShipment(candidate);
            if (nextOrderStatus && order.paymentStatus === 'paid' && order.orderStatus !== 'cancelled') {
                const dispatchRank = { confirmed: 0, processing: 0, packed: 0, shipping: 0, shipped: 1, out_for_delivery: 2, delivered: 3 };
                if ((dispatchRank[nextOrderStatus] ?? -1) >= (dispatchRank[order.orderStatus] ?? 0)) {
                    if (order.orderStatus !== nextOrderStatus) {
                        order.orderStatus = nextOrderStatus;
                        changedOrderStatus = nextOrderStatus;
                    }
                }
            }
        }
    }
    return { added, changedOrderStatus };
}

module.exports = { mergeTracking, normalizeStatus, orderStatusForShipment, parseEventDate, trackingParts };
