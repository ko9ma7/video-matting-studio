/**
 * ClipCut Studio - Watermark Removal (Multi-ROI Inpainting) Engine
 * Supports:
 * 1. Directional Boundary Inpainting (gradient-preserving smooth fill)
 * 2. Soft Patch Blur (feathered surrounding blend)
 * 3. Pixel Mosaic (crisp block pixelation)
 */

export function applyWatermarkRemoval(ctx, width, height, boxes, options = {}) {
  if (!boxes || boxes.length === 0) return;

  const mode = options.mode || 'inpaint';
  const strength = Math.max(1, Math.min(10, Number(options.strength ?? 6)));

  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  for (const box of boxes) {
    if (box.enabled === false) continue;

    // Normalized (0..1) box coordinates -> pixel coordinates
    const x0 = Math.max(0, Math.floor(box.x * width));
    const y0 = Math.max(0, Math.floor(box.y * height));
    const x1 = Math.min(width - 1, Math.ceil((box.x + box.w) * width));
    const y1 = Math.min(height - 1, Math.ceil((box.y + box.h) * height));
    const bw = x1 - x0;
    const bh = y1 - y0;
    if (bw < 2 || bh < 2) continue;

    if (mode === 'inpaint') {
      inpaintRegion(data, width, height, x0, y0, x1, y1, strength);
    } else if (mode === 'blur') {
      blurRegion(data, width, height, x0, y0, x1, y1, strength);
    } else if (mode === 'mosaic') {
      mosaicRegion(data, width, height, x0, y0, x1, y1, strength);
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * Multi-directional inverse-distance boundary interpolation + smoothing pass.
 * Preserves linear gradients & background textures cleanly without harsh edges.
 */
function inpaintRegion(data, width, height, x0, y0, x1, y1, strength) {
  const bw = x1 - x0;
  const bh = y1 - y0;
  const pad = Math.min(6, Math.max(2, Math.round(strength * 0.6)));

  // Sample border strips (averaged over `pad` pixels outside each edge)
  const topStrip = new Float32Array(bw * 3);
  const botStrip = new Float32Array(bw * 3);
  const leftStrip = new Float32Array(bh * 3);
  const rightStrip = new Float32Array(bh * 3);

  const hasTop = y0 > 0;
  const hasBot = y1 < height - 1;
  const hasLeft = x0 > 0;
  const hasRight = x1 < width - 1;

  for (let i = 0; i < bw; i++) {
    const px = x0 + i;
    if (hasTop) {
      let r = 0, g = 0, b = 0, c = 0;
      for (let d = 1; d <= pad; d++) {
        const py = Math.max(0, y0 - d);
        const idx = (py * width + px) * 4;
        r += data[idx]; g += data[idx + 1]; b += data[idx + 2]; c++;
      }
      topStrip[i * 3] = r / c; topStrip[i * 3 + 1] = g / c; topStrip[i * 3 + 2] = b / c;
    }
    if (hasBot) {
      let r = 0, g = 0, b = 0, c = 0;
      for (let d = 1; d <= pad; d++) {
        const py = Math.min(height - 1, y1 + d);
        const idx = (py * width + px) * 4;
        r += data[idx]; g += data[idx + 1]; b += data[idx + 2]; c++;
      }
      botStrip[i * 3] = r / c; botStrip[i * 3 + 1] = g / c; botStrip[i * 3 + 2] = b / c;
    }
  }

  for (let j = 0; j < bh; j++) {
    const py = y0 + j;
    if (hasLeft) {
      let r = 0, g = 0, b = 0, c = 0;
      for (let d = 1; d <= pad; d++) {
        const px = Math.max(0, x0 - d);
        const idx = (py * width + px) * 4;
        r += data[idx]; g += data[idx + 1]; b += data[idx + 2]; c++;
      }
      leftStrip[j * 3] = r / c; leftStrip[j * 3 + 1] = g / c; leftStrip[j * 3 + 2] = b / c;
    }
    if (hasRight) {
      let r = 0, g = 0, b = 0, c = 0;
      for (let d = 1; d <= pad; d++) {
        const px = Math.min(width - 1, x1 + d);
        const idx = (py * width + px) * 4;
        r += data[idx]; g += data[idx + 1]; b += data[idx + 2]; c++;
      }
      rightStrip[j * 3] = r / c; rightStrip[j * 3 + 1] = g / c; rightStrip[j * 3 + 2] = b / c;
    }
  }

  // Fill interior using inverse-distance weighting from all available 4 borders
  const buf = new Float32Array(bw * bh * 3);
  for (let j = 0; j < bh; j++) {
    const dTop = j + 1;
    const dBot = bh - j;
    for (let i = 0; i < bw; i++) {
      const dLeft = i + 1;
      const dRight = bw - i;

      let wr = 0, wg = 0, wb = 0, wSum = 0;

      if (hasTop) {
        const w = 1 / (dTop * dTop);
        wr += topStrip[i * 3] * w; wg += topStrip[i * 3 + 1] * w; wb += topStrip[i * 3 + 2] * w;
        wSum += w;
      }
      if (hasBot) {
        const w = 1 / (dBot * dBot);
        wr += botStrip[i * 3] * w; wg += botStrip[i * 3 + 1] * w; wb += botStrip[i * 3 + 2] * w;
        wSum += w;
      }
      if (hasLeft) {
        const w = 1 / (dLeft * dLeft);
        wr += leftStrip[j * 3] * w; wg += leftStrip[j * 3 + 1] * w; wb += leftStrip[j * 3 + 2] * w;
        wSum += w;
      }
      if (hasRight) {
        const w = 1 / (dRight * dRight);
        wr += rightStrip[j * 3] * w; wg += rightStrip[j * 3 + 1] * w; wb += rightStrip[j * 3 + 2] * w;
        wSum += w;
      }

      const bIdx = (j * bw + i) * 3;
      if (wSum > 0) {
        buf[bIdx] = wr / wSum;
        buf[bIdx + 1] = wg / wSum;
        buf[bIdx + 2] = wb / wSum;
      } else {
        const pIdx = ((y0 + j) * width + (x0 + i)) * 4;
        buf[bIdx] = data[pIdx];
        buf[bIdx + 1] = data[pIdx + 1];
        buf[bIdx + 2] = data[pIdx + 2];
      }
    }
  }

  // Iterative diffusion smoothing inside the patch for natural seamless transition
  const passes = Math.min(8, Math.max(2, Math.round(strength * 0.8)));
  const tmp = new Float32Array(buf.length);
  for (let pass = 0; pass < passes; pass++) {
    for (let j = 0; j < bh; j++) {
      for (let i = 0; i < bw; i++) {
        let r = 0, g = 0, b = 0, c = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const nj = j + dy;
          if (nj < 0 || nj >= bh) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const ni = i + dx;
            if (ni < 0 || ni >= bw) continue;
            const k = (nj * bw + ni) * 3;
            r += buf[k]; g += buf[k + 1]; b += buf[k + 2]; c++;
          }
        }
        const dst = (j * bw + i) * 3;
        tmp[dst] = r / c; tmp[dst + 1] = g / c; tmp[dst + 2] = b / c;
      }
    }
    buf.set(tmp);
  }

  // Write back with 2px feathered edge blend
  const feather = Math.min(3, Math.floor(Math.min(bw, bh) / 4));
  for (let j = 0; j < bh; j++) {
    for (let i = 0; i < bw; i++) {
      const distEdge = Math.min(i, j, bw - 1 - i, bh - 1 - j);
      const alpha = feather > 0 ? Math.min(1, (distEdge + 1) / (feather + 1)) : 1;
      const pIdx = ((y0 + j) * width + (x0 + i)) * 4;
      const bIdx = (j * bw + i) * 3;

      data[pIdx] = Math.round(data[pIdx] * (1 - alpha) + buf[bIdx] * alpha);
      data[pIdx + 1] = Math.round(data[pIdx + 1] * (1 - alpha) + buf[bIdx + 1] * alpha);
      data[pIdx + 2] = Math.round(data[pIdx + 2] * (1 - alpha) + buf[bIdx + 2] * alpha);
    }
  }
}

function blurRegion(data, width, height, x0, y0, x1, y1, strength) {
  const bw = x1 - x0;
  const bh = y1 - y0;
  const radius = Math.max(2, Math.round(strength * 1.4));
  const copy = new Uint8ClampedArray(bw * bh * 4);

  for (let j = 0; j < bh; j++) {
    for (let i = 0; i < bw; i++) {
      let r = 0, g = 0, b = 0, c = 0;
      const py = y0 + j;
      const px = x0 + i;
      for (let dy = -radius; dy <= radius; dy += 2) {
        const ny = Math.min(height - 1, Math.max(0, py + dy));
        for (let dx = -radius; dx <= radius; dx += 2) {
          const nx = Math.min(width - 1, Math.max(0, px + dx));
          const idx = (ny * width + nx) * 4;
          r += data[idx]; g += data[idx + 1]; b += data[idx + 2]; c++;
        }
      }
      const dst = (j * bw + i) * 4;
      copy[dst] = r / c; copy[dst + 1] = g / c; copy[dst + 2] = b / c; copy[dst + 3] = 255;
    }
  }

  for (let j = 0; j < bh; j++) {
    for (let i = 0; i < bw; i++) {
      const pIdx = ((y0 + j) * width + (x0 + i)) * 4;
      const dst = (j * bw + i) * 4;
      data[pIdx] = copy[dst];
      data[pIdx + 1] = copy[dst + 1];
      data[pIdx + 2] = copy[dst + 2];
    }
  }
}

function mosaicRegion(data, width, height, x0, y0, x1, y1, strength) {
  const block = Math.max(4, Math.round(strength * 2.2));
  for (let y = y0; y < y1; y += block) {
    for (let x = x0; x < x1; x += block) {
      let r = 0, g = 0, b = 0, c = 0;
      const ye = Math.min(y1, y + block);
      const xe = Math.min(x1, x + block);
      for (let py = y; py < ye; py++) {
        for (let px = x; px < xe; px++) {
          const idx = (py * width + px) * 4;
          r += data[idx]; g += data[idx + 1]; b += data[idx + 2]; c++;
        }
      }
      const ar = Math.round(r / c), ag = Math.round(g / c), ab = Math.round(b / c);
      for (let py = y; py < ye; py++) {
        for (let px = x; px < xe; px++) {
          const idx = (py * width + px) * 4;
          data[idx] = ar; data[idx + 1] = ag; data[idx + 2] = ab;
        }
      }
    }
  }
}
