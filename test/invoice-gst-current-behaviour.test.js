const test = require('node:test');
const assert = require('node:assert/strict');

const pricing = require('../lib/pricing');
const invoice = require('../lib/invoice');
const reports = require('../lib/reports');

function orderLine(overrides) {
  return Object.assign({
    id: 1,
    name: 'Indrayani Basmati Rice 5kg',
    sku: 'RICE-5KG',
    hsn: '1006',
    price: 100,
    qty: 1
  }, overrides || {});
}

test('CURRENT BEHAVIOUR: pricing and invoice use the HSN slab for an HSN-only line', () => {
  const item = orderLine();
  const billed = pricing.computeTotals([item], '');
  const printed = invoice.computeInvoiceFigures({ items: [item], coupon: '' });

  assert.deepEqual({
    subtotal: billed.subtotal,
    tax: billed.tax,
    cgst: billed.cgst,
    sgst: billed.sgst,
    total: billed.total
  }, {
    subtotal: 100,
    tax: 5,
    cgst: 2.5,
    sgst: 2.5,
    total: 105
  });

  assert.deepEqual({
    subtotal: printed.subtotal,
    tax: printed.tax,
    cgst: printed.cgst,
    sgst: printed.sgst,
    total: printed.total,
    gstPercent: printed.rows[0].gstPercent
  }, {
    subtotal: 100,
    tax: 5,
    cgst: 2.5,
    sgst: 2.5,
    total: 105,
    gstPercent: 5
  });
});

test('CORRECT BEHAVIOUR: invoice total and GST breakdown match what the customer was billed', () => {
  const item = orderLine({ price: 640 });
  const billed = pricing.computeTotals([item], '');
  const printed = invoice.computeInvoiceFigures({ items: [item], coupon: '' });

  assert.deepEqual({
    subtotal: printed.subtotal,
    tax: printed.tax,
    cgst: printed.cgst,
    sgst: printed.sgst,
    total: printed.total,
    gstPercent: printed.rows[0].gstPercent
  }, {
    subtotal: billed.subtotal,
    tax: billed.tax,
    cgst: billed.cgst,
    sgst: billed.sgst,
    total: billed.total,
    gstPercent: billed.lines[0].gstPercent
  });
});

test('CURRENT BEHAVIOUR: invoice applies SAVE10 using the billed pricing totals', () => {
  const item = orderLine({ price: 1000 });
  const billed = pricing.computeTotals([item], 'SAVE10');
  const printed = invoice.computeInvoiceFigures({ items: [item], coupon: 'SAVE10' });

  assert.deepEqual({
    discount: billed.discount,
    taxable: billed.taxable,
    tax: billed.tax,
    total: billed.total
  }, {
    discount: 100,
    taxable: 900,
    tax: 45,
    total: 945
  });

  assert.deepEqual({
    discount: printed.discount,
    tax: printed.tax,
    total: printed.total
  }, {
    discount: 100,
    tax: 45,
    total: 945
  });
});

test('CURRENT BEHAVIOUR: invoice HTML omits the reconciliation warning when totals match', () => {
  const item = orderLine();
  const html = invoice.render({
    id: 1001,
    date: '29/11/2026',
    customer: 'Test Customer',
    paymentMode: 'cash',
    status: 'completed',
    items: [item],
    coupon: '',
    total: pricing.computeTotals([item], '').total
  });

  assert.doesNotMatch(html, /Accountant Reconciliation Notice:/);
  assert.match(html, /CGST \+ SGST \(Total GST\)<\/td><td class="r">₹5\.00/);
  assert.match(html, /Invoice Total<\/td><td class="r">₹105\.00/);
});

test('CURRENT BEHAVIOUR: GST reconciliation matches an in-memory order', () => {
  const item = orderLine();
  const billed = pricing.computeTotals([item], '');
  const result = reports.getGstReconciliation({
    orders: [{
      id: 1001,
      date: '29/11/2026',
      customer: 'Test Customer',
      items: [item],
      coupon: '',
      subtotal: billed.subtotal,
      discount: billed.discount,
      tax: billed.tax,
      total: billed.total,
      status: 'completed'
    }]
  });

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.totalDelta, 0);
  assert.deepEqual(result.rows[0], {
    orderId: 1001,
    date: '29/11/2026',
    customer: 'Test Customer',
    coupon: '',
    ledgerSubtotal: 100,
    ledgerDiscount: 0,
    ledgerTax: 5,
    ledgerTotal: 105,
    invoiceDiscount: 0,
    invoiceTax: 5,
    invoiceTotal: 105,
    delta: 0,
    matched: true
  });
});
