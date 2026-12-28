/**
 * AuraFrame Pro — Open-Gated Runtime Plugin Bus (v2.0)
 * Proprietary Private-Licensed Architecture. Zero external dependencies.
 */
const DEFAULT_GATES = {
  studio_webgl2_engine: { enabled: true, version: '2.0', config: { gpu_accel: true } },
  passport_dpi_binary: { enabled: true, version: '2.0', config: { jfif_patch: true } },
  native_pdf_writer: { enabled: true, version: '2.0', config: { iso_32000_1: true } },
  native_zip_packager: { enabled: true, version: '2.0', config: { crc32: true } },
  cielab_vision_matting: { enabled: true, version: '2.0', config: { zero_model_weights: true } },
  privacy_redaction_suite: { enabled: true, version: '2.0', config: { exif_strip: true } },
  addon_extension_bus: { enabled: true, version: '1.0', config: { protocol: 'aura-plugin-v1' } }
};

class AuraRuntimeBus {
  constructor() {
    this.protocol = 'aura-plugin-v1';
    this.gates = structuredClone(DEFAULT_GATES);
    this.addons = new Map();
    this.presetPacks = new Map();
    this.hooks = new Map();
    this.synced = false;
  }

  async syncGates(apiBase) {
    if (!apiBase || typeof fetch !== 'function') return this.gates;
    try {
      const r = await fetch(`${apiBase}/api/gates`, { mode: 'cors', credentials: 'omit' });
      if (r.ok) {
        const data = await r.json();
        if (data?.gates && typeof data.gates === 'object') {
          this.gates = { ...this.gates, ...data.gates };
          this.synced = true;
        }
      }
    } catch {}
    return this.gates;
  }

  isGateOpen(gateKey) {
    const g = this.gates[gateKey];
    return g ? Boolean(g.enabled) : false;
  }

  getGateConfig(gateKey) {
    return this.gates[gateKey]?.config || {};
  }

  registerAddon(addon) {
    if (!addon?.id) throw new Error('AuraBus addon requires an id');
    if (addon.gate && !this.isGateOpen(addon.gate)) return false;
    this.addons.set(addon.id, {
      id: addon.id,
      version: addon.version || '1.0.0',
      gate: addon.gate || null,
      meta: addon.meta || {},
      activate: addon.activate || null
    });
    if (typeof addon.activate === 'function') addon.activate(this);
    return true;
  }

  registerPresetPack(packId, presets = []) {
    if (!packId || !Array.isArray(presets)) return;
    this.presetPacks.set(packId, presets);
  }

  getAllAddonPresets() {
    const out = [];
    for (const list of this.presetPacks.values()) out.push(...list);
    return out;
  }

  registerHook(hookName, fn) {
    if (typeof fn !== 'function') return;
    if (!this.hooks.has(hookName)) this.hooks.set(hookName, []);
    this.hooks.get(hookName).push(fn);
  }

  async runHook(hookName, payload) {
    const list = this.hooks.get(hookName) || [];
    let current = payload;
    for (const fn of list) {
      const next = await fn(current);
      if (next !== undefined) current = next;
    }
    return current;
  }

  snapshot() {
    return {
      protocol: this.protocol,
      synced: this.synced,
      gates: Object.keys(this.gates).filter((k) => this.gates[k].enabled),
      addons: [...this.addons.keys()]
    };
  }
}

export const AuraBus = new AuraRuntimeBus();
if (typeof globalThis !== 'undefined') globalThis.AuraBus = AuraBus;

export function bakePreviewWatermark(ctx, w, h, label = 'AURAFRAME PRO | PREVIEW | Rs.1 CLEAN UNLOCK') {
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-Math.PI / 6);
  const fontSize = Math.max(11, Math.round(Math.min(w, h) * 0.036));
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.lineWidth = Math.max(1, Math.round(fontSize * 0.08));
  ctx.textAlign = 'center';
  const stepX = Math.max(200, fontSize * 16);
  const stepY = Math.max(76, fontSize * 4.4);
  for (let y = -h; y <= h; y += stepY) {
    for (let x = -w; x <= w; x += stepX) {
      ctx.strokeText(label, x, y);
      ctx.fillText(label, x, y);
    }
  }
  ctx.restore();
}

export function sendTelemetryEvent(apiBase, eventName = 'page_view', detail = '') {
  try {
    const payload = JSON.stringify({
      event: eventName,
      detail,
      path: typeof location !== 'undefined' ? (location.pathname || '/') : '/',
      referrer: typeof document !== 'undefined' ? (document.referrer || '') : '',
      screen: typeof window !== 'undefined' ? `${window.screen?.width || 0}x${window.screen?.height || 0}` : '',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || ''
    });
    fetch(`${apiBase}/api/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
      mode: 'cors',
      credentials: 'omit'
    }).catch(() => {});
  } catch {}
}
