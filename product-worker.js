// AuraFrame Pro — Dedicated Off-Thread Web Worker for Universal Product Background Removal
// Model: onnx-community/ormbg-ONNX (Apache-2.0 Commercial-Safe, ~44 MB q8, cached locally)

const TFJS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5';
const MODEL_ID = 'onnx-community/ormbg-ONNX';

let tfPromise = null;
let pipePromise = null;

async function getTf() {
  if (!tfPromise) {
    tfPromise = import(TFJS_URL).then((mod) => {
      if (mod.env) {
        mod.env.allowLocalModels = false;
        mod.env.useBrowserCache = true;
      }
      return mod;
    });
  }
  return tfPromise;
}

async function getProductSegmenter(jobId) {
  if (!pipePromise) {
    pipePromise = (async () => {
      const { pipeline } = await getTf();
      return pipeline('background-removal', MODEL_ID, {
        dtype: 'q8',
        device: 'wasm',
        progress_callback: (info) => {
          if (!info) return;
          if (info.status === 'progress' && typeof info.progress === 'number') {
            self.postMessage({
              type: 'status',
              jobId,
              text: `Downloading Universal Product AI (cached once): ${Math.round(info.progress)}%`
            });
          } else if (info.status === 'initiate') {
            self.postMessage({
              type: 'status',
              jobId,
              text: 'Loading Universal Product AI (~44 MB, cached forever on your device)...'
            });
          } else if (info.status === 'ready') {
            self.postMessage({
              type: 'status',
              jobId,
              text: 'Product AI ready — cutting out background cleanly...'
            });
          }
        }
      });
    })().catch((err) => {
      pipePromise = null;
      throw err;
    });
  }
  return pipePromise;
}

self.onmessage = async (e) => {
  const { jobId, blob } = e.data || {};
  if (!blob) return;

  try {
    const t0 = performance.now();
    self.postMessage({ type: 'status', jobId, text: 'Preparing Universal Product AI on your device...' });

    const [{ RawImage }, segmenter] = await Promise.all([
      getTf(),
      getProductSegmenter(jobId)
    ]);

    self.postMessage({ type: 'status', jobId, text: 'Extracting hair-sharp product cutout locally...' });
    const rawImg = await RawImage.fromBlob(blob);
    const out = await segmenter(rawImg);
    const resImg = Array.isArray(out) ? out[0] : out;

    const w = resImg.width;
    const h = resImg.height;
    const ch = resImg.channels || 4;
    const src = resImg.data;
    const alpha = new Uint8ClampedArray(w * h);

    if (ch >= 4) {
      for (let p = 0, i = 3; p < alpha.length; p++, i += 4) {
        alpha[p] = src[i];
      }
    } else if (ch === 1) {
      alpha.set(src);
    } else {
      for (let p = 0, i = 0; p < alpha.length; p++, i += ch) {
        alpha[p] = src[i];
      }
    }

    const ms = Math.max(1, Math.round(performance.now() - t0));
    self.postMessage(
      { type: 'result', jobId, width: w, height: h, alphaBuffer: alpha.buffer, ms },
      [alpha.buffer]
    );
  } catch (err) {
    self.postMessage({
      type: 'error',
      jobId,
      message: err?.message || 'Could not run on-device Product AI'
    });
  }
};
