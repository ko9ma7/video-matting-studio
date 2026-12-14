/**
 * ClipCut Studio - Pure JS GIF89a Decoder & Encoder (with Transparency support)
 * Zero external dependencies, works 100% locally on GitHub Pages.
 */

export async function decodeGifFile(fileOrBuffer) {
  const buffer = fileOrBuffer instanceof ArrayBuffer
    ? fileOrBuffer
    : await fileOrBuffer.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // 1. Prefer native WebCodecs ImageDecoder when available (Chrome/Edge)
  if (typeof window !== 'undefined' && 'ImageDecoder' in window) {
    try {
      const supported = await ImageDecoder.isTypeSupported('image/gif');
      if (supported) {
        return await decodeWithImageDecoder(bytes);
      }
    } catch (err) {
      console.warn('ImageDecoder GIF fallback triggered:', err);
    }
  }

  // 2. Pure-JS GIF89a fallback parser
  return decodeGifPureJS(bytes);
}

async function decodeWithImageDecoder(bytes) {
  const decoder = new ImageDecoder({ data: bytes, type: 'image/gif' });
  await decoder.tracks.ready;
  const track = decoder.tracks.selectedTrack;
  const frameCount = track.frameCount || 1;
  const frames = [];
  let totalDurationMs = 0;
  let width = 0;
  let height = 0;

  for (let i = 0; i < frameCount; i++) {
    const result = await decoder.decode({ frameIndex: i });
    const vf = result.image;
    width = vf.displayWidth || vf.codedWidth;
    height = vf.displayHeight || vf.codedHeight;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(vf, 0, 0);

    const delayMs = Math.max(20, Math.round((vf.duration || 100000) / 1000));
    vf.close();

    frames.push({
      canvas,
      delayMs,
      startMs: totalDurationMs,
      endMs: totalDurationMs + delayMs,
    });
    totalDurationMs += delayMs;
  }

  decoder.close();
  return { width, height, frames, durationMs: totalDurationMs };
}

function decodeGifPureJS(bytes) {
  let pos = 0;
  const readByte = () => bytes[pos++];
  const readUint16 = () => {
    const v = bytes[pos] | (bytes[pos + 1] << 8);
    pos += 2;
    return v;
  };
  const readSubBlocks = () => {
    const chunks = [];
    let total = 0;
    while (pos < bytes.length) {
      const size = readByte();
      if (size === 0) break;
      chunks.push(bytes.subarray(pos, pos + size));
      pos += size;
      total += size;
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    return out;
  };

  // Header (6 bytes: GIF87a or GIF89a)
  pos = 6;
  const width = readUint16();
  const height = readUint16();
  const packed = readByte();
  const gctFlag = (packed & 0x80) !== 0;
  const gctSize = 1 << ((packed & 0x07) + 1);
  readByte(); // bgColorIndex
  readByte(); // pixelAspectRatio

  let gct = null;
  if (gctFlag) {
    gct = bytes.subarray(pos, pos + gctSize * 3);
    pos += gctSize * 3;
  }

  const compCanvas = document.createElement('canvas');
  compCanvas.width = width;
  compCanvas.height = height;
  const compCtx = compCanvas.getContext('2d', { willReadFrequently: true });

  const frames = [];
  let totalDurationMs = 0;
  let gce = { delayMs: 100, disposal: 0, transparentIndex: -1 };
  let previousImageData = null;

  while (pos < bytes.length) {
    const blockId = readByte();
    if (blockId === 0x3b) break; // Trailer

    if (blockId === 0x21) {
      const label = readByte();
      if (label === 0xf9) {
        readByte(); // block size (4)
        const gcePacked = readByte();
        const disposal = (gcePacked >> 2) & 0x07;
        const hasTrans = (gcePacked & 0x01) !== 0;
        const delayCs = readUint16();
        const transIdx = readByte();
        readByte(); // terminator
        gce = {
          delayMs: Math.max(20, (delayCs || 10) * 10),
          disposal,
          transparentIndex: hasTrans ? transIdx : -1,
        };
      } else {
        readSubBlocks();
      }
    } else if (blockId === 0x2c) {
      const left = readUint16();
      const top = readUint16();
      const fw = readUint16();
      const fh = readUint16();
      const imgPacked = readByte();
      const lctFlag = (imgPacked & 0x80) !== 0;
      const interlaced = (imgPacked & 0x40) !== 0;
      const lctSize = 1 << ((imgPacked & 0x07) + 1);

      let ct = gct;
      if (lctFlag) {
        ct = bytes.subarray(pos, pos + lctSize * 3);
        pos += lctSize * 3;
      }

      const minCodeSize = readByte();
      const lzwData = readSubBlocks();
      const indices = lzwDecode(minCodeSize, lzwData, fw * fh);

      if (gce.disposal === 3) {
        previousImageData = compCtx.getImageData(0, 0, width, height);
      }

      const frameImg = compCtx.getImageData(left, top, fw, fh);
      const data = frameImg.data;

      const writeRow = (srcRow, dstRow) => {
        for (let x = 0; x < fw; x++) {
          const idx = indices[srcRow * fw + x];
          if (idx === gce.transparentIndex || !ct) continue;
          const p = (dstRow * fw + x) * 4;
          data[p] = ct[idx * 3];
          data[p + 1] = ct[idx * 3 + 1];
          data[p + 2] = ct[idx * 3 + 2];
          data[p + 3] = 255;
        }
      };

      if (!interlaced) {
        for (let y = 0; y < fh; y++) writeRow(y, y);
      } else {
        const passes = [[0, 8], [4, 8], [2, 4], [1, 2]];
        let srcRow = 0;
        for (const [start, step] of passes) {
          for (let y = start; y < fh; y += step) {
            writeRow(srcRow++, y);
          }
        }
      }

      compCtx.putImageData(frameImg, left, top);

      const snapshot = document.createElement('canvas');
      snapshot.width = width;
      snapshot.height = height;
      snapshot.getContext('2d').drawImage(compCanvas, 0, 0);

      frames.push({
        canvas: snapshot,
        delayMs: gce.delayMs,
        startMs: totalDurationMs,
        endMs: totalDurationMs + gce.delayMs,
      });
      totalDurationMs += gce.delayMs;

      if (gce.disposal === 2) {
        compCtx.clearRect(left, top, fw, fh);
      } else if (gce.disposal === 3 && previousImageData) {
        compCtx.putImageData(previousImageData, 0, 0);
      }

      gce = { delayMs: 100, disposal: 0, transparentIndex: -1 };
    } else {
      break;
    }
  }

  return { width, height, frames, durationMs: totalDurationMs };
}

function lzwDecode(minCodeSize, data, pixelCount) {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  let codeMask = (1 << codeSize) - 1;

  const prefix = new Int32Array(4096);
  const suffix = new Uint8Array(4096);
  const stack = new Uint8Array(4096);
  const out = new Uint8Array(pixelCount);

  for (let i = 0; i < clearCode; i++) {
    suffix[i] = i;
  }

  let bitBuf = 0;
  let bitCount = 0;
  let bytePos = 0;
  let outPos = 0;
  let prevCode = -1;
  let firstChar = 0;

  while (outPos < pixelCount) {
    while (bitCount < codeSize && bytePos < data.length) {
      bitBuf |= data[bytePos++] << bitCount;
      bitCount += 8;
    }
    if (bitCount < codeSize) break;
    const code = bitBuf & codeMask;
    bitBuf >>= codeSize;
    bitCount -= codeSize;

    if (code === clearCode) {
      codeSize = minCodeSize + 1;
      nextCode = eoiCode + 1;
      codeMask = (1 << codeSize) - 1;
      prevCode = -1;
      continue;
    }
    if (code === eoiCode) break;

    let inCode = code;
    let sp = 0;
    if (code >= nextCode) {
      stack[sp++] = firstChar;
      inCode = prevCode;
    }
    while (inCode >= clearCode && sp < 4096) {
      stack[sp++] = suffix[inCode];
      inCode = prefix[inCode];
    }
    firstChar = suffix[inCode];
    stack[sp++] = firstChar;

    while (sp > 0 && outPos < pixelCount) {
      out[outPos++] = stack[--sp];
    }

    if (prevCode !== -1 && nextCode < 4096) {
      prefix[nextCode] = prevCode;
      suffix[nextCode] = firstChar;
      nextCode++;
      if (nextCode > codeMask && codeSize < 12) {
        codeSize++;
        codeMask = (1 << codeSize) - 1;
      }
    }
    prevCode = code;
  }
  return out;
}

/**
 * Pure JS GIF89a Encoder (256-color RGB 6-7-6 palette + index 255 transparency)
 * Supports transparent matting GIF export with zero external dependencies.
 */
export class SimpleGifEncoder {
  constructor(width, height, { transparent = false } = {}) {
    this.width = width;
    this.height = height;
    this.transparent = transparent;
    this.transparentIndex = 255;
    this.chunks = [];
    this.palette = this._buildPalette();
    this._writeHeader();
  }

  _buildPalette() {
    // 6 x 7 x 6 = 252 uniform RGB colors + 3 neutral grays + 1 transparent slot (255)
    const pal = new Uint8Array(256 * 3);
    let idx = 0;
    for (let r = 0; r < 6; r++) {
      for (let g = 0; g < 7; g++) {
        for (let b = 0; b < 6; b++) {
          pal[idx * 3] = Math.round((r * 255) / 5);
          pal[idx * 3 + 1] = Math.round((g * 255) / 6);
          pal[idx * 3 + 2] = Math.round((b * 255) / 5);
          idx++;
        }
      }
    }
    // Extra grays for smooth monochrome gradients
    const grays = [40, 128, 215];
    for (const g of grays) {
      pal[idx * 3] = g;
      pal[idx * 3 + 1] = g;
      pal[idx * 3 + 2] = g;
      idx++;
    }
    // Index 255: transparent key color
    pal[255 * 3] = 0;
    pal[255 * 3 + 1] = 255;
    pal[255 * 3 + 2] = 0;
    return pal;
  }

  _push(...vals) {
    this.chunks.push(new Uint8Array(vals));
  }

  _pushUint16(v) {
    this._push(v & 0xff, (v >> 8) & 0xff);
  }

  _writeHeader() {
    // GIF89a
    this._push(0x47, 0x49, 0x46, 0x38, 0x39, 0x61);
    this._pushUint16(this.width);
    this._pushUint16(this.height);
    // GCT flag=1, color res=7, sort=0, GCT size=7 (256 colors)
    this._push(0xf7, 0x00, 0x00);
    this.chunks.push(this.palette);

    // NETSCAPE2.0 infinite loop application extension
    this._push(
      0x21, 0xff, 0x0b,
      0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
      0x03, 0x01, 0x00, 0x00, 0x00
    );
  }

  addFrame(rgbaData, delayMs = 80) {
    const w = this.width;
    const h = this.height;
    const pixels = new Uint8Array(w * h);

    // Fast quantization to 6x7x6 palette with optional alpha cutoff
    for (let i = 0, p = 0; i < pixels.length; i++, p += 4) {
      const a = rgbaData[p + 3];
      if (this.transparent && a < 110) {
        pixels[i] = this.transparentIndex;
      } else {
        const r = Math.min(5, Math.round((rgbaData[p] * 5) / 255));
        const g = Math.min(6, Math.round((rgbaData[p + 1] * 6) / 255));
        const b = Math.min(5, Math.round((rgbaData[p + 2] * 5) / 255));
        pixels[i] = r * 42 + g * 6 + b;
      }
    }

    // Graphic Control Extension
    const delayCs = Math.max(2, Math.round(delayMs / 10));
    // Disposal=2 (restore to background) when transparent so previous frame doesn't bleed
    const packed = this.transparent ? 0x09 : 0x04;
    this._push(0x21, 0xf9, 0x04, packed);
    this._pushUint16(delayCs);
    this._push(this.transparent ? this.transparentIndex : 0x00, 0x00);

    // Image Descriptor
    this._push(0x2c);
    this._pushUint16(0);
    this._pushUint16(0);
    this._pushUint16(w);
    this._pushUint16(h);
    this._push(0x00); // no LCT, not interlaced

    // LZW Image Data (minCodeSize = 8)
    this._push(0x08);
    const lzwBytes = this._lzwEncode(pixels, 8);
    let offset = 0;
    while (offset < lzwBytes.length) {
      const len = Math.min(255, lzwBytes.length - offset);
      this._push(len);
      this.chunks.push(lzwBytes.subarray(offset, offset + len));
      offset += len;
    }
    this._push(0x00); // block terminator
  }

  _lzwEncode(pixels, minCodeSize) {
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    let codeSize = minCodeSize + 1;
    let nextCode = eoiCode + 1;
    let maxCode = (1 << codeSize) - 1;

    const out = [];
    let bitBuf = 0;
    let bitCount = 0;

    const emit = (code) => {
      bitBuf |= code << bitCount;
      bitCount += codeSize;
      while (bitCount >= 8) {
        out.push(bitBuf & 0xff);
        bitBuf >>= 8;
        bitCount -= 8;
      }
    };

    // Fast flat hash table for LZW dictionary (size 8192)
    const TABLE_SIZE = 8192;
    const keys = new Int32Array(TABLE_SIZE).fill(-1);
    const vals = new Int16Array(TABLE_SIZE);
    const resetTable = () => {
      keys.fill(-1);
      codeSize = minCodeSize + 1;
      nextCode = eoiCode + 1;
      maxCode = (1 << codeSize) - 1;
    };

    emit(clearCode);
    if (pixels.length === 0) {
      emit(eoiCode);
      if (bitCount > 0) out.push(bitBuf & 0xff);
      return new Uint8Array(out);
    }

    let prefix = pixels[0];
    for (let i = 1; i < pixels.length; i++) {
      const k = pixels[i];
      const key = (prefix << 8) | k;
      let hash = ((key * 2654435761) >>> 19) & (TABLE_SIZE - 1);
      let found = -1;

      while (keys[hash] !== -1) {
        if (keys[hash] === key) {
          found = vals[hash];
          break;
        }
        hash = (hash + 1) & (TABLE_SIZE - 1);
      }

      if (found !== -1) {
        prefix = found;
      } else {
        emit(prefix);
        if (nextCode < 4096) {
          keys[hash] = key;
          vals[hash] = nextCode++;
          if (nextCode - 1 > maxCode && codeSize < 12) {
            codeSize++;
            maxCode = (1 << codeSize) - 1;
          }
        } else {
          emit(clearCode);
          resetTable();
        }
        prefix = k;
      }
    }

    emit(prefix);
    emit(eoiCode);
    if (bitCount > 0) out.push(bitBuf & 0xff);
    return new Uint8Array(out);
  }

  finish() {
    this._push(0x3b); // GIF Trailer
    let total = 0;
    for (const c of this.chunks) total += c.length;
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const c of this.chunks) {
      merged.set(c, offset);
      offset += c.length;
    }
    return new Blob([merged], { type: 'image/gif' });
  }
}
