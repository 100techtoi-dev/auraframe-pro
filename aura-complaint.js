/**
 * AuraFrame Universe — 1-Tap Auto-Numbered Complaint Widget (v1.0)
 * Floating REPORT button injected across all pages. Sends Complaint #1, #2, #3...
 * directly to AuraKernel SQLite Ledger with zero third-party dependencies.
 */
(() => {
  if (window.__AF_COMPLAINT_WIDGET__) return;
  window.__AF_COMPLAINT_WIDGET__ = true;

  const API_BASE = 'https://auraframe-pro-api-production.up.railway.app';

  const css = `
    .af-cmp-fab {
      position: fixed; right: 16px; bottom: 16px; z-index: 9998;
      display: inline-flex; align-items: center; gap: 7px;
      padding: 10px 14px; border-radius: 999px;
      border: 1px solid rgba(245,158,11,0.55);
      background: linear-gradient(135deg, #182034, #0f1629);
      color: #f3f6fc; font: 700 12px/1 system-ui, -apple-system, Segoe UI, sans-serif;
      letter-spacing: 0.05em; cursor: pointer;
      box-shadow: 0 8px 24px rgba(0,0,0,0.45);
    }
    .af-cmp-fab:hover { border-color: #f59e0b; transform: translateY(-1px); }
    .af-cmp-dot {
      width: 7px; height: 7px; border-radius: 50%; background: #f59e0b;
      box-shadow: 0 0 8px rgba(245,158,11,0.85);
    }
    .af-cmp-panel {
      position: fixed; right: 16px; bottom: 64px; z-index: 9999;
      width: min(350px, calc(100vw - 32px));
      border-radius: 14px; border: 1px solid #24304a;
      background: #121827; color: #f3f6fc;
      box-shadow: 0 18px 48px rgba(0,0,0,0.65);
      padding: 14px; display: none;
      font-family: system-ui, -apple-system, Segoe UI, sans-serif;
      user-select: text; -webkit-user-select: text;
    }
    .af-cmp-panel.open { display: block; }
    .af-cmp-head {
      display: flex; justify-content: space-between; align-items: center;
      margin-bottom: 10px;
    }
    .af-cmp-title { font-size: 13px; font-weight: 800; letter-spacing: 0.03em; }
    .af-cmp-close {
      background: transparent; border: 1px solid #24304a; color: #9aa7c2;
      border-radius: 8px; padding: 3px 8px; font-size: 11px; font-weight: 700; cursor: pointer;
    }
    .af-cmp-sub { font-size: 11px; color: #9aa7c2; margin-bottom: 8px; }
    .af-cmp-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; margin-bottom: 11px; }
    .af-cmp-quick {
      padding: 9px 8px; border-radius: 9px; border: 1px solid #24304a;
      background: #182034; color: #f3f6fc; font-size: 12px; font-weight: 700;
      cursor: pointer; text-align: center;
    }
    .af-cmp-quick:hover { border-color: #f59e0b; background: rgba(245,158,11,0.14); }
    .af-cmp-quick:disabled, .af-cmp-send:disabled { opacity: 0.55; cursor: wait; }
    .af-cmp-in, .af-cmp-ta {
      width: 100%; box-sizing: border-box; padding: 8px 10px; border-radius: 9px;
      border: 1px solid #24304a; background: #0b101d; color: #f3f6fc;
      font-size: 12px; font-family: inherit; margin-bottom: 8px;
    }
    .af-cmp-ta { min-height: 66px; resize: vertical; }
    .af-cmp-send {
      width: 100%; padding: 9px 12px; border-radius: 9px; border: 0;
      background: linear-gradient(135deg, #f59e0b, #ec4899);
      color: #0b0f19; font-size: 12px; font-weight: 800; letter-spacing: 0.03em; cursor: pointer;
    }
    .af-cmp-msg {
      margin-top: 9px; padding: 8px 10px; border-radius: 9px; font-size: 12px;
      font-weight: 700; display: none;
    }
    .af-cmp-msg.ok { display: block; background: rgba(16,185,129,0.16); border: 1px solid rgba(16,185,129,0.45); color: #6ee7b7; }
    .af-cmp-msg.err { display: block; background: rgba(239,68,68,0.16); border: 1px solid rgba(239,68,68,0.45); color: #fca5a5; }
  `;

  const styleEl = document.createElement('style');
  styleEl.textContent = css;
  document.head.appendChild(styleEl);

  const fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'af-cmp-fab';
  fab.setAttribute('aria-label', 'Open 1-Tap Complaint Box');
  fab.innerHTML = '<span class="af-cmp-dot"></span><span>REPORT</span>';

  const panel = document.createElement('div');
  panel.className = 'af-cmp-panel';
  panel.innerHTML = `
    <div class="af-cmp-head">
      <span class="af-cmp-title">1-TAP COMPLAINT BOX</span>
      <button type="button" class="af-cmp-close" id="afCmpClose">CLOSE</button>
    </div>
    <div class="af-cmp-sub">Tap once to send an instant report for this page:</div>
    <div class="af-cmp-grid">
      <button type="button" class="af-cmp-quick" data-cat="Tool Not Working">Tool Broken</button>
      <button type="button" class="af-cmp-quick" data-cat="Slow or Buggy">Bug / Slow</button>
      <button type="button" class="af-cmp-quick" data-cat="Wrong Result">Wrong Output</button>
      <button type="button" class="af-cmp-quick" data-cat="Feature Request">Need Feature</button>
    </div>
    <div class="af-cmp-sub">Or add optional details before sending:</div>
    <textarea id="afCmpText" class="af-cmp-ta" maxlength="1400" placeholder="Describe the issue or request..."></textarea>
    <input id="afCmpContact" class="af-cmp-in" maxlength="100" placeholder="Your email or handle (optional)" />
    <button type="button" class="af-cmp-send" id="afCmpSendBtn">SEND COMPLAINT</button>
    <div id="afCmpStatus" class="af-cmp-msg"></div>
  `;

  document.body.appendChild(fab);
  document.body.appendChild(panel);

  const statusBox = panel.querySelector('#afCmpStatus');
  const textEl = panel.querySelector('#afCmpText');
  const contactEl = panel.querySelector('#afCmpContact');
  const sendBtn = panel.querySelector('#afCmpSendBtn');
  const quickBtns = Array.from(panel.querySelectorAll('.af-cmp-quick'));

  fab.addEventListener('click', () => {
    panel.classList.toggle('open');
    if (panel.classList.contains('open')) statusBox.className = 'af-cmp-msg';
  });
  panel.querySelector('#afCmpClose').addEventListener('click', () => panel.classList.remove('open'));

  async function submitComplaint(category, customMessage) {
    const busy = [sendBtn, ...quickBtns];
    busy.forEach((b) => { b.disabled = true; });
    statusBox.className = 'af-cmp-msg';
    try {
      const r = await fetch(`${API_BASE}/api/complaints`, {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          message: customMessage || textEl.value.trim() || `1-Tap Report: ${category}`,
          page_url: window.location.href,
          contact: contactEl.value.trim()
        })
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.ok) throw new Error(data.error || `Failed (${r.status})`);
      statusBox.className = 'af-cmp-msg ok';
      statusBox.textContent = `${data.complaint_name} sent (${data.category}). Thank you!`;
      textEl.value = '';
    } catch (err) {
      statusBox.className = 'af-cmp-msg err';
      statusBox.textContent = err.message || 'Could not send report. Try again.';
    } finally {
      busy.forEach((b) => { b.disabled = false; });
    }
  }

  quickBtns.forEach((btn) => {
    btn.addEventListener('click', () => submitComplaint(btn.dataset.cat, textEl.value.trim()));
  });

  sendBtn.addEventListener('click', () => {
    const msg = textEl.value.trim();
    if (!msg) {
      statusBox.className = 'af-cmp-msg err';
      statusBox.textContent = 'Tap a quick button above or type your complaint first.';
      return;
    }
    submitComplaint('Custom Complaint', msg);
  });
})();
