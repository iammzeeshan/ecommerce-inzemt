const mongoose = require('mongoose');
const Invoice = require('../model/Invoice');
const InvoiceCounter = require('../model/InvoiceCounter');

const SELLER = Object.freeze({
    name: 'MD ZEESHAN',
    tradeName: 'INZEMT',
    gstin: '10AEKPZ9365F1Z3',
    address: 'PS-Madhubani, Vill-Bhawani Nagar Colony, Ward No. 30, PO-Bhachhi, Block-Rahika, Bhachhi N, Near IPS School, Madhubani, Bihar 847212',
    state: 'Bihar',
    stateCode: '10'
});

function indiaDateParts(date = new Date()) {
    return Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(date).filter((part) => part.type !== 'literal').map(({ type, value }) => [type, value]));
}

function financialYear(date = new Date()) {
    const { year, month } = indiaDateParts(date);
    const startYear = Number(month) >= 4 ? Number(year) : Number(year) - 1;
    return `${String(startYear).slice(-2)}-${String(startYear + 1).slice(-2)}`;
}

const SMALL = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function wordsUnderThousand(number) {
    const words = [];
    if (number >= 100) {
        words.push(`${SMALL[Math.floor(number / 100)]} Hundred`);
        number %= 100;
    }
    if (number >= 20) {
        words.push(TENS[Math.floor(number / 10)]);
        number %= 10;
    }
    if (number > 0) words.push(SMALL[number]);
    return words.join(' ');
}

function amountInWords(totalPaise) {
    const rupees = Math.floor(Number(totalPaise) / 100);
    const paise = Number(totalPaise) % 100;
    let remaining = rupees;
    const groups = [
        [10000000, 'Crore'], [100000, 'Lakh'], [1000, 'Thousand'], [1, '']
    ];
    const words = [];
    for (const [value, label] of groups) {
        const count = Math.floor(remaining / value);
        if (count) {
            words.push(wordsUnderThousand(count));
            if (label) words.push(label);
            remaining %= value;
        }
    }
    return `${words.join(' ') || 'Zero'} Rupees${paise ? ` and ${wordsUnderThousand(paise)} Paise` : ''} Only`;
}

function addressText(address = {}) {
    return [address.address, address.landmark, address.city, address.state, address.postalCode, address.country]
        .filter(Boolean).join(', ');
}

function normalizeState(value = '') {
    const normalized = String(value).trim().toLowerCase().replace(/[.\s_-]+/g, '');
    return normalized === 'br' || normalized === '10' || normalized.includes('bihar') ? 'Bihar' : String(value).trim();
}

const STATE_CODES = new Map(Object.entries({
    'jammu and kashmir': '01', 'himachal pradesh': '02', 'punjab': '03', 'chandigarh': '04', 'uttarakhand': '05',
    'haryana': '06', 'delhi': '07', 'rajasthan': '08', 'uttar pradesh': '09', 'bihar': '10', 'sikkim': '11',
    'arunachal pradesh': '12', 'nagaland': '13', 'manipur': '14', 'mizoram': '15', 'tripura': '16', 'meghalaya': '17',
    'assam': '18', 'west bengal': '19', 'jharkhand': '20', 'odisha': '21', 'chhattisgarh': '22', 'madhya pradesh': '23',
    'gujarat': '24', 'dadra and nagar haveli and daman and diu': '26', 'maharashtra': '27', 'karnataka': '29', 'goa': '30',
    'lakshadweep': '31', 'kerala': '32', 'tamil nadu': '33', 'puducherry': '34', 'andaman and nicobar islands': '35',
    'telangana': '36', 'andhra pradesh': '37', 'ladakh': '38'
}));

function buildInvoiceSnapshot(order, user, number, issuedAt = new Date()) {
    if (!order || order.paymentStatus !== 'paid' || !order.razorpayPaymentId) {
        throw new Error('Only a Razorpay-paid order can receive a GST invoice.');
    }
    const shipping = order.shippingAddress || {};
    const destination = normalizeState(shipping.state || '');
    if (!destination) throw new Error('The order has no delivery state for GST place-of-supply calculation.');
    if (!Array.isArray(order.items) || !order.items.length) throw new Error('The order has no items to invoice.');

    const sameState = destination === 'Bihar';
    const items = order.items.map((item) => {
        const quantity = Number(item.quantity);
        const unitPricePaise = Math.round(Number(item.price) * 100);
        if (!Number.isInteger(quantity) || quantity < 1 || !Number.isSafeInteger(unitPricePaise) || unitPricePaise < 0) {
            throw new Error('The order contains an invalid item price or quantity.');
        }
        const lineTotalPaise = unitPricePaise * quantity;
        const gstRate = Number.isFinite(Number(item.gstRate)) ? Number(item.gstRate) : 5;
        if (gstRate < 0 || gstRate > 100) throw new Error('The order contains an invalid GST rate.');
        const taxableValuePaise = Math.round(lineTotalPaise * 100 / (100 + gstRate));
        const totalTaxPaise = lineTotalPaise - taxableValuePaise;
        const cgstPaise = sameState ? Math.floor(totalTaxPaise / 2) : 0;
        const sgstPaise = sameState ? totalTaxPaise - cgstPaise : 0;
        return {
            name: String(item.name || 'INZEMT Bath Soap'),
            hsnCode: String(item.hsnCode || '3401'),
            quantity,
            unitPricePaise,
            lineTotalPaise,
            taxableValuePaise,
            gstRate,
            cgstPaise,
            sgstPaise,
            igstPaise: sameState ? 0 : totalTaxPaise,
            totalTaxPaise
        };
    });
    const totalPaise = items.reduce((sum, item) => sum + item.lineTotalPaise, 0);
    if (totalPaise !== Number(order.amount)) throw new Error('The order total does not match its item totals; invoice was not generated.');
    const taxableValuePaise = items.reduce((sum, item) => sum + item.taxableValuePaise, 0);
    const cgstPaise = items.reduce((sum, item) => sum + item.cgstPaise, 0);
    const sgstPaise = items.reduce((sum, item) => sum + item.sgstPaise, 0);
    const igstPaise = items.reduce((sum, item) => sum + item.igstPaise, 0);
    const totalTaxPaise = cgstPaise + sgstPaise + igstPaise;
    const phone = shipping.phone || '';
    return {
        order: order._id,
        customer: order.user?._id || order.user,
        invoiceNumber: number,
        financialYear: number.split('/')[1],
        issuedAt,
        currency: 'INR',
        seller: { name: SELLER.name, tradeName: SELLER.tradeName, address: SELLER.address, gstin: SELLER.gstin, state: SELLER.state, stateCode: SELLER.stateCode },
        recipient: {
            name: shipping.name || user?.name || 'Customer',
            address: addressText(shipping),
            gstin: String(order.customerGstin || user?.gstin || ''),
            state: destination,
            stateCode: STATE_CODES.get(destination.toLowerCase()) || String(shipping.stateCode || ''),
            email: user?.email || shipping.email || '',
            phone
        },
        placeOfSupply: destination,
        placeOfSupplyCode: STATE_CODES.get(destination.toLowerCase()) || String(shipping.stateCode || ''),
        supplyType: sameState ? 'intra-state' : 'inter-state',
        items,
        taxableValuePaise,
        cgstPaise,
        sgstPaise,
        igstPaise,
        totalTaxPaise,
        totalPaise,
        amountInWords: amountInWords(totalPaise),
        paymentMethod: String(order.paymentMethod || ''),
        paymentId: String(order.razorpayPaymentId || ''),
        paymentReference: String(order.paymentReference || ''),
        paymentReferenceType: String(order.paymentReferenceType || ''),
        events: [{ action: 'generated', detail: 'Created after verified Razorpay payment.', at: issuedAt }]
    };
}

async function getOrCreateInvoice(order, user) {
    const existing = await Invoice.findOne({ order: order._id });
    if (existing) return existing;
    const issuedAt = new Date();
    const fy = financialYear(issuedAt);
    try {
        return await mongoose.connection.transaction(async (session) => {
            const inTransaction = await Invoice.findOne({ order: order._id }).session(session);
            if (inTransaction) return inTransaction;
            const counter = await InvoiceCounter.findOneAndUpdate(
                { financialYear: fy },
                { $inc: { sequence: 1 } },
                { new: true, upsert: true, setDefaultsOnInsert: true, session }
            );
            const number = `IZ/${fy}/${String(counter.sequence).padStart(6, '0')}`;
            const snapshot = buildInvoiceSnapshot(order, user, number, issuedAt);
            const [created] = await Invoice.create([snapshot], { session });
            return created;
        });
    } catch (error) {
        if (error.code === 11000) {
            const duplicate = await Invoice.findOne({ order: order._id });
            if (duplicate) return duplicate;
        }
        throw error;
    }
}

module.exports = { SELLER, amountInWords, buildInvoiceSnapshot, financialYear, getOrCreateInvoice };
