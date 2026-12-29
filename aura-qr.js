/**
 * AuraFrame Universe — Pure ISO/IEC 18004 QR Code Binary Matrix Engine (v1.0)
 * Byte mode, Versions 1–10 (up to 213 UTF-8 bytes), ECC Level M, GF(256) Reed-Solomon.
 * Zero third-party libraries.
 */

// GF(256) tables with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
}

function gfMul(a, b) {
  return (a === 0 || b === 0) ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let g = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(g.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < g.length; j++) {
      next[j] ^= g[j];
      next[j + 1] ^= gfMul(g[j], root);
    }
    g = next;
  }
  return g;
}

function rsComputeEc(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    for (let j = 0; j < ecCount - 1; j++) rem[j] = rem[j + 1];
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) rem[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return rem;
}

// ISO/IEC 18004 Table 9 specs for ECC Level M (Versions 1..10)
// [version, totalDataCw, ecPerBlock, [[numBlocks, dataCwPerBlock], ...], alignmentCenters]
const QR_SPECS_M = [
  null,
  [1, 16, 10, [[1, 16]], []],
  [2, 28, 16, [[1, 28]], [6, 18]],
  [3, 44, 26, [[1, 44]], [6, 22]],
  [4, 64, 18, [[2, 32]], [6, 26]],
  [5, 86, 24, [[2, 43]], [6, 30]],
  [6, 108, 16, [[4, 27]], [6, 34]],
  [7, 124, 18, [[4, 31]], [6, 22, 38]],
  [8, 154, 22, [[2, 38], [2, 39]], [6, 24, 42]],
  [9, 182, 22, [[3, 36], [2, 37]], [6, 26, 46]],
  [10, 216, 26, [[4, 43], [1, 44]], [6, 28, 50]]
];

function selectVersion(byteLen) {
  for (let v = 1; v <= 10; v++) {
    const totalDataCw = QR_SPECS_M[v][1];
    const countBits = v <= 9 ? 8 : 16;
    const capBytes = Math.floor((totalDataCw * 8 - 4 - countBits) / 8);
    if (byteLen <= capBytes) return v;
  }
  throw new Error(`QR payload too long (${byteLen} bytes). Maximum supported is 213 UTF-8 bytes.`);
}

function encodeDataStream(bytes, version) {
  const [, totalDataCw, ecPerBlock, groups] = QR_SPECS_M[version];
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };

  // Mode indicator: 0100 (Byte mode)
  pushBits(0b0100, 4);
  pushBits(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = totalDataCw * 8;
  pushBits(0, Math.min(4, maxBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCw = new Uint8Array(totalDataCw);
  let byteIdx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let k = 0; k < 8; k++) v = (v << 1) | bits[i + k];
    dataCw[byteIdx++] = v;
  }
  const pads = [0xec, 0x11];
  let p = 0;
  while (byteIdx < totalDataCw) dataCw[byteIdx++] = pads[p++ & 1];

  // Split into RS blocks & compute EC codewords
  const blocks = [];
  let offset = 0;
  for (const [count, len] of groups) {
    for (let b = 0; b < count; b++) {
      const slice = dataCw.slice(offset, offset + len);
      offset += len;
      blocks.push({ data: slice, ec: rsComputeEc(slice, ecPerBlock) });
    }
  }

  // Interleave data codewords, then EC codewords
  const out = [];
  const maxDataLen = Math.max(...blocks.map((b) => b.data.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of blocks) if (i < blk.data.length) out.push(blk.data[i]);
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const blk of blocks) out.push(blk.ec[i]);
  }
  return new Uint8Array(out);
}

function formatBitsM(mask) {
  // ECC M = 00
  const data = (0b00 << 3) | (mask & 7);
  let d = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((d >>> i) & 1) d ^= 0x537 << (i - 10);
  }
  return ((data << 10) | d) ^ 0x5412;
}

function versionBits(version) {
  let d = version << 12;
  for (let i = 17; i >= 12; i--) {
    if ((d >>> i) & 1) d ^= 0x1f25 << (i - 12);
  }
  return (version << 12) | d;
}

function maskCond(mask, r, c) {
  switch (mask) {
    case 0: return ((r + c) & 1) === 0;
    case 1: return (r & 1) === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return ((Math.floor(r / 2) + Math.floor(c / 3)) & 1) === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return ((((r * c) % 2) + ((r * c) % 3)) & 1) === 0;
    case 7: return ((((r + c) % 2) + ((r * c) % 3)) & 1) === 0;
    default: return false;
  }
}

function penaltyScore(grid, size) {
  let score = 0;
  // Rule 1: runs of 5+ identical modules
  for (let r = 0; r < size; r++) {
    let run = 1;
    for (let c = 1; c < size; c++) {
      if (grid[r * size + c] === grid[r * size + c - 1]) {
        run++;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
      } else run = 1;
    }
  }
  for (let c = 0; c < size; c++) {
    let run = 1;
    for (let r = 1; r < size; r++) {
      if (grid[r * size + c] === grid[(r - 1) * size + c]) {
        run++;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
      } else run = 1;
    }
  }
  // Rule 2: 2x2 blocks
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = grid[r * size + c];
      if (v === grid[r * size + c + 1] && v === grid[(r + 1) * size + c] && v === grid[(r + 1) * size + c + 1]) {
        score += 3;
      }
    }
  }
  // Rule 4: dark/light balance
  let dark = 0;
  for (let i = 0; i < grid.length; i++) if (grid[i]) dark++;
  const pct = (dark * 100) / grid.length;
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;
  return score;
}

export function generateQrMatrix(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  if (!bytes.length) throw new Error('Enter text or URL to generate QR code.');
  const version = selectVersion(bytes.length);
  const size = version * 4 + 17;
  const codewords = encodeDataStream(bytes, version);
  const alignCenters = QR_SPECS_M[version][4];

  const base = new Uint8Array(size * size);
  const isFunc = new Uint8Array(size * size);
  const setFunc = (r, c, val) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    base[r * size + c] = val ? 1 : 0;
    isFunc[r * size + c] = 1;
  };

  // Finder patterns + separators
  const drawFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr, c = c0 + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const on = (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFunc(r, c, on ? 1 : 0);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, (i & 1) === 0 ? 1 : 0);
    setFunc(i, 6, (i & 1) === 0 ? 1 : 0);
  }

  // Alignment patterns
  for (const r0 of alignCenters) {
    for (const c0 of alignCenters) {
      if (isFunc[r0 * size + c0]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const d = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(r0 + dr, c0 + dc, d === 0 || d === 2 ? 1 : 0);
        }
      }
    }
  }

  // Reserve format areas + fixed dark module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) { setFunc(8, i, 0); setFunc(i, 8, 0); }
    if (i < 8) { setFunc(8, size - 1 - i, 0); setFunc(size - 1 - i, 8, 0); }
  }
  setFunc(size - 8, 8, 1);

  // Version information (Versions 7..10)
  if (version >= 7) {
    const vb = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = (vb >>> i) & 1;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFunc(a, b, bit);
      setFunc(b, a, bit);
    }
  }

  // Place data + EC bits in upward/downward 2-column zigzag
  const totalBits = codewords.length * 8;
  const rawGrid = new Uint8Array(base);
  let bitPos = 0;
  let upward = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? (size - 1 - step) : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = col - dx;
        if (isFunc[r * size + c]) continue;
        let bit = 0;
        if (bitPos < totalBits) {
          bit = (codewords[bitPos >>> 3] >>> (7 - (bitPos & 7))) & 1;
          bitPos++;
        }
        rawGrid[r * size + c] = bit;
      }
    }
    upward = !upward;
  }

  // Evaluate all 8 masks and select lowest penalty
  let bestGrid = null;
  let bestScore = Infinity;
  let bestMask = 0;

  for (let mask = 0; mask < 8; mask++) {
    const g = new Uint8Array(rawGrid);
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isFunc[r * size + c] && maskCond(mask, r, c)) {
          g[r * size + c] ^= 1;
        }
      }
    }
    // Stamp format bits (Copy 1 & Copy 2)
    const fb = formatBitsM(mask);
    const bitAt = (idx) => (fb >>> idx) & 1;
    for (let i = 0; i <= 5; i++) g[8 * size + i] = bitAt(14 - i);
    g[8 * size + 7] = bitAt(8);
    g[8 * size + 8] = bitAt(7);
    g[7 * size + 8] = bitAt(6);
    for (let i = 0; i <= 5; i++) g[(5 - i) * size + 8] = bitAt(5 - i);
    for (let i = 0; i <= 6; i++) g[(size - 1 - i) * size + 8] = bitAt(14 - i);
    for (let i = 0; i <= 7; i++) g[8 * size + (size - 8 + i)] = bitAt(7 - i);

    const sc = penaltyScore(g, size);
    if (sc < bestScore) {
      bestScore = sc;
      bestGrid = g;
      bestMask = mask;
    }
  }

  return { version, size, mask: bestMask, modules: bestGrid };
}

export function renderQrToSvg(qr, { fg = '#0b0f19', bg = '#ffffff', quiet = 4, pixelSize = 320 } = {}) {
  const full = qr.size + quiet * 2;
  let d = '';
  for (let r = 0; r < qr.size; r++) {
    for (let c = 0; c < qr.size; c++) {
      if (qr.modules[r * qr.size + c]) {
        d += `M${c + quiet},${r + quiet}h1v1h-1z`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" width="${pixelSize}" height="${pixelSize}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="${bg}"/><path d="${d}" fill="${fg}"/></svg>`;
}

export function renderQrToCanvas(canvas, qr, { fg = '#0b0f19', bg = '#ffffff', quiet = 4, targetPx = 640, caption = '' } = {}) {
  const full = qr.size + quiet * 2;
  const scale = Math.max(4, Math.floor(targetPx / full));
  const qrPx = full * scale;
  const padBottom = caption ? Math.round(scale * 4.5) : 0;
  canvas.width = qrPx;
  canvas.height = qrPx + padBottom;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = fg;
  for (let r = 0; r < qr.size; r++) {
    for (let c = 0; c < qr.size; c++) {
      if (qr.modules[r * qr.size + c]) {
        ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
      }
    }
  }
  if (caption) {
    ctx.fillStyle = fg;
    ctx.font = `700 ${Math.max(14, Math.round(qrPx * 0.042))}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(String(caption).slice(0, 44), qrPx / 2, qrPx + padBottom * 0.55);
  }
  return canvas;
}
