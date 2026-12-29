/**
 * AuraFrame Universe — Unified Searchable Multi-Realm Command Center (v1.0)
 * Instant Ctrl+K search, 6-Realm tabs, Pinned/Recent tools, and live Kernel status.
 */
import { AuraBus, sendTelemetryEvent } from './aura-bus.js';

const API_BASE = 'https://auraframe-pro-api-production.up.railway.app';
const PIN_KEY = 'af_universe_pins_v1';
const RECENT_KEY = 'af_universe_recent_v1';
const $ = (id) => document.getElementById(id);

sendTelemetryEvent(API_BASE, 'page_view', 'universe:hub');

const searchInput = $('uSearchInput');
const countLabel = $('uMatchCount');
const emptyBox = $('uEmptyState');
const cards = Array.from(document.querySelectorAll('.u-tool-card'));
const sections = Array.from(document.querySelectorAll('.u-realm-section'));
const tabBtns = Array.from(document.querySelectorAll('[data-realm-filter]'));

let activeRealm = 'all';

function loadList(key) {
  try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; }
}
function saveList(key, arr) {
  try { localStorage.setItem(key, JSON.stringify(arr.slice(0, 8))); } catch {}
}

function renderQuickBar() {
  const bar = $('uQuickBar');
  if (!bar) return;
  const pins = loadList(PIN_KEY);
  const recents = loadList(RECENT_KEY).filter((r) => !pins.some((p) => p.href === r.href));
  const combined = [...pins.map((x) => ({ ...x, tag: 'PIN' })), ...recents.map((x) => ({ ...x, tag: 'RECENT' }))].slice(0, 6);
  if (!combined.length) {
    bar.style.display = 'none';
    return;
  }
  bar.style.display = 'flex';
  bar.innerHTML = `<span class="sub" style="font-weight:700; letter-spacing:0.04em">QUICK ACCESS:</span>` + combined.map((item) =>
    `<a class="u-chip" href="${item.href}"><span class="u-chip-tag">${item.tag}</span>${item.label}</a>`
  ).join('');
}

function applyFilters() {
  const q = (searchInput?.value || '').trim().toLowerCase();
  let visible = 0;

  cards.forEach((card) => {
    const realm = card.dataset.realm || 'studio';
    const hay = card.dataset.search || '';
    const matchRealm = activeRealm === 'all' || realm === activeRealm;
    const matchQuery = !q || hay.includes(q);
    const show = matchRealm && matchQuery;
    card.style.display = show ? 'flex' : 'none';
    if (show) visible++;
  });

  sections.forEach((sec) => {
    const anyVisible = Array.from(sec.querySelectorAll('.u-tool-card')).some((c) => c.style.display !== 'none');
    sec.style.display = anyVisible ? 'block' : 'none';
  });

  if (countLabel) countLabel.textContent = `${visible} of ${cards.length} tools shown`;
  if (emptyBox) emptyBox.style.display = visible === 0 ? 'block' : 'none';
}

tabBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    activeRealm = btn.dataset.realmFilter || 'all';
    tabBtns.forEach((b) => b.classList.toggle('active', b === btn));
    applyFilters();
  });
});

searchInput?.addEventListener('input', applyFilters);

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    searchInput?.focus();
    searchInput?.select();
  } else if (e.key === '/' && document.activeElement !== searchInput && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
    e.preventDefault();
    searchInput?.focus();
  }
});

// Track clicks into recent bar + allow pinning
cards.forEach((card) => {
  const href = card.getAttribute('href');
  const label = card.dataset.label || card.textContent.trim().slice(0, 32);
  card.addEventListener('click', () => {
    const rec = loadList(RECENT_KEY).filter((x) => x.href !== href);
    rec.unshift({ href, label });
    saveList(RECENT_KEY, rec);
  });
});

// Sync live AuraKernel gates
AuraBus.syncGates(API_BASE).then(() => {
  const pill = $('uKernelStatus');
  if (!pill) return;
  const snap = AuraBus.snapshot();
  pill.textContent = snap.synced
    ? `KERNEL ONLINE | ${snap.gates.length} GATES ACTIVE`
    : `OFFLINE ENGINE READY | ${snap.gates.length} LOCAL GATES`;
});

renderQuickBar();
applyFilters();
