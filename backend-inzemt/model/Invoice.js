const mongoose = require('mongoose');

const invoiceItemSchema = new mongoose.Schema({
    name: { type: String, required: true },
    hsnCode: { type: String, required: true, maxlength: 12 },
    quantity: { type: Number, required: true, min: 1 },
    unitPricePaise: { type: Number, required: true, min: 0 },
    lineTotalPaise: { type: Number, required: true, min: 0 },
    taxableValuePaise: { type: Number, required: true, min: 0 },
    gstRate: { type: Number, required: true, min: 0 },
    cgstPaise: { type: Number, required: true, min: 0, default: 0 },
    sgstPaise: { type: Number, required: true, min: 0, default: 0 },
    igstPaise: { type: Number, required: true, min: 0, default: 0 },
    totalTaxPaise: { type: Number, required: true, min: 0 }
}, { _id: false });

const partySchema = new mongoose.Schema({
    name: { type: String, required: true },
    tradeName: { type: String, default: '' },
    address: { type: String, default: '' },
    gstin: { type: String, default: '' },
    state: { type: String, default: '' },
    stateCode: { type: String, default: '' },
    email: { type: String, default: '' },
    phone: { type: String, default: '' }
}, { _id: false });

const invoiceSchema = new mongoose.Schema({
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, unique: true, index: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    invoiceNumber: { type: String, required: true, unique: true, maxlength: 16 },
    financialYear: { type: String, required: true, index: true },
    issuedAt: { type: Date, required: true },
    currency: { type: String, enum: ['INR'], default: 'INR', required: true },
    seller: { type: partySchema, required: true },
    recipient: { type: partySchema, required: true },
    placeOfSupply: { type: String, required: true },
    placeOfSupplyCode: { type: String, required: true },
    supplyType: { type: String, enum: ['intra-state', 'inter-state'], required: true },
    items: { type: [invoiceItemSchema], required: true },
    taxableValuePaise: { type: Number, required: true, min: 0 },
    cgstPaise: { type: Number, required: true, min: 0 },
    sgstPaise: { type: Number, required: true, min: 0 },
    igstPaise: { type: Number, required: true, min: 0 },
    totalTaxPaise: { type: Number, required: true, min: 0 },
    totalPaise: { type: Number, required: true, min: 0 },
    amountInWords: { type: String, required: true },
    paymentMethod: { type: String, default: '' },
    paymentId: { type: String, default: '' },
    paymentReference: { type: String, default: '' },
    paymentReferenceType: { type: String, default: '' },
    events: [{
        action: { type: String, enum: ['generated', 'emailed', 'email_failed'], required: true },
        actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        detail: { type: String, default: '', maxlength: 300 },
        at: { type: Date, default: Date.now }
    }]
}, { timestamps: true });

module.exports = mongoose.model('Invoice', invoiceSchema);
