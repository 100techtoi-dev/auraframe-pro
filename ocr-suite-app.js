import {
  OCR_LANGUAGES,
  decodeImageFile,
  renderPdfPagesForOcr,
  runBatchOcr,
  buildWordRtfBlob,
  parseReceiptToRows,
  buildCsvBlobFromRows
} from './ocr-engine.js';

const API_BASE = 'https://auraframe-pro-api-production.up.railway.app';
const CFG = window.__AF_WAVE3_CONFIG__ || { lang: 'eng', mode: 'image', title: 'OCR Export' };
const $ = (id) => document.getElementById(id);

let token = localStorage.getItem('af_token') || '';
let user = null;
let authMode = 'login';

let queuedCanvases = [];
let lastOcrResult = null;

function toast(msg) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 3600);
}

function setStatus(msg = '') {
  const el = $('aiStatusBar');
  if (!el) return;
  el.style.display = msg ? 'block' : 'none';
  el.textContent = msg;
}

function setBadges(items = []) {
  const el = $('complianceRow');
  if (!el) return;
  if (!items.length) { el.style.display = 'none'; el.innerHTML = ''; return; }
  el.style.display = 'flex';
  el.innerHTML = items.map((txt) => `<span class="ok-badge">${txt}</span>`).join('');
}

async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${path}`, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function updateWalletUI() {
  if (user) {
    $('creditPill').textContent = `Credits: ${user.credits}`;
    $('authBtn').textContent = `${user.email.split('@')[0]} (Sign Out)`;
    if ($('refLoggedOut') && $('refLoggedIn')) {
      $('refLoggedOut').style.display = 'none';
      $('refLoggedIn').style.display = 'block';
      $('refLinkInput').value = `https://auraframe-pro.auraframepro.workers.dev/?ref=${encodeURIComponent(user.ref_code || '')}`;
      $('refFriendsStat').textContent = `Friends Joined: ${user.referral_count || 0}`;
      $('refBonusStat').textContent = `Bonus Credits Earned: ${user.referral_bonus_credits || 0}`;
    }
  } else {
    $('creditPill').textContent = 'Credits: 0';
    $('authBtn').textContent = 'Sign In';
    if ($('refLoggedOut') && $('refLoggedIn')) {
      $('refLoggedOut').style.display = 'block';
      $('refLoggedIn').style.display = 'none';
    }
  }
}

async function refreshMe() {
  if (!token) { user = null; updateWalletUI(); return; }
  try {
    user = await api('/api/me');
    updateWalletUI();
  } catch {
    token = '';
    localStorage.removeItem('af_token');
    user = null;
    updateWalletUI();
  }
}

function triggerDownload(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// Populate language dropdown
if ($('ocrLangSelect')) {
  $('ocrLangSelect').innerHTML = OCR_LANGUAGES.map((l) =>
    `<option value="${l.code}" ${l.code === CFG.lang ? 'selected' : ''}>${l.label}</option>`
  ).join('');
}

async function handleFiles(fileList) {
  const files = Array.from(fileList || []).slice(0, 10);
  if (!files.length) return;
  trackVisitEvent('photo_loaded', `w3:${CFG.lang}`);
  queuedCanvases = [];
  lastOcrResult = null;
  setBadges([]);
  if ($('ocrResultArea')) $('ocrResultArea').style.display = 'none';

  try {
    setStatus('Preparing document locally...');
    const pdfFile = files.find((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
    if (pdfFile) {
      const pdfOut = await renderPdfPagesForOcr(pdfFile, 10, setStatus);
      queuedCanvases = pdfOut.canvases;
      $('queueSummary').textContent = `${pdfFile.name} — ${pdfOut.processedCount} of ${pdfOut.totalInDoc} PDF page${pdfOut.totalInDoc > 1 ? 's' : ''} ready for offline OCR`;
    } else {
      const imgs = files.filter((f) => f.type.startsWith('image/'));
      if (!imgs.length) { setStatus(''); toast('Please pick an image (JPG/PNG/WebP) or PDF file.'); return; }
      for (const f of imgs) {
        const im = await decodeImageFile(f);
        const c = document.createElement('canvas');
        c.width = im.naturalWidth;
        c.height = im.naturalHeight;
        c.getContext('2d').drawImage(im, 0, 0);
        queuedCanvases.push(c);
      }
      $('queueSummary').textContent = `${queuedCanvases.length} image${queuedCanvases.length > 1 ? 's' : ''} ready for offline OCR`;
    }

    // Draw first page preview thumbnail
    const first = queuedCanvases[0];
    const pv = $('previewCanvas');
    if (pv && first) {
      const sc = Math.min(1, 720 / Math.max(first.width, first.height));
      pv.width = Math.max(1, Math.round(first.width * sc));
      pv.height = Math.max(1, Math.round(first.height * sc));
      pv.getContext('2d').drawImage(first, 0, 0, pv.width, pv.height);
      $('previewWrap').style.display = 'block';
    }

    $('dropzone').style.display = 'none';
    $('workArea').style.display = 'block';
    setStatus('');

    // Auto-start single-image OCR immediately for zero-friction UX
    if (queuedCanvases.length === 1) {
      await executeOcr();
    }
  } catch (err) {
    setStatus('');
    toast(err?.message || 'Could not load document.');
  }
}

async function executeOcr() {
  if (!queuedCanvases.length) return;
  const btn = $('runOcrBtn');
  btn.disabled = true;
  const lang = $('ocrLangSelect')?.value || CFG.lang || 'eng';
  const enhance = Boolean($('ocrEnhanceToggle')?.checked);

  try {
    trackVisitEvent('mode_run', `w3:${lang}:${queuedCanvases.length}p`);
    const res = await runBatchOcr(queuedCanvases, { lang, enhance }, setStatus);
    lastOcrResult = res;

    $('ocrTextOutput').value = res.combinedText || '(No text detected — try enabling Shadow/Contrast Boost or using a sharper photo.)';
    if (lang.startsWith('ara')) $('ocrTextOutput').dir = 'rtl';
    else $('ocrTextOutput').dir = 'ltr';

    $('ocrResultArea').style.display = 'block';
    const isMulti = res.pages.length > 1;
    setBadges([
      `Extracted ${res.wordCount} Words ✓`,
      `${res.pages.length} Page${isMulti ? 's' : ''} Scanned ✓`,
      `Confidence: ${res.avgConfidence}% ✓`,
      '100% Offline in Browser ✓'
    ]);

    if (CFG.mode === 'receipt' && $('receiptTableWrap')) {
      const rows = parseReceiptToRows(res.combinedText);
      $('receiptTableBody').innerHTML = rows.map(([cat, desc, val]) =>
        `<tr><td>${cat.replace(/[<>&]/g, '')}</td><td>${desc.replace(/[<>&]/g, '')}</td><td><strong>${val.replace(/[<>&]/g, '')}</strong></td></tr>`
      ).join('');
      $('receiptTableWrap').style.display = 'block';
    }

    // Single-page TXT & Copy are 100% Free; Multi-page batch TXT/Word/CSV uses 1 Credit
    $('dlTxtBtn').textContent = isMulti ? `Download ${res.pages.length}-Page .TXT (1 Credit)` : 'Download .TXT (100% Free)';
    setStatus('');
  } catch (err) {
    setStatus('');
    toast(err?.message || 'OCR failed — please try again.');
  } finally {
    btn.disabled = false;
  }
}

async function spendOneCredit(dna) {
  if (!user) { openAuth('login'); toast('Sign in to unlock Pro Word / Excel / Multi-Page export (1 Credit).'); return false; }
  if (user.credits < 1) {
    $('packsSection')?.scrollIntoView({ behavior: 'smooth' });
    toast('You need 1 credit (₹1) for this Pro document export.');
    return false;
  }
  const res = await api('/api/credits/spend', {
    method: 'POST',
    body: JSON.stringify({ dna, count: 1 })
  });
  user.credits = res.credits;
  updateWalletUI();
  return true;
}

$('runOcrBtn')?.addEventListener('click', executeOcr);

$('copyTextBtn')?.addEventListener('click', async () => {
  const txt = $('ocrTextOutput')?.value || '';
  if (!txt) return;
  try {
    await navigator.clipboard.writeText(txt);
    toast('Extracted text copied to clipboard (100% Free)!');
  } catch {
    $('ocrTextOutput').select();
    document.execCommand('copy');
    toast('Text copied!');
  }
});

$('dlTxtBtn')?.addEventListener('click', async () => {
  const txt = $('ocrTextOutput')?.value || '';
  if (!txt) return;
  const isMulti = (lastOcrResult?.pages?.length || 1) > 1;
  if (isMulti && !(await spendOneCredit(`OCR-TXT-${lastOcrResult.pages.length}P`))) return;
  const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
  triggerDownload(blob, `AuraFramePro-OCR-${CFG.lang}.txt`);
  toast(isMulti ? `Multi-page .TXT downloaded! Credits left: ${user.credits}` : 'Free .TXT downloaded!');
});

$('dlWordBtn')?.addEventListener('click', async () => {
  const txt = $('ocrTextOutput')?.value || '';
  if (!txt) return;
  if (!(await spendOneCredit(`OCR-WORD-${CFG.lang.toUpperCase()}`))) return;
  const blob = buildWordRtfBlob(txt, CFG.title || 'AuraFrame Pro OCR Document');
  triggerDownload(blob, `AuraFramePro-OCR-${CFG.lang}.rtf`);
  toast(`Word-ready .RTF downloaded (opens in MS Word & Google Docs)! Credits left: ${user.credits}`);
});

$('dlCsvBtn')?.addEventListener('click', async () => {
  const txt = $('ocrTextOutput')?.value || '';
  if (!txt) return;
  if (!(await spendOneCredit('OCR-RECEIPT-CSV'))) return;
  const rows = parseReceiptToRows(txt);
  const blob = buildCsvBlobFromRows(rows);
  triggerDownload(blob, 'AuraFramePro-Receipt-Table.csv');
  toast(`Excel-ready .CSV downloaded (${rows.length} rows)! Credits left: ${user.credits}`);
});

$('dropzone')?.addEventListener('click', () => $('fileInput')?.click());
$('fileInput')?.addEventListener('change', (e) => {
  handleFiles(e.target.files);
  e.target.value = '';
});
$('dropzone')?.addEventListener('dragover', (e) => e.preventDefault());
$('dropzone')?.addEventListener('drop', (e) => {
  e.preventDefault();
  handleFiles(e.dataTransfer.files);
});

// ==========================================
// AUTH, WALLET, DODO CHECKOUT & REFERRAL WIRING
// ==========================================
const params = new URLSearchParams(window.location.search);
const incomingRef = (params.get('ref') || '').trim().toUpperCase();
if (incomingRef && /^[A-Z0-9-]{4,24}$/.test(incomingRef)) localStorage.setItem('af_ref_code', incomingRef);

function openAuth(mode = 'login') {
  authMode = mode;
  $('authTitle').textContent = mode === 'login' ? 'Sign In to Credit Wallet' : 'Create Credit Wallet';
  $('authSubmitBtn').textContent = mode === 'login' ? 'Sign In' : 'Create Account';
  $('authSwitchBtn').textContent = mode === 'login' ? 'Need an account? Create Wallet' : 'Already have an account? Sign In';
  $('authModal').classList.add('open');
}

$('buyBtn')?.addEventListener('click', () => $('packsSection')?.scrollIntoView({ behavior: 'smooth' }));
$('authBtn')?.addEventListener('click', () => {
  if (user) {
    token = ''; user = null; localStorage.removeItem('af_token'); updateWalletUI(); toast('Signed out.');
  } else openAuth('login');
});
$('authCloseBtn')?.addEventListener('click', () => $('authModal').classList.remove('open'));
$('authSwitchBtn')?.addEventListener('click', () => openAuth(authMode === 'login' ? 'register' : 'login'));
$('authSubmitBtn')?.addEventListener('click', async () => {
  const email = $('emailInput').value.trim();
  const password = $('passInput').value;
  try {
    const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
    const refCode = localStorage.getItem('af_ref_code') || '';
    const data = await api(endpoint, { method: 'POST', body: JSON.stringify({ email, password, refCode }) });
    token = data.token;
    localStorage.setItem('af_token', token);
    user = data.user;
    updateWalletUI();
    $('authModal').classList.remove('open');
    toast(authMode === 'login' ? 'Signed in!' : 'Wallet created!');
  } catch (err) {
    toast(err.message);
  }
});

document.querySelectorAll('.pack-buy').forEach((btn) => {
  btn.addEventListener('click', async () => {
    if (!user) { openAuth('register'); toast('Sign in first so credits go to your wallet.'); return; }
    btn.disabled = true;
    try {
      trackVisitEvent('checkout_click', `w3:${CFG.lang}`);
      const data = await api('/api/checkout', { method: 'POST', body: JSON.stringify({ packId: btn.dataset.pack }) });
      if (data.checkout_url) window.location.href = data.checkout_url;
      else toast('Checkout URL not returned.');
    } catch (err) {
      toast(err.message);
    } finally {
      btn.disabled = false;
    }
  });
});

$('refSignInBtn')?.addEventListener('click', () => openAuth('register'));
$('copyRefBtn')?.addEventListener('click', async () => {
  const link = $('refLinkInput')?.value || '';
  if (!link) return;
  trackVisitEvent('referral_share', 'copy');
  try { await navigator.clipboard.writeText(link); toast('Referral link copied!'); } catch { toast(link); }
});
$('waRefBtn')?.addEventListener('click', () => {
  const link = $('refLinkInput')?.value || '';
  if (!link) return;
  trackVisitEvent('referral_share', 'whatsapp');
  window.open(`https://wa.me/?text=${encodeURIComponent(`Extract text from Hindi, Bengali, English images & scanned PDFs offline in your browser (+25 free bonus credits): ${link}`)}`, '_blank', 'noopener');
});

refreshMe();

function trackVisitEvent(eventName = 'page_view', detail = '') {
  try {
    const payload = JSON.stringify({
      event: eventName,
      detail,
      path: location.pathname || '/',
      referrer: document.referrer || '',
      screen: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || ''
    });
    const url = `${API_BASE}/api/track`;
    if (navigator.sendBeacon) navigator.sendBeacon(url, new Blob([payload], { type: 'application/json' }));
    else fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true }).catch(() => {});
  } catch {}
}
if (!sessionStorage.getItem('af_visit_logged')) {
  sessionStorage.setItem('af_visit_logged', '1');
  trackVisitEvent('page_view', `w3:${CFG.lang}`);
}

/* afPaymentSyncV22 */
(async () => {
  const p = new URLSearchParams(window.location.search);
  if (p.get('payment') !== 'success') return;
  window.history.replaceState({}, '', window.location.pathname);
  const bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;bottom:18px;left:50%;transform:translateX(-50%);background:#16a34a;color:#fff;padding:12px 18px;border-radius:10px;font:600 14px system-ui;z-index:99999;box-shadow:0 8px 24px rgba(0,0,0,.35)';
  bar.textContent = 'Payment received! Syncing your credits...';
  document.body.appendChild(bar);
  const tk = localStorage.getItem('af_token');
  if (!tk) { setTimeout(() => bar.remove(), 4000); return; }
  let start = null;
  for (let i = 0; i < 8; i++) {
    try {
      const r = await fetch('https://auraframe-pro-api-production.up.railway.app/api/me', { headers: { Authorization: `Bearer ${tk}` } });
      if (r.ok) {
        const u = await r.json();
        const cur = Number(u.credits ?? 0);
        if (start === null) start = cur;
        if (cur > start || (i >= 1 && cur >= 100)) {
          bar.textContent = `Credits added! Balance: ${cur} credits ready.`;
          setTimeout(() => window.location.reload(), 900);
          return;
        }
      }
    } catch {}
    await new Promise(r => setTimeout(r, 2000));
  }
  window.location.reload();
})();
