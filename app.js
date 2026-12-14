/**
 * ClipCut Studio — Main Application Controller
 * Unified Video (MP4/WebM/MOV) & GIF Player + Trim Range + AI/Chroma Matting + Watermark Removal + Export
 */

import { decodeGifFile, SimpleGifEncoder } from './gif-codec.js';
import { MattingEngine } from './matting-engine.js';
import { applyWatermarkRemoval } from './inpaint-engine.js';
import { createSampleDemoGif } from './sample-generator.js';

const mattingEngine = new MattingEngine();

// Application State
const state = {
  mediaType: null, // 'video' | 'gif'
  fileName: '',
  width: 0,
  height: 0,
  duration: 0, // seconds
  currentTime: 0, // seconds
  trimStart: 0,
  trimEnd: 0,
  playing: false,
  loopRange: true,
  muted: false,
  splitCompare: false,
  splitRatio: 0.5,

  // Sources
  videoEl: null,
  videoObjectUrl: null,
  gifFrames: [], // [{ canvas, delayMs, startMs, endMs }]

  // Matting Settings
  mattingEnabled: false,
  mattingEngine: 'wand', // 'wand' | 'object' | 'ai' | 'chroma'
  aiThreshold: 0.5,
  chromaColor: '#00d26a',
  chromaTolerance: 55,
  wandMode: 'remove', // 'remove' | 'keep'
  wandTolerance: 36,
  wandPoints: [], // [{ x, y }] normalized
  objectPoint: null, // { x, y } normalized
  keepBoxes: [], // [{ id, x, y, w, h }] normalized
  roiOnly: false,
  mattingFeather: 2,
  bgMode: 'transparent', // 'transparent' | 'green' | 'color' | 'blur' | 'image'
  bgColor: '#1e293b',
  bgBlur: 14,
  bgImage: null,
  invertMask: false,

  // Watermark Settings
  watermarkEnabled: true,
  wmMode: 'inpaint', // 'inpaint' | 'blur' | 'mosaic'
  wmStrength: 6,
  boxes: [], // [{ id, x, y, w, h, enabled }]
  nextBoxId: 1,

  // Interaction Modes
  drawBoxMode: false,
  drawKeepMode: false,
  wandPickMode: false,
  objectPickMode: false,
  eyedropperMode: false,
  isExporting: false,
  cancelExportRequested: false,
};

// Offscreen working canvases
const srcCanvas = document.createElement('canvas');
const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
const procCanvas = document.createElement('canvas');
const procCtx = procCanvas.getContext('2d', { willReadFrequently: true });

// DOM References
const $ = (id) => document.getElementById(id);
const els = {
  fileInput: $('fileInput'),
  bgImageInput: $('bgImageInput'),
  btnOpenFileTop: $('btnOpenFileTop'),
  btnDemoChromaTop: $('btnDemoChromaTop'),
  btnPickFile: $('btnPickFile'),
  btnSampleChroma: $('btnSampleChroma'),
  btnSampleStudio: $('btnSampleStudio'),
  viewport: $('viewport'),
  dropzone: $('dropzone'),
  canvasWrap: $('canvasWrap'),
  previewCanvas: $('previewCanvas'),
  overlayLayer: $('overlayLayer'),
  splitLine: $('splitLine'),
  interactionHint: $('interactionHint'),
  mediaBadge: $('mediaBadge'),
  mediaTitle: $('mediaTitle'),

  btnSplitCompare: $('btnSplitCompare'),
  btnDrawBoxQuick: $('btnDrawBoxQuick'),

  // Player
  btnPlayPause: $('btnPlayPause'),
  btnPrevFrame: $('btnPrevFrame'),
  btnNextFrame: $('btnNextFrame'),
  btnLoopRange: $('btnLoopRange'),
  btnMute: $('btnMute'),
  currentTimeText: $('currentTimeText'),
  totalTimeText: $('totalTimeText'),
  btnSetIn: $('btnSetIn'),
  btnSetOut: $('btnSetOut'),
  btnResetTrim: $('btnResetTrim'),
  timelineTrack: $('timelineTrack'),
  timelineRange: $('timelineRange'),
  timelinePlayhead: $('timelinePlayhead'),
  handleIn: $('handleIn'),
  handleOut: $('handleOut'),
  trimSummaryText: $('trimSummaryText'),

  // Matting tab
  toggleMatting: $('toggleMatting'),
  engineSelect: $('engineSelect'),
  aiStatusText: $('aiStatusText'),
  wandParams: $('wandParams'),
  btnWandPick: $('btnWandPick'),
  wandModeSelect: $('wandModeSelect'),
  wandTolerance: $('wandTolerance'),
  wandToleranceVal: $('wandToleranceVal'),
  wandCount: $('wandCount'),
  btnClearWand: $('btnClearWand'),
  objectParams: $('objectParams'),
  btnObjectPick: $('btnObjectPick'),
  objectPointLabel: $('objectPointLabel'),
  btnClearObject: $('btnClearObject'),
  aiParams: $('aiParams'),
  chromaParams: $('chromaParams'),
  aiThreshold: $('aiThreshold'),
  aiThresholdVal: $('aiThresholdVal'),
  chromaColor: $('chromaColor'),
  btnEyedropper: $('btnEyedropper'),
  chromaTolerance: $('chromaTolerance'),
  chromaToleranceVal: $('chromaToleranceVal'),
  keepCount: $('keepCount'),
  btnClearKeep: $('btnClearKeep'),
  btnDrawKeepBox: $('btnDrawKeepBox'),
  toggleRoiOnly: $('toggleRoiOnly'),
  mattingFeather: $('mattingFeather'),
  mattingFeatherVal: $('mattingFeatherVal'),
  bgModeGrid: $('bgModeGrid'),
  bgColorWrap: $('bgColorWrap'),
  bgColorPicker: $('bgColorPicker'),
  bgBlurWrap: $('bgBlurWrap'),
  bgBlurAmount: $('bgBlurAmount'),
  bgBlurVal: $('bgBlurVal'),
  bgImageWrap: $('bgImageWrap'),
  btnPickBgImage: $('btnPickBgImage'),
  bgImageName: $('bgImageName'),
  toggleInvertMask: $('toggleInvertMask'),

  // Watermark tab
  toggleWatermark: $('toggleWatermark'),
  btnToggleDrawMode: $('btnToggleDrawMode'),
  wmModeSelect: $('wmModeSelect'),
  wmStrength: $('wmStrength'),
  wmStrengthVal: $('wmStrengthVal'),
  wmCount: $('wmCount'),
  wmBoxList: $('wmBoxList'),
  btnClearBoxes: $('btnClearBoxes'),

  // Export tab
  expRangeVal: $('expRangeVal'),
  expEffectsVal: $('expEffectsVal'),
  exportFormatSelect: $('exportFormatSelect'),
  mp4SupportNote: $('mp4SupportNote'),
  exportScale: $('exportScale'),
  exportFps: $('exportFps'),
  btnExport: $('btnExport'),
  exportProgressWrap: $('exportProgressWrap'),
  exportProgressLabel: $('exportProgressLabel'),
  exportProgressPct: $('exportProgressPct'),
  exportProgressFill: $('exportProgressFill'),
  btnCancelExport: $('btnCancelExport'),
};

const previewCtx = els.previewCanvas.getContext('2d', { willReadFrequently: true });

// Playback loop tracking
let rafId = null;
let lastLoopTs = 0;

init();

function init() {
  bindTabs();
  bindFileEvents();
  bindPlayerEvents();
  bindMattingControls();
  bindWatermarkControls();
  bindCanvasInteractions();
  bindExportControls();
  checkMp4Support();
  updateExportSummary();
}

function checkMp4Support() {
  if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/mp4')) {
    els.mp4SupportNote.textContent = '이 브라우저는 MP4 직접 인코딩을 지원합니다';
  } else {
    els.mp4SupportNote.textContent = '미지원 브라우저는 WebM으로 자동 전환';
  }
}

/* ===================== TABS ===================== */
function bindTabs() {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
        b.setAttribute('aria-selected', b === btn ? 'true' : 'false');
      });
      document.querySelectorAll('.tab-panel').forEach((p) => {
        p.classList.toggle('active', p.id === `tab-${target}`);
      });
    });
  });
}

/* ===================== FILE LOADING & SAMPLES ===================== */
function bindFileEvents() {
  els.btnOpenFileTop.addEventListener('click', () => els.fileInput.click());
  els.btnPickFile.addEventListener('click', () => els.fileInput.click());

  els.fileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) loadMediaFile(file);
    els.fileInput.value = '';
  });

  // Drag & Drop onto viewport
  ['dragenter', 'dragover'].forEach((ev) => {
    els.viewport.addEventListener(ev, (e) => {
      e.preventDefault();
      els.viewport.classList.add('dragover');
    });
  });
  ['dragleave', 'drop'].forEach((ev) => {
    els.viewport.addEventListener(ev, (e) => {
      e.preventDefault();
      els.viewport.classList.remove('dragover');
    });
  });
  els.viewport.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) loadMediaFile(file);
  });

  // Sample Demos
  const loadChromaDemo = async () => {
    const blob = createSampleDemoGif({ bgType: 'chroma' });
    const file = new File([blob], 'sample-greenscreen-demo.gif', { type: 'image/gif' });
    await loadMediaFile(file);

    // Pre-configure Magic Wand + Watermark Box so visitors see precise contiguous matting immediately!
    state.mattingEnabled = true;
    els.toggleMatting.checked = true;
    setMattingEngine('wand');
    state.wandMode = 'remove';
    state.wandPoints = [{ x: 0.15, y: 0.55 }];
    state.wandTolerance = 45;
    els.wandTolerance.value = '45';
    els.wandToleranceVal.textContent = '45';
    els.wandCount.textContent = '1';

    state.watermarkEnabled = true;
    els.toggleWatermark.checked = true;
    state.boxes = [
      { id: state.nextBoxId++, x: 0.67, y: 0.83, w: 0.30, h: 0.13, enabled: true },
    ];
    renderBoxList();
    renderBoxOverlays();
    updateExportSummary();
    renderCurrentFrame();
    setPlaying(true);
    showHint('마법봉 누끼(연결 배경만 제거) + 우측 하단 워터마크 제거가 동시 적용되었습니다! "전/후 비교"를 눌러보세요.', 4500);
  };

  const loadStudioDemo = async () => {
    const blob = createSampleDemoGif({ bgType: 'studio' });
    const file = new File([blob], 'sample-watermark-demo.gif', { type: 'image/gif' });
    await loadMediaFile(file);

    state.mattingEnabled = false;
    els.toggleMatting.checked = false;
    state.watermarkEnabled = true;
    els.toggleWatermark.checked = true;
    state.boxes = [
      { id: state.nextBoxId++, x: 0.67, y: 0.83, w: 0.30, h: 0.13, enabled: true },
    ];
    // Switch to watermark tab
    document.querySelector('.tab-btn[data-tab="watermark"]').click();
    renderBoxList();
    renderBoxOverlays();
    updateExportSummary();
    renderCurrentFrame();
    setPlaying(true);
    showHint('우측 하단 워터마크가 스마트 보간으로 제거되었습니다. 전/후 비교로 확인해 보세요!', 4500);
  };

  els.btnSampleChroma.addEventListener('click', loadChromaDemo);
  els.btnDemoChromaTop.addEventListener('click', loadChromaDemo);
  els.btnSampleStudio.addEventListener('click', loadStudioDemo);
}

async function loadMediaFile(file) {
  stopPlayback();
  cleanupPreviousMedia();

  const isGif = file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif');
  state.fileName = file.name;

  try {
    if (isGif) {
      els.mediaBadge.textContent = 'GIF 로딩...';
      const decoded = await decodeGifFile(file);
      if (!decoded.frames || decoded.frames.length === 0) {
        throw new Error('GIF 프레임을 읽지 못했습니다.');
      }
      state.mediaType = 'gif';
      state.gifFrames = decoded.frames;
      state.width = decoded.width;
      state.height = decoded.height;
      state.duration = Math.max(0.1, decoded.durationMs / 1000);
      els.mediaBadge.textContent = `GIF · ${decoded.frames.length}프레임`;
    } else {
      els.mediaBadge.textContent = '영상 로딩...';
      const url = URL.createObjectURL(file);
      const video = document.createElement('video');
      video.src = url;
      video.crossOrigin = 'anonymous';
      video.playsInline = true;
      video.preload = 'auto';
      video.muted = state.muted;

      await new Promise((resolve, reject) => {
        video.onloadedmetadata = () => resolve();
        video.onerror = () => reject(new Error('브라우저가 지원하지 않는 영상 코덱입니다.'));
      });

      // Ensure first frame is decoded
      video.currentTime = 0.001;
      await new Promise((resolve) => {
        const done = () => {
          video.removeEventListener('seeked', done);
          resolve();
        };
        video.addEventListener('seeked', done, { once: true });
        setTimeout(done, 600);
      });

      state.mediaType = 'video';
      state.videoEl = video;
      state.videoObjectUrl = url;
      state.width = video.videoWidth || 640;
      state.height = video.videoHeight || 360;
      state.duration = Math.max(0.1, video.duration || 1);
      els.mediaBadge.textContent = `VIDEO · ${state.width}×${state.height}`;
    }

    // Prepare canvases
    srcCanvas.width = state.width;
    srcCanvas.height = state.height;
    procCanvas.width = state.width;
    procCanvas.height = state.height;
    els.previewCanvas.width = state.width;
    els.previewCanvas.height = state.height;

    state.currentTime = 0;
    state.trimStart = 0;
    state.trimEnd = state.duration;
    state.boxes = [];
    state.wandPoints = [];
    state.objectPoint = null;
    state.keepBoxes = [];
    els.wandCount.textContent = '0';
    els.keepCount.textContent = '0';
    els.objectPointLabel.textContent = '아직 대상을 클릭하지 않았습니다.';

    els.mediaTitle.textContent = `${state.fileName} (${state.width}×${state.height})`;
    els.dropzone.classList.add('hidden');
    els.canvasWrap.classList.remove('hidden');

    enableControls(true);
    renderBoxList();
    renderBoxOverlays();
    updateTimelineUI();
    updateExportSummary();
    renderCurrentFrame();
  } catch (err) {
    alert(`파일을 열 수 없습니다: ${err.message}`);
    els.mediaBadge.textContent = '오류';
  }
}

function cleanupPreviousMedia() {
  if (state.videoObjectUrl) {
    URL.revokeObjectURL(state.videoObjectUrl);
    state.videoObjectUrl = null;
  }
  if (state.videoEl) {
    state.videoEl.pause();
    state.videoEl.src = '';
    state.videoEl = null;
  }
  state.gifFrames = [];
}

function enableControls(enabled) {
  [
    els.btnPlayPause,
    els.btnPrevFrame,
    els.btnNextFrame,
    els.btnLoopRange,
    els.btnMute,
    els.btnSetIn,
    els.btnSetOut,
    els.btnResetTrim,
    els.btnSplitCompare,
    els.btnDrawBoxQuick,
    els.btnExport,
  ].forEach((b) => (b.disabled = !enabled));
}

/* ===================== PLAYER & TRIM TIMELINE ===================== */
function bindPlayerEvents() {
  els.btnPlayPause.addEventListener('click', () => setPlaying(!state.playing));

  els.btnPrevFrame.addEventListener('click', () => {
    setPlaying(false);
    seekTo(Math.max(0, state.currentTime - 1 / 24));
  });

  els.btnNextFrame.addEventListener('click', () => {
    setPlaying(false);
    seekTo(Math.min(state.duration, state.currentTime + 1 / 24));
  });

  els.btnLoopRange.addEventListener('click', () => {
    state.loopRange = !state.loopRange;
    els.btnLoopRange.classList.toggle('active', state.loopRange);
  });

  els.btnMute.addEventListener('click', () => {
    state.muted = !state.muted;
    if (state.videoEl) state.videoEl.muted = state.muted;
    els.btnMute.textContent = state.muted ? '🔇' : '🔊';
  });

  els.btnSetIn.addEventListener('click', () => {
    state.trimStart = Math.min(state.currentTime, Math.max(0, state.trimEnd - 0.1));
    updateTimelineUI();
    updateExportSummary();
  });

  els.btnSetOut.addEventListener('click', () => {
    state.trimEnd = Math.max(state.currentTime, Math.min(state.duration, state.trimStart + 0.1));
    updateTimelineUI();
    updateExportSummary();
  });

  els.btnResetTrim.addEventListener('click', () => {
    state.trimStart = 0;
    state.trimEnd = state.duration;
    updateTimelineUI();
    updateExportSummary();
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (!state.mediaType || state.isExporting) return;
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    if (e.code === 'Space') {
      e.preventDefault();
      setPlaying(!state.playing);
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      setPlaying(false);
      seekTo(Math.max(0, state.currentTime - 1 / 24));
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      setPlaying(false);
      seekTo(Math.min(state.duration, state.currentTime + 1 / 24));
    }
  });

  // Timeline drag (scrub, handleIn, handleOut)
  let dragTarget = null;
  const getRatio = (clientX) => {
    const rect = els.timelineTrack.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  els.handleIn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    dragTarget = 'in';
    window.addEventListener('pointermove', onTimelineMove);
    window.addEventListener('pointerup', onTimelineUp);
  });

  els.handleOut.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    dragTarget = 'out';
    window.addEventListener('pointermove', onTimelineMove);
    window.addEventListener('pointerup', onTimelineUp);
  });

  els.timelineTrack.addEventListener('pointerdown', (e) => {
    if (!state.mediaType) return;
    dragTarget = 'playhead';
    setPlaying(false);
    seekTo(getRatio(e.clientX) * state.duration);
    window.addEventListener('pointermove', onTimelineMove);
    window.addEventListener('pointerup', onTimelineUp);
  });

  function onTimelineMove(e) {
    if (!state.mediaType) return;
    const t = getRatio(e.clientX) * state.duration;
    if (dragTarget === 'in') {
      state.trimStart = Math.min(t, Math.max(0, state.trimEnd - 0.1));
      if (state.currentTime < state.trimStart) seekTo(state.trimStart);
      updateTimelineUI();
      updateExportSummary();
    } else if (dragTarget === 'out') {
      state.trimEnd = Math.max(t, Math.min(state.duration, state.trimStart + 0.1));
      if (state.currentTime > state.trimEnd) seekTo(state.trimEnd);
      updateTimelineUI();
      updateExportSummary();
    } else if (dragTarget === 'playhead') {
      seekTo(t);
    }
  }

  function onTimelineUp() {
    dragTarget = null;
    window.removeEventListener('pointermove', onTimelineMove);
    window.removeEventListener('pointerup', onTimelineUp);
  }
}

function setPlaying(play) {
  if (!state.mediaType || state.isExporting) return;
  state.playing = play;
  els.btnPlayPause.textContent = play ? '⏸' : '▶';

  if (play) {
    if (state.currentTime < state.trimStart || state.currentTime >= state.trimEnd - 0.03) {
      state.currentTime = state.trimStart;
      if (state.mediaType === 'video' && state.videoEl) {
        state.videoEl.currentTime = state.trimStart;
      }
    }
    if (state.mediaType === 'video' && state.videoEl) {
      state.videoEl.play().catch(() => {});
    }
    lastLoopTs = performance.now();
    rafId = requestAnimationFrame(playbackTick);
  } else {
    stopPlayback();
  }
}

function stopPlayback() {
  state.playing = false;
  els.btnPlayPause.textContent = '▶';
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (state.videoEl) {
    state.videoEl.pause();
  }
}

function playbackTick(ts) {
  if (!state.playing) return;
  const dt = Math.min(0.1, (ts - lastLoopTs) / 1000);
  lastLoopTs = ts;

  if (state.mediaType === 'video' && state.videoEl) {
    state.currentTime = state.videoEl.currentTime;
    if (state.currentTime >= state.trimEnd || state.videoEl.ended) {
      if (state.loopRange) {
        state.videoEl.currentTime = state.trimStart;
        state.currentTime = state.trimStart;
        state.videoEl.play().catch(() => {});
      } else {
        setPlaying(false);
        return;
      }
    }
  } else if (state.mediaType === 'gif') {
    state.currentTime += dt;
    if (state.currentTime >= state.trimEnd) {
      if (state.loopRange) {
        state.currentTime = state.trimStart;
      } else {
        state.currentTime = state.trimEnd;
        setPlaying(false);
        renderCurrentFrame();
        updateTimelineUI();
        return;
      }
    }
  }

  renderCurrentFrame();
  updateTimelineUI();
  rafId = requestAnimationFrame(playbackTick);
}

function seekTo(timeSec) {
  state.currentTime = Math.max(0, Math.min(state.duration, timeSec));
  if (state.mediaType === 'video' && state.videoEl) {
    state.videoEl.currentTime = state.currentTime;
    state.videoEl.addEventListener(
      'seeked',
      () => {
        renderCurrentFrame();
      },
      { once: true }
    );
  } else {
    renderCurrentFrame();
  }
  updateTimelineUI();
}

function updateTimelineUI() {
  const dur = Math.max(0.001, state.duration);
  const inPct = (state.trimStart / dur) * 100;
  const outPct = (state.trimEnd / dur) * 100;
  const curPct = (state.currentTime / dur) * 100;

  els.timelineRange.style.left = `${inPct}%`;
  els.timelineRange.style.width = `${Math.max(0.5, outPct - inPct)}%`;
  els.handleIn.style.left = `${inPct}%`;
  els.handleOut.style.left = `${outPct}%`;
  els.timelinePlayhead.style.left = `${curPct}%`;

  els.currentTimeText.textContent = formatTime(state.currentTime);
  els.totalTimeText.textContent = formatTime(state.duration);
  const selDur = Math.max(0, state.trimEnd - state.trimStart);
  els.trimSummaryText.textContent = `선택 구간: ${formatTime(state.trimStart)} ~ ${formatTime(
    state.trimEnd
  )} (${selDur.toFixed(1)}초)`;
}

/* ===================== CORE RENDERING PIPELINE ===================== */
function drawSourceFrameAt(timeSec, targetCtx, w, h) {
  targetCtx.clearRect(0, 0, w, h);
  if (state.mediaType === 'video' && state.videoEl) {
    targetCtx.drawImage(state.videoEl, 0, 0, w, h);
  } else if (state.mediaType === 'gif' && state.gifFrames.length > 0) {
    const ms = timeSec * 1000;
    let frame = state.gifFrames[state.gifFrames.length - 1];
    for (const f of state.gifFrames) {
      if (ms >= f.startMs && ms < f.endMs) {
        frame = f;
        break;
      }
    }
    targetCtx.drawImage(frame.canvas, 0, 0, w, h);
  }
}

function processSourceToCanvas(inCanvas, outCtx, w, h) {
  outCtx.clearRect(0, 0, w, h);
  outCtx.drawImage(inCanvas, 0, 0, w, h);

  // 1. Watermark Removal (applied first on original frame before matting)
  if (state.watermarkEnabled && state.boxes.length > 0) {
    applyWatermarkRemoval(outCtx, w, h, state.boxes, {
      mode: state.wmMode,
      strength: state.wmStrength,
    });
  }

  // 2. Background Matting (AI or Chroma-Key)
  if (state.mattingEnabled) {
    // Copy watermark-cleaned frame back into srcCanvas-like temp if needed
    const temp = document.createElement('canvas');
    temp.width = w;
    temp.height = h;
    temp.getContext('2d').drawImage(outCtx.canvas, 0, 0);

    mattingEngine.processFrame(temp, outCtx, w, h, {
      engine: state.roiOnly && state.keepBoxes.length > 0 ? 'roi' : state.mattingEngine,
      threshold: state.aiThreshold,
      chromaColor: state.chromaColor,
      chromaTolerance: state.chromaTolerance,
      wandMode: state.wandMode,
      wandTolerance: state.wandTolerance,
      wandPoints: state.wandPoints,
      objectPoint: state.objectPoint,
      keepBoxes: state.keepBoxes,
      feather: state.mattingFeather,
      bgMode: state.bgMode,
      bgColor: state.bgColor,
      bgBlur: state.bgBlur,
      bgImage: state.bgImage,
      invert: state.invertMask,
    });
  }
}

function renderCurrentFrame() {
  if (!state.mediaType) return;
  const w = state.width;
  const h = state.height;

  drawSourceFrameAt(state.currentTime, srcCtx, w, h);
  processSourceToCanvas(srcCanvas, procCtx, w, h);

  previewCtx.clearRect(0, 0, w, h);
  if (state.splitCompare) {
    const splitX = Math.round(w * state.splitRatio);
    // Left: Original
    previewCtx.save();
    previewCtx.beginPath();
    previewCtx.rect(0, 0, splitX, h);
    previewCtx.clip();
    previewCtx.drawImage(srcCanvas, 0, 0, w, h);
    previewCtx.restore();

    // Right: Processed
    previewCtx.save();
    previewCtx.beginPath();
    previewCtx.rect(splitX, 0, w - splitX, h);
    previewCtx.clip();
    previewCtx.drawImage(procCanvas, 0, 0, w, h);
    previewCtx.restore();
  } else {
    previewCtx.drawImage(procCanvas, 0, 0, w, h);
  }
}

/* ===================== MATTING CONTROLS ===================== */
function bindMattingControls() {
  els.toggleMatting.addEventListener('change', async () => {
    state.mattingEnabled = els.toggleMatting.checked;
    if (state.mattingEnabled && state.mattingEngine === 'ai') {
      await loadAIMattingIfNeeded();
    } else if (state.mattingEnabled && state.mattingEngine === 'object') {
      await loadInteractiveAIModIfNeeded();
    } else if (state.mattingEnabled && state.mattingEngine === 'object') {
      await loadInteractiveAIModIfNeeded();
    }
    updateExportSummary();
    renderCurrentFrame();
  });

  els.engineSelect.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      setMattingEngine(btn.dataset.engine);
      if (state.mattingEnabled && state.mattingEngine === 'ai') {
        await loadAIMattingIfNeeded();
      } else if (state.mattingEnabled && state.mattingEngine === 'object') {
        await loadInteractiveAIModIfNeeded();
      }
      updateExportSummary();
      renderCurrentFrame();
    });
  });

  // Magic Wand Controls
  els.btnWandPick.addEventListener('click', () => {
    if (!state.mediaType) return;
    const next = !state.wandPickMode;
    clearInteractionModes();
    state.wandPickMode = next;
    if (next) {
      state.mattingEnabled = true;
      els.toggleMatting.checked = true;
      setMattingEngine('wand');
      showHint('영상에서 지울 배경(또는 남길 객체)을 클릭하세요. 여러 곳 클릭 가능!', 4000);
    }
    updateInteractionCursors();
  });

  els.wandModeSelect.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.wandMode = btn.dataset.wandmode;
      els.wandModeSelect.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderCurrentFrame();
    });
  });

  els.wandTolerance.addEventListener('input', () => {
    state.wandTolerance = parseInt(els.wandTolerance.value, 10);
    els.wandToleranceVal.textContent = String(state.wandTolerance);
    renderCurrentFrame();
  });

  els.btnClearWand.addEventListener('click', () => {
    state.wandPoints = [];
    els.wandCount.textContent = '0';
    renderBoxOverlays();
    renderCurrentFrame();
  });

  // AI Interactive Object Click Controls
  els.btnObjectPick.addEventListener('click', async () => {
    if (!state.mediaType) return;
    const next = !state.objectPickMode;
    clearInteractionModes();
    state.objectPickMode = next;
    if (next) {
      state.mattingEnabled = true;
      els.toggleMatting.checked = true;
      setMattingEngine('object');
      await loadInteractiveAIModIfNeeded();
      showHint('화면에서 남기고 싶은 인물·캐릭터·물체 위를 한 번 클릭하세요!', 4000);
    }
    updateInteractionCursors();
  });

  els.btnClearObject.addEventListener('click', () => {
    state.objectPoint = null;
    els.objectPointLabel.textContent = '아직 대상을 클릭하지 않았습니다.';
    renderBoxOverlays();
    renderCurrentFrame();
  });

  // Keep / Protect Subject Box Controls
  els.btnDrawKeepBox.addEventListener('click', () => {
    if (!state.mediaType) return;
    const next = !state.drawKeepMode;
    clearInteractionModes();
    state.drawKeepMode = next;
    if (next) {
      state.mattingEnabled = true;
      els.toggleMatting.checked = true;
      showHint('지우지 않고 보호할 인물·카드 영역을 마우스로 드래그해 감싸세요!', 4000);
    }
    updateInteractionCursors();
  });

  els.btnClearKeep.addEventListener('click', () => {
    state.keepBoxes = [];
    els.keepCount.textContent = '0';
    renderBoxOverlays();
    renderCurrentFrame();
  });

  els.toggleRoiOnly.addEventListener('change', () => {
    state.roiOnly = els.toggleRoiOnly.checked;
    updateExportSummary();
    renderCurrentFrame();
  });

  els.aiThreshold.addEventListener('input', () => {
    state.aiThreshold = parseFloat(els.aiThreshold.value);
    els.aiThresholdVal.textContent = state.aiThreshold.toFixed(2);
    renderCurrentFrame();
  });

  els.chromaColor.addEventListener('input', () => {
    state.chromaColor = els.chromaColor.value;
    renderCurrentFrame();
  });

  els.btnEyedropper.addEventListener('click', () => {
    if (!state.mediaType) return;
    state.eyedropperMode = !state.eyedropperMode;
    if (state.eyedropperMode) {
      state.drawBoxMode = false;
      updateInteractionCursors();
      showHint('영상 화면에서 투명하게 지울 배경 색상을 클릭하세요.', 4000);
    } else {
      updateInteractionCursors();
    }
  });

  els.chromaTolerance.addEventListener('input', () => {
    state.chromaTolerance = parseInt(els.chromaTolerance.value, 10);
    els.chromaToleranceVal.textContent = String(state.chromaTolerance);
    renderCurrentFrame();
  });

  els.mattingFeather.addEventListener('input', () => {
    state.mattingFeather = parseFloat(els.mattingFeather.value);
    els.mattingFeatherVal.textContent = `${state.mattingFeather}px`;
    renderCurrentFrame();
  });

  els.bgModeGrid.querySelectorAll('.bg-card').forEach((card) => {
    card.addEventListener('click', () => {
      state.bgMode = card.dataset.bg;
      els.bgModeGrid.querySelectorAll('.bg-card').forEach((c) => c.classList.toggle('active', c === card));
      els.bgColorWrap.classList.toggle('hidden', state.bgMode !== 'color');
      els.bgBlurWrap.classList.toggle('hidden', state.bgMode !== 'blur');
      els.bgImageWrap.classList.toggle('hidden', state.bgMode !== 'image');
      renderCurrentFrame();
    });
  });

  els.bgColorPicker.addEventListener('input', () => {
    state.bgColor = els.bgColorPicker.value;
    renderCurrentFrame();
  });

  document.querySelectorAll('.dot-swatch').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.bgColor = btn.dataset.color;
      els.bgColorPicker.value = state.bgColor;
      renderCurrentFrame();
    });
  });

  els.bgBlurAmount.addEventListener('input', () => {
    state.bgBlur = parseInt(els.bgBlurAmount.value, 10);
    els.bgBlurVal.textContent = `${state.bgBlur}px`;
    renderCurrentFrame();
  });

  els.btnPickBgImage.addEventListener('click', () => els.bgImageInput.click());
  els.bgImageInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      state.bgImage = img;
      els.bgImageName.textContent = file.name;
      renderCurrentFrame();
    };
    img.src = URL.createObjectURL(file);
  });

  els.toggleInvertMask.addEventListener('change', () => {
    state.invertMask = els.toggleInvertMask.checked;
    renderCurrentFrame();
  });
}

function setMattingEngine(engine) {
  state.mattingEngine = engine;
  els.engineSelect.querySelectorAll('.seg-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.engine === engine);
  });
  els.wandParams.classList.toggle('hidden', engine !== 'wand');
  els.objectParams.classList.toggle('hidden', engine !== 'object');
  els.aiParams.classList.toggle('hidden', engine !== 'ai');
  els.chromaParams.classList.toggle('hidden', engine !== 'chroma');

  const desc = {
    wand: '마법봉은 클릭한 영역과 연결된 색만 지워 얼굴·캐릭터가 같이 뚫리지 않습니다.',
    object: '화면에서 남길 인물·캐릭터·사물을 클릭하면 AI(Magic Touch)가 그 대상만 따냅니다.',
    ai: 'MediaPipe 온디바이스 AI(WASM/WebGL)로 인물 배경을 자동 분리합니다.',
    chroma: '그린스크린이나 단색 배경 전체를 일괄 제거합니다. 얼굴이 같이 지워지면 아래 보호 박스를 쓰세요.',
  };
  els.aiStatusText.textContent = desc[engine] || '';
}

async function loadAIMattingIfNeeded() {
  if (mattingEngine.aiReady) return true;
  return mattingEngine.ensureAI((msg) => {
    els.aiStatusText.textContent = msg;
  });
}

async function loadInteractiveAIModIfNeeded() {
  if (mattingEngine.interactiveReady) return true;
  return mattingEngine.ensureInteractiveAI((msg) => {
    els.aiStatusText.textContent = msg;
  });
}

function clearInteractionModes() {
  state.drawBoxMode = false;
  state.drawKeepMode = false;
  state.wandPickMode = false;
  state.objectPickMode = false;
  state.eyedropperMode = false;
}

/* ===================== WATERMARK CONTROLS ===================== */
function bindWatermarkControls() {
  els.toggleWatermark.addEventListener('change', () => {
    state.watermarkEnabled = els.toggleWatermark.checked;
    updateExportSummary();
    renderCurrentFrame();
  });

  const toggleDraw = () => {
    if (!state.mediaType) return;
    const next = !state.drawBoxMode;
    clearInteractionModes();
    state.drawBoxMode = next;
    if (state.drawBoxMode) {
      state.watermarkEnabled = true;
      els.toggleWatermark.checked = true;
      showHint('영상 위에서 워터마크가 있는 부분을 마우스로 드래그하세요.', 4000);
    }
    updateInteractionCursors();
  };

  els.btnToggleDrawMode.addEventListener('click', toggleDraw);
  els.btnDrawBoxQuick.addEventListener('click', () => {
    document.querySelector('.tab-btn[data-tab="watermark"]').click();
    toggleDraw();
  });

  els.wmModeSelect.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.wmMode = btn.dataset.wmmode;
      els.wmModeSelect.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderCurrentFrame();
    });
  });

  els.wmStrength.addEventListener('input', () => {
    state.wmStrength = parseInt(els.wmStrength.value, 10);
    els.wmStrengthVal.textContent = String(state.wmStrength);
    renderCurrentFrame();
  });

  els.btnClearBoxes.addEventListener('click', () => {
    state.boxes = [];
    renderBoxList();
    renderBoxOverlays();
    updateExportSummary();
    renderCurrentFrame();
  });
}

function renderBoxList() {
  els.wmCount.textContent = String(state.boxes.length);
  if (state.boxes.length === 0) {
    els.wmBoxList.innerHTML =
      '<div class="empty-list">아직 지정된 영역이 없습니다.<br />위 버튼을 누르고 영상 위를 드래그하세요.</div>';
    return;
  }

  els.wmBoxList.innerHTML = '';
  state.boxes.forEach((box, idx) => {
    const pw = Math.round(box.w * state.width);
    const ph = Math.round(box.h * state.height);
    const item = document.createElement('div');
    item.className = 'box-item';
    item.innerHTML = `
      <div class="box-item-left">
        <span class="box-tag">#${idx + 1}</span>
        <span class="mono">${pw}×${ph}px</span>
      </div>
      <button class="box-del" type="button" title="영역 삭제">×</button>
    `;
    item.querySelector('.box-del').addEventListener('click', () => {
      state.boxes = state.boxes.filter((b) => b.id !== box.id);
      renderBoxList();
      renderBoxOverlays();
      updateExportSummary();
      renderCurrentFrame();
    });
    els.wmBoxList.appendChild(item);
  });
}

function renderBoxOverlays(draftBox = null, draftType = 'wm') {
  els.overlayLayer.innerHTML = '';

  // Watermark ROI boxes
  if (state.drawBoxMode || (draftBox && draftType === 'wm')) {
    state.boxes.forEach((box, idx) => {
      const el = document.createElement('div');
      el.className = 'roi-box';
      el.style.left = `${box.x * 100}%`;
      el.style.top = `${box.y * 100}%`;
      el.style.width = `${box.w * 100}%`;
      el.style.height = `${box.h * 100}%`;
      el.innerHTML = `<span class="roi-box-label">WM #${idx + 1}</span>`;
      els.overlayLayer.appendChild(el);
    });
  }

  // Keep / Protection ROI boxes
  if (state.drawKeepMode || (draftBox && draftType === 'keep')) {
    state.keepBoxes.forEach((box, idx) => {
      const el = document.createElement('div');
      el.className = 'roi-box keep';
      el.style.left = `${box.x * 100}%`;
      el.style.top = `${box.y * 100}%`;
      el.style.width = `${box.w * 100}%`;
      el.style.height = `${box.h * 100}%`;
      el.innerHTML = `<span class="roi-box-label">보호 #${idx + 1}</span>`;
      els.overlayLayer.appendChild(el);
    });
  }

  // Magic Wand seed pins
  if (state.wandPickMode) {
    state.wandPoints.forEach((pt, idx) => {
      const pin = document.createElement('div');
      pin.className = 'pin-marker';
      pin.style.left = `${pt.x * 100}%`;
      pin.style.top = `${pt.y * 100}%`;
      pin.textContent = String(idx + 1);
      els.overlayLayer.appendChild(pin);
    });
  }

  // Interactive AI Object target pin
  if (state.objectPickMode && state.objectPoint) {
    const pin = document.createElement('div');
    pin.className = 'pin-marker pin-object';
    pin.style.left = `${state.objectPoint.x * 100}%`;
    pin.style.top = `${state.objectPoint.y * 100}%`;
    pin.textContent = '◎';
    els.overlayLayer.appendChild(pin);
  }

  if (draftBox) {
    const el = document.createElement('div');
    el.className = `roi-box ${draftType === 'keep' ? 'keep' : 'draft'}`;
    el.style.left = `${draftBox.x * 100}%`;
    el.style.top = `${draftBox.y * 100}%`;
    el.style.width = `${draftBox.w * 100}%`;
    el.style.height = `${draftBox.h * 100}%`;
    els.overlayLayer.appendChild(el);
  }
}

/* ===================== CANVAS INTERACTIONS (ROI DRAW, EYEDROPPER, SPLIT) ===================== */
function bindCanvasInteractions() {
  // Split Compare Toggle
  els.btnSplitCompare.addEventListener('click', () => {
    state.splitCompare = !state.splitCompare;
    els.btnSplitCompare.classList.toggle('active', state.splitCompare);
    els.splitLine.classList.toggle('hidden', !state.splitCompare);
    els.splitLine.style.left = `${state.splitRatio * 100}%`;
    renderCurrentFrame();
  });

  // Split Line Drag
  els.splitLine.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    const onMove = (ev) => {
      const rect = els.previewCanvas.getBoundingClientRect();
      state.splitRatio = Math.max(0.05, Math.min(0.95, (ev.clientX - rect.left) / rect.width));
      els.splitLine.style.left = `${state.splitRatio * 100}%`;
      renderCurrentFrame();
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });

  // Canvas Pointer Down (Wand Pick, Object Pick, Keep Box, Watermark Box, Eyedropper)
  els.previewCanvas.addEventListener('pointerdown', (e) => {
    if (!state.mediaType) return;
    const rect = els.previewCanvas.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

    if (state.wandPickMode) {
      state.wandPoints.push({ x: nx, y: ny });
      els.wandCount.textContent = String(state.wandPoints.length);
      renderBoxOverlays();
      renderCurrentFrame();
      showHint(`마법봉 지점 #${state.wandPoints.length} 추가 완료! 다른 배경도 클릭해 추가할 수 있습니다.`, 2600);
      return;
    }

    if (state.objectPickMode) {
      state.objectPoint = { x: nx, y: ny };
      els.objectPointLabel.textContent = `대상 지정됨 (${Math.round(nx * 100)}%, ${Math.round(ny * 100)}%)`;
      renderBoxOverlays();
      renderCurrentFrame();
      showHint('AI가 클릭한 대상을 추출했습니다! 다른 곳을 클릭해 대상을 바꿀 수 있습니다.', 2800);
      return;
    }

    if (state.eyedropperMode) {
      const px = Math.min(state.width - 1, Math.floor(nx * state.width));
      const py = Math.min(state.height - 1, Math.floor(ny * state.height));
      const pixel = srcCtx.getImageData(px, py, 1, 1).data;
      const hex = rgbToHex(pixel[0], pixel[1], pixel[2]);
      state.chromaColor = hex;
      els.chromaColor.value = hex;
      state.eyedropperMode = false;
      updateInteractionCursors();
      renderCurrentFrame();
      showHint(`배경색 ${hex.toUpperCase()} 선택 완료!`, 2200);
      return;
    }

    if (state.drawBoxMode || state.drawKeepMode) {
      const isKeep = state.drawKeepMode;
      const startX = nx;
      const startY = ny;
      let draft = { x: startX, y: startY, w: 0, h: 0 };

      const onMove = (ev) => {
        const cx = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
        const cy = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
        draft = {
          x: Math.min(startX, cx),
          y: Math.min(startY, cy),
          w: Math.abs(cx - startX),
          h: Math.abs(cy - startY),
        };
        renderBoxOverlays(draft, isKeep ? 'keep' : 'wm');
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (draft.w > 0.015 && draft.h > 0.015) {
          if (isKeep) {
            state.keepBoxes.push({ id: state.nextBoxId++, ...draft });
            els.keepCount.textContent = String(state.keepBoxes.length);
            showHint('대상 보호 영역이 추가되었습니다! 이 영역 안은 절대 지워지지 않습니다.', 2600);
          } else {
            state.boxes.push({ id: state.nextBoxId++, ...draft, enabled: true });
            renderBoxList();
          }
          updateExportSummary();
          renderCurrentFrame();
        }
        renderBoxOverlays();
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    }
  });
}

function updateInteractionCursors() {
  els.canvasWrap.classList.toggle('draw-cursor', state.drawBoxMode || state.drawKeepMode);
  els.canvasWrap.classList.toggle(
    'eyedropper-cursor',
    state.eyedropperMode || state.wandPickMode || state.objectPickMode
  );
  els.btnDrawBoxQuick.classList.toggle('active', state.drawBoxMode);
  els.btnToggleDrawMode.textContent = state.drawBoxMode
    ? '✅ 영역 지정 중 (클릭해서 종료)'
    : '✏️ 화면에 워터마크 영역 드래그 지정';
  els.btnDrawKeepBox.textContent = state.drawKeepMode
    ? '✅ 보호 박스 지정 중 (클릭해서 종료)'
    : '🛡️ 대상 보호 박스 드래그 추가';
  els.btnWandPick.textContent = state.wandPickMode
    ? '✅ 마법봉 클릭 중 (클릭해서 종료)'
    : '🪄 화면 클릭해 마법봉 지점 추가';
  els.btnObjectPick.textContent = state.objectPickMode
    ? '✅ 대상 클릭 대기 중 (클릭해서 종료)'
    : '🎯 화면에서 남길 객체(인물·사물) 클릭';
  els.btnEyedropper.textContent = state.eyedropperMode
    ? '💧 클릭 대기 중...'
    : '💧 화면에서 색 찍기';
  renderBoxOverlays();
}

/* ===================== EXPORT ENGINE (WebM / MP4 / GIF) ===================== */
function bindExportControls() {
  els.exportFormatSelect.querySelectorAll('.radio-card').forEach((card) => {
    card.addEventListener('click', () => {
      els.exportFormatSelect.querySelectorAll('.radio-card').forEach((c) => c.classList.remove('active'));
      card.classList.add('active');
      card.querySelector('input').checked = true;
    });
  });

  els.btnExport.addEventListener('click', startExport);
  els.btnCancelExport.addEventListener('click', () => {
    state.cancelExportRequested = true;
  });
}

function updateExportSummary() {
  if (!state.mediaType) {
    els.expRangeVal.textContent = '-';
    els.expEffectsVal.textContent = '파일 없음';
    return;
  }
  const dur = Math.max(0.1, state.trimEnd - state.trimStart);
  els.expRangeVal.textContent = `${formatTime(state.trimStart)} ~ ${formatTime(state.trimEnd)} (${dur.toFixed(1)}초)`;

  const effects = [];
  if (state.mattingEnabled) {
    const names = { wand: '마법봉 누끼', object: 'AI 객체 누끼', ai: 'AI 인물 누끼', chroma: '크로마키 누끼' };
    effects.push(state.roiOnly && state.keepBoxes.length > 0 ? '영역 추출 누끼' : names[state.mattingEngine] || '누끼');
  }
  if (state.watermarkEnabled && state.boxes.length > 0) {
    effects.push(`워터마크 제거(${state.boxes.length})`);
  }
  els.expEffectsVal.textContent = effects.length > 0 ? effects.join(' + ') : '구간 자르기만';
}

async function startExport() {
  if (!state.mediaType || state.isExporting) return;

  stopPlayback();
  state.isExporting = true;
  state.cancelExportRequested = false;
  els.btnExport.disabled = true;
  els.exportProgressWrap.classList.remove('hidden');
  setExportProgress(0, '렌더링 준비 중...');

  const format = document.querySelector('input[name="exportFormat"]:checked')?.value || 'webm';
  const scaleSetting = els.exportScale.value;
  const fps = parseInt(els.exportFps.value, 10) || 15;

  // Compute output dimensions (even numbers for video codecs)
  let outW = state.width;
  let outH = state.height;
  if (scaleSetting !== '1') {
    const maxDim = parseInt(scaleSetting, 10);
    const ratio = Math.min(1, maxDim / Math.max(outW, outH));
    outW = Math.max(16, Math.round((outW * ratio) / 2) * 2);
    outH = Math.max(16, Math.round((outH * ratio) / 2) * 2);
  }

  try {
    if (state.mattingEnabled && state.mattingEngine === 'ai') {
      await loadAIMattingIfNeeded();
    } else if (state.mattingEnabled && state.mattingEngine === 'object') {
      await loadInteractiveAIModIfNeeded();
    }

    if (format === 'gif') {
      await exportAsGif(outW, outH, fps);
    } else {
      await exportAsVideo(outW, outH, fps, format);
    }
  } catch (err) {
    if (!state.cancelExportRequested) {
      alert(`내보내기 중 오류가 발생했습니다: ${err.message}`);
    }
  } finally {
    state.isExporting = false;
    els.btnExport.disabled = false;
    setTimeout(() => {
      els.exportProgressWrap.classList.add('hidden');
    }, 1200);
  }
}

async function exportAsGif(outW, outH, fps) {
  const start = state.trimStart;
  const end = state.trimEnd;
  const duration = Math.max(0.1, end - start);
  const frameStep = 1 / fps;
  const totalFrames = Math.max(1, Math.ceil(duration * fps));
  const transparent = state.mattingEnabled && state.bgMode === 'transparent';

  const expSrc = document.createElement('canvas');
  expSrc.width = outW;
  expSrc.height = outH;
  const expSrcCtx = expSrc.getContext('2d', { willReadFrequently: true });

  const expOut = document.createElement('canvas');
  expOut.width = outW;
  expOut.height = outH;
  const expOutCtx = expOut.getContext('2d', { willReadFrequently: true });

  const encoder = new SimpleGifEncoder(outW, outH, { transparent });

  for (let i = 0; i < totalFrames; i++) {
    if (state.cancelExportRequested) return;
    const t = Math.min(end, start + i * frameStep);

    if (state.mediaType === 'video' && state.videoEl) {
      await seekVideoExact(state.videoEl, t);
    }

    drawSourceFrameAt(t, expSrcCtx, outW, outH);
    processSourceToCanvas(expSrc, expOutCtx, outW, outH);

    const rgba = expOutCtx.getImageData(0, 0, outW, outH).data;
    encoder.addFrame(rgba, Math.round(frameStep * 1000));

    const pct = Math.round(((i + 1) / totalFrames) * 100);
    setExportProgress(pct, `GIF 프레임 인코딩 중 (${i + 1}/${totalFrames})`);
    await nextTick();
  }

  setExportProgress(100, 'GIF 파일 생성 완료!');
  const blob = encoder.finish();
  downloadBlob(blob, `${stripExt(state.fileName)}_clipcut.gif`);
}

async function exportAsVideo(outW, outH, fps, requestedFormat) {
  const start = state.trimStart;
  const end = state.trimEnd;
  const duration = Math.max(0.1, end - start);
  const frameStep = 1 / fps;
  const totalFrames = Math.max(1, Math.ceil(duration * fps));

  const expSrc = document.createElement('canvas');
  expSrc.width = outW;
  expSrc.height = outH;
  const expSrcCtx = expSrc.getContext('2d', { willReadFrequently: true });

  const expOut = document.createElement('canvas');
  expOut.width = outW;
  expOut.height = outH;
  const expOutCtx = expOut.getContext('2d', { willReadFrequently: true });

  // Pick best supported MIME type
  const candidates =
    requestedFormat === 'mp4'
      ? ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
      : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

  const mimeType = candidates.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) || '';
  const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';

  const stream = expOut.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    ...(mimeType ? { mimeType } : {}),
    videoBitsPerSecond: 4_500_000,
  });

  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stopped = new Promise((resolve) => {
    recorder.onstop = () => resolve();
  });

  recorder.start(100);

  for (let i = 0; i < totalFrames; i++) {
    if (state.cancelExportRequested) {
      recorder.stop();
      return;
    }
    const t = Math.min(end, start + i * frameStep);

    if (state.mediaType === 'video' && state.videoEl) {
      await seekVideoExact(state.videoEl, t);
    }

    drawSourceFrameAt(t, expSrcCtx, outW, outH);
    processSourceToCanvas(expSrc, expOutCtx, outW, outH);

    const pct = Math.round(((i + 1) / totalFrames) * 100);
    setExportProgress(pct, `${ext.toUpperCase()} 프레임 렌더링 중 (${i + 1}/${totalFrames})`);

    // Pace frame emission so MediaRecorder captures proper frame duration
    await sleep(Math.max(16, Math.round(frameStep * 1000)));
  }

  recorder.stop();
  await stopped;

  setExportProgress(100, `${ext.toUpperCase()} 파일 저장 완료!`);
  const blob = new Blob(chunks, { type: mimeType || `video/${ext}` });
  downloadBlob(blob, `${stripExt(state.fileName)}_clipcut.${ext}`);
}

function setExportProgress(pct, label) {
  els.exportProgressFill.style.width = `${pct}%`;
  els.exportProgressPct.textContent = `${pct}%`;
  els.exportProgressLabel.textContent = label;
  els.btnCancelExport.classList.toggle('hidden', pct >= 100);
}

/* ===================== UTILITIES ===================== */
function seekVideoExact(video, timeSec) {
  return new Promise((resolve) => {
    const onSeeked = () => {
      video.removeEventListener('seeked', onSeeked);
      resolve();
    };
    video.addEventListener('seeked', onSeeked, { once: true });
    video.currentTime = timeSec;
    setTimeout(onSeeked, 400);
  });
}

function formatTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

function stripExt(name) {
  return (name || 'video').replace(/\.[^.]+$/, '');
}

function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function nextTick() {
  return new Promise((r) => setTimeout(r, 0));
}

let hintTimer = null;
function showHint(msg, ms = 3000) {
  els.interactionHint.textContent = msg;
  els.interactionHint.classList.remove('hidden');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => {
    els.interactionHint.classList.add('hidden');
  }, ms);
}
