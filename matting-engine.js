/**
 * ClipCut Studio - Video & GIF Background Matting Engine
 * Supports:
 * 1. AI Person/Subject Matting via Google MediaPipe ImageSegmenter (WASM/WebGL)
 * 2. Instant Chroma-Key / Color-Key Matting (zero-download, ideal for green screen & GIFs)
 */

const MEDIAPIPE_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

export class MattingEngine {
  constructor() {
    this.segmenter = null;
    this.loadingPromise = null;
    this.aiReady = false;
    this.aiError = null;
    this.runningMode = 'IMAGE';

    // Offscreen reusable canvases
    this.maskCanvas = document.createElement('canvas');
    this.maskCtx = this.maskCanvas.getContext('2d', { willReadFrequently: true });
    this.fgCanvas = document.createElement('canvas');
    this.fgCtx = this.fgCanvas.getContext('2d', { willReadFrequently: true });
    this.bgCanvas = document.createElement('canvas');
    this.bgCtx = this.bgCanvas.getContext('2d', { willReadFrequently: true });
  }

  async ensureAI(onStatus) {
    if (this.aiReady && this.segmenter) return true;
    if (this.loadingPromise) return this.loadingPromise;

    this.loadingPromise = (async () => {
      try {
        onStatus?.('AI 누끼 모델(MediaPipe) 불러오는 중...');
        const vision = await import(`${MEDIAPIPE_CDN}/vision_bundle.mjs`);
        const { FilesetResolver, ImageSegmenter } = vision;
        const fileset = await FilesetResolver.forVisionTasks(`${MEDIAPIPE_CDN}/wasm`);

        try {
          this.segmenter = await ImageSegmenter.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: MODEL_URL,
              delegate: 'GPU',
            },
            runningMode: 'IMAGE',
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          });
        } catch {
          // Fallback to CPU delegate if WebGL GPU delegate fails
          this.segmenter = await ImageSegmenter.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: MODEL_URL,
              delegate: 'CPU',
            },
            runningMode: 'IMAGE',
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          });
        }

        this.aiReady = true;
        this.aiError = null;
        onStatus?.('AI 누끼 모델 준비 완료 (로컬 실행)');
        return true;
      } catch (err) {
        this.aiError = err?.message || 'AI 모델 로드 실패';
        this.aiReady = false;
        this.loadingPromise = null;
        onStatus?.('AI 모델 로드 실패 — 크로마키 모드를 사용할 수 있습니다');
        return false;
      }
    })();

    return this.loadingPromise;
  }

  /**
   * Processes sourceCanvas and draws matted result onto targetCtx.
   */
  processFrame(sourceCanvas, targetCtx, width, height, opts) {
    if (this.fgCanvas.width !== width || this.fgCanvas.height !== height) {
      this.fgCanvas.width = width;
      this.fgCanvas.height = height;
      this.bgCanvas.width = width;
      this.bgCanvas.height = height;
    }

    // 1. Extract foreground with alpha onto fgCanvas
    if (opts.engine === 'ai' && this.aiReady && this.segmenter) {
      this._extractAIMask(sourceCanvas, width, height, opts);
    } else {
      this._extractChromaMask(sourceCanvas, width, height, opts);
    }

    // 2. Render chosen background onto targetCtx
    targetCtx.clearRect(0, 0, width, height);
    const bgMode = opts.bgMode || 'transparent';

    if (bgMode === 'green') {
      targetCtx.fillStyle = '#00ff00';
      targetCtx.fillRect(0, 0, width, height);
    } else if (bgMode === 'color') {
      targetCtx.fillStyle = opts.bgColor || '#1e293b';
      targetCtx.fillRect(0, 0, width, height);
    } else if (bgMode === 'blur') {
      targetCtx.save();
      targetCtx.filter = `blur(${opts.bgBlur ?? 14}px)`;
      targetCtx.drawImage(sourceCanvas, -16, -16, width + 32, height + 32);
      targetCtx.restore();
    } else if (bgMode === 'image' && opts.bgImage) {
      this._drawCoverImage(targetCtx, opts.bgImage, width, height);
    }
    // bgMode === 'transparent': leave cleared with alpha=0

    // 3. Composite foreground on top
    targetCtx.drawImage(this.fgCanvas, 0, 0, width, height);
  }

  _extractAIMask(sourceCanvas, width, height, opts) {
    const threshold = opts.threshold ?? 0.5;
    const feather = opts.feather ?? 2;
    const invert = Boolean(opts.invert);

    const result = this.segmenter.segment(sourceCanvas);
    const confMask = result.confidenceMasks?.[0];
    if (!confMask) {
      this.fgCtx.clearRect(0, 0, width, height);
      this.fgCtx.drawImage(sourceCanvas, 0, 0, width, height);
      result.close?.();
      return;
    }

    const mw = confMask.width;
    const mh = confMask.height;
    const floats = confMask.getAsFloat32Array();

    if (this.maskCanvas.width !== mw || this.maskCanvas.height !== mh) {
      this.maskCanvas.width = mw;
      this.maskCanvas.height = mh;
    }

    const maskImg = this.maskCtx.createImageData(mw, mh);
    const mData = maskImg.data;
    const softness = Math.max(0.05, feather * 0.05);
    const low = Math.max(0, threshold - softness);
    const high = Math.min(1, threshold + softness);
    const span = Math.max(0.01, high - low);

    for (let i = 0; i < floats.length; i++) {
      let score = floats[i];
      if (invert) score = 1 - score;
      let a = (score - low) / span;
      if (a < 0) a = 0;
      else if (a > 1) a = 1;
      const p = i * 4;
      mData[p] = 255;
      mData[p + 1] = 255;
      mData[p + 2] = 255;
      mData[p + 3] = Math.round(a * 255);
    }

    this.maskCtx.putImageData(maskImg, 0, 0);
    result.close?.();

    // Draw original frame then mask with destination-in
    this.fgCtx.globalCompositeOperation = 'source-over';
    this.fgCtx.clearRect(0, 0, width, height);
    this.fgCtx.drawImage(sourceCanvas, 0, 0, width, height);

    this.fgCtx.save();
    this.fgCtx.globalCompositeOperation = 'destination-in';
    if (feather > 0) {
      this.fgCtx.filter = `blur(${feather}px)`;
    }
    this.fgCtx.drawImage(this.maskCanvas, 0, 0, width, height);
    this.fgCtx.restore();
  }

  _extractChromaMask(sourceCanvas, width, height, opts) {
    const keyHex = opts.chromaColor || '#00ff00';
    const [kr, kg, kb] = hexToRgb(keyHex);
    const tolerance = opts.chromaTolerance ?? 55;
    const softness = Math.max(4, (opts.feather ?? 2) * 8);
    const invert = Boolean(opts.invert);

    this.fgCtx.globalCompositeOperation = 'source-over';
    this.fgCtx.clearRect(0, 0, width, height);
    this.fgCtx.drawImage(sourceCanvas, 0, 0, width, height);

    const img = this.fgCtx.getImageData(0, 0, width, height);
    const d = img.data;

    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];

      // Weighted perceptual Euclidean distance
      const dr = r - kr;
      const dg = g - kg;
      const db = b - kb;
      const dist = Math.sqrt(dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11);

      let alpha = 1;
      if (dist < tolerance) {
        alpha = 0;
      } else if (dist < tolerance + softness) {
        alpha = (dist - tolerance) / softness;
      }

      if (invert) alpha = 1 - alpha;
      d[i + 3] = Math.round(d[i + 3] * alpha);
    }

    this.fgCtx.putImageData(img, 0, 0);
  }

  _drawCoverImage(ctx, img, w, h) {
    const ir = img.width / img.height;
    const cr = w / h;
    let dw = w, dh = h, dx = 0, dy = 0;
    if (ir > cr) {
      dh = h;
      dw = h * ir;
      dx = (w - dw) / 2;
    } else {
      dw = w;
      dh = w / ir;
      dy = (h - dh) / 2;
    }
    ctx.drawImage(img, dx, dy, dw, dh);
  }
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
