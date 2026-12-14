/**
 * ClipCut Studio v1.1 - Advanced Video & GIF Matting Engine
 * Supports 4 precise targeting engines + Keep/Target ROI protection:
 * 1. AI 인물 누끼 (MediaPipe Selfie Segmenter - WASM/WebGL)
 * 2. AI 객체 클릭 (MediaPipe Interactive Segmenter - Magic Touch)
 * 3. 마법봉 연결 영역 (Contiguous Flood-Fill from clicked seed points)
 * 4. 크로마키 색상 (Perceptual RGB distance)
 * + Keep Boxes (절대 지우지 않을 보호 영역) & Target Boxes (이 영역 안만 추출)
 */

const MEDIAPIPE_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const SELFIE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
const MAGIC_TOUCH_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite';

export class MattingEngine {
  constructor() {
    this.visionModule = null;
    this.fileset = null;

    this.segmenter = null;
    this.aiLoadingPromise = null;
    this.aiReady = false;

    this.interactiveSegmenter = null;
    this.interactiveLoadingPromise = null;
    this.interactiveReady = false;

    // Reusable offscreen canvases
    this.maskCanvas = document.createElement('canvas');
    this.maskCtx = this.maskCanvas.getContext('2d', { willReadFrequently: true });
    this.fgCanvas = document.createElement('canvas');
    this.fgCtx = this.fgCanvas.getContext('2d', { willReadFrequently: true });
    this.workCanvas = document.createElement('canvas');
    this.workCtx = this.workCanvas.getContext('2d', { willReadFrequently: true });
  }

  async _ensureFileset(onStatus) {
    if (this.visionModule && this.fileset) return true;
    onStatus?.('MediaPipe 비전 엔진 불러오는 중...');
    this.visionModule = await import(`${MEDIAPIPE_CDN}/vision_bundle.mjs`);
    this.fileset = await this.visionModule.FilesetResolver.forVisionTasks(`${MEDIAPIPE_CDN}/wasm`);
    return true;
  }

  async ensureAI(onStatus) {
    if (this.aiReady && this.segmenter) return true;
    if (this.aiLoadingPromise) return this.aiLoadingPromise;

    this.aiLoadingPromise = (async () => {
      try {
        await this._ensureFileset(onStatus);
        onStatus?.('AI 인물 누끼 모델 로딩 중...');
        const { ImageSegmenter } = this.visionModule;
        try {
          this.segmenter = await ImageSegmenter.createFromOptions(this.fileset, {
            baseOptions: { modelAssetPath: SELFIE_MODEL_URL, delegate: 'GPU' },
            runningMode: 'IMAGE',
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          });
        } catch {
          this.segmenter = await ImageSegmenter.createFromOptions(this.fileset, {
            baseOptions: { modelAssetPath: SELFIE_MODEL_URL, delegate: 'CPU' },
            runningMode: 'IMAGE',
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          });
        }
        this.aiReady = true;
        onStatus?.('AI 인물 누끼 준비 완료 (로컬 실행)');
        return true;
      } catch (err) {
        this.aiReady = false;
        this.aiLoadingPromise = null;
        onStatus?.('AI 모델 로드 실패 — 마법봉 또는 크로마키를 사용해 보세요');
        return false;
      }
    })();

    return this.aiLoadingPromise;
  }

  async ensureInteractiveAI(onStatus) {
    if (this.interactiveReady && this.interactiveSegmenter) return true;
    if (this.interactiveLoadingPromise) return this.interactiveLoadingPromise;

    this.interactiveLoadingPromise = (async () => {
      try {
        await this._ensureFileset(onStatus);
        onStatus?.('AI 객체 클릭(Magic Touch) 모델 로딩 중...');
        const { InteractiveSegmenter } = this.visionModule;
        try {
          this.interactiveSegmenter = await InteractiveSegmenter.createFromOptions(this.fileset, {
            baseOptions: { modelAssetPath: MAGIC_TOUCH_MODEL_URL, delegate: 'GPU' },
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          });
        } catch {
          this.interactiveSegmenter = await InteractiveSegmenter.createFromOptions(this.fileset, {
            baseOptions: { modelAssetPath: MAGIC_TOUCH_MODEL_URL, delegate: 'CPU' },
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          });
        }
        this.interactiveReady = true;
        onStatus?.('AI 객체 클릭 준비 완료! 화면에서 남길 대상을 클릭하세요.');
        return true;
      } catch (err) {
        this.interactiveReady = false;
        this.interactiveLoadingPromise = null;
        onStatus?.('AI 객체 모델 로드 실패 — 마법봉(연결 영역)을 사용해 보세요');
        return false;
      }
    })();

    return this.interactiveLoadingPromise;
  }

  /**
   * Main frame matting entrypoint
   */
  processFrame(sourceCanvas, targetCtx, width, height, opts) {
    if (this.fgCanvas.width !== width || this.fgCanvas.height !== height) {
      this.fgCanvas.width = width;
      this.fgCanvas.height = height;
    }

    // 1. Extract foreground onto fgCanvas using selected engine
    if (opts.engine === 'ai' && this.aiReady && this.segmenter) {
      this._extractAIMask(sourceCanvas, width, height, opts);
    } else if (opts.engine === 'object' && this.interactiveReady && this.interactiveSegmenter && opts.objectPoint) {
      this._extractInteractiveObjectMask(sourceCanvas, width, height, opts);
    } else if (opts.engine === 'wand') {
      this._extractMagicWandMask(sourceCanvas, width, height, opts);
    } else if (opts.engine === 'roi') {
      this._extractRoiOnlyMask(sourceCanvas, width, height, opts);
    } else if (opts.engine === 'chroma') {
      this._extractChromaMask(sourceCanvas, width, height, opts);
    } else {
      // Fallback: show original until user picks a point/region
      this.fgCtx.globalCompositeOperation = 'source-over';
      this.fgCtx.clearRect(0, 0, width, height);
      this.fgCtx.drawImage(sourceCanvas, 0, 0, width, height);
    }

    // 2. Apply Target-Box (only keep inside target box) & Keep-Box (protect subject from deletion!)
    this._applyRoiProtection(sourceCanvas, width, height, opts);

    // 3. Render chosen background onto targetCtx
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

    // 4. Composite foreground on top
    targetCtx.drawImage(this.fgCanvas, 0, 0, width, height);
  }

  _extractAIMask(sourceCanvas, width, height, opts) {
    const result = this.segmenter.segment(sourceCanvas);
    const confMask = result.confidenceMasks?.[0];
    this._applyConfidenceMask(sourceCanvas, width, height, confMask, opts);
    result.close?.();
  }

  _extractInteractiveObjectMask(sourceCanvas, width, height, opts) {
    const pt = opts.objectPoint;
    if (!pt) {
      this.fgCtx.clearRect(0, 0, width, height);
      this.fgCtx.drawImage(sourceCanvas, 0, 0, width, height);
      return;
    }

    let confMask = null;
    this.interactiveSegmenter.segment(
      sourceCanvas,
      { keypoint: { x: pt.x, y: pt.y } },
      (result) => {
        confMask = result.confidenceMasks?.[0] || null;
        this._applyConfidenceMask(sourceCanvas, width, height, confMask, opts);
        result.close?.();
      }
    );
  }

  _applyConfidenceMask(sourceCanvas, width, height, confMask, opts) {
    if (!confMask) {
      this.fgCtx.globalCompositeOperation = 'source-over';
      this.fgCtx.clearRect(0, 0, width, height);
      this.fgCtx.drawImage(sourceCanvas, 0, 0, width, height);
      return;
    }

    const threshold = opts.threshold ?? 0.5;
    const feather = opts.feather ?? 2;
    const invert = Boolean(opts.invert);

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

    this.fgCtx.globalCompositeOperation = 'source-over';
    this.fgCtx.clearRect(0, 0, width, height);
    this.fgCtx.drawImage(sourceCanvas, 0, 0, width, height);

    this.fgCtx.save();
    this.fgCtx.globalCompositeOperation = 'destination-in';
    if (feather > 0) this.fgCtx.filter = `blur(${feather}px)`;
    this.fgCtx.drawImage(this.maskCanvas, 0, 0, width, height);
    this.fgCtx.restore();
  }

  /**
   * Contiguous Magic Wand (BFS Flood-Fill) from user-clicked seed points.
   * Only removes pixels CONNECTED to the clicked background points — never eats into
   * isolated faces, clothes, or cards even if they share the exact same color!
   */
  _extractMagicWandMask(sourceCanvas, width, height, opts) {
    const seeds = opts.wandPoints || [];
    if (seeds.length === 0) {
      this.fgCtx.globalCompositeOperation = 'source-over';
      this.fgCtx.clearRect(0, 0, width, height);
      this.fgCtx.drawImage(sourceCanvas, 0, 0, width, height);
      return;
    }

    // Downscale flood-fill working grid to max 480px for 60fps real-time playback on 1080p+ videos
    const maxDim = 480;
    const scale = Math.min(1, maxDim / Math.max(width, height));
    const mw = Math.max(16, Math.round(width * scale));
    const mh = Math.max(16, Math.round(height * scale));

    if (this.workCanvas.width !== mw || this.workCanvas.height !== mh) {
      this.workCanvas.width = mw;
      this.workCanvas.height = mh;
    }
    this.workCtx.drawImage(sourceCanvas, 0, 0, mw, mh);
    const srcData = this.workCtx.getImageData(0, 0, mw, mh).data;

    const tol = opts.wandTolerance ?? 36;
    const tolSq = tol * tol;
    const visited = new Uint8Array(mw * mh); // 1 = matched contiguous region
    const queue = new Int32Array(mw * mh);

    for (const pt of seeds) {
      const sx = Math.min(mw - 1, Math.max(0, Math.floor(pt.x * mw)));
      const sy = Math.min(mh - 1, Math.max(0, Math.floor(pt.y * mh)));
      const startIdx = sy * mw + sx;
      if (visited[startIdx]) continue;

      const sp = startIdx * 4;
      const sr = srcData[sp];
      const sg = srcData[sp + 1];
      const sb = srcData[sp + 2];

      let head = 0;
      let tail = 0;
      visited[startIdx] = 1;
      queue[tail++] = startIdx;

      while (head < tail) {
        const idx = queue[head++];
        const cx = idx % mw;
        const cy = (idx - cx) / mw;

        // 4-neighbor expansion
        if (cx > 0) tryPush(idx - 1);
        if (cx < mw - 1) tryPush(idx + 1);
        if (cy > 0) tryPush(idx - mw);
        if (cy < mh - 1) tryPush(idx + mw);
      }

      function tryPush(nIdx) {
        if (visited[nIdx]) return;
        const p = nIdx * 4;
        const dr = srcData[p] - sr;
        const dg = srcData[p + 1] - sg;
        const db = srcData[p + 2] - sb;
        // Perceptual RGB distance squared
        const distSq = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
        if (distSq <= tolSq) {
          visited[nIdx] = 1;
          queue[tail++] = nIdx;
        }
      }
    }

    // Build alpha mask: by default wandMode='remove' removes clicked background,
    // wandMode='keep' keeps ONLY the clicked contiguous object!
    const keepClicked = opts.wandMode === 'keep';
    const invert = Boolean(opts.invert);

    if (this.maskCanvas.width !== mw || this.maskCanvas.height !== mh) {
      this.maskCanvas.width = mw;
      this.maskCanvas.height = mh;
    }
    const maskImg = this.maskCtx.createImageData(mw, mh);
    const mData = maskImg.data;

    for (let i = 0; i < visited.length; i++) {
      let keep = keepClicked ? visited[i] === 1 : visited[i] === 0;
      if (invert) keep = !keep;
      const p = i * 4;
      mData[p] = 255;
      mData[p + 1] = 255;
      mData[p + 2] = 255;
      mData[p + 3] = keep ? 255 : 0;
    }
    this.maskCtx.putImageData(maskImg, 0, 0);

    // Composite onto fgCanvas with optional edge feathering
    const feather = opts.feather ?? 1.5;
    this.fgCtx.globalCompositeOperation = 'source-over';
    this.fgCtx.clearRect(0, 0, width, height);
    this.fgCtx.drawImage(sourceCanvas, 0, 0, width, height);

    this.fgCtx.save();
    this.fgCtx.globalCompositeOperation = 'destination-in';
    if (feather > 0) this.fgCtx.filter = `blur(${feather}px)`;
    this.fgCtx.drawImage(this.maskCanvas, 0, 0, width, height);
    this.fgCtx.restore();
  }

  /**
   * ROI-only crop/cutout mode (extracts only user-drawn keep/target regions)
   */
  _extractRoiOnlyMask(sourceCanvas, width, height, opts) {
    const keepBoxes = opts.keepBoxes || [];
    this.fgCtx.globalCompositeOperation = 'source-over';
    this.fgCtx.clearRect(0, 0, width, height);

    if (keepBoxes.length === 0) {
      this.fgCtx.drawImage(sourceCanvas, 0, 0, width, height);
      return;
    }

    const feather = opts.feather ?? 1;
    if (this.maskCanvas.width !== width || this.maskCanvas.height !== height) {
      this.maskCanvas.width = width;
      this.maskCanvas.height = height;
    }
    this.maskCtx.clearRect(0, 0, width, height);
    this.maskCtx.fillStyle = '#ffffff';
    for (const b of keepBoxes) {
      this.maskCtx.fillRect(
        Math.floor(b.x * width),
        Math.floor(b.y * height),
        Math.ceil(b.w * width),
        Math.ceil(b.h * height)
      );
    }

    this.fgCtx.drawImage(sourceCanvas, 0, 0, width, height);
    this.fgCtx.save();
    this.fgCtx.globalCompositeOperation = 'destination-in';
    if (feather > 0) this.fgCtx.filter = `blur(${feather}px)`;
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
      const dr = d[i] - kr;
      const dg = d[i + 1] - kg;
      const db = d[i + 2] - kb;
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

  /**
   * Restores pixels inside user-drawn Keep (보호) boxes so faces/avatars/logos
   * are NEVER accidentally erased by Chroma-Key, Magic Wand, or AI!
   */
  _applyRoiProtection(sourceCanvas, width, height, opts) {
    const keepBoxes = opts.keepBoxes || [];
    if (keepBoxes.length === 0 || opts.engine === 'roi') return;

    this.fgCtx.save();
    this.fgCtx.globalCompositeOperation = 'source-over';
    for (const b of keepBoxes) {
      const rx = Math.max(0, Math.floor(b.x * width));
      const ry = Math.max(0, Math.floor(b.y * height));
      const rw = Math.min(width - rx, Math.ceil(b.w * width));
      const rh = Math.min(height - ry, Math.ceil(b.h * height));
      if (rw < 2 || rh < 2) continue;
      this.fgCtx.drawImage(sourceCanvas, rx, ry, rw, rh, rx, ry, rw, rh);
    }
    this.fgCtx.restore();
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
