import { analyzeImage, generatePsychologyProfile, renderProcessedCanvas, lastRenderStats, refineVisionWithNativeDetector, mountInstantLookStrip, highlightActiveLook } from './engine.js';

const API_BASE = 'https://auraframe-pro-api-production.up.railway.app';

const $ = (id) => document.getElementById(id);
let token = localStorage.getItem('af_token') || '';
let user = null;
let authMode = 'login';
let loadedImg = null;
let imgStats = null;
let currentProfile = null;
let originalPreviewCanvas = null;
let enhancedPreviewCanvas = null;
let deferredInstall = null;

function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 3200);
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
  } else {
    $('creditPill').textContent = 'Credits: 0';
    $('authBtn').textContent = 'Sign In';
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

function drawSplitComparison() {
  if (!originalPreviewCanvas || !enhancedPreviewCanvas) return;
  const out = $('previewCanvas');
  const w = enhancedPreviewCanvas.width;
  const h = enhancedPreviewCanvas.height;
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  const pct = Number($('splitSlider').value) / 100;
  const splitX = Math.round(w * pct);

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(originalPreviewCanvas, 0, 0);
  if (splitX > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, splitX, h);
    ctx.clip();
    ctx.drawImage(enhancedPreviewCanvas, 0, 0);
    ctx.restore();
  }
  if (pct > 0.02 && pct < 0.98) {
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(splitX, 0);
    ctx.lineTo(splitX, h);
    ctx.stroke();
  }
}

function applyProfile(seed) {
  if (!loadedImg || !imgStats) return;
  highlightActiveLook(seed);
  currentProfile = generatePsychologyProfile(imgStats, seed);
  enhancedPreviewCanvas = renderProcessedCanvas(loadedImg, currentProfile, {
    maxEdge: 760,
    watermark: true
  });

  const orig = document.createElement('canvas');
  orig.width = enhancedPreviewCanvas.width;
  orig.height = enhancedPreviewCanvas.height;
  orig.getContext('2d').drawImage(loadedImg, 0, 0, orig.width, orig.height);
  originalPreviewCanvas = orig;

  $('cuesRow').innerHTML = currentProfile.cues
    .map((c) => `<span class="chip">${c}</span>`)
    .join('');
  $('dnaInfo').textContent =
    `${currentProfile.scene.strategy} • ${lastRenderStats.backend} (${lastRenderStats.ms}ms) • DNA: ${currentProfile.dna} • HD: ${loadedImg.naturalWidth}×${loadedImg.naturalHeight}`;
  drawSplitComparison();
}

function loadFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    toast('Please pick a valid image file.');
    return;
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    URL.revokeObjectURL(url);
    loadedImg = img;
    imgStats = analyzeImage(img);
    mountInstantLookStrip(img, imgStats, 0, (s) => applyProfile(s));
    trackVisitEvent("photo_loaded");
    refineVisionWithNativeDetector(img, imgStats, () => {
      if (loadedImg === img) {
        mountInstantLookStrip(img, imgStats, currentProfile?.seed || 0, (s) => applyProfile(s));
        applyProfile(currentProfile?.seed || 0);
      }
    });
    $('dropzone').style.display = 'none';
    $('stageWrap').classList.add('active');
    $('splitSlider').value = '100';
    applyProfile(0);
    toast(`Detected: ${currentProfile.scene.label} — custom beast edit applied!`);
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    toast('Could not decode this image.');
  };
  img.src = url;
}

$('compareBox').addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && ['s', 'p'].includes(e.key.toLowerCase())) {
    e.preventDefault();
    toast('Use Download Clean HD (1 Credit) for full watermark-free export.');
  }
  if (e.key === 'PrintScreen') {
    $('compareBox').classList.add('blur-guard');
    setTimeout(() => $('compareBox').classList.remove('blur-guard'), 900);
  }
});

$('dropzone').addEventListener('click', () => $('fileInput').click());
$('newPhotoBtn').addEventListener('click', () => $('fileInput').click());
$('fileInput').addEventListener('change', (e) => loadFile(e.target.files[0]));
$('dropzone').addEventListener('dragover', (e) => e.preventDefault());
$('dropzone').addEventListener('drop', (e) => {
  e.preventDefault();
  loadFile(e.dataTransfer.files[0]);
});
$('splitSlider').addEventListener('input', drawSplitComparison);
$('autoBestBtn').addEventListener('click', () => {
  applyProfile(0);
  toast(`Reset to Auto Beast for ${currentProfile.scene.label}`);
});
$('rerollBtn').addEventListener('click', () => {
  const seed = Math.floor(Math.random() * 0xfffffffe) + 1;
  applyProfile(seed);
  toast(`Variation: ${currentProfile.moodName}`);
});

$('buyBtn').addEventListener('click', () => {
  $('packsSection').scrollIntoView({ behavior: 'smooth' });
});

function openAuth(mode = 'login') {
  authMode = mode;
  $('authTitle').textContent = mode === 'login' ? 'Sign In to Credit Wallet' : 'Create Credit Wallet';
  $('authSubmitBtn').textContent = mode === 'login' ? 'Sign In' : 'Create Account';
  $('authSwitchBtn').textContent = mode === 'login' ? 'Need an account? Create Wallet' : 'Already have an account? Sign In';
  $('authModal').classList.add('open');
}

$('authBtn').addEventListener('click', () => {
  if (user) {
    token = '';
    user = null;
    localStorage.removeItem('af_token');
    updateWalletUI();
    toast('Signed out.');
  } else {
    openAuth('login');
  }
});
$('authCloseBtn').addEventListener('click', () => $('authModal').classList.remove('open'));
$('authSwitchBtn').addEventListener('click', () => openAuth(authMode === 'login' ? 'register' : 'login'));
$('authSubmitBtn').addEventListener('click', async () => {
  const email = $('emailInput').value.trim();
  const password = $('passInput').value;
  try {
    const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
    const data = await api(endpoint, { method: 'POST', body: JSON.stringify({ email, password }) });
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
      const data = await api('/api/checkout', {
        method: 'POST',
        body: JSON.stringify({ packId: btn.dataset.pack })
      });
      if (data.checkout_url) {
        window.location.href = data.checkout_url;
      } else {
        toast('Checkout URL not returned.');
      }
    } catch (err) {
      toast(err.message);
    } finally {
      btn.disabled = false;
    }
  });
});

$('downloadBtn').addEventListener('click', async () => {
  if (!loadedImg || !currentProfile) return;
  if (!user) { openAuth('login'); toast('Sign in to use credits.'); return; }
  if (user.credits < 1) {
    $('packsSection').scrollIntoView({ behavior: 'smooth' });
    toast('You need 1 credit (₹1) for clean HD download.');
    return;
  }

  const btn = $('downloadBtn');
  btn.disabled = true;
  btn.textContent = 'Unlocking HD Export...';
  try {
    const res = await api('/api/credits/spend', {
      method: 'POST',
      body: JSON.stringify({ dna: currentProfile.dna })
    });
    user.credits = res.credits;
    updateWalletUI();

    btn.textContent = 'Rendering Full-Res Locally...';
    await new Promise((r) => setTimeout(r, 30));
    const hdCanvas = renderProcessedCanvas(loadedImg, currentProfile, {
      maxEdge: 0,
      watermark: false
    });
    hdCanvas.toBlob((blob) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `AuraFramePro-${currentProfile.scene.id}-${currentProfile.dna}.jpg`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast(`HD Download complete! Credits left: ${user.credits}`);
    }, 'image/jpeg', 0.96);
  } catch (err) {
    toast(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Download Clean HD (1 Credit)';
  }
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e;
  $('installBtn').style.display = 'inline-block';
});
$('installBtn').addEventListener('click', async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  await deferredInstall.userChoice;
  deferredInstall = null;
  $('installBtn').style.display = 'none';
});

const params = new URLSearchParams(window.location.search);
if (params.get('payment') === 'success') {
  toast('Payment received! Syncing your credits...');
  window.history.replaceState({}, '', window.location.pathname);
}
refreshMe();


// Lightweight self-hosted visitor analytics (zero photos, zero 3rd-party trackers)
function trackVisitEvent(eventName = "page_view") {
  try {
    const payload = JSON.stringify({
      event: eventName,
      path: location.pathname || "/",
      referrer: document.referrer || "",
      screen: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || ""
    });
    const url = `${API_BASE}/api/track`;
    if (navigator.sendBeacon) {
      navigator.sendBeacon(url, new Blob([payload], { type: "application/json" }));
    } else {
      fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: payload, keepalive: true }).catch(() => {});
    }
  } catch {}
}
if (!sessionStorage.getItem("af_visit_logged")) {
  sessionStorage.setItem("af_visit_logged", "1");
  trackVisitEvent("page_view");
}
