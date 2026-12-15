const COLORS = {
    delivered: '#15803d',
    paid: '#65a30d',
    refunded: '#b91c1c',
    cancelled: '#ef4444',
    other: '#cbd5e1'
};

function count(value) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? Math.max(0, Math.round(numeric)) : 0;
}

function percentage(value, total) {
    return total ? ((value / total) * 100).toFixed(1) + '%' : '0.0%';
}

function formatINR(paise) {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
        .format((Number(paise) || 0) / 100);
}

function compactINR(paise) {
    const rupees = (Number(paise) || 0) / 100;
    if (rupees >= 10000000) return '₹' + (rupees / 10000000).toFixed(rupees >= 100000000 ? 0 : 1) + 'Cr';
    if (rupees >= 100000) return '₹' + (rupees / 100000).toFixed(rupees >= 1000000 ? 0 : 1) + 'L';
    if (rupees >= 1000) return '₹' + (rupees / 1000).toFixed(rupees >= 10000 ? 0 : 1) + 'k';
    return '₹' + Math.round(rupees);
}

function OrderStatusChart({ summary }) {
    const total = count(summary.totalOrders);
    const segments = [
        { label: 'Delivered', value: count(summary.deliveredOrders), color: COLORS.delivered },
        { label: 'Paid · in progress', value: count(summary.paidInProgressOrders), color: COLORS.paid },
        { label: 'Refunded', value: count(summary.refundedOrders), color: COLORS.refunded },
        { label: 'Cancelled · not refunded', value: count(summary.cancelledUnrefundedOrders), color: COLORS.cancelled }
    ];
    const categorized = segments.reduce((sum, segment) => sum + segment.value, 0);
    segments.push({
        label: 'Awaiting payment / other',
        value: Math.max(0, total - categorized),
        color: COLORS.other
    });

    let stop = 0;
    const gradientStops = segments.filter((segment) => segment.value > 0).map((segment) => {
        const nextStop = stop + (segment.value / total) * 100;
        const range = segment.color + ' ' + stop.toFixed(2) + '% ' + nextStop.toFixed(2) + '%';
        stop = nextStop;
        return range;
    });
    const background = total
        ? 'conic-gradient(' + gradientStops.join(', ') + ')'
        : '#e7e5e4';

    return (
        <article className="min-w-0 rounded-xl border border-[#eee8de] bg-white p-4 shadow-sm sm:p-5">
            <h3 className="font-semibold">Order status breakdown</h3>
            <p className="mt-1 text-xs leading-5 text-[#817a72]">Each order appears in one segment. Percentages use the selected date range.</p>
            {total === 0 ? (
                <p className="mt-5 rounded-lg bg-[#faf8f4] p-4 text-sm text-[#817a72]">No orders in this date range.</p>
            ) : (
                <div className="mt-5 flex flex-col items-center gap-5 sm:flex-row sm:justify-center sm:gap-6">
                    <div
                        role="img"
                        aria-label="Order status distribution"
                        className="relative h-44 w-44 shrink-0 rounded-full p-3 sm:h-48 sm:w-48"
                        style={{ background }}
                    >
                        <div className="absolute inset-[23%] flex flex-col items-center justify-center rounded-full bg-white text-center shadow-inner">
                            <span className="text-[10px] uppercase tracking-wide text-[#817a72]">Total orders</span>
                            <strong className="mt-1 text-2xl text-[#292929]">{total}</strong>
                        </div>
                    </div>
                    <ul className="grid w-full min-w-0 gap-2 sm:max-w-xs">
                        {segments.map((segment) => (
                            <li key={segment.label} className="flex min-w-0 items-center justify-between gap-2 text-xs">
                                <span className="flex min-w-0 items-center gap-2">
                                    <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: segment.color }} />
                                    <span className="truncate text-[#5f5a54]">{segment.label}</span>
                                </span>
                                <strong className="shrink-0 text-[#34312d]">{segment.value} · {percentage(segment.value, total)}</strong>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </article>
    );
}

function dailySeries(daily, from, to) {
    const byDate = new Map((Array.isArray(daily) ? daily : []).map((day) => [day.date, day]));
    const start = Date.parse(String(from || '') + 'T00:00:00.000Z');
    const end = Date.parse(String(to || '') + 'T00:00:00.000Z');
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || (end - start) / 86400000 > 366) {
        return [...byDate.values()].sort((left, right) => left.date.localeCompare(right.date));
    }

    const series = [];
    for (let timestamp = start; timestamp <= end; timestamp += 86400000) {
        const date = new Date(timestamp).toISOString().slice(0, 10);
        const day = byDate.get(date);
        series.push({
            date,
            orders: count(day?.orders),
            netRevenuePaise: Math.max(0, Number(day?.netRevenuePaise) || 0)
        });
    }
    return series;
}

function formatDate(date) {
    return new Date(date + 'T00:00:00.000Z').toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC'
    });
}

function SalesTrendChart({ daily, range }) {
    const series = dailySeries(daily, range?.from, range?.to);
    const width = 720;
    const left = 48;
    const right = 66;
    const top = 25;
    const bottom = 244;
    const plotWidth = width - left - right;
    const plotHeight = bottom - top;
    const maxOrders = Math.max(1, ...series.map((day) => day.orders));
    const maxRevenue = Math.max(1, ...series.map((day) => day.netRevenuePaise));
    const xFor = (index) => series.length <= 1
        ? left + plotWidth / 2
        : left + (index / (series.length - 1)) * plotWidth;
    const yFor = (value, maximum) => bottom - (value / maximum) * plotHeight;
    const ordersPath = series.map((day, index) => xFor(index).toFixed(2) + ',' + yFor(day.orders, maxOrders).toFixed(2)).join(' ');
    const revenuePath = series.map((day, index) => xFor(index).toFixed(2) + ',' + yFor(day.netRevenuePaise, maxRevenue).toFixed(2)).join(' ');
    const labelIndexes = [...new Set([0, 0.25, 0.5, 0.75, 1].map((fraction) => Math.round((series.length - 1) * fraction)))];

    return (
        <article className="min-w-0 rounded-xl border border-[#eee8de] bg-white p-4 shadow-sm sm:p-5">
            <h3 className="font-semibold">Orders and net sales trend</h3>
            <p className="mt-1 text-xs leading-5 text-[#817a72]">Orders use the left scale; net sales use the right scale. Empty days are shown as zero.</p>
            {!series.length ? (
                <p className="mt-5 rounded-lg bg-[#faf8f4] p-4 text-sm text-[#817a72]">No daily data is available for this date range.</p>
            ) : (
                <>
                    <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs">
                        <span className="inline-flex items-center gap-2 text-[#4b5563]"><span className="h-0.5 w-4 bg-[#2563eb]" />Orders</span>
                        <span className="inline-flex items-center gap-2 text-[#4b5563]"><span className="h-0.5 w-4 bg-[#f97316]" />Net sales</span>
                    </div>
                    <svg viewBox="0 0 720 286" role="img" aria-label="Daily order count and net sales trend" className="mt-2 h-auto w-full overflow-visible">
                        <text x="5" y="14" className="fill-[#6b665f] text-[10px]">Orders</text>
                        <text x="650" y="14" className="fill-[#6b665f] text-[10px]">Net sales</text>
                        {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
                            const y = bottom - fraction * plotHeight;
                            return (
                                <g key={fraction}>
                                    <line x1={left} x2={width - right} y1={y} y2={y} stroke="#eee8de" strokeWidth="1" />
                                    <text x={left - 9} y={y + 3} textAnchor="end" className="fill-[#817a72] text-[9px]">{Math.round(maxOrders * fraction)}</text>
                                    <text x={width - right + 9} y={y + 3} textAnchor="start" className="fill-[#817a72] text-[9px]">{compactINR(maxRevenue * fraction)}</text>
                                </g>
                            );
                        })}
                        <polyline points={ordersPath} fill="none" stroke="#2563eb" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                        <polyline points={revenuePath} fill="none" stroke="#f97316" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                        {series.map((day, index) => (
                            <g key={day.date}>
                                <circle cx={xFor(index)} cy={yFor(day.orders, maxOrders)} r="2.5" fill="#2563eb">
                                    <title>{formatDate(day.date) + ': ' + day.orders + ' orders'}</title>
                                </circle>
                                <circle cx={xFor(index)} cy={yFor(day.netRevenuePaise, maxRevenue)} r="2.5" fill="#f97316">
                                    <title>{formatDate(day.date) + ': ' + formatINR(day.netRevenuePaise) + ' net sales'}</title>
                                </circle>
                            </g>
                        ))}
                        {labelIndexes.map((index) => (
                            <text key={index} x={xFor(index)} y="272" textAnchor="middle" className="fill-[#817a72] text-[9px]">{formatDate(series[index].date)}</text>
                        ))}
                    </svg>
                </>
            )}
        </article>
    );
}

export default function AdminAnalyticsCharts({ analytics }) {
    const summary = analytics?.summary || {};
    return (
        <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-2">
            <OrderStatusChart summary={summary} />
            <SalesTrendChart daily={analytics?.daily} range={analytics?.range} />
        </div>
    );
}
