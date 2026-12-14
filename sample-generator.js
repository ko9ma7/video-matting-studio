/**
 * ClipCut Studio - Built-in Sample Media Generator
 * Generates realistic test GIFs right inside the browser so visitors can test
 * Video/GIF Matting & Watermark Removal with 1 click (no external assets needed).
 */

import { SimpleGifEncoder } from './gif-codec.js';

/**
 * Generates an animated sample GIF with:
 * - Solid studio green/teal backdrop (great for instant Chroma-Key or Matting demo)
 * - Moving stylized presenter character & floating cards
 * - Semi-transparent corner watermark ("SAMPLE LOGO") for watermark removal demo
 */
export function createSampleDemoGif({ width = 480, height = 270, frames = 36, bgType = 'studio' } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const encoder = new SimpleGifEncoder(width, height, { transparent: false });

  for (let f = 0; f < frames; f++) {
    const t = f / frames;
    const wave = Math.sin(t * Math.PI * 2);
    const wave2 = Math.cos(t * Math.PI * 2);

    // 1. Background
    if (bgType === 'chroma') {
      ctx.fillStyle = '#00d26a';
      ctx.fillRect(0, 0, width, height);
    } else {
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, '#1e293b');
      grad.addColorStop(1, '#0f172a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Subtle studio light circles
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.beginPath();
      ctx.arc(width * 0.25 + wave * 18, height * 0.35, 70, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(245, 158, 11, 0.12)';
      ctx.beginPath();
      ctx.arc(width * 0.78 - wave2 * 14, height * 0.62, 85, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Animated Subject (cute floating mascot / presenter)
    const cx = width * 0.5 + wave * 28;
    const cy = height * 0.56 + Math.abs(wave2) * -10;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(cx, height * 0.85, 48 - Math.abs(wave2) * 6, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // Body (warm coral hoodie)
    ctx.fillStyle = '#f97316';
    roundRect(ctx, cx - 44, cy - 6, 88, 66, 26);
    ctx.fill();

    // Hoodie pocket
    ctx.fillStyle = '#ea580c';
    roundRect(ctx, cx - 22, cy + 28, 44, 20, 8);
    ctx.fill();

    // Head
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(cx, cy - 36, 36, 0, Math.PI * 2);
    ctx.fill();

    // Hair / Cap
    ctx.fillStyle = '#1e1b4b';
    ctx.beginPath();
    ctx.arc(cx, cy - 42, 36, Math.PI * 1.02, Math.PI * 1.98);
    ctx.fill();
    ctx.fillRect(cx - 38, cy - 46, 84, 9);

    // Eyes
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(cx - 12, cy - 34, 4, 0, Math.PI * 2);
    ctx.arc(cx + 12, cy - 34, 4, 0, Math.PI * 2);
    ctx.fill();

    // Smile
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy - 26, 10, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    // Waving hand
    ctx.save();
    ctx.translate(cx + 46, cy + 8);
    ctx.rotate(-0.4 + wave * 0.45);
    ctx.fillStyle = '#fde68a';
    roundRect(ctx, -8, -28, 16, 30, 8);
    ctx.fill();
    ctx.restore();

    // Floating timeline pill
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    roundRect(ctx, 22, 22, 136, 30, 15);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 12px sans-serif';
    ctx.fillText(`CLIP FRAME ${String(f + 1).padStart(2, '0')}/${frames}`, 36, 41);

    // 3. Corner Watermark (for testing watermark removal!)
    const wmX = width - 154;
    const wmY = height - 42;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
    roundRect(ctx, wmX, wmY, 138, 28, 6);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.font = '700 13px sans-serif';
    ctx.fillText('✦ WATERMARK', wmX + 14, wmY + 19);

    const frameData = ctx.getImageData(0, 0, width, height).data;
    encoder.addFrame(frameData, 85);
  }

  return encoder.finish();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
