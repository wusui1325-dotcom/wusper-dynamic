// Web Audio API Engine: Live Microphone, Imported Audio File, Procedural Demo Synth
// Hardened against GC pauses, mobile autoplay quirks, background-tab node pileup, and hung file loads.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.analyser = null;
    this.recordDest = null;
    this.monitorGain = null;

    this.mode = 'idle'; // 'idle' | 'mic' | 'file' | 'demo'

    // Mic state
    this.micStream = null;
    this.micSource = null;
    this.micOptions = {
      deviceId: 'default',
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false
    };

    // File state
    this.audioEl = null;
    this.fileSource = null;
    this.fileObjectUrl = null;
    this.fileName = '';
    this.currentFile = null;
    this.volume = 0.9;
    this.muted = false;
    this.exportMuted = false;

    // Demo synth state (reuses pre-baked noise buffer to avoid GC stalls)
    this.demoTimer = null;
    this.demoStep = 0;
    this.demoPattern = 'electronic';
    this.demoPlaying = false;
    this.demoVolume = 0.6;
    this.demoMuted = false;
    this.demoMaster = null;
    this.noiseBuffer = null;

    // Analysis buffers
    this.fftSize = 2048;
    this.smoothing = 0.78;
    this.freqData = new Uint8Array(this.fftSize / 2);
    this.timeData = new Uint8Array(this.fftSize);
    this.peakCaps = new Float32Array(256);

    // Beat / BPM telemetry
    this.energyHistory = [];
    this.lastBeatTime = 0;
    this.beatIntervals = [];
    this.bpm = 0;
    this.beatEnvelope = 0;
    this.rmsDb = -Infinity;

    // Callbacks
    this.onFileEnded = null;
  }

  async ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = this.fftSize;
      this.analyser.smoothingTimeConstant = this.smoothing;

      this.recordDest = this.ctx.createMediaStreamDestination();
      this.monitorGain = this.ctx.createGain();
      this.monitorGain.gain.value = this.volume;
      this.monitorGain.connect(this.ctx.destination);

      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      this.timeData = new Uint8Array(this.analyser.fftSize);

      // Pre-bake 0.15s white noise buffer once for percussion synth
      const len = Math.floor(this.ctx.sampleRate * 0.15);
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.3));
      }
    }
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {}
    }
  }

  setFFTSize(size) {
    if (this.fftSize === size) return;
    this.fftSize = size;
    if (this.analyser) {
      this.analyser.fftSize = size;
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      this.timeData = new Uint8Array(this.analyser.fftSize);
    }
  }

  setSmoothing(val) {
    this.smoothing = val;
    if (this.analyser) {
      this.analyser.smoothingTimeConstant = val;
    }
  }

  getRecordAudioStream() {
    if (!this.ctx) this.ensureContext();
    return this.recordDest ? this.recordDest.stream : null;
  }

  // ---- MICROPHONE ----
  async listMicrophones() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'audioinput');
  }

  async startMic(options = {}) {
    await this.ensureContext();
    this.stopDemo();
    this.pauseFile();
    this.stopMic();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('此瀏覽器或非 HTTPS 環境不支援麥克風存取');
    }

    this.micOptions = { ...this.micOptions, ...options };
    const constraints = {
      audio: {
        echoCancellation: this.micOptions.echoCancellation,
        noiseSuppression: this.micOptions.noiseSuppression,
        autoGainControl: this.micOptions.autoGainControl
      }
    };
    if (this.micOptions.deviceId && this.micOptions.deviceId !== 'default') {
      constraints.audio.deviceId = { ideal: this.micOptions.deviceId };
    }

    this.micStream = await navigator.mediaDevices.getUserMedia(constraints);
    this.micSource = this.ctx.createMediaStreamSource(this.micStream);
    // Connect mic ONLY to analyser and recordDest (prevents speaker feedback)
    this.micSource.connect(this.analyser);
    this.micSource.connect(this.recordDest);
    this.mode = 'mic';
    return this.micStream;
  }

  stopMic() {
    if (this.micSource) {
      try { this.micSource.disconnect(); } catch {}
      this.micSource = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => {
        try { t.stop(); } catch {}
      });
      this.micStream = null;
    }
    if (this.mode === 'mic') {
      this.mode = 'idle';
    }
  }

  // ---- IMPORTED AUDIO FILE ----
  async loadFile(file) {
    await this.ensureContext();
    this.stopMic();
    this.stopDemo();

    const oldUrl = this.fileObjectUrl;

    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.crossOrigin = 'anonymous';
      this.audioEl.preload = 'auto';
      this.audioEl.playsInline = true;
      this.audioEl.setAttribute('playsinline', '');
      this.audioEl.addEventListener('ended', () => {
        if (typeof this.onFileEnded === 'function') {
          this.onFileEnded();
        }
      });
      this.fileSource = this.ctx.createMediaElementSource(this.audioEl);
      this.fileSource.connect(this.analyser);
      this.fileSource.connect(this.recordDest);
      this.fileSource.connect(this.monitorGain);
    }

    this.currentFile = file;
    this.fileObjectUrl = URL.createObjectURL(file);
    this.fileName = file.name.replace(/\.[^/.]+$/, '');
    this.audioEl.src = this.fileObjectUrl;
    this.audioEl.load();

    if (oldUrl) {
      setTimeout(() => URL.revokeObjectURL(oldUrl), 1000);
    }

    await new Promise((resolve, reject) => {
      if (this.audioEl.readyState >= 1) return resolve();
      const timeout = setTimeout(() => {
        cleanup();
        reject(new Error('讀取音訊檔逾時，請確認檔案格式'));
      }, 12000);
      const cleanup = () => {
        clearTimeout(timeout);
        this.audioEl.removeEventListener('loadedmetadata', onLoaded);
        this.audioEl.removeEventListener('error', onErr);
      };
      const onLoaded = () => { cleanup(); resolve(); };
      const onErr = () => { cleanup(); reject(new Error('無法解碼此音訊檔案')); };
      this.audioEl.addEventListener('loadedmetadata', onLoaded);
      this.audioEl.addEventListener('error', onErr);
    });

    this.mode = 'file';
    this.applyMonitorGain();
    try {
      await this.audioEl.play();
    } catch {
      // Mobile browsers may require tapping play button explicitly
    }
    return { name: this.fileName, duration: this.audioEl.duration };
  }

  async playFile() {
    if (!this.audioEl || !this.audioEl.src) return;
    await this.ensureContext();
    this.stopMic();
    this.stopDemo();
    this.mode = 'file';
    this.applyMonitorGain();
    try {
      await this.audioEl.play();
    } catch {}
  }

  pauseFile() {
    if (this.audioEl && !this.audioEl.paused) {
      this.audioEl.pause();
    }
  }

  toggleFilePlay() {
    if (!this.audioEl || !this.audioEl.src) return false;
    if (this.audioEl.paused) {
      this.playFile();
      return true;
    } else {
      this.pauseFile();
      return false;
    }
  }

  seekFile(seconds) {
    if (!this.audioEl || !Number.isFinite(this.audioEl.duration)) return;
    this.audioEl.currentTime = Math.max(0, Math.min(seconds, this.audioEl.duration));
  }

  setFileLoop(loop) {
    if (this.audioEl) this.audioEl.loop = loop;
  }

  setFileSpeed(rate) {
    if (this.audioEl) this.audioEl.playbackRate = rate;
  }

  setVolume(val) {
    this.volume = val;
    this.applyMonitorGain();
  }

  setMuted(muted) {
    this.muted = muted;
    this.applyMonitorGain();
  }

  setExportMuted(muted) {
    this.exportMuted = muted;
    this.applyMonitorGain();
  }

  applyMonitorGain() {
    if (!this.monitorGain || !this.ctx) return;
    const isFileMuted = this.muted || this.exportMuted;
    const target = this.mode === 'demo'
      ? (this.demoMuted ? 0 : this.demoVolume)
      : (isFileMuted ? 0 : this.volume);
    this.monitorGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
  }

  // ---- PROCEDURAL DEMO SYNTH ----
  async startDemo(pattern = this.demoPattern) {
    await this.ensureContext();
    this.stopMic();
    this.pauseFile();
    this.stopDemo();

    this.demoPattern = pattern;
    this.mode = 'demo';
    this.demoPlaying = true;
    this.demoStep = 0;

    if (!this.demoMaster) {
      this.demoMaster = this.ctx.createGain();
      this.demoMaster.gain.value = 0.75;
      this.demoMaster.connect(this.analyser);
      this.demoMaster.connect(this.recordDest);
      this.demoMaster.connect(this.monitorGain);
    }
    this.applyMonitorGain();

    const stepMs = pattern === 'dnb' ? 92 : pattern === 'ambient' ? 220 : 120;
    const tick = () => {
      if (!this.demoPlaying || this.mode !== 'demo') return;
      if (document.hidden || !this.ctx || this.ctx.state !== 'running') return;
      this.triggerDemoStep(this.demoStep++);
    };
    tick();
    this.demoTimer = setInterval(tick, stepMs);
  }

  stopDemo() {
    this.demoPlaying = false;
    if (this.demoTimer) {
      clearInterval(this.demoTimer);
      this.demoTimer = null;
    }
    if (this.mode === 'demo') {
      this.mode = 'idle';
    }
  }

  setDemoVolume(val) {
    this.demoVolume = val;
    this.applyMonitorGain();
  }

  setDemoMuted(muted) {
    this.demoMuted = muted;
    this.applyMonitorGain();
  }

  triggerDemoStep(step) {
    const t = this.ctx.currentTime;
    const p = this.demoPattern;

    // Kick drum
    const kickHits = p === 'dnb' ? [0, 10] : p === 'ambient' ? [0, 8] : [0, 4, 8, 12];
    if (kickHits.includes(step % 16)) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p === 'ambient' ? 95 : 155, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.14);
      g.gain.setValueAtTime(p === 'ambient' ? 0.55 : 0.9, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g);
      g.connect(this.demoMaster);
      osc.start(t);
      osc.stop(t + 0.25);
    }

    // Snare / Clap (reusing pre-baked noise buffer)
    const snareHits = p === 'dnb' || p === 'electronic' ? [4, 12] : [];
    if (this.noiseBuffer && snareHits.includes(step % 16)) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.value = 1800;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.42, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      src.connect(flt);
      flt.connect(g);
      g.connect(this.demoMaster);
      src.start(t);
      src.stop(t + 0.13);
    }

    // Hi-hat (reusing pre-baked noise buffer)
    if (this.noiseBuffer && p !== 'ambient' && (step % 2 === 1 || p === 'dnb')) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'highpass';
      flt.frequency.value = 6500;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(step % 4 === 2 ? 0.22 : 0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
      src.connect(flt);
      flt.connect(g);
      g.connect(this.demoMaster);
      src.start(t);
      src.stop(t + 0.045);
    }

    // Melodic Synth / Bassline
    const scale =
      p === 'ambient' ? [220, 261.63, 329.63, 392, 440, 523.25] :
      p === 'dnb' ? [110, 130.81, 146.83, 164.81, 220, 261.63, 329.63, 440] :
      [130.81, 164.81, 196.0, 246.94, 261.63, 329.63, 392.0, 523.25];
    const noteFreq = scale[(step * 3 + Math.floor(step / 8)) % scale.length];

    const osc = this.ctx.createOscillator();
    const flt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = p === 'ambient' ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(noteFreq, t);
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(p === 'ambient' ? 950 : 2400, t);
    flt.frequency.exponentialRampToValueAtTime(360, t + (p === 'ambient' ? 0.65 : 0.18));

    const dur = p === 'ambient' ? 0.72 : 0.19;
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(p === 'ambient' ? 0.24 : 0.2, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(flt);
    flt.connect(g);
    g.connect(this.demoMaster);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  // ---- REALTIME ANALYSIS FRAME ----
  analyze(config) {
    const hasActiveSource =
      Boolean(this.analyser) &&
      (this.mode === 'mic' ||
        (this.mode === 'file' && this.audioEl && !this.audioEl.paused) ||
        (this.mode === 'demo' && this.demoPlaying));

    if (hasActiveSource) {
      this.analyser.getByteFrequencyData(this.freqData);
      this.analyser.getByteTimeDomainData(this.timeData);
    } else {
      for (let i = 0; i < this.freqData.length; i++) {
        this.freqData[i] = (this.freqData[i] * 0.9) | 0;
      }
      this.timeData.fill(128);
    }

    const len = this.freqData.length;
    const gain = config.gain;
    const bassW = config.bass;
    const midW = config.mid;
    const trebleW = config.treble;

    const bassEnd = Math.max(2, Math.floor(len * 0.08));
    const midEnd = Math.max(bassEnd + 2, Math.floor(len * 0.35));
    const trebleEnd = Math.max(midEnd + 2, Math.floor(len * 0.85));

    let bassSum = 0, midSum = 0, trebleSum = 0;
    for (let i = 0; i < bassEnd; i++) bassSum += this.freqData[i];
    for (let i = bassEnd; i < midEnd; i++) midSum += this.freqData[i];
    for (let i = midEnd; i < trebleEnd; i++) trebleSum += this.freqData[i];

    const bass = Math.min(1.8, (bassSum / (bassEnd * 255)) * gain * bassW);
    const mid = Math.min(1.8, (midSum / ((midEnd - bassEnd) * 255)) * gain * midW);
    const treble = Math.min(1.8, (trebleSum / ((trebleEnd - midEnd) * 255)) * gain * trebleW);
    const energy = bass * 0.5 + mid * 0.35 + treble * 0.15;

    let sq = 0;
    for (let i = 0; i < this.timeData.length; i++) {
      const n = (this.timeData[i] - 128) / 128;
      sq += n * n;
    }
    const rms = Math.sqrt(sq / this.timeData.length);
    this.rmsDb = rms > 0.0001 ? Math.max(-60, 20 * Math.log10(rms)) : -Infinity;

    const now = performance.now();
    this.energyHistory.push(bass);
    if (this.energyHistory.length > 42) this.energyHistory.shift();
    let histSum = 0;
    for (let i = 0; i < this.energyHistory.length; i++) histSum += this.energyHistory[i];
    const avgBass = histSum / this.energyHistory.length;

    let isBeat = false;
    if (hasActiveSource && bass > Math.max(0.28, avgBass * 1.32) && now - this.lastBeatTime > 240) {
      isBeat = true;
      const dt = now - this.lastBeatTime;
      this.lastBeatTime = now;
      if (dt > 250 && dt < 1500) {
        this.beatIntervals.push(dt);
        if (this.beatIntervals.length > 12) this.beatIntervals.shift();
        let dtSum = 0;
        for (let i = 0; i < this.beatIntervals.length; i++) dtSum += this.beatIntervals[i];
        this.bpm = Math.round(60000 / (dtSum / this.beatIntervals.length));
      }
      this.beatEnvelope = 1.0;
    } else {
      this.beatEnvelope *= 0.88;
    }

    const count = config.density;
    if (!this._bins || this._bins.length !== count) {
      this._bins = new Float32Array(count);
    }
    const bins = this._bins;
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const idx = Math.min(len - 1, Math.floor(Math.pow(t, 1.55) * (len * 0.72)));
      const weight = t < 0.22 ? bassW : t < 0.62 ? midW : trebleW;
      const val = Math.min(1.6, (this.freqData[idx] / 255) * gain * weight);
      bins[i] = val;

      if (i < this.peakCaps.length) {
        if (val > this.peakCaps[i]) this.peakCaps[i] = val;
        else this.peakCaps[i] = Math.max(0, this.peakCaps[i] - 0.012);
      }
    }

    return {
      active: hasActiveSource,
      bins,
      peakCaps: this.peakCaps,
      timeData: this.timeData,
      bass,
      mid,
      treble,
      energy,
      isBeat,
      beat: this.beatEnvelope,
      bpm: this.bpm,
      rms,
      rmsDb: this.rmsDb
    };
  }
}
