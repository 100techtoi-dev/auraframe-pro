/**
 * AuraFrame Universe — Realm 3: IP, DNS, SSL, HTTP Tracer, TCP & Offline CIDR Engine
 * 100% Pure Proprietary JS. Zero third-party libraries.
 */
import { AuraBus, sendTelemetryEvent } from './aura-bus.js';

const API_BASE = 'https://auraframe-pro-api-production.up.railway.app';
const CFG = window.__AF_REALM3_CONFIG__ || { tab: 'my-ip' };
const $ = (id) => document.getElementById(id);

AuraBus.registerAddon({ id: 'realm-network-ui', version: '1.0.0', gate: 'realm_network_hub' });
AuraBus.syncGates(API_BASE);
sendTelemetryEvent(API_BASE, 'page_view', `r3:${CFG.tab}`);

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

async function netGet(endpoint) {
  const r = await fetch(`${API_BASE}${endpoint}`, { mode: 'cors', credentials: 'omit' });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `Request failed (${r.status})`);
  return data;
}

// ============================================================================
// TAB SWITCHING & URL SYNC
// ============================================================================
function activateTab(tabId) {
  document.querySelectorAll('[data-net-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.netTab === tabId);
  });
  document.querySelectorAll('[data-net-panel]').forEach((panel) => {
    panel.style.display = panel.dataset.netPanel === tabId ? 'block' : 'none';
  });
  if (tabId === 'my-ip' && !$('myIpOut')?.dataset.loaded) loadMyIp();
  if (tabId === 'subnet' && !$('subnetOut')?.dataset.loaded) runSubnetCalc();
}

document.querySelectorAll('[data-net-tab]').forEach((btn) => {
  btn.addEventListener('click', () => activateTab(btn.dataset.netTab));
});

// ============================================================================
// 1. MY IP & LOCAL DEVICE / GPU DIAGNOSTICS
// ============================================================================
function getGpuRenderer() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return 'Unavailable';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  } catch {
    return 'Unavailable';
  }
}

async function loadMyIp() {
  const box = $('myIpOut');
  if (!box) return;
  box.dataset.loaded = '1';
  box.innerHTML = '<div class="net-loading">Querying AuraKernel edge endpoint...</div>';
  try {
    const d = await netGet('/api/net/my-ip');
    const geoText = [d.geo?.city, d.geo?.region, d.geo?.country].filter(Boolean).join(', ') || 'Edge Direct';
    const conn = navigator.connection || {};
    const localRows = [
      ['Screen & Viewport', `${screen.width}x${screen.height} (Viewport ${window.innerWidth}x${window.innerHeight} @ ${window.devicePixelRatio || 1}x)`],
      ['Timezone & Locale', `${Intl.DateTimeFormat().resolvedOptions().timeZone || 'Unknown'} (${navigator.language || 'en'})`],
      ['Hardware Concurrency', `${navigator.hardwareConcurrency || '?'} CPU Threads${navigator.deviceMemory ? ` | ~${navigator.deviceMemory} GB RAM` : ''}`],
      ['Network Hint', conn.effectiveType ? `${String(conn.effectiveType).toUpperCase()} (${conn.downlink || '?'} Mbps, RTT ${conn.rtt || '?'} ms)` : (navigator.onLine ? 'Online' : 'Offline')],
      ['WebGL2 GPU Engine', getGpuRenderer()]
    ];
    const headerRows = Object.entries(d.headers || {}).slice(0, 14)
      .map(([k, v]) => `<tr><td class="net-k">${esc(k)}</td><td class="net-v">${esc(v)}</td></tr>`).join('');

    box.innerHTML = `
      <div class="net-hero-ip">
        <div>
          <span class="net-tag">${esc(d.ip_version)}</span>
          <div class="net-ip-big" id="liveIpVal">${esc(d.ip)}</div>
          <div class="sub">Location Hint: ${esc(geoText)} | HTTP/${esc(d.http_version)} | ${esc(d.timestamp.slice(0, 19).replace('T', ' '))} UTC</div>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap">
          <button class="btn btn-primary" id="copyIpBtn" type="button">Copy IP</button>
          <button class="btn" id="refreshIpBtn" type="button">Refresh</button>
        </div>
      </div>
      <div class="net-grid-2">
        <div class="net-card-sub">
          <h3>Browser &amp; Hardware Diagnostics (On-Device)</h3>
          <table class="net-table">${localRows.map(([k, v]) => `<tr><td class="net-k">${esc(k)}</td><td class="net-v">${esc(v)}</td></tr>`).join('')}</table>
        </div>
        <div class="net-card-sub">
          <h3>Request Headers Received by Server</h3>
          <table class="net-table">${headerRows}</table>
        </div>
      </div>
    `;
    $('copyIpBtn')?.addEventListener('click', () => copyText(d.ip, 'Public IP copied'));
    $('refreshIpBtn')?.addEventListener('click', () => loadMyIp());
  } catch (err) {
    box.innerHTML = `<div class="net-err">${esc(err.message)}</div>`;
  }
}

// ============================================================================
// 2. DNS MULTI-RECORD RESOLVER
// ============================================================================
async function runDnsLookup() {
  const host = ($('dnsHostInput')?.value || '').trim();
  const box = $('dnsOut');
  if (!host || !box) return toast('Enter a domain name like cloudflare.com');
  box.innerHTML = `<div class="net-loading">Resolving A, AAAA, MX, TXT, NS, CNAME, CAA, SOA for ${esc(host)}...</div>`;
  sendTelemetryEvent(API_BASE, 'mode_run', 'r3:dns');
  try {
    const d = await netGet(`/api/net/dns?host=${encodeURIComponent(host)}`);
    const r = d.records || {};
    const sections = [];
    const addList = (type, items) => {
      if (!items?.length) return;
      sections.push(`
        <div class="net-card-sub">
          <h3><span class="net-tag">${type}</span> ${items.length} Record${items.length > 1 ? 's' : ''}</h3>
          <ul class="net-list">${items.map((x) => `<li><code>${esc(x)}</code></li>`).join('')}</ul>
        </div>
      `);
    };
    addList('A', r.A);
    addList('AAAA', r.AAAA);
    addList('MX', (r.MX || []).sort((a, b) => a.priority - b.priority).map((m) => `[Priority ${m.priority}] ${m.exchange}`));
    addList('NS', r.NS);
    addList('CNAME', r.CNAME);
    addList('TXT', r.TXT);
    addList('CAA', (r.CAA || []).map((c) => `${c.critical ? 'critical ' : ''}${c.issue || c.issuewild || c.iodef || JSON.stringify(c)}`));
    if (r.SOA) {
      addList('SOA', [`Primary NS: ${r.SOA.nsname} | Hostmaster: ${r.SOA.hostmaster} | Serial: ${r.SOA.serial} | TTL: ${r.SOA.minttl}s`]);
    }
    box.innerHTML = `
      <div class="net-meta-bar">
        <span><strong>${esc(d.host)}</strong> resolved in <strong>${d.latency_ms} ms</strong></span>
        <button class="btn" id="copyDnsJsonBtn" type="button">Copy JSON</button>
      </div>
      <div class="net-grid-2">${sections.length ? sections.join('') : '<div class="net-card-sub">No public DNS records returned for this hostname.</div>'}</div>
    `;
    $('copyDnsJsonBtn')?.addEventListener('click', () => copyText(JSON.stringify(d, null, 2), 'DNS JSON copied'));
  } catch (err) {
    box.innerHTML = `<div class="net-err">${esc(err.message)}</div>`;
  }
}

$('dnsForm')?.addEventListener('submit', (e) => { e.preventDefault(); runDnsLookup(); });

// ============================================================================
// 3. SSL / TLS CERTIFICATE INSPECTOR
// ============================================================================
async function runSslCheck() {
  const host = ($('sslHostInput')?.value || '').trim();
  const box = $('sslOut');
  if (!host || !box) return toast('Enter a domain name like google.com');
  box.innerHTML = `<div class="net-loading">Opening direct TLS handshake to ${esc(host)}:443...</div>`;
  sendTelemetryEvent(API_BASE, 'mode_run', 'r3:ssl');
  try {
    const d = await netGet(`/api/net/ssl?host=${encodeURIComponent(host)}`);
    const statusClass = d.authorized && d.days_remaining > 14 ? 'net-ok' : 'net-warn';
    const statusLabel = d.authorized ? `TRUSTED (${d.days_remaining ?? '?'} DAYS LEFT)` : `WARNING: ${d.authorization_error || 'UNTRUSTED'}`;
    box.innerHTML = `
      <div class="net-meta-bar">
        <span class="net-pill ${statusClass}">${esc(statusLabel)}</span>
        <span class="sub">${esc(d.protocol)} | ${esc(d.cipher)} | ${d.handshake_ms} ms handshake</span>
      </div>
      <div class="net-card-sub">
        <table class="net-table">
          <tr><td class="net-k">Common Name (CN)</td><td class="net-v">${esc(d.subject)}</td></tr>
          <tr><td class="net-k">Issuer</td><td class="net-v">${esc(d.issuer)}</td></tr>
          <tr><td class="net-k">Resolved Public IP</td><td class="net-v">${esc(d.resolved_ip)}:${d.port}</td></tr>
          <tr><td class="net-k">Valid From</td><td class="net-v">${esc(d.valid_from)}</td></tr>
          <tr><td class="net-k">Valid Until</td><td class="net-v">${esc(d.valid_to)} (${d.days_remaining ?? '?'} days remaining)</td></tr>
          <tr><td class="net-k">Serial Number</td><td class="net-v"><code>${esc(d.serial_number)}</code></td></tr>
          <tr><td class="net-k">SHA-256 Fingerprint</td><td class="net-v"><code>${esc(d.fingerprint_sha256)}</code></td></tr>
          <tr><td class="net-k">SAN Domains (${(d.sans || []).length})</td><td class="net-v">${(d.sans || []).map((x) => `<span class="net-tag">${esc(x)}</span>`).join(' ') || 'None'}</td></tr>
        </table>
      </div>
    `;
  } catch (err) {
    box.innerHTML = `<div class="net-err">${esc(err.message)}</div>`;
  }
}

$('sslForm')?.addEventListener('submit', (e) => { e.preventDefault(); runSslCheck(); });

// ============================================================================
// 4. HTTP REDIRECT TRACER & SECURITY HEADER AUDIT
// ============================================================================
async function runHttpTrace() {
  const url = ($('traceUrlInput')?.value || '').trim();
  const box = $('traceOut');
  if (!url || !box) return toast('Enter a public URL like http://cloudflare.com');
  box.innerHTML = `<div class="net-loading">Tracing HTTP hops &amp; auditing security headers...</div>`;
  sendTelemetryEvent(API_BASE, 'mode_run', 'r3:trace');
  try {
    const d = await netGet(`/api/net/trace?url=${encodeURIComponent(url)}`);
    const hopsHtml = (d.hops || []).map((h) => `
      <div class="net-hop">
        <span class="net-pill ${h.status < 300 ? 'net-ok' : (h.status < 400 ? 'net-info' : 'net-warn')}">HOP ${h.hop} | ${h.status} ${esc(h.status_text)}</span>
        <div class="net-hop-url"><code>${esc(h.url)}</code></div>
        <div class="sub">IP: ${esc(h.ip)} | ${h.latency_ms} ms${h.server ? ` | Server: ${esc(h.server)}` : ''}${h.location ? ` | Next -> ${esc(h.location)}` : ''}</div>
      </div>
    `).join('');

    const sec = d.security_audit || {};
    const auditItems = [
      ['HSTS (Strict-Transport-Security)', sec.hsts],
      ['CSP (Content-Security-Policy)', sec.csp],
      ['X-Content-Type-Options: nosniff', sec.nosniff],
      ['X-Frame-Options', Boolean(sec.x_frame_options), sec.x_frame_options],
      ['Referrer-Policy', Boolean(sec.referrer_policy), sec.referrer_policy],
      ['Permissions-Policy', sec.permissions_policy]
    ];
    const score = auditItems.filter((x) => x[1]).length;

    box.innerHTML = `
      <div class="net-meta-bar">
        <span><strong>${d.hop_count} Hop${d.hop_count > 1 ? 's' : ''}</strong> -> <code>${esc(d.final_url)}</code></span>
        <span class="net-pill ${score >= 4 ? 'net-ok' : 'net-warn'}">SECURITY HEADERS: ${score}/6</span>
      </div>
      <div class="net-grid-2">
        <div class="net-card-sub"><h3>Redirect Chain</h3>${hopsHtml}</div>
        <div class="net-card-sub">
          <h3>Final Response Security Scorecard</h3>
          <table class="net-table">
            ${auditItems.map(([name, ok, val]) => `<tr><td class="net-k">${esc(name)}</td><td class="net-v"><span class="net-pill ${ok ? 'net-ok' : 'net-warn'}">${ok ? (val ? esc(val) : 'PASS') : 'MISSING'}</span></td></tr>`).join('')}
          </table>
        </div>
      </div>
    `;
  } catch (err) {
    box.innerHTML = `<div class="net-err">${esc(err.message)}</div>`;
  }
}

$('traceForm')?.addEventListener('submit', (e) => { e.preventDefault(); runHttpTrace(); });

// ============================================================================
// 5. TCP PORT & LATENCY PROBE
// ============================================================================
async function runTcpPing() {
  const host = ($('pingHostInput')?.value || '').trim();
  const port = Number($('pingPortSelect')?.value || 443);
  const box = $('pingOut');
  if (!host || !box) return toast('Enter a domain name');
  box.innerHTML = `<div class="net-loading">Probing TCP handshake on ${esc(host)}:${port}...</div>`;
  sendTelemetryEvent(API_BASE, 'mode_run', 'r3:ping');
  try {
    const d = await netGet(`/api/net/ping?host=${encodeURIComponent(host)}&port=${port}`);
    box.innerHTML = `
      <div class="net-card-sub">
        <div class="net-meta-bar">
          <span class="net-pill ${d.open ? 'net-ok' : 'net-warn'}">${d.open ? 'PORT OPEN' : 'CLOSED / FILTERED'}</span>
          <strong>${esc(d.host)} (${esc(d.ip)}) : ${d.port}</strong>
        </div>
        <table class="net-table">
          <tr><td class="net-k">TCP Handshake Latency</td><td class="net-v"><strong>${d.latency_ms} ms</strong></td></tr>
          <tr><td class="net-k">Status Detail</td><td class="net-v">${esc(d.reason)}</td></tr>
        </table>
      </div>
    `;
  } catch (err) {
    box.innerHTML = `<div class="net-err">${esc(err.message)}</div>`;
  }
}

$('pingForm')?.addEventListener('submit', (e) => { e.preventDefault(); runTcpPing(); });

// ============================================================================
// 6. 100% OFFLINE BITWISE IPv4 CIDR & SUBNET CALCULATOR
// ============================================================================
function ipToInt(ip) {
  const parts = String(ip || '').trim().split('.');
  if (parts.length !== 4) return null;
  let val = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    val = ((val << 8) | n) >>> 0;
  }
  return val;
}

function intToIp(n) {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

function intToBin(n) {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
    .map((o) => o.toString(2).padStart(8, '0')).join('.');
}

function classifyIp(n) {
  const a = (n >>> 24) & 255;
  const b = (n >>> 16) & 255;
  let cls = 'Class E (Experimental)';
  if (a < 128) cls = 'Class A';
  else if (a < 192) cls = 'Class B';
  else if (a < 224) cls = 'Class C';
  else if (a < 240) cls = 'Class D (Multicast)';

  let scope = 'Public Routable IPv4';
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) scope = 'Private LAN (RFC 1918)';
  else if (a === 127) scope = 'Loopback (RFC 1122)';
  else if (a === 169 && b === 254) scope = 'Link-Local APIPA (RFC 3927)';
  else if (a === 100 && b >= 64 && b <= 127) scope = 'Carrier-Grade NAT (RFC 6598)';
  else if (a >= 224) scope = 'Multicast / Reserved';
  return { cls, scope };
}

function runSubnetCalc() {
  const box = $('subnetOut');
  if (!box) return;
  box.dataset.loaded = '1';
  let rawIp = ($('subnetIpInput')?.value || '192.168.1.10').trim();
  let prefix = Number($('subnetCidrInput')?.value ?? 24);
  if (rawIp.includes('/')) {
    const [ipPart, pPart] = rawIp.split('/');
    rawIp = ipPart.trim();
    if (/^\d+$/.test(pPart)) {
      prefix = Math.max(0, Math.min(32, Number(pPart)));
      if ($('subnetCidrInput')) $('subnetCidrInput').value = String(prefix);
    }
  }
  const ipInt = ipToInt(rawIp);
  if (ipInt === null) {
    box.innerHTML = '<div class="net-err">Enter a valid IPv4 address (e.g. 192.168.1.10 or 10.0.0.1/16).</div>';
    return;
  }
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const wildcard = (~mask) >>> 0;
  const network = (ipInt & mask) >>> 0;
  const broadcast = (network | wildcard) >>> 0;
  const totalAddrs = Math.pow(2, 32 - prefix);
  const usableHosts = prefix === 32 ? 1 : (prefix === 31 ? 2 : Math.max(0, totalAddrs - 2));
  const firstHost = prefix >= 31 ? network : ((network + 1) >>> 0);
  const lastHost = prefix >= 31 ? broadcast : ((broadcast - 1) >>> 0);
  const { cls, scope } = classifyIp(ipInt);

  if ($('subnetCidrLabel')) $('subnetCidrLabel').textContent = `/${prefix}`;

  const summaryText = `CIDR: ${intToIp(network)}/${prefix}\nMask: ${intToIp(mask)}\nUsable Range: ${intToIp(firstHost)} - ${intToIp(lastHost)}\nBroadcast: ${intToIp(broadcast)}\nUsable Hosts: ${usableHosts.toLocaleString()}`;

  box.innerHTML = `
    <div class="net-meta-bar">
      <span><strong>${intToIp(network)}/${prefix}</strong> | ${esc(cls)} | ${esc(scope)}</span>
      <button class="btn" id="copySubnetBtn" type="button">Copy Summary</button>
    </div>
    <div class="net-card-sub">
      <table class="net-table">
        <tr><td class="net-k">Network Address</td><td class="net-v"><code>${intToIp(network)}</code></td></tr>
        <tr><td class="net-k">Usable Host Range</td><td class="net-v"><code>${intToIp(firstHost)} - ${intToIp(lastHost)}</code></td></tr>
        <tr><td class="net-k">Broadcast Address</td><td class="net-v"><code>${intToIp(broadcast)}</code></td></tr>
        <tr><td class="net-k">Subnet Mask</td><td class="net-v"><code>${intToIp(mask)}</code></td></tr>
        <tr><td class="net-k">Wildcard Mask</td><td class="net-v"><code>${intToIp(wildcard)}</code></td></tr>
        <tr><td class="net-k">Total / Usable Hosts</td><td class="net-v"><strong>${totalAddrs.toLocaleString()}</strong> total / <strong>${usableHosts.toLocaleString()}</strong> usable</td></tr>
        <tr><td class="net-k">IPv4 Binary (32-bit)</td><td class="net-v"><code>${intToBin(ipInt)}</code></td></tr>
        <tr><td class="net-k">Mask Binary (32-bit)</td><td class="net-v"><code>${intToBin(mask)}</code></td></tr>
      </table>
    </div>
  `;
  $('copySubnetBtn')?.addEventListener('click', () => copyText(summaryText, 'Subnet summary copied'));
}

$('subnetIpInput')?.addEventListener('input', runSubnetCalc);
$('subnetCidrInput')?.addEventListener('input', runSubnetCalc);

// Boot active tab
activateTab(CFG.tab || 'my-ip');
