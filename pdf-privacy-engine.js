/**
 * AuraFrame Pro — Pure Zero-Dependency Document Privacy & ID Engine (v2.0)
 * Uses native Canvas + ISO 32000-1 aura-pdf.js + AuraBus. Zero third-party code.
 */
import { buildPdfBytesFromJpegs } from './aura-pdf.js';
import { bakePreviewWatermark } from './aura-bus.js';

export { bakePreviewWatermark };

function canvasToBlob(canvas, mime = 'image/jpeg', q = 0.85) {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), mime, q));
}

export function cleanShadowDocument(img, maxEdge = 1600) {
  const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(64, Math.round(img.naturalWidth * scale));
  const h = Math.max(64, Math.round(img.naturalHeight * scale));
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);

  const iw = clamp(Math.round(w / 28), 16, 48);
  const ih = clamp(Math.round(h / 28), 16, 48);
  const small = document.createElement('canvas');
  small.width = iw; small.height = ih;
  small.getContext('2d').drawImage(out, 0, 0, iw, ih);

  const illC = document.createElement('canvas');
  illC.width = w; illC.height = h;
  const ictx = illC.getContext('2d', { willReadFrequently: true });
  ictx.imageSmoothingEnabled = true;
  ictx.drawImage(small, 0, 0, w, h);

  const src = ctx.getImageData(0, 0, w, h);
  const ill = ictx.getImageData(0, 0, w, h);
  const sd = src.data;
  const id = ill.data;
  for (let i = 0; i < sd.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const n = (sd[i + c] / Math.max(44, id[i + c])) * 246;
      const t = clamp((n / 255 - 0.05) / 0.90, 0, 1);
      sd[i + c] = Math.round((t * t * (3 - 2 * t) * 0.36 + t * 0.64) * 255);
    }
  }
  ctx.putImageData(src, 0, 0);
  return out;
}

export async function stripImageExif(img, { format = 'jpeg', quality = 0.95 } = {}) {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d');
  if (format !== 'png') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.drawImage(img, 0, 0);
  const mime = format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
  const ext = format === 'png' ? 'png' : format === 'webp' ? 'webp' : 'jpg';
  const blob = await canvasToBlob(c, mime, quality);
  return { blob, canvas: c, kb: +(blob.size / 1024).toFixed(1), width: c.width, height: c.height, ext };
}

export function renderKycWatermarkImage(img, { text = 'FOR KYC VERIFICATION ONLY', dateStr = '', opacity = 0.34, colorHex = '#dc2626', cleanScan = false } = {}) {
  const base = cleanScan ? cleanShadowDocument(img, 1800) : (() => {
    const scale = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(64, Math.round(img.naturalWidth * scale));
    c.height = Math.max(64, Math.round(img.naturalHeight * scale));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  })();

  const ctx = base.getContext('2d');
  const w = base.width;
  const h = base.height;
  const fullLabel = [String(text || 'FOR KYC ONLY').trim(), String(dateStr || '').trim()].filter(Boolean).join(' • ');

  ctx.save();
  ctx.globalAlpha = clamp(Number(opacity) || 0.34, 0.1, 0.8);
  ctx.fillStyle = colorHex || '#dc2626';
  ctx.translate(w * 0.5, h * 0.5);
  ctx.rotate(-Math.PI / 6);
  const fs = Math.max(16, Math.round(Math.min(w, h) * 0.042));
  ctx.font = `700 ${fs}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  const stepX = Math.max(fs * 14, ctx.measureText(fullLabel).width + fs * 3);
  const stepY = fs * 4.2;
  for (let y = -h * 1.2; y <= h * 1.2; y += stepY) {
    for (let x = -w * 1.2; x <= w * 1.2; x += stepX) {
      ctx.fillText(fullLabel, x, y);
    }
  }
  ctx.restore();
  return base;
}

export function renderRedactedImageCanvas(img, boxes = [], { cleanScan = false, fillColor = '#000000', kycText = '' } = {}) {
  const base = cleanScan ? cleanShadowDocument(img, 1600) : (() => {
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(64, Math.round(img.naturalWidth * scale));
    c.height = Math.max(64, Math.round(img.naturalHeight * scale));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  })();

  const ctx = base.getContext('2d');
  ctx.fillStyle = fillColor;
  for (const b of boxes) {
    ctx.fillRect(b.x * base.width, b.y * base.height, b.w * base.width, b.h * base.height);
  }
  if (kycText && kycText.trim()) {
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = '#dc2626';
    ctx.translate(base.width * 0.5, base.height * 0.5);
    ctx.rotate(-Math.PI / 6);
    const fs = Math.max(16, Math.round(Math.min(base.width, base.height) * 0.045));
    ctx.font = `700 ${fs}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(kycText.trim(), 0, 0);
    ctx.restore();
  }
  return base;
}

export async function renderAadhaarFrontBackA4(frontImg, backImg, { cleanScan = true, kycText = '', targetKB = 195, outputType = 'pdf' } = {}, onStatus) {
  const a4 = document.createElement('canvas');
  a4.width = 1240;
  a4.height = 1754;
  const ctx = a4.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, a4.width, a4.height);

  const cards = [frontImg, backImg].filter(Boolean);
  const slotW = 1040;
  const slotH = 680;
  const ys = [130, 930];

  cards.forEach((im, idx) => {
    const src = cleanScan ? cleanShadowDocument(im, 1400) : im;
    const sw = src.width || src.naturalWidth;
    const sh = src.height || src.naturalHeight;
    const fit = Math.min(slotW / sw, slotH / sh);
    const dw = Math.round(sw * fit);
    const dh = Math.round(sh * fit);
    const dx = Math.round((a4.width - dw) * 0.5);
    const dy = Math.round(ys[idx] + (slotH - dh) * 0.5);

    ctx.drawImage(src, dx, dy, dw, dh);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.strokeRect(dx, dy, dw, dh);
  });

  if (kycText && kycText.trim()) {
    ctx.save();
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = '#dc2626';
    ctx.translate(a4.width * 0.5, a4.height * 0.5);
    ctx.rotate(-Math.PI / 5);
    ctx.font = '700 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(kycText.trim(), 0, -240);
    ctx.fillText(kycText.trim(), 0, 260);
    ctx.restore();
  }

  const maxBytes = Math.max(30, Number(targetKB) || 195) * 1024;
  if (outputType === 'jpg') {
    let lo = 0.14, hi = 0.94, best = await canvasToBlob(a4, 'image/jpeg', 0.94);
    if (best.size > maxBytes) {
      best = null;
      for (let s = 0; s < 7; s++) {
        const mid = (lo + hi) * 0.5;
        const b = await canvasToBlob(a4, 'image/jpeg', mid);
        if (b.size <= maxBytes) { best = b; lo = mid; } else { hi = mid; }
      }
      if (!best) best = await canvasToBlob(a4, 'image/jpeg', 0.12);
    }
    return { blob: best, kb: +(best.size / 1024).toFixed(1), canvas: a4, ext: 'jpg' };
  }

  if (onStatus) onStatus('Compiling native ISO 32000-1 A4 PDF on-device...');
  async function makeA4Pdf(q) {
    const jpg = await canvasToBlob(a4, 'image/jpeg', q);
    const bytes = new Uint8Array(await jpg.arrayBuffer());
    const pdfBytes = buildPdfBytesFromJpegs([{ bytes, pageWidthPt: 595.28, pageHeightPt: 841.89, marginPt: 0 }]);
    return new Blob([pdfBytes], { type: 'application/pdf' });
  }

  let best = await makeA4Pdf(0.88);
  if (best.size > maxBytes) {
    let lo = 0.14, hi = 0.86;
    best = null;
    for (let s = 0; s < 6; s++) {
      const mid = (lo + hi) * 0.5;
      const b = await makeA4Pdf(mid);
      if (b.size <= maxBytes) { best = b; lo = mid; } else { hi = mid; }
    }
    if (!best) best = await makeA4Pdf(0.12);
  }
  return { blob: best, kb: +(best.size / 1024).toFixed(1), canvas: a4, ext: 'pdf' };
}
