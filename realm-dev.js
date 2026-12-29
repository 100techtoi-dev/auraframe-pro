/**
 * AuraFrame Universe — Realm 5: Pure Security, Crypto, QR/UPI & Developer Suite
 * 100% On-Device Offline Engine (Web Crypto SubtleCrypto + aura-qr.js). Zero external deps.
 */
import { AuraBus, sendTelemetryEvent } from './aura-bus.js';
import { generateQrMatrix, renderQrToSvg, renderQrToCanvas } from './aura-qr.js';

const API_BASE = 'https://auraframe-pro-api-production.up.railway.app';
const CFG = window.__AF_REALM5_CONFIG__ || { tab: 'qr' };
const $ = (id) => document.getElementById(id);

AuraBus.registerAddon({ id: 'realm-dev-security', version: '1.0.0', gate: 'addon_extension_bus' });
AuraBus.syncGates(API_BASE);
sendTelemetryEvent(API_BASE, 'page_view', `r5:${CFG.tab}`);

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

async function copyText(text, label = 'Copied') {
  try {
    await navigator.clipboard.writeText(String(text));
    toast(`${label} to clipboard`);
  } catch {
    toast('Select text manually to copy');
  }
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
  document.querySelectorAll('[data-dev-tab]').forEach((b) => b.classList.toggle('active', b.dataset.devTab === tabId));
  document.querySelectorAll('[data-dev-panel]').forEach((p) => { p.style.display = p.dataset.devPanel === tabId ? 'block' : 'none'; });
  if (tabId === 'qr' && !$('qrCanvas')?.dataset.init) renderQrNow();
  if (tabId === 'hash' && !$('hashOut')?.dataset.init) { runHashes(); genPassword(); }
  if (tabId === 'regex' && !$('regexOut')?.dataset.init) { runRegex(); runDiff(); }
}

document.querySelectorAll('[data-dev-tab]').forEach((b) => b.addEventListener('click', () => activateTab(b.dataset.devTab)));

// ============================================================================
// 1. PURE ISO QR & INDIA UPI PAYMENT QR GENERATOR
// ============================================================================
let lastQr = null;
let lastQrSvg = '';

function buildQrPayload() {
  const mode = $('qrModeSelect')?.value || 'upi';
  if (mode === 'upi') {
    const pa = ($('upiVpa')?.value || '').trim();
    const pn = ($('upiName')?.value || '').trim();
    const am = ($('upiAmount')?.value || '').trim();
    const tn = ($('upiNote')?.value || '').trim();
    if (!pa) return 'upi://pay?pa=yourname@upi&pn=Your%20Name&cu=INR';
    const params = new URLSearchParams({ pa, pn: pn || pa, cu: 'INR' });
    if (am && Number(am) > 0) params.set('am', Number(am).toFixed(2));
    if (tn) params.set('tn', tn);
    return `upi://pay?${params.toString()}`;
  }
  if (mode === 'wifi') {
    const ssid = ($('wifiSsid')?.value || '').replace(/([\\;,:"])/g, '\\$1');
    const pass = ($('wifiPass')?.value || '').replace(/([\\;,:"])/g, '\\$1');
    const enc = $('wifiEnc')?.value || 'WPA';
    return `WIFI:T:${enc};S:${ssid || 'MyWiFi'};P:${pass};;`;
  }
  return ($('qrRawText')?.value || 'https://auraframe-pro.auraframepro.workers.dev/tools').trim();
}

function toggleQrModeInputs() {
  const mode = $('qrModeSelect')?.value || 'upi';
  if ($('qrFieldsUpi')) $('qrFieldsUpi').style.display = mode === 'upi' ? 'grid' : 'none';
  if ($('qrFieldsWifi')) $('qrFieldsWifi').style.display = mode === 'wifi' ? 'grid' : 'none';
  if ($('qrFieldsRaw')) $('qrFieldsRaw').style.display = mode === 'raw' ? 'block' : 'none';
  renderQrNow();
}

function renderQrNow() {
  const canvas = $('qrCanvas');
  if (!canvas) return;
  canvas.dataset.init = '1';
  const payload = buildQrPayload();
  const fg = $('qrFgColor')?.value || '#0b0f19';
  const bg = $('qrBgColor')?.value || '#ffffff';
  const caption = ($('qrCaption')?.value || '').trim();
  const meta = $('qrMetaInfo');
  try {
    lastQr = generateQrMatrix(payload);
    lastQrSvg = renderQrToSvg(lastQr, { fg, bg, pixelSize: 512 });
    renderQrToCanvas(canvas, lastQr, { fg, bg, targetPx: 560, caption });
    if (meta) {
      meta.innerHTML = `<span class="dev-pill dev-ok">QR v${lastQr.version} (${lastQr.size}x${lastQr.size})</span> <span class="sub">ECC-M | Mask #${lastQr.mask} | ${new TextEncoder().encode(payload).length} bytes</span><div class="dev-mono-sm" style="margin-top:6px">${esc(payload)}</div>`;
    }
  } catch (err) {
    if (meta) meta.innerHTML = `<div class="dev-err">${esc(err.message)}</div>`;
  }
}

$('qrModeSelect')?.addEventListener('change', toggleQrModeInputs);
['upiVpa', 'upiName', 'upiAmount', 'upiNote', 'wifiSsid', 'wifiPass', 'wifiEnc', 'qrRawText', 'qrFgColor', 'qrBgColor', 'qrCaption'].forEach((id) => {
  $(id)?.addEventListener('input', renderQrNow);
  $(id)?.addEventListener('change', renderQrNow);
});
$('qrDlPngBtn')?.addEventListener('click', () => {
  const c = $('qrCanvas');
  if (!c) return;
  c.toBlob((blob) => blob && downloadBlob(blob, 'AuraFrame-QR-Code.png'), 'image/png');
  sendTelemetryEvent(API_BASE, 'mode_run', 'r5:qr_png');
});
$('qrDlSvgBtn')?.addEventListener('click', () => {
  if (!lastQrSvg) return;
  downloadBlob(new Blob([lastQrSvg], { type: 'image/svg+xml' }), 'AuraFrame-QR-Code.svg');
  sendTelemetryEvent(API_BASE, 'mode_run', 'r5:qr_svg');
});
$('qrCopyPayloadBtn')?.addEventListener('click', () => copyText(buildQrPayload(), 'QR payload copied'));

// ============================================================================
// 2. AES-256-GCM OFFLINE ENCRYPTOR / DECRYPTOR (PBKDF2 120K ITERATIONS)
// ============================================================================
function b64EncodeBytes(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function b64DecodeBytes(b64) {
  const bin = atob(String(b64).trim());
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveAesKey(passphrase, salt, usages) {
  const baseKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usages
  );
}

$('aesEncryptBtn')?.addEventListener('click', async () => {
  const plain = $('aesInput')?.value || '';
  const pass = $('aesPass')?.value || '';
  if (!plain || !pass) return toast('Enter both message text and a passphrase.');
  try {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveAesKey(pass, salt, ['encrypt']);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plain)));
    const packed = new Uint8Array(1 + 16 + 12 + ct.length);
    packed[0] = 1; // format v1
    packed.set(salt, 1);
    packed.set(iv, 17);
    packed.set(ct, 29);
    $('aesOutput').value = `AURA-AES256-V1.${b64EncodeBytes(packed)}`;
    toast('Encrypted locally with AES-256-GCM (PBKDF2-120k)');
    sendTelemetryEvent(API_BASE, 'mode_run', 'r5:aes_enc');
  } catch (err) {
    toast(err.message || 'Encryption failed');
  }
});

$('aesDecryptBtn')?.addEventListener('click', async () => {
  const raw = ($('aesInput')?.value || '').trim();
  const pass = $('aesPass')?.value || '';
  if (!raw || !pass) return toast('Paste encrypted cipher text and passphrase.');
  try {
    const payload = raw.startsWith('AURA-AES256-V1.') ? raw.slice(15) : raw;
    const packed = b64DecodeBytes(payload);
    if (packed.length < 46 || packed[0] !== 1) throw new Error('Invalid AuraFrame AES ciphertext format');
    const salt = packed.slice(1, 17);
    const iv = packed.slice(17, 29);
    const ct = packed.slice(29);
    const key = await deriveAesKey(pass, salt, ['decrypt']);
    const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    $('aesOutput').value = new TextDecoder().decode(plainBuf);
    toast('Decrypted cleanly!');
    sendTelemetryEvent(API_BASE, 'mode_run', 'r5:aes_dec');
  } catch {
    toast('Decryption failed: wrong passphrase or altered ciphertext.');
  }
});
$('aesCopyBtn')?.addEventListener('click', () => copyText($('aesOutput')?.value || '', 'AES output copied'));

// ============================================================================
// 3. CRYPTO HASHING (SHA-1/256/384/512 + HMAC) & SECURE PASSWORD LAB
// ============================================================================
function bufToHex(buf) {
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function runHashes(fileBytes = null, fileLabel = '') {
  const box = $('hashOut');
  if (!box) return;
  box.dataset.init = '1';
  const data = fileBytes || new TextEncoder().encode($('hashTextInput')?.value || '');
  const hmacSecret = $('hmacKeyInput')?.value || '';
  const algos = ['SHA-256', 'SHA-512', 'SHA-384', 'SHA-1'];
  const rows = [];
  for (const algo of algos) {
    const digest = await crypto.subtle.digest(algo, data);
    rows.push([algo, bufToHex(digest)]);
  }
  if (hmacSecret) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(hmacSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = await crypto.subtle.sign('HMAC', key, data);
    rows.push(['HMAC-SHA256', bufToHex(sig)]);
  }
  box.innerHTML = `
    ${fileLabel ? `<div class="sub" style="margin-bottom:8px">Hashed File: <strong>${esc(fileLabel)}</strong> (${(data.byteLength / 1024).toFixed(1)} KB)</div>` : ''}
    <table class="dev-table">
      ${rows.map(([k, v]) => `<tr><td class="dev-k">${k}</td><td class="dev-v"><code class="dev-mono-sm">${v}</code></td><td style="width:62px"><button class="btn dev-copy-btn" data-copy="${v}" type="button">Copy</button></td></tr>`).join('')}
    </table>
  `;
  box.querySelectorAll('.dev-copy-btn').forEach((b) => b.addEventListener('click', () => copyText(b.dataset.copy, 'Hash copied')));
}

$('hashTextInput')?.addEventListener('input', () => runHashes());
$('hmacKeyInput')?.addEventListener('input', () => runHashes());
$('hashFileInput')?.addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  const buf = new Uint8Array(await f.arrayBuffer());
  runHashes(buf, f.name);
});

function genPassword() {
  const len = Math.max(8, Math.min(64, Number($('pwLenInput')?.value || 20)));
  if ($('pwLenLabel')) $('pwLenLabel').textContent = String(len);
  let pool = '';
  if ($('pwUpper')?.checked !== false) pool += 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  if ($('pwLower')?.checked !== false) pool += 'abcdefghijkmnopqrstuvwxyz';
  if ($('pwNums')?.checked !== false) pool += '23456789';
  if ($('pwSyms')?.checked !== false) pool += '!@#$%^&*()-_=+[]{}';
  if (!pool) pool = 'abcdefghijkmnopqrstuvwxyz23456789';
  const rand = new Uint32Array(len);
  crypto.getRandomValues(rand);
  let pw = '';
  for (let i = 0; i < len; i++) pw += pool[rand[i] % pool.length];
  const entropy = Math.round(len * Math.log2(pool.length));
  if ($('pwOut')) $('pwOut').value = pw;
  if ($('pwEntropy')) $('pwEntropy').textContent = `${entropy} bits entropy (${entropy >= 90 ? 'Very Strong' : entropy >= 64 ? 'Strong' : 'Moderate'})`;
}

['pwLenInput', 'pwUpper', 'pwLower', 'pwNums', 'pwSyms'].forEach((id) => $(id)?.addEventListener('input', genPassword));
$('pwGenBtn')?.addEventListener('click', genPassword);
$('pwCopyBtn')?.addEventListener('click', () => copyText($('pwOut')?.value || '', 'Password copied'));

// ============================================================================
// 4. JSON FORMATTER / VALIDATOR & JSON <-> CSV CONVERTER
// ============================================================================
$('jsonFmtBtn')?.addEventListener('click', () => {
  try {
    const obj = JSON.parse($('jsonInput').value);
    $('jsonOutput').value = JSON.stringify(obj, null, 2);
    toast('Valid JSON formatted');
  } catch (e) {
    $('jsonOutput').value = `JSON Syntax Error: ${e.message}`;
  }
});

$('jsonMinBtn')?.addEventListener('click', () => {
  try {
    $('jsonOutput').value = JSON.stringify(JSON.parse($('jsonInput').value));
    toast('JSON minified');
  } catch (e) {
    $('jsonOutput').value = `JSON Syntax Error: ${e.message}`;
  }
});

$('jsonToCsvBtn')?.addEventListener('click', () => {
  try {
    const arr = JSON.parse($('jsonInput').value);
    if (!Array.isArray(arr) || !arr.length) throw new Error('Input must be a non-empty JSON array of objects');
    const keys = [...new Set(arr.flatMap((o) => (o && typeof o === 'object') ? Object.keys(o) : []))];
    const escCsv = (v) => {
      const s = v == null ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v));
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [keys.join(','), ...arr.map((row) => keys.map((k) => escCsv(row?.[k])).join(','))];
    $('jsonOutput').value = lines.join('\n');
    toast(`Converted ${arr.length} rows to CSV`);
  } catch (e) {
    $('jsonOutput').value = `CSV Convert Error: ${e.message}`;
  }
});

$('csvToJsonBtn')?.addEventListener('click', () => {
  const raw = ($('jsonInput').value || '').trim();
  const lines = raw.split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return toast('Enter CSV with header row + at least 1 data row');
  const parseLine = (line) => {
    const out = [];
    let cur = '', inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQ) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') inQ = false;
        else cur += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  };
  const headers = parseLine(lines[0]).map((h) => h.trim());
  const objs = lines.slice(1).map((l) => {
    const vals = parseLine(l);
    const o = {};
    headers.forEach((h, i) => { o[h] = vals[i] ?? ''; });
    return o;
  });
  $('jsonOutput').value = JSON.stringify(objs, null, 2);
  toast(`Converted ${objs.length} CSV rows to JSON`);
});
$('jsonCopyBtn')?.addEventListener('click', () => copyText($('jsonOutput')?.value || '', 'Output copied'));

// ============================================================================
// 5. JWT INSPECTOR + BASE64 / URL ENCODER
// ============================================================================
function decodeB64Url(str) {
  const pad = str.replace(/-/g, '+').replace(/_/g, '/');
  const padded = pad + '='.repeat((4 - (pad.length % 4)) % 4);
  return new TextDecoder().decode(b64DecodeBytes(padded));
}

function inspectJwt() {
  const token = ($('jwtInput')?.value || '').trim();
  const box = $('jwtOut');
  if (!box) return;
  if (!token) { box.innerHTML = '<div class="sub">Paste any JWT (header.payload.signature) to inspect claims locally.</div>'; return; }
  const parts = token.split('.');
  if (parts.length < 2) { box.innerHTML = '<div class="dev-err">Invalid JWT structure (expected 3 dot-separated parts).</div>'; return; }
  try {
    const header = JSON.parse(decodeB64Url(parts[0]));
    const payload = JSON.parse(decodeB64Url(parts[1]));
    let expNote = 'No exp claim';
    if (typeof payload.exp === 'number') {
      const ms = payload.exp * 1000 - Date.now();
      expNote = ms > 0 ? `Valid for ${Math.round(ms / 60000)} mins (${new Date(payload.exp * 1000).toISOString()})` : `EXPIRED (${new Date(payload.exp * 1000).toISOString()})`;
    }
    box.innerHTML = `
      <div class="dev-grid-2">
        <div class="dev-card-sub"><h3>Header</h3><pre class="dev-pre">${esc(JSON.stringify(header, null, 2))}</pre></div>
        <div class="dev-card-sub"><h3>Payload (${esc(expNote)})</h3><pre class="dev-pre">${esc(JSON.stringify(payload, null, 2))}</pre></div>
      </div>
    `;
  } catch (err) {
    box.innerHTML = `<div class="dev-err">Could not decode JWT: ${esc(err.message)}</div>`;
  }
}

$('jwtInput')?.addEventListener('input', inspectJwt);
$('b64EncBtn')?.addEventListener('click', () => { $('codecOut').value = b64EncodeBytes(new TextEncoder().encode($('codecIn').value)); });
$('b64DecBtn')?.addEventListener('click', () => {
  try { $('codecOut').value = new TextDecoder().decode(b64DecodeBytes($('codecIn').value)); }
  catch { $('codecOut').value = 'Invalid Base64 string'; }
});
$('urlEncBtn')?.addEventListener('click', () => { $('codecOut').value = encodeURIComponent($('codecIn').value); });
$('urlDecBtn')?.addEventListener('click', () => {
  try { $('codecOut').value = decodeURIComponent($('codecIn').value); }
  catch { $('codecOut').value = 'Invalid URL encoding'; }
});

// ============================================================================
// 6. REGEX TESTER & LINE-BY-LINE LCS TEXT DIFF
// ============================================================================
function runRegex() {
  const out = $('regexOut');
  if (!out) return;
  out.dataset.init = '1';
  const pat = $('regexPattern')?.value || '';
  const flags = $('regexFlags')?.value || 'g';
  const sample = $('regexSample')?.value || '';
  if (!pat) { out.innerHTML = '<div class="sub">Enter a regular expression pattern above.</div>'; return; }
  try {
    const re = new RegExp(pat, flags.includes('g') ? flags : flags + 'g');
    const matches = [...sample.matchAll(re)];
    let last = 0, html = '';
    for (const m of matches) {
      const idx = m.index ?? 0;
      html += esc(sample.slice(last, idx));
      html += `<mark class="dev-mark">${esc(m[0])}</mark>`;
      last = idx + m[0].length;
      if (m[0].length === 0) break;
    }
    html += esc(sample.slice(last));
    out.innerHTML = `
      <div class="sub" style="margin-bottom:8px"><strong>${matches.length}</strong> match${matches.length === 1 ? '' : 'es'} found</div>
      <pre class="dev-pre">${html}</pre>
    `;
  } catch (err) {
    out.innerHTML = `<div class="dev-err">Regex Error: ${esc(err.message)}</div>`;
  }
}

function runDiff() {
  const out = $('diffOut');
  if (!out) return;
  const a = ($('diffA')?.value || '').split('\n');
  const b = ($('diffB')?.value || '').split('\n');
  const n = Math.min(a.length, 300), m = Math.min(b.length, 300);
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const lines = [];
  let i = 0, j = 0, added = 0, removed = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { lines.push(`<div class="diff-eq">  ${esc(a[i])}</div>`); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { lines.push(`<div class="diff-del">- ${esc(a[i])}</div>`); i++; removed++; }
    else { lines.push(`<div class="diff-add">+ ${esc(b[j])}</div>`); j++; added++; }
  }
  while (i < n) { lines.push(`<div class="diff-del">- ${esc(a[i++])}</div>`); removed++; }
  while (j < m) { lines.push(`<div class="diff-add">+ ${esc(b[j++])}</div>`); added++; }
  out.innerHTML = `<div class="sub" style="margin-bottom:6px">+${added} added | -${removed} removed</div><div class="diff-box">${lines.join('')}</div>`;
}

['regexPattern', 'regexFlags', 'regexSample'].forEach((id) => $(id)?.addEventListener('input', runRegex));
['diffA', 'diffB'].forEach((id) => $(id)?.addEventListener('input', runDiff));

activateTab(CFG.tab || 'qr');
