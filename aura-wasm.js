/**
 * AuraFrame Pro — Pure WebAssembly 1.0 Binary Assembler & Pixel Kernel (v2.0)
 * Compiles raw WASM machine bytecode in-memory with zero external toolchains.
 */
function uleb128(n) {
  const out = [];
  let v = n >>> 0;
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v !== 0) b |= 0x80;
    out.push(b);
  } while (v !== 0);
  return out;
}

function sleb128(n) {
  const out = [];
  let v = n | 0;
  let more = true;
  while (more) {
    let b = v & 0x7f;
    v >>= 7;
    if ((v === 0 && (b & 0x40) === 0) || (v === -1 && (b & 0x40) !== 0)) more = false;
    else b |= 0x80;
    out.push(b);
  }
  return out;
}

function encodeStr(str) {
  const bytes = Array.from(new TextEncoder().encode(str));
  return [...uleb128(bytes.length), ...bytes];
}

function wasmSection(id, payload) {
  return [id, ...uleb128(payload.length), ...payload];
}

function wasmFuncBody(localDecls, bodyBytes) {
  const raw = [...uleb128(localDecls.length), ...localDecls.flat(), ...bodyBytes, 0x0b];
  return [...uleb128(raw.length), ...raw];
}

export function buildAuraWasmBinary() {
  // Type Section:
  //   0: (i32, i32) -> ()               luma(ptr, end)
  //   1: (i32, i32, i32, i32) -> ()     levels(ptr, end, blackPt, scale256)
  const typeSec = wasmSection(1, [
    0x02,
    0x60, 0x02, 0x7f, 0x7f, 0x00,
    0x60, 0x04, 0x7f, 0x7f, 0x7f, 0x7f, 0x00
  ]);

  // Function Section: 2 functions using type 0 and type 1
  const funcSec = wasmSection(3, [0x02, 0x00, 0x01]);

  // Memory Section: 1 linear memory (initial 1 page = 64 KiB, dynamically growable)
  const memSec = wasmSection(5, [0x01, 0x00, 0x01]);

  // Export Section: "mem", "luma", "levels"
  const exportSec = wasmSection(7, [
    0x03,
    ...encodeStr('mem'), 0x02, 0x00,
    ...encodeStr('luma'), 0x00, 0x00,
    ...encodeStr('levels'), 0x00, 0x01
  ]);

  // Function 0: luma(ptr=0, end=1), locals: p=2, y=3
  // BT.709 integer luma: y = (54*R + 183*G + 19*B) >> 8
  const lumaBody = wasmFuncBody([[0x02, 0x7f]], [
    0x20, 0x00, 0x21, 0x02,             // p = ptr
    0x02, 0x40,                         // block
      0x03, 0x40,                       // loop
        0x20, 0x02, 0x20, 0x01, 0x4f,   // p >= end (u32)
        0x0d, 0x01,                     // br_if 1
        0x20, 0x02, 0x2d, 0x00, 0x00, 0x41, ...sleb128(54), 0x6c,
        0x20, 0x02, 0x2d, 0x00, 0x01, 0x41, ...sleb128(183), 0x6c, 0x6a,
        0x20, 0x02, 0x2d, 0x00, 0x02, 0x41, ...sleb128(19), 0x6c, 0x6a,
        0x41, ...sleb128(8), 0x76,      // >> 8
        0x21, 0x03,                     // y = result
        0x20, 0x02, 0x20, 0x03, 0x3a, 0x00, 0x00,
        0x20, 0x02, 0x20, 0x03, 0x3a, 0x00, 0x01,
        0x20, 0x02, 0x20, 0x03, 0x3a, 0x00, 0x02,
        0x20, 0x02, 0x41, ...sleb128(4), 0x6a, 0x21, 0x02,
        0x0c, 0x00,                     // br 0
      0x0b,
    0x0b
  ]);

  // Function 1: levels(ptr=0, end=1, blackPt=2, scale256=3), locals: p=4, v=5
  const emitChannelStretch = (offset) => [
    0x20, 0x04, 0x2d, 0x00, offset,     // mem[p + offset]
    0x20, 0x02, 0x6b,                   // - blackPt
    0x20, 0x03, 0x6c,                   // * scale256
    0x41, ...sleb128(8), 0x75,          // >> 8 (signed)
    0x21, 0x05,                         // v = result
    0x41, ...sleb128(0), 0x20, 0x05, 0x20, 0x05, 0x41, ...sleb128(0), 0x48, 0x1b, 0x21, 0x05,
    0x41, ...sleb128(255), 0x20, 0x05, 0x20, 0x05, 0x41, ...sleb128(255), 0x4a, 0x1b, 0x21, 0x05,
    0x20, 0x04, 0x20, 0x05, 0x3a, 0x00, offset
  ];

  const levelsBody = wasmFuncBody([[0x02, 0x7f]], [
    0x20, 0x00, 0x21, 0x04,             // p = ptr
    0x02, 0x40,
      0x03, 0x40,
        0x20, 0x04, 0x20, 0x01, 0x4f,
        0x0d, 0x01,
        ...emitChannelStretch(0x00),
        ...emitChannelStretch(0x01),
        ...emitChannelStretch(0x02),
        0x20, 0x04, 0x41, ...sleb128(4), 0x6a, 0x21, 0x04,
        0x0c, 0x00,
      0x0b,
    0x0b
  ]);

  const codeSec = wasmSection(10, [0x02, ...lumaBody, ...levelsBody]);

  return new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, // \0asm
    0x01, 0x00, 0x00, 0x00, // version 1
    ...typeSec,
    ...funcSec,
    ...memSec,
    ...exportSec,
    ...codeSec
  ]);
}

let wasmInstancePromise = null;

export async function getAuraWasm() {
  if (!wasmInstancePromise) {
    const bytes = buildAuraWasmBinary();
    wasmInstancePromise = WebAssembly.instantiate(bytes).then(({ instance }) => instance.exports);
  }
  return wasmInstancePromise;
}

function ensureWasmMemory(mem, byteLength) {
  if (mem.buffer.byteLength < byteLength) {
    const pagesNeeded = Math.ceil((byteLength - mem.buffer.byteLength) / 65536);
    mem.grow(pagesNeeded);
  }
  return new Uint8Array(mem.buffer, 0, byteLength);
}

export async function wasmGrayscaleRgba(rgbaBytes) {
  const wasm = await getAuraWasm();
  const view = ensureWasmMemory(wasm.mem, rgbaBytes.byteLength);
  view.set(rgbaBytes);
  wasm.luma(0, rgbaBytes.byteLength);
  rgbaBytes.set(view);
  return rgbaBytes;
}

export async function wasmLevelsRgba(rgbaBytes, blackPt = 18, whitePt = 232) {
  const wasm = await getAuraWasm();
  const range = Math.max(1, whitePt - blackPt);
  const scale256 = Math.round((255 * 256) / range);
  const view = ensureWasmMemory(wasm.mem, rgbaBytes.byteLength);
  view.set(rgbaBytes);
  wasm.levels(0, rgbaBytes.byteLength, blackPt | 0, scale256 | 0);
  rgbaBytes.set(view);
  return rgbaBytes;
}
