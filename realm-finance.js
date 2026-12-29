/**
 * AuraFrame Universe — Realm 6: India + Global Finance, GST & PDF Invoice Engine
 * 100% Pure Proprietary JS + aura-pdf.js. Zero third-party libraries.
 */
import { AuraBus, sendTelemetryEvent } from './aura-bus.js';
import { buildPdfBytesFromJpegs } from './aura-pdf.js';

const API_BASE = 'https://auraframe-pro-api-production.up.railway.app';
const CFG = window.__AF_REALM6_CONFIG__ || { tab: 'gst' };
const $ = (id) => document.getElementById(id);

AuraBus.registerAddon({ id: 'realm-finance-desk', version: '1.0.0', gate: 'native_pdf_writer' });
AuraBus.syncGates(API_BASE);
sendTelemetryEvent(API_BASE, 'page_view', `r6:${CFG.tab}`);

const inrFmt = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt = (n) => inrFmt.format(Number.isFinite(n) ? n : 0);

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function toast(msg) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 3200);
}

function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// ============================================================================
// TABS
// ============================================================================
function activateTab(tabId) {
  document.querySelectorAll('[data-fin-tab]').forEach((b) => b.classList.toggle('active', b.dataset.finTab === tabId));
  document.querySelectorAll('[data-fin-panel]').forEach((p) => { p.style.display = p.dataset.finPanel === tabId ? 'block' : 'none'; });
  if (tabId === 'gst') calcGst();
  if (tabId === 'invoice') renderInvoiceRows();
  if (tabId === 'emi') { calcEmi(); calcSip(); }
  if (tabId === 'margin') calcMargin();
  if (tabId === 'units') { calcIndianScale(); calcUnits(); }
}

document.querySelectorAll('[data-fin-tab]').forEach((b) => b.addEventListener('click', () => activateTab(b.dataset.finTab)));

// ============================================================================
// 1. INDIA GST CALCULATOR (EXCLUSIVE / INCLUSIVE + CGST/SGST/IGST)
// ============================================================================
function calcGst() {
  const out = $('gstOut');
  if (!out) return;
  const amount = Math.max(0, Number($('gstAmount')?.value || 0));
  const rate = Math.max(0, Number($('gstRate')?.value || 18));
  const mode = $('gstMode')?.value || 'exclusive';
  const supply = $('gstSupply')?.value || 'intra';

  let base = amount, gst = 0, total = amount;
  if (mode === 'exclusive') {
    gst = base * (rate / 100);
    total = base + gst;
  } else {
    base = amount / (1 + rate / 100);
    gst = amount - base;
    total = amount;
  }

  const taxRows = supply === 'inter'
    ? `<tr><td class="fin-k">IGST (${rate}%)</td><td class="fin-v"><strong>INR ${fmt(gst)}</strong></td></tr>`
    : `<tr><td class="fin-k">CGST (${rate / 2}%)</td><td class="fin-v">INR ${fmt(gst / 2)}</td></tr>
       <tr><td class="fin-k">SGST (${rate / 2}%)</td><td class="fin-v">INR ${fmt(gst / 2)}</td></tr>`;

  out.innerHTML = `
    <table class="fin-table">
      <tr><td class="fin-k">Taxable Value (Base)</td><td class="fin-v"><strong>INR ${fmt(base)}</strong></td></tr>
      ${taxRows}
      <tr><td class="fin-k">Total GST (${rate}%)</td><td class="fin-v">INR ${fmt(gst)}</td></tr>
      <tr><td class="fin-k">Final Invoice Total</td><td class="fin-v"><strong style="color:var(--accent); font-size:17px">INR ${fmt(total)}</strong></td></tr>
    </table>
  `;
}

['gstAmount', 'gstRate', 'gstMode', 'gstSupply'].forEach((id) => {
  $(id)?.addEventListener('input', calcGst);
  $(id)?.addEventListener('change', calcGst);
});

// ============================================================================
// 2. MULTI-ITEM GST TAX / PROFORMA PDF INVOICE BUILDER (POWERED BY AURA-PDF)
// ============================================================================
let invoiceItems = [
  { desc: 'Website & Software Service', hsn: '998314', qty: 1, price: 2500, gst: 18 },
  { desc: 'Priority Maintenance Support', hsn: '998313', qty: 1, price: 1000, gst: 18 }
];

function detectInterState(sellerGstin, buyerGstin) {
  const s = String(sellerGstin || '').trim().slice(0, 2);
  const b = String(buyerGstin || '').trim().slice(0, 2);
  if (/^\d{2}$/.test(s) && /^\d{2}$/.test(b)) return s !== b;
  return ($('invTaxType')?.value || 'auto') === 'igst';
}

function computeInvoiceTotals() {
  const manualType = $('invTaxType')?.value || 'auto';
  const isInter = manualType === 'auto'
    ? detectInterState($('invSellerGstin')?.value, $('invBuyerGstin')?.value)
    : manualType === 'igst';

  let subTotal = 0;
  let totalTax = 0;
  const rows = invoiceItems.map((it) => {
    const qty = Math.max(0, Number(it.qty) || 0);
    const price = Math.max(0, Number(it.price) || 0);
    const rate = Math.max(0, Number(it.gst) || 0);
    const taxable = qty * price;
    const tax = taxable * (rate / 100);
    subTotal += taxable;
    totalTax += tax;
    return { ...it, qty, price, rate, taxable, tax, total: taxable + tax };
  });
  return { isInter, rows, subTotal, totalTax, grandTotal: subTotal + totalTax };
}

function renderInvoiceRows() {
  const tbody = $('invItemsBody');
  if (!tbody) return;
  tbody.innerHTML = invoiceItems.map((it, i) => `
    <tr>
      <td><input class="fin-input fin-sm" data-inv-f="desc" data-idx="${i}" value="${esc(it.desc)}" placeholder="Product or service" /></td>
      <td><input class="fin-input fin-sm" data-inv-f="hsn" data-idx="${i}" value="${esc(it.hsn)}" placeholder="HSN/SAC" style="width:90px" /></td>
      <td><input class="fin-input fin-sm" data-inv-f="qty" data-idx="${i}" type="number" min="0" step="1" value="${it.qty}" style="width:70px" /></td>
      <td><input class="fin-input fin-sm" data-inv-f="price" data-idx="${i}" type="number" min="0" step="0.01" value="${it.price}" style="width:105px" /></td>
      <td>
        <select class="fin-select fin-sm" data-inv-f="gst" data-idx="${i}" style="width:82px">
          ${[0, 3, 5, 12, 18, 28].map((r) => `<option value="${r}" ${Number(it.gst) === r ? 'selected' : ''}>${r}%</option>`).join('')}
        </select>
      </td>
      <td><button class="btn" data-inv-rm="${i}" type="button" style="padding:6px 10px">X</button></td>
    </tr>
  `).join('');

  tbody.querySelectorAll('[data-inv-f]').forEach((el) => {
    const onEdit = () => {
      const idx = Number(el.dataset.idx);
      const field = el.dataset.invF;
      invoiceItems[idx][field] = ['qty', 'price', 'gst'].includes(field) ? Number(el.value || 0) : el.value;
      updateInvoiceSummary();
    };
    el.addEventListener('input', onEdit);
    el.addEventListener('change', onEdit);
  });

  tbody.querySelectorAll('[data-inv-rm]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (invoiceItems.length <= 1) return toast('At least 1 line item is required.');
      invoiceItems.splice(Number(btn.dataset.invRm), 1);
      renderInvoiceRows();
    });
  });

  updateInvoiceSummary();
}

function updateInvoiceSummary() {
  const box = $('invSummary');
  if (!box) return;
  const calc = computeInvoiceTotals();
  const taxLine = calc.isInter
    ? `IGST: INR ${fmt(calc.totalTax)}`
    : `CGST: INR ${fmt(calc.totalTax / 2)} | SGST: INR ${fmt(calc.totalTax / 2)}`;
  box.innerHTML = `
    <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:10px; align-items:center">
      <div>
        <span class="fin-badge">${calc.isInter ? 'INTER-STATE IGST' : 'INTRA-STATE CGST + SGST'}</span>
        <span class="sub" style="margin-left:8px">Taxable: INR ${fmt(calc.subTotal)} | ${taxLine}</span>
      </div>
      <strong style="color:var(--accent); font-size:18px">Grand Total: INR ${fmt(calc.grandTotal)}</strong>
    </div>
  `;
}

function buildInvoiceCanvas() {
  const calc = computeInvoiceTotals();
  const c = document.createElement('canvas');
  c.width = 1240;
  c.height = 1754;
  const ctx = c.getContext('2d');

  // Crisp A4 white sheet
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);

  // Header band
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, c.width, 165);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 40px system-ui, -apple-system, sans-serif';
  ctx.fillText(($('invDocTitle')?.value || 'TAX INVOICE').toUpperCase(), 64, 82);
  ctx.fillStyle = '#fbbf24';
  ctx.font = '600 22px system-ui, sans-serif';
  ctx.fillText(calc.isInter ? 'INTER-STATE SUPPLY (IGST)' : 'INTRA-STATE SUPPLY (CGST + SGST)', 64, 124);

  const invNo = ($('invNumber')?.value || 'INV-2026-001').trim();
  const invDate = ($('invDate')?.value || new Date().toISOString().slice(0, 10)).trim();
  ctx.fillStyle = '#e2e8f0';
  ctx.textAlign = 'right';
  ctx.font = '700 24px system-ui, sans-serif';
  ctx.fillText(`Invoice #: ${invNo}`, 1176, 78);
  ctx.font = '500 20px system-ui, sans-serif';
  ctx.fillText(`Date: ${invDate}`, 1176, 116);
  ctx.textAlign = 'left';

  // Seller & Buyer cards
  const drawParty = (x, label, name, gstin, addr) => {
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, 200, 536, 200);
    ctx.fillStyle = '#64748b';
    ctx.font = '700 18px system-ui, sans-serif';
    ctx.fillText(label, x + 22, 234);
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.fillText(String(name || 'Not Specified').slice(0, 34), x + 22, 272);
    ctx.fillStyle = '#334155';
    ctx.font = '600 19px system-ui, sans-serif';
    ctx.fillText(`GSTIN: ${(gstin || 'N/A').toUpperCase()}`, x + 22, 308);
    ctx.font = '400 18px system-ui, sans-serif';
    ctx.fillText(String(addr || '').slice(0, 52), x + 22, 344);
    ctx.fillText(String(addr || '').slice(52, 104), x + 22, 372);
  };

  drawParty(64, 'SUPPLIER / FROM', $('invSellerName')?.value, $('invSellerGstin')?.value, $('invSellerAddr')?.value);
  drawParty(640, 'BILL TO / CUSTOMER', $('invBuyerName')?.value, $('invBuyerGstin')?.value, $('invBuyerAddr')?.value);

  // Table header
  let y = 445;
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(64, y, 1112, 48);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 19px system-ui, sans-serif';
  ctx.fillText('#', 80, y + 31);
  ctx.fillText('Description', 120, y + 31);
  ctx.fillText('HSN/SAC', 530, y + 31);
  ctx.fillText('Qty', 670, y + 31);
  ctx.fillText('Rate', 760, y + 31);
  ctx.fillText('GST%', 905, y + 31);
  ctx.textAlign = 'right';
  ctx.fillText('Amount (INR)', 1160, y + 31);
  ctx.textAlign = 'left';

  y += 48;
  calc.rows.slice(0, 14).forEach((r, idx) => {
    ctx.fillStyle = idx % 2 === 0 ? '#f8fafc' : '#ffffff';
    ctx.fillRect(64, y, 1112, 54);
    ctx.strokeStyle = '#e2e8f0';
    ctx.strokeRect(64, y, 1112, 54);
    ctx.fillStyle = '#0f172a';
    ctx.font = '500 19px system-ui, sans-serif';
    ctx.fillText(String(idx + 1), 80, y + 34);
    ctx.fillText(String(r.desc || '').slice(0, 34), 120, y + 34);
    ctx.fillText(String(r.hsn || '-').slice(0, 10), 530, y + 34);
    ctx.fillText(String(r.qty), 670, y + 34);
    ctx.fillText(fmt(r.price), 760, y + 34);
    ctx.fillText(`${r.rate}%`, 905, y + 34);
    ctx.textAlign = 'right';
    ctx.font = '600 19px system-ui, sans-serif';
    ctx.fillText(fmt(r.total), 1160, y + 34);
    ctx.textAlign = 'left';
    y += 54;
  });

  // Totals summary box
  const sumY = Math.max(y + 36, 1180);
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(680, sumY, 496, 210);
  ctx.strokeStyle = '#cbd5e1';
  ctx.strokeRect(680, sumY, 496, 210);

  const drawSumRow = (ry, k, v, bold = false) => {
    ctx.fillStyle = bold ? '#0f172a' : '#334155';
    ctx.font = `${bold ? '700 24px' : '500 20px'} system-ui, sans-serif`;
    ctx.fillText(k, 704, ry);
    ctx.textAlign = 'right';
    ctx.fillText(v, 1154, ry);
    ctx.textAlign = 'left';
  };
  drawSumRow(sumY + 42, 'Taxable Subtotal', `INR ${fmt(calc.subTotal)}`);
  if (calc.isInter) {
    drawSumRow(sumY + 84, 'IGST Total', `INR ${fmt(calc.totalTax)}`);
  } else {
    drawSumRow(sumY + 80, 'CGST Total', `INR ${fmt(calc.totalTax / 2)}`);
    drawSumRow(sumY + 114, 'SGST Total', `INR ${fmt(calc.totalTax / 2)}`);
  }
  ctx.strokeStyle = '#94a3b8';
  ctx.beginPath();
  ctx.moveTo(704, sumY + 142);
  ctx.lineTo(1154, sumY + 142);
  ctx.stroke();
  drawSumRow(sumY + 184, 'Grand Total', `INR ${fmt(calc.grandTotal)}`, true);

  // Notes & Signatory Box
  const notes = ($('invNotes')?.value || 'Thank you for your business. Subject to local jurisdiction.').trim();
  ctx.fillStyle = '#475569';
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText('TERMS & NOTES', 64, sumY + 34);
  ctx.font = '400 18px system-ui, sans-serif';
  ctx.fillText(notes.slice(0, 56), 64, sumY + 68);
  ctx.fillText(notes.slice(56, 112), 64, sumY + 98);

  // Standardized Footer & Authorized Signatory Box
  ctx.strokeStyle = '#cbd5e1';
  ctx.strokeRect(820, 1460, 356, 170);
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillText(`For ${String($('invSellerName')?.value || 'Company').slice(0, 26)}`, 842, 1496);
  ctx.fillStyle = '#64748b';
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillText('Authorized Signatory', 842, 1608);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 16px system-ui, sans-serif';
  ctx.fillText('Computer-generated invoice created locally via AuraFrame Universe (Zero Server Upload).', 64, 1702);

  return c;
}

$('invAddItemBtn')?.addEventListener('click', () => {
  invoiceItems.push({ desc: 'New Item / Service', hsn: '', qty: 1, price: 0, gst: 18 });
  renderInvoiceRows();
});

['invSellerGstin', 'invBuyerGstin', 'invTaxType'].forEach((id) => {
  $(id)?.addEventListener('input', updateInvoiceSummary);
  $(id)?.addEventListener('change', updateInvoiceSummary);
});

$('invPdfBtn')?.addEventListener('click', async () => {
  const c = buildInvoiceCanvas();
  const jpgBlob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
  const bytes = new Uint8Array(await jpgBlob.arrayBuffer());
  const pdfBytes = buildPdfBytesFromJpegs([{ bytes, pageWidthPt: 595.28, pageHeightPt: 841.89, marginPt: 0 }]);
  const invNo = ($('invNumber')?.value || 'Invoice').replace(/[^a-z0-9-_]/gi, '_');
  downloadBlob(new Blob([pdfBytes], { type: 'application/pdf' }), `${invNo}.pdf`);
  toast(`Downloaded A4 PDF Invoice (${(pdfBytes.length / 1024).toFixed(1)} KB)`);
  sendTelemetryEvent(API_BASE, 'mode_run', 'r6:invoice_pdf');
});

$('invPngBtn')?.addEventListener('click', () => {
  const c = buildInvoiceCanvas();
  const invNo = ($('invNumber')?.value || 'Invoice').replace(/[^a-z0-9-_]/gi, '_');
  c.toBlob((blob) => blob && downloadBlob(blob, `${invNo}.png`), 'image/png');
  toast('Downloaded HD PNG Invoice');
});

// ============================================================================
// 3. LOAN EMI & SIP / CAGR CALCULATORS
// ============================================================================
function calcEmi() {
  const out = $('emiOut');
  if (!out) return;
  const P = Math.max(0, Number($('emiPrincipal')?.value || 0));
  const annual = Math.max(0, Number($('emiRate')?.value || 0));
  const months = Math.max(1, Math.round(Number($('emiYears')?.value || 1) * 12));
  const r = annual / 12 / 100;
  const emi = r === 0 ? P / months : (P * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
  const totalPay = emi * months;
  const interest = totalPay - P;
  out.innerHTML = `
    <table class="fin-table">
      <tr><td class="fin-k">Monthly EMI</td><td class="fin-v"><strong style="color:var(--accent); font-size:17px">INR ${fmt(emi)}</strong></td></tr>
      <tr><td class="fin-k">Principal Loan</td><td class="fin-v">INR ${fmt(P)}</td></tr>
      <tr><td class="fin-k">Total Interest</td><td class="fin-v">INR ${fmt(interest)}</td></tr>
      <tr><td class="fin-k">Total Repayment (${months} mo)</td><td class="fin-v"><strong>INR ${fmt(totalPay)}</strong></td></tr>
    </table>
  `;
}

function calcSip() {
  const out = $('sipOut');
  if (!out) return;
  const monthly = Math.max(0, Number($('sipMonthly')?.value || 0));
  const rate = Math.max(0, Number($('sipRate')?.value || 0));
  const years = Math.max(1, Number($('sipYears')?.value || 1));
  const n = Math.round(years * 12);
  const i = rate / 12 / 100;
  const invested = monthly * n;
  const future = i === 0 ? invested : monthly * ((Math.pow(1 + i, n) - 1) / i) * (1 + i);
  const gain = future - invested;
  out.innerHTML = `
    <table class="fin-table">
      <tr><td class="fin-k">Estimated Corpus</td><td class="fin-v"><strong style="color:#34d399; font-size:17px">INR ${fmt(future)}</strong></td></tr>
      <tr><td class="fin-k">Total Invested</td><td class="fin-v">INR ${fmt(invested)}</td></tr>
      <tr><td class="fin-k">Wealth Gain</td><td class="fin-v">INR ${fmt(gain)}</td></tr>
    </table>
  `;
}

['emiPrincipal', 'emiRate', 'emiYears'].forEach((id) => $(id)?.addEventListener('input', calcEmi));
['sipMonthly', 'sipRate', 'sipYears'].forEach((id) => $(id)?.addEventListener('input', calcSip));

// ============================================================================
// 4. BUSINESS MARGIN, MARKUP & BREAK-EVEN CALCULATOR
// ============================================================================
function calcMargin() {
  const out = $('marginOut');
  if (!out) return;
  const cost = Math.max(0, Number($('mgCost')?.value || 0));
  const sell = Math.max(0, Number($('mgSell')?.value || 0));
  const fixed = Math.max(0, Number($('mgFixed')?.value || 0));
  const profit = sell - cost;
  const marginPct = sell > 0 ? (profit / sell) * 100 : 0;
  const markupPct = cost > 0 ? (profit / cost) * 100 : 0;
  const breakEvenUnits = profit > 0 ? Math.ceil(fixed / profit) : null;
  out.innerHTML = `
    <table class="fin-table">
      <tr><td class="fin-k">Profit per Unit</td><td class="fin-v"><strong style="color:${profit >= 0 ? '#34d399' : '#f87171'}">INR ${fmt(profit)}</strong></td></tr>
      <tr><td class="fin-k">Gross Margin %</td><td class="fin-v"><strong>${marginPct.toFixed(2)}%</strong></td></tr>
      <tr><td class="fin-k">Markup %</td><td class="fin-v">${markupPct.toFixed(2)}%</td></tr>
      <tr><td class="fin-k">Break-Even Volume</td><td class="fin-v">${breakEvenUnits !== null ? `<strong>${breakEvenUnits.toLocaleString('en-IN')} units</strong> (INR ${fmt(breakEvenUnits * sell)} revenue)` : 'Selling price must exceed unit cost'}</td></tr>
    </table>
  `;
}

['mgCost', 'mgSell', 'mgFixed'].forEach((id) => $(id)?.addEventListener('input', calcMargin));

// ============================================================================
// 5. LAKHS/CRORES <-> MILLIONS/BILLIONS + UNIVERSAL UNIT CONVERTER
// ============================================================================
function calcIndianScale() {
  const out = $('scaleOut');
  if (!out) return;
  const val = Number($('scaleVal')?.value || 0);
  const unit = $('scaleUnit')?.value || 'crore';
  const mult = { thousand: 1e3, lakh: 1e5, million: 1e6, crore: 1e7, billion: 1e9 };
  const raw = val * (mult[unit] || 1);
  out.innerHTML = `
    <table class="fin-table">
      <tr><td class="fin-k">Exact Number (Indian)</td><td class="fin-v"><strong>${raw.toLocaleString('en-IN')}</strong></td></tr>
      <tr><td class="fin-k">Lakhs (10^5)</td><td class="fin-v">${(raw / 1e5).toLocaleString('en-IN', { maximumFractionDigits: 4 })} Lakhs</td></tr>
      <tr><td class="fin-k">Crores (10^7)</td><td class="fin-v">${(raw / 1e7).toLocaleString('en-IN', { maximumFractionDigits: 4 })} Crores</td></tr>
      <tr><td class="fin-k">Millions (10^6)</td><td class="fin-v">${(raw / 1e6).toLocaleString('en-US', { maximumFractionDigits: 4 })} Million</td></tr>
      <tr><td class="fin-k">Billions (10^9)</td><td class="fin-v">${(raw / 1e9).toLocaleString('en-US', { maximumFractionDigits: 6 })} Billion</td></tr>
    </table>
  `;
}

const UNIT_FACTORS = {
  length: { m: 1, km: 1000, cm: 0.01, mm: 0.001, ft: 0.3048, in: 0.0254, mi: 1609.344 },
  weight: { kg: 1, g: 0.001, mg: 1e-6, lb: 0.45359237, oz: 0.02834952, ton: 1000 },
  data: { B: 1, KB: 1024, MB: 1048576, GB: 1073741824, TB: 1099511627776 }
};

function populateUnitSelects() {
  const cat = $('unitCat')?.value || 'length';
  const keys = Object.keys(UNIT_FACTORS[cat] || {});
  const fromEl = $('unitFrom');
  const toEl = $('unitTo');
  if (!fromEl || !toEl) return;
  fromEl.innerHTML = keys.map((k) => `<option value="${k}">${k}</option>`).join('');
  toEl.innerHTML = keys.map((k, i) => `<option value="${k}" ${i === 1 ? 'selected' : ''}>${k}</option>`).join('');
  calcUnits();
}

function calcUnits() {
  const out = $('unitOut');
  if (!out) return;
  const cat = $('unitCat')?.value || 'length';
  const val = Number($('unitVal')?.value || 0);
  const f = UNIT_FACTORS[cat]?.[$('unitFrom')?.value] || 1;
  const t = UNIT_FACTORS[cat]?.[$('unitTo')?.value] || 1;
  const res = (val * f) / t;
  out.innerHTML = `<div style="font-size:18px; font-weight:700; color:var(--accent)">${val} ${esc($('unitFrom')?.value)} = ${Number(res.toFixed(6))} ${esc($('unitTo')?.value)}</div>`;
}

['scaleVal', 'scaleUnit'].forEach((id) => {
  $(id)?.addEventListener('input', calcIndianScale);
  $(id)?.addEventListener('change', calcIndianScale);
});
$('unitCat')?.addEventListener('change', populateUnitSelects);
['unitVal', 'unitFrom', 'unitTo'].forEach((id) => {
  $(id)?.addEventListener('input', calcUnits);
  $(id)?.addEventListener('change', calcUnits);
});

if ($('invDate') && !$('invDate').value) {
  $('invDate').value = new Date().toISOString().slice(0, 10);
}
populateUnitSelects();
activateTab(CFG.tab || 'gst');
