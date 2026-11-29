import { ICONS, hydrateIcons, setSlotIcon } from './icons.js?v=20261129-5';
import { SHAPES, PALETTES, PRESETS, DEFAULT_CONFIG, randomVisualConfig } from './presets.js?v=20261129-5';
import { AudioEngine } from './audio-engine.js?v=20261129-5';
import { VisualizerRenderer } from './visualizers.js?v=20261129-5';
import { VideoRecorder } from './recorder.js?v=20261129-5';
import { OfflineVideoExporter } from './offline-exporter.js?v=20261129-5';

const $ = (id) => document.getElementById(id);

const audioEngine = new AudioEngine();
const renderer = new VisualizerRenderer();
const recorder = new VideoRecorder();
const offlineExporter = new OfflineVideoExporter();

let config = { ...DEFAULT_CONFIG };
let currentSourceTab = 'file'; // 'mic' | 'file' | 'demo'
let fileLoaded = false;
let fileLoop = false;
let fileSpeedIndex = 2; // 1.0x
const SPEEDS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];
let isSeeking = false;
let muteDuringExport = false;
let preExportLoop = false;
let logoObjUrl = null;
let bgObjUrl = null;

// Canvas setup
const canvas = $('visualizer-canvas');
const ctx = canvas.getContext('2d', { alpha: false });
let viewW = 1280;
let viewH = 720;

const isMobileViewport = () => window.innerWidth <= 820;

function resizeCanvas() {
  const stage = $('stage');
  if (!stage) return;
  const rect = stage.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, isMobileViewport() ? 1.5 : 2);
  viewW = Math.max(1, Math.floor(rect.width));
  viewH = Math.max(1, Math.floor(rect.height));
  canvas.width = Math.floor(viewW * dpr);
  canvas.height = Math.floor(viewH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function setDrawerOpen(open) {
  const drawer = $('control-drawer');
  const backdrop = $('drawer-backdrop');
  const toggleBtn = $('btn-toggle-drawer');

  drawer.classList.toggle('collapsed', !open);
  toggleBtn.classList.toggle('active', open);
  backdrop.classList.toggle('show', open && isMobileViewport());

  if (!isMobileViewport()) {
    setTimeout(resizeCanvas, 240);
  }
}

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function showToast(message, iconKey = 'checkCircle') {
  const container = $('toast-container');
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span class="icon-slot icon-xs">${ICONS[iconKey] || ICONS.checkCircle}</span><span>${message}</span>`;
  container.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 220);
  }, 2600);
}

// ---- BUILD DYNAMIC UI GRIDS ----
function buildDynamicControls() {
  const shapeGrid = $('shape-grid');
  shapeGrid.innerHTML = SHAPES.map((s) => `
    <button class="shape-btn ${s.id === config.shape ? 'active' : ''}" data-shape="${s.id}" type="button">
      <span class="icon-slot" data-icon="${s.icon}"></span>
      <span>${s.name}</span>
    </button>
  `).join('');

  shapeGrid.querySelectorAll('.shape-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      config.shape = btn.dataset.shape;
      syncControlsToUI();
    });
  });

  const presetGrid = $('preset-grid');
  presetGrid.innerHTML = PRESETS.map((p) => `
    <button class="shape-btn" data-preset="${p.id}" type="button">
      <span class="icon-slot" data-icon="${p.icon}"></span>
      <span>${p.name}</span>
    </button>
  `).join('');

  presetGrid.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = PRESETS.find((p) => p.id === btn.dataset.preset);
      if (!preset) return;
      config = { ...config, ...preset.patch };
      syncControlsToUI();
      showToast(`已套用預設：${preset.name}`, preset.icon);
    });
  });

  const paletteGrid = $('palette-grid');
  paletteGrid.innerHTML = PALETTES.map((p) => `
    <button class="palette-btn ${p.id === config.palette ? 'active' : ''}" data-palette="${p.id}" type="button">
      <span class="palette-btn-left">
        <span class="icon-slot icon-xs" data-icon="${p.icon}"></span>
        <span>${p.name}</span>
      </span>
      <span class="palette-dots">
        <span class="palette-dot" style="background:${p.c1}"></span>
        <span class="palette-dot" style="background:${p.c2}"></span>
      </span>
    </button>
  `).join('');

  paletteGrid.querySelectorAll('.palette-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pal = PALETTES.find((p) => p.id === btn.dataset.palette);
      if (!pal) return;
      config.palette = pal.id;
      config.color1 = pal.c1;
      config.color2 = pal.c2;
      config.bgColor = pal.bg;
      config.rainbow = pal.rainbow;
      syncControlsToUI();
    });
  });

  hydrateIcons();
}

// ---- SYNC STATE -> UI ----
function syncControlsToUI() {
  document.querySelectorAll('#shape-grid .shape-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.shape === config.shape);
  });
  document.querySelectorAll('#render-style-group .chip-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.value === config.renderStyle);
  });
  document.querySelectorAll('#symmetry-group .chip-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.value === config.symmetry);
  });
  document.querySelectorAll('#fft-group .chip-btn').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.value) === config.fftSize);
  });
  document.querySelectorAll('#palette-grid .palette-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.palette === config.palette);
  });

  $('ctrl-gain').value = config.gain;
  $('val-gain').textContent = `${config.gain.toFixed(2)}x`;

  $('ctrl-smoothing').value = config.smoothing;
  $('val-smoothing').textContent = config.smoothing.toFixed(2);
  audioEngine.setSmoothing(config.smoothing);

  $('val-fft').textContent = String(config.fftSize);
  audioEngine.setFFTSize(config.fftSize);

  $('ctrl-bass').value = config.bass;
  $('val-bass').textContent = `${config.bass.toFixed(2)}x`;

  $('ctrl-mid').value = config.mid;
  $('val-mid').textContent = `${config.mid.toFixed(2)}x`;

  $('ctrl-treble').value = config.treble;
  $('val-treble').textContent = `${config.treble.toFixed(2)}x`;

  $('ctrl-density').value = config.density;
  $('val-density').textContent = String(config.density);

  $('ctrl-scale').value = config.scale;
  $('val-scale').textContent = `${config.scale.toFixed(2)}x`;

  $('ctrl-rotation').value = config.rotation;
  $('val-rotation').textContent = config.rotation.toFixed(2);

  $('ctrl-lineWidth').value = config.lineWidth;
  $('val-lineWidth').textContent = `${config.lineWidth.toFixed(1)} px`;

  $('ctrl-beatPulse').value = config.beatPulse;
  $('val-beatPulse').textContent = config.beatPulse.toFixed(2);

  $('ctrl-color1').value = config.color1;
  $('ctrl-color2').value = config.color2;
  $('ctrl-bgColor').value = config.bgColor;

  $('ctrl-trail').value = config.trail;
  $('val-trail').textContent = config.trail.toFixed(2);

  $('ctrl-glow').value = config.glow;
  $('val-glow').textContent = `${config.glow} px`;

  $('ctrl-shake').value = config.shake;
  $('val-shake').textContent = config.shake.toFixed(2);

  $('ctrl-bgOpacity').value = config.bgOpacity;
  $('val-bgOpacity').textContent = config.bgOpacity.toFixed(2);

  $('ctrl-hud-title').value = config.hudTitle || '';

  $('toggle-bg-grid').dataset.active = String(config.bgGrid);
  $('toggle-peak-caps').dataset.active = String(config.peakCaps);
  $('toggle-hud').dataset.active = String(config.showHud);
}

// ---- SOURCE & RECORDING UI STATE ----
function updateSourceAndActionButtons() {
  const isMic = currentSourceTab === 'mic';
  const isFile = currentSourceTab === 'file';
  const isDemo = currentSourceTab === 'demo';
  const isRecMic = recorder.isRecording && recorder.recordingKind === 'mic';
  const isExportingFile = offlineExporter.isExporting || (recorder.isRecording && recorder.recordingKind === 'file-export');

  $('src-mic-btn').classList.toggle('active', isMic);
  $('src-file-btn').classList.toggle('active', isFile);
  $('src-demo-btn').classList.toggle('active', isDemo);

  $('dock-file-controls').classList.toggle('hidden', !isFile);
  $('dock-mic-controls').classList.toggle('hidden', !isMic);
  $('dock-demo-controls').classList.toggle('hidden', !isDemo);

  const isIdle = audioEngine.mode === 'idle' && !fileLoaded;
  $('idle-overlay').classList.toggle('hidden', !isIdle);

  $('top-export-video-btn').classList.toggle('hidden', !isFile || isExportingFile);
  $('top-export-video-btn').disabled = !fileLoaded;
  $('top-cancel-export-btn').classList.toggle('hidden', !isExportingFile);

  $('top-start-rec-btn').classList.toggle('hidden', !isMic || isRecMic);
  $('top-stop-rec-btn').classList.toggle('hidden', !isRecMic);

  $('dock-start-rec-btn').classList.toggle('hidden', isRecMic);
  $('dock-stop-rec-btn').classList.toggle('hidden', !isRecMic);
  $('mic-rec-timer').classList.toggle('hidden', !isRecMic);

  const micActive = audioEngine.mode === 'mic';
  $('mic-toggle-label').textContent = micActive ? '停用麥克風' : '啟用麥克風';
  setSlotIcon($('btn-mic-toggle').querySelector('.icon-slot'), micActive ? 'micOff' : 'mic');

  $('panel-export-video-btn').classList.toggle('hidden', isExportingFile);
  $('panel-export-video-btn').disabled = !fileLoaded || isRecMic;
  $('panel-cancel-export-btn').classList.toggle('hidden', !isExportingFile);

  $('panel-start-rec-btn').disabled = isRecMic || isExportingFile;
  $('panel-stop-rec-btn').disabled = !isRecMic;

  $('export-banner').classList.toggle('hidden', !isExportingFile);

  const filePlaying = audioEngine.mode === 'file' && audioEngine.audioEl && !audioEngine.audioEl.paused;
  setSlotIcon($('btn-play-pause').querySelector('.icon-slot'), filePlaying ? 'pause' : 'play');

  const demoPlaying = audioEngine.mode === 'demo' && audioEngine.demoPlaying;
  $('demo-toggle-label').textContent = demoPlaying ? '暫停示範' : '繼續示範';
  setSlotIcon($('btn-demo-toggle').querySelector('.icon-slot'), demoPlaying ? 'pause' : 'play');

  const dot = $('status-dot');
  dot.classList.remove('live', 'rec');
  if (isRecMic) {
    dot.classList.add('rec');
    $('status-text').textContent = 'REC 錄製中';
  } else if (isExportingFile) {
    dot.classList.add('rec');
    $('status-text').textContent = '影片匯出中';
  } else if (audioEngine.mode === 'mic') {
    dot.classList.add('live');
    $('status-text').textContent = '麥克風即時';
  } else if (filePlaying) {
    dot.classList.add('live');
    $('status-text').textContent = '播放中';
  } else if (demoPlaying) {
    dot.classList.add('live');
    $('status-text').textContent = '示範音源';
  } else {
    $('status-text').textContent = '待命中';
  }
}

// ---- MICROPHONE ACTIONS ----
async function refreshMicDevices() {
  try {
    const mics = await audioEngine.listMicrophones();
    const sel = $('mic-device-select');
    const prev = sel.value;
    sel.innerHTML = '<option value="default">系統預設麥克風</option>';
    mics.forEach((d, idx) => {
      const opt = document.createElement('option');
      opt.value = d.deviceId;
      opt.textContent = d.label || `麥克風 ${idx + 1}`;
      sel.appendChild(opt);
    });
    if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
  } catch {}
}

async function activateMic(forceRestart = false) {
  if (recorder.isRecording || offlineExporter.isExporting) {
    showToast('請先結束目前的錄製或匯出', 'stopSquare');
    return;
  }
  currentSourceTab = 'mic';
  if (audioEngine.mode === 'mic' && !forceRestart) {
    updateSourceAndActionButtons();
    return;
  }
  try {
    await audioEngine.startMic({
      deviceId: $('mic-device-select').value,
      echoCancellation: $('toggle-echo').dataset.active === 'true',
      noiseSuppression: $('toggle-noise').dataset.active === 'true',
      autoGainControl: $('toggle-agc').dataset.active === 'true'
    });
    await refreshMicDevices();
    updateSourceAndActionButtons();
    showToast('麥克風已啟用，即時波紋運作中', 'mic');
  } catch (err) {
    updateSourceAndActionButtons();
    showToast(`無法存取麥克風：${err.message || '請檢查瀏覽器權限'}`, 'micOff');
  }
}

// ---- AUDIO FILE ACTIONS ----
async function handleAudioFile(file) {
  if (!file) return;
  if (recorder.isRecording || offlineExporter.isExporting) {
    showToast('請先結束目前的錄製或匯出', 'stopSquare');
    return;
  }
  try {
    currentSourceTab = 'file';
    const info = await audioEngine.loadFile(file);
    fileLoaded = true;
    $('track-name').textContent = info.name;
    $('time-duration').textContent = formatTime(info.duration);
    $('seek-slider').max = String(info.duration || 100);
    audioEngine.setFileLoop(fileLoop);
    audioEngine.setFileSpeed(SPEEDS[fileSpeedIndex]);
    updateSourceAndActionButtons();
    showToast(`已匯入音訊：${info.name}`, 'fileAudio');
  } catch (err) {
    showToast(err.message || '匯入音訊檔失敗', 'fileAudio');
  }
}

// ---- EXPORT VIDEO (IMPORTED AUDIO FILE: ULTRA-FAST OFFLINE FIRST, FALLBACK TO MEDIARECORDER) ----
async function startFileVideoExport() {
  if (!fileLoaded || !audioEngine.audioEl || !audioEngine.currentFile) {
    showToast('請先匯入音訊檔案再匯出影片', 'fileAudio');
    return;
  }
  if (recorder.isRecording || offlineExporter.isExporting) return;

  currentSourceTab = 'file';
  await audioEngine.ensureContext();
  audioEngine.stopMic();
  audioEngine.stopDemo();
  audioEngine.pauseFile();

  const [w, h] = $('export-res-select').value.split('x').map(Number);
  const fps = Number(document.querySelector('#fps-group .chip-btn.active')?.dataset.value || 60);
  const bitrateMbps = Number($('ctrl-bitrate').value);
  const formatPref = $('export-format-select').value;

  $('export-banner-res').textContent = `${w}×${h} · ${fps} FPS · ${bitrateMbps} Mbps`;
  $('export-progress-fill').style.width = '0%';
  $('export-banner-pct').textContent = '0%';
  $('export-banner-time').textContent = '準備中…';
  $('export-banner-label').textContent = '離線極速匯出中…';
  $('top-export-progress-label').textContent = '取消 0%';

  if (isMobileViewport()) setDrawerOpen(false);

  // Try maximum-speed offline MP4 export (does NOT play audio or touch preview canvas)
  if (formatPref !== 'webm') {
    try {
      const exportPromise = offlineExporter.export({
        audioFile: audioEngine.currentFile,
        audioCtx: audioEngine.ctx,
        config: { ...config },
        width: w,
        height: h,
        fps,
        bitrateMbps,
        logoImage: renderer.logoImage,
        bgImage: renderer.bgImage,
        title: audioEngine.fileName || 'wusper-dynamic',
        onProgress: ({ pct, currentSec, durationSec, text }) => {
          $('export-progress-fill').style.width = `${pct}%`;
          $('export-banner-pct').textContent = `${pct}%`;
          $('top-export-progress-label').textContent = `取消 ${pct}%`;
          if (text) $('export-banner-label').textContent = text;
          if (Number.isFinite(currentSec) && Number.isFinite(durationSec)) {
            $('export-banner-time').textContent = `${formatTime(currentSec)} / ${formatTime(durationSec)}`;
          }
        }
      });
      updateSourceAndActionButtons();
      showToast('已啟動離線極速匯出（不走畫面，最大速度渲染）', 'zap');

      const result = await exportPromise;
      updateSourceAndActionButtons();

      if (result.canceled) {
        showToast('已取消影片匯出', 'stopSquare');
        return;
      }
      if (!result.fallback) {
        showToast(`極速匯出完成 (${result.ext} · ${result.sizeLabel} · 耗時 ${result.elapsedSec}s)`, 'download');
        return;
      }
      showToast(`此裝置不支援離線 MP4（${result.reason}），自動切換相容匯出`, 'film');
    } catch (err) {
      updateSourceAndActionButtons();
      console.error('[Offline Export Error]', err);
      showToast(`離線匯出失敗，切換相容模式：${err.message}`, 'film');
    }
  }

  // Fallback: Real-time MediaRecorder (WebM/MP4)
  audioEngine.mode = 'file';
  preExportLoop = audioEngine.audioEl.loop;
  audioEngine.setFileLoop(false);
  audioEngine.setExportMuted(muteDuringExport);
  audioEngine.seekFile(0);

  recorder.setSettings({ width: w, height: h, fps, bitrateMbps, format: formatPref });
  $('export-banner-label').textContent = '相容模式渲染匯出中…';

  const started = recorder.start({
    kind: 'file-export',
    audioStream: audioEngine.getRecordAudioStream(),
    bgColor: config.bgColor,
    filenameBase: audioEngine.fileName || 'wusper-dynamic',
    onFinish: ({ canceled, filename, sizeLabel, ext }) => {
      audioEngine.setFileLoop(preExportLoop);
      audioEngine.setExportMuted(false);
      updateSourceAndActionButtons();
      if (canceled) {
        showToast('已取消影片匯出', 'stopSquare');
      } else {
        showToast(`匯出完成 (${ext} · ${sizeLabel})：${filename}`, 'download');
      }
    },
    onError: (err) => {
      audioEngine.setFileLoop(preExportLoop);
      audioEngine.setExportMuted(false);
      updateSourceAndActionButtons();
      showToast(`匯出失敗：${err.message}`, 'stopSquare');
    }
  });

  if (started) {
    try {
      await audioEngine.audioEl.play();
    } catch {}
    updateSourceAndActionButtons();
  }
}

function cancelFileVideoExport() {
  if (offlineExporter.isExporting) {
    offlineExporter.cancel();
    return;
  }
  if (recorder.isRecording && recorder.recordingKind === 'file-export') {
    audioEngine.pauseFile();
    recorder.stop(true);
  }
}

// ---- MICROPHONE RECORDING (START / STOP & EXPORT) ----
async function startMicRecording() {
  if (recorder.isRecording) return;
  if (audioEngine.mode !== 'mic') {
    await activateMic();
    if (audioEngine.mode !== 'mic') return;
  }

  const [w, h] = $('export-res-select').value.split('x').map(Number);
  recorder.setSettings({
    width: w,
    height: h,
    fps: Number(document.querySelector('#fps-group .chip-btn.active')?.dataset.value || 60),
    bitrateMbps: Number($('ctrl-bitrate').value),
    format: $('export-format-select').value
  });

  if (isMobileViewport()) setDrawerOpen(false);

  const started = recorder.start({
    kind: 'mic',
    audioStream: audioEngine.getRecordAudioStream(),
    bgColor: config.bgColor,
    filenameBase: 'wusper-mic-recording',
    onFinish: ({ canceled, filename, sizeLabel, ext }) => {
      updateSourceAndActionButtons();
      if (!canceled) {
        showToast(`錄影已匯出 (${ext} · ${sizeLabel})：${filename}`, 'download');
      }
    },
    onError: (err) => {
      updateSourceAndActionButtons();
      showToast(`錄製發生錯誤：${err.message}`, 'stopSquare');
    }
  });

  if (started) {
    updateSourceAndActionButtons();
    showToast('開始錄製麥克風與律動畫面', 'recordDot');
  }
}

function stopMicRecordingAndExport() {
  if (recorder.isRecording && recorder.recordingKind === 'mic') {
    recorder.stop(false);
    showToast('正在封裝並匯出影片…', 'film');
  }
}

audioEngine.onFileEnded = () => {
  if (recorder.isRecording && recorder.recordingKind === 'file-export') {
    recorder.stop(false);
  } else {
    updateSourceAndActionButtons();
  }
};

// ---- SNAPSHOT PNG ----
function takeSnapshot() {
  const link = document.createElement('a');
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  link.download = `wusper-dynamic_${config.shape}_${ts}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
  showToast('已儲存高清 PNG 截圖', 'camera');
}

function toggleUiTheme() {
  const html = document.documentElement;
  const next = html.getAttribute('data-ui-theme') === 'dark' ? 'light' : 'dark';
  html.setAttribute('data-ui-theme', next);
  showToast(next === 'dark' ? 'UI 主題：極簡黑底' : 'UI 主題：極簡白底', 'contrast');
}

function toggleZen() {
  if (isMobileViewport()) setDrawerOpen(false);
  const isZen = $('app').classList.toggle('zen-mode');
  $('btn-exit-zen').classList.toggle('hidden', !isZen);
  setTimeout(resizeCanvas, 40);
}

// ---- EVENT BINDINGS ----
function bindEvents() {
  window.addEventListener('resize', () => {
    resizeCanvas();
    const drawerOpen = !$('control-drawer').classList.contains('collapsed');
    $('drawer-backdrop').classList.toggle('show', drawerOpen && isMobileViewport());
  });
  window.addEventListener('orientationchange', () => setTimeout(resizeCanvas, 120));
  window.visualViewport?.addEventListener('resize', resizeCanvas);

  // Idle actions
  $('idle-mic-btn').addEventListener('click', () => activateMic());
  $('idle-file-btn').addEventListener('click', () => $('audio-file-input').click());
  $('idle-demo-btn').addEventListener('click', async () => {
    currentSourceTab = 'demo';
    await audioEngine.startDemo();
    updateSourceAndActionButtons();
    showToast('已啟動內建示範音源', 'sparkles');
  });

  // Top source switcher
  $('src-mic-btn').addEventListener('click', () => activateMic());
  $('src-file-btn').addEventListener('click', () => {
    if (recorder.isRecording || offlineExporter.isExporting) return showToast('請先結束目前的錄製或匯出', 'stopSquare');
    currentSourceTab = 'file';
    audioEngine.stopMic();
    audioEngine.stopDemo();
    if (!fileLoaded) {
      $('audio-file-input').click();
    } else {
      audioEngine.mode = 'file';
    }
    updateSourceAndActionButtons();
  });
  $('src-demo-btn').addEventListener('click', async () => {
    if (recorder.isRecording || offlineExporter.isExporting) return showToast('請先結束目前的錄製或匯出', 'stopSquare');
    currentSourceTab = 'demo';
    await audioEngine.startDemo();
    updateSourceAndActionButtons();
  });

  // File input
  $('audio-file-input').addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) {
      handleAudioFile(e.target.files[0]);
      e.target.value = '';
    }
  });
  $('btn-open-file').addEventListener('click', () => $('audio-file-input').click());

  // Drag & Drop audio onto stage
  const stage = $('stage');
  const dropOverlay = $('drop-overlay');
  let dragDepth = 0;
  stage.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDepth++;
    dropOverlay.classList.add('show');
  });
  stage.addEventListener('dragover', (e) => e.preventDefault());
  stage.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dropOverlay.classList.remove('show');
  });
  stage.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    dropOverlay.classList.remove('show');
    const file = e.dataTransfer?.files?.[0];
    if (file) handleAudioFile(file);
  });

  // File transport
  $('btn-play-pause').addEventListener('click', () => {
    if (!fileLoaded) return $('audio-file-input').click();
    audioEngine.toggleFilePlay();
    updateSourceAndActionButtons();
  });
  $('btn-stop-audio').addEventListener('click', () => {
    if (!fileLoaded) return;
    audioEngine.seekFile(0);
    audioEngine.playFile();
    updateSourceAndActionButtons();
  });
  const seekEl = $('seek-slider');
  seekEl.addEventListener('pointerdown', () => { isSeeking = true; });
  seekEl.addEventListener('pointerup', () => { isSeeking = false; });
  seekEl.addEventListener('pointercancel', () => { isSeeking = false; });
  seekEl.addEventListener('change', () => { isSeeking = false; });
  seekEl.addEventListener('input', (e) => {
    const val = Number(e.target.value);
    $('time-current').textContent = formatTime(val);
    audioEngine.seekFile(val);
  });
  $('btn-loop').addEventListener('click', () => {
    fileLoop = !fileLoop;
    audioEngine.setFileLoop(fileLoop);
    $('btn-loop').classList.toggle('active', fileLoop);
    showToast(fileLoop ? '已開啟單曲循環' : '已關閉單曲循環', 'repeat');
  });
  $('btn-speed').addEventListener('click', () => {
    fileSpeedIndex = (fileSpeedIndex + 1) % SPEEDS.length;
    const rate = SPEEDS[fileSpeedIndex];
    audioEngine.setFileSpeed(rate);
    $('speed-label').textContent = `${rate.toFixed(rate % 1 === 0 ? 1 : 2)}x`;
  });
  $('btn-mute').addEventListener('click', () => {
    audioEngine.setMuted(!audioEngine.muted);
    setSlotIcon($('btn-mute').querySelector('.icon-slot'), audioEngine.muted ? 'volumeX' : 'volume2');
  });
  $('volume-slider').addEventListener('input', (e) => {
    audioEngine.setVolume(Number(e.target.value));
  });

  // Mic dock controls
  $('btn-mic-toggle').addEventListener('click', () => {
    if (audioEngine.mode === 'mic') {
      if (recorder.isRecording) stopMicRecordingAndExport();
      audioEngine.stopMic();
      updateSourceAndActionButtons();
      showToast('已停用麥克風', 'micOff');
    } else {
      activateMic();
    }
  });

  // Demo dock controls
  $('btn-demo-toggle').addEventListener('click', async () => {
    if (audioEngine.demoPlaying) {
      audioEngine.stopDemo();
      currentSourceTab = 'demo';
    } else {
      await audioEngine.startDemo();
    }
    updateSourceAndActionButtons();
  });
  document.querySelectorAll('[data-demo-pattern]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      document.querySelectorAll('[data-demo-pattern]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      await audioEngine.startDemo(btn.dataset.demoPattern);
      updateSourceAndActionButtons();
    });
  });
  $('btn-demo-mute').addEventListener('click', () => {
    audioEngine.setDemoMuted(!audioEngine.demoMuted);
    setSlotIcon($('btn-demo-mute').querySelector('.icon-slot'), audioEngine.demoMuted ? 'volumeX' : 'volume2');
  });
  $('demo-volume-slider').addEventListener('input', (e) => {
    audioEngine.setDemoVolume(Number(e.target.value));
  });

  // Export & Record buttons
  $('top-export-video-btn').addEventListener('click', startFileVideoExport);
  $('panel-export-video-btn').addEventListener('click', startFileVideoExport);
  $('top-cancel-export-btn').addEventListener('click', cancelFileVideoExport);
  $('panel-cancel-export-btn').addEventListener('click', cancelFileVideoExport);

  $('top-start-rec-btn').addEventListener('click', startMicRecording);
  $('dock-start-rec-btn').addEventListener('click', startMicRecording);
  $('panel-start-rec-btn').addEventListener('click', startMicRecording);

  $('top-stop-rec-btn').addEventListener('click', stopMicRecordingAndExport);
  $('dock-stop-rec-btn').addEventListener('click', stopMicRecordingAndExport);
  $('panel-stop-rec-btn').addEventListener('click', stopMicRecordingAndExport);

  // Utility buttons (Desktop + Mobile drawer header)
  const doRandomize = () => {
    config = randomVisualConfig(config);
    syncControlsToUI();
    showToast('已套用隨機視覺靈感', 'shuffle');
  };
  $('btn-snapshot').addEventListener('click', takeSnapshot);
  $('btn-panel-snapshot').addEventListener('click', takeSnapshot);
  $('mob-btn-snapshot').addEventListener('click', () => { setDrawerOpen(false); setTimeout(takeSnapshot, 60); });

  $('btn-randomize').addEventListener('click', doRandomize);
  $('mob-btn-randomize').addEventListener('click', doRandomize);

  $('btn-ui-theme').addEventListener('click', toggleUiTheme);
  $('mob-btn-theme').addEventListener('click', toggleUiTheme);

  $('btn-zen').addEventListener('click', toggleZen);
  $('mob-btn-zen').addEventListener('click', toggleZen);
  $('btn-exit-zen').addEventListener('click', toggleZen);

  $('btn-fullscreen').addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  });

  // Drawer open / close / backdrop
  $('btn-toggle-drawer').addEventListener('click', () => {
    const isCollapsed = $('control-drawer').classList.contains('collapsed');
    setDrawerOpen(isCollapsed);
  });
  $('btn-close-drawer').addEventListener('click', () => setDrawerOpen(false));
  $('drawer-backdrop').addEventListener('click', () => setDrawerOpen(false));

  // Drawer tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      $(`tab-${btn.dataset.tab}`).classList.add('active');
    });
  });

  // Chip groups
  document.querySelectorAll('#render-style-group .chip-btn').forEach((b) => {
    b.addEventListener('click', () => { config.renderStyle = b.dataset.value; syncControlsToUI(); });
  });
  document.querySelectorAll('#symmetry-group .chip-btn').forEach((b) => {
    b.addEventListener('click', () => { config.symmetry = b.dataset.value; syncControlsToUI(); });
  });
  document.querySelectorAll('#fft-group .chip-btn').forEach((b) => {
    b.addEventListener('click', () => { config.fftSize = Number(b.dataset.value); syncControlsToUI(); });
  });
  document.querySelectorAll('#fps-group .chip-btn').forEach((b) => {
    b.addEventListener('click', () => {
      document.querySelectorAll('#fps-group .chip-btn').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
    });
  });

  // Sliders
  const bindSlider = (id, key, transform = Number) => {
    $(id).addEventListener('input', (e) => {
      config[key] = transform(e.target.value);
      syncControlsToUI();
    });
  };
  bindSlider('ctrl-gain', 'gain');
  bindSlider('ctrl-smoothing', 'smoothing');
  bindSlider('ctrl-bass', 'bass');
  bindSlider('ctrl-mid', 'mid');
  bindSlider('ctrl-treble', 'treble');
  bindSlider('ctrl-density', 'density', (v) => Math.round(Number(v)));
  bindSlider('ctrl-scale', 'scale');
  bindSlider('ctrl-rotation', 'rotation');
  bindSlider('ctrl-lineWidth', 'lineWidth');
  bindSlider('ctrl-beatPulse', 'beatPulse');
  bindSlider('ctrl-trail', 'trail');
  bindSlider('ctrl-glow', 'glow', (v) => Math.round(Number(v)));
  bindSlider('ctrl-shake', 'shake');
  bindSlider('ctrl-bgOpacity', 'bgOpacity');

  $('export-format-select').addEventListener('change', (e) => {
    recorder.setSettings({ format: e.target.value });
    // Use mobile-friendly 720p 30fps default on phones to keep hardware encoders rock-solid
  if (isMobileViewport()) {
    $('export-res-select').value = '1280x720';
    $('ctrl-bitrate').value = '8';
    $('val-bitrate').textContent = '8 Mbps';
    document.querySelectorAll('#fps-group .chip-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.value === '30');
    });
  }
  $('codec-info-text').textContent = `輸出編碼：${recorder.mimeInfo.label}`;
  });

  $('ctrl-bitrate').addEventListener('input', (e) => {
    $('val-bitrate').textContent = `${e.target.value} Mbps`;
  });

  // Custom colors
  ['ctrl-color1', 'ctrl-color2', 'ctrl-bgColor'].forEach((id) => {
    $(id).addEventListener('input', () => {
      config.color1 = $('ctrl-color1').value;
      config.color2 = $('ctrl-color2').value;
      config.bgColor = $('ctrl-bgColor').value;
      config.rainbow = false;
      config.palette = 'custom';
      syncControlsToUI();
    });
  });

  $('ctrl-hud-title').addEventListener('input', (e) => {
    config.hudTitle = e.target.value;
  });

  // Toggle rows
  const bindToggle = (id, onToggle) => {
    $(id).addEventListener('click', () => {
      const next = $(id).dataset.active !== 'true';
      $(id).dataset.active = String(next);
      onToggle(next);
    });
  };
  bindToggle('toggle-bg-grid', (v) => { config.bgGrid = v; });
  bindToggle('toggle-peak-caps', (v) => { config.peakCaps = v; });
  bindToggle('toggle-hud', (v) => { config.showHud = v; });
  bindToggle('toggle-mute-export', (v) => {
    muteDuringExport = v;
    if (recorder.isRecording && recorder.recordingKind === 'file-export') {
      audioEngine.setExportMuted(v);
    }
  });

  const restartMicIfActive = () => {
    if (audioEngine.mode === 'mic' && !recorder.isRecording) activateMic(true);
  };
  bindToggle('toggle-echo', restartMicIfActive);
  bindToggle('toggle-noise', restartMicIfActive);
  bindToggle('toggle-agc', restartMicIfActive);
  $('mic-device-select').addEventListener('change', restartMicIfActive);

  // Custom Logo & Background Image (with URL cleanup)
  $('btn-upload-logo').addEventListener('click', () => $('logo-file-input').click());
  $('logo-file-input').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (logoObjUrl) URL.revokeObjectURL(logoObjUrl);
    logoObjUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      renderer.setLogoImage(img);
      showToast('已套用中心 Logo 圖片', 'disc');
    };
    img.src = logoObjUrl;
    e.target.value = '';
  });
  $('btn-clear-logo').addEventListener('click', () => {
    if (logoObjUrl) { URL.revokeObjectURL(logoObjUrl); logoObjUrl = null; }
    renderer.setLogoImage(null);
    showToast('已移除中心 Logo', 'trash');
  });

  $('btn-upload-bg').addEventListener('click', () => $('bg-file-input').click());
  $('bg-file-input').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (bgObjUrl) URL.revokeObjectURL(bgObjUrl);
    bgObjUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      renderer.setBgImage(img);
      showToast('已套用自訂背景圖片', 'image');
    };
    img.src = bgObjUrl;
    e.target.value = '';
  });
  $('btn-clear-bg').addEventListener('click', () => {
    if (bgObjUrl) { URL.revokeObjectURL(bgObjUrl); bgObjUrl = null; }
    renderer.setBgImage(null);
    showToast('已移除背景圖片', 'trash');
  });

  // Export / Import JSON config & Reset
  $('btn-export-json').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wusper-dynamic-preset_${config.shape}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    showToast('已匯出 JSON 設定檔', 'download');
  });
  $('btn-import-json').addEventListener('click', () => $('json-file-input').click());
  $('json-file-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      config = { ...DEFAULT_CONFIG, ...parsed };
      syncControlsToUI();
      showToast('已成功匯入設定檔', 'upload');
    } catch {
      showToast('JSON 設定檔格式錯誤', 'stopSquare');
    }
    e.target.value = '';
  });
  $('btn-reset-all').addEventListener('click', () => {
    config = { ...DEFAULT_CONFIG };
    if (logoObjUrl) { URL.revokeObjectURL(logoObjUrl); logoObjUrl = null; }
    if (bgObjUrl) { URL.revokeObjectURL(bgObjUrl); bgObjUrl = null; }
    renderer.setLogoImage(null);
    renderer.setBgImage(null);
    syncControlsToUI();
    showToast('已重設所有參數為預設值', 'rotateCcw');
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (currentSourceTab === 'file' && fileLoaded) {
        audioEngine.toggleFilePlay();
        updateSourceAndActionButtons();
      } else if (currentSourceTab === 'demo') {
        $('btn-demo-toggle').click();
      }
    } else if (e.key === 'Escape' && isMobileViewport()) {
      setDrawerOpen(false);
    } else if (e.key.toLowerCase() === 'h') {
      toggleZen();
    } else if (e.key.toLowerCase() === 'f') {
      $('btn-fullscreen').click();
    } else if (e.key.toLowerCase() === 'r') {
      doRandomize();
    } else if (e.key.toLowerCase() === 's') {
      takeSnapshot();
    } else if (e.key.toLowerCase() === 'm') {
      activateMic();
    }
  });
}

// ---- MAIN ANIMATION LOOP (Single-pass during export + try/catch error boundary) ----
let lastFrameTime = performance.now();
let lastTelemetryUpdate = 0;

function blitExportToPreview() {
  const ew = recorder.width;
  const eh = recorder.height;
  ctx.fillStyle = config.bgColor;
  ctx.fillRect(0, 0, viewW, viewH);
  const scale = Math.min(viewW / ew, viewH / eh);
  const dw = ew * scale;
  const dh = eh * scale;
  const dx = (viewW - dw) * 0.5;
  const dy = (viewH - dh) * 0.5;
  ctx.drawImage(recorder.exportCanvas, dx, dy, dw, dh);
}

function loop(now) {
  requestAnimationFrame(loop);

  try {
    const dt = (now - lastFrameTime) / 1000;
    lastFrameTime = now;
    if (offlineExporter.isExporting) return;

    const audio = audioEngine.analyze(config);
    renderer.update(dt, audio, config);

    const trackTitle =
      audioEngine.mode === 'file' && audioEngine.fileName ? audioEngine.fileName :
      audioEngine.mode === 'mic' ? 'LIVE MICROPHONE' :
      audioEngine.mode === 'demo' ? 'DEMO SYNTHESIZER' :
      'WUSPER DYNAMIC';

    const timeLabel =
      audioEngine.mode === 'file' && audioEngine.audioEl
        ? `${formatTime(audioEngine.audioEl.currentTime)} / ${formatTime(audioEngine.audioEl.duration)}`
        : '';

    if (recorder.isRecording || offlineExporter.isExporting) {
      // Single-pass render to export canvas, then fast GPU blit to preview (eliminates 2x freeze)
      renderer.render(recorder.exportCtx, recorder.width, recorder.height, audio, config, {
        title: trackTitle,
        timeLabel,
        isExport: true
      });
      blitExportToPreview();
    } else {
      renderer.render(ctx, viewW, viewH, audio, config, {
        title: trackTitle,
        timeLabel,
        isExport: false
      });
    }

    if (now - lastTelemetryUpdate > 80) {
      lastTelemetryUpdate = now;

      $('status-bpm').textContent = audio.bpm > 0 ? `${audio.bpm} BPM` : '-- BPM';
      $('status-db').textContent = Number.isFinite(audio.rmsDb) ? `${audio.rmsDb.toFixed(1)} dB` : '-∞ dB';

      if (audioEngine.mode === 'mic') {
        const pct = Math.min(100, Math.round(audio.rms * 280));
        $('mic-meter-fill').style.width = `${pct}%`;
      }

      if (recorder.isRecording && recorder.recordingKind === 'mic') {
        $('mic-rec-time-text').textContent = formatTime(recorder.getElapsedSeconds());
      }

      if (fileLoaded && audioEngine.audioEl) {
        const cur = audioEngine.audioEl.currentTime || 0;
        const dur = audioEngine.audioEl.duration || 0;
        if (!isSeeking) {
          $('seek-slider').value = String(cur);
          $('time-current').textContent = formatTime(cur);
        }
        if (recorder.isRecording && recorder.recordingKind === 'file-export' && dur > 0) {
          const pct = Math.min(100, Math.round((cur / dur) * 100));
          $('export-progress-fill').style.width = `${pct}%`;
          $('export-banner-pct').textContent = `${pct}%`;
          $('export-banner-time').textContent = `${formatTime(cur)} / ${formatTime(dur)}`;
          $('top-export-progress-label').textContent = `取消 ${pct}%`;
        }
      }
    }
  } catch (err) {
    console.error('[Wusper Dynamic] Render frame error:', err);
  }
}

// ---- BOOT ----
function init() {
  buildDynamicControls();
  syncControlsToUI();
  bindEvents();
  // Start drawer collapsed on mobile so it never blocks the stage!
  setDrawerOpen(!isMobileViewport());
  resizeCanvas();
  // Use mobile-friendly 720p 30fps default on phones to keep hardware encoders rock-solid
  if (isMobileViewport()) {
    $('export-res-select').value = '1280x720';
    $('ctrl-bitrate').value = '8';
    $('val-bitrate').textContent = '8 Mbps';
    document.querySelectorAll('#fps-group .chip-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.value === '30');
    });
  }
  $('codec-info-text').textContent = `輸出編碼：${recorder.mimeInfo.label}`;
  updateSourceAndActionButtons();
  requestAnimationFrame(loop);
}

init();
