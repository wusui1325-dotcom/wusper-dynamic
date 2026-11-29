// Ultra-Fast Offline (Faster-Than-Realtime) MP4 Video Exporter
// Uses WebCodecs (VideoEncoder H.264 + AudioEncoder AAC) + mp4-muxer + in-JS Radix-2 FFT
// Renders completely offscreen at maximum CPU/GPU speed without playing audio or blocking preview.

import { Muxer, ArrayBufferTarget } from './vendor/mp4-muxer.mjs?v=20261129-5';
import { VisualizerRenderer } from './visualizers.js?v=20261129-5';

// Fast iterative in-place Radix-2 Cooley-Tukey FFT
function fftRadix2(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let tmp = re[i]; re[i] = re[j]; re[j] = tmp;
      tmp = im[i]; im[i] = im[j]; im[j] = tmp;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (-2 * Math.PI) / len;
    const wCos = Math.cos(ang);
    const wSin = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curCos = 1;
      let curSin = 0;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * curCos - im[i + j + half] * curSin;
        const vIm = re[i + j + half] * curSin + im[i + j + half] * curCos;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextCos = curCos * wCos - curSin * wSin;
        curSin = curCos * wSin + curSin * wCos;
        curCos = nextCos;
      }
    }
  }
}

class OfflineAudioAnalyzer {
  constructor(audioBuffer, config) {
    this.sampleRate = audioBuffer.sampleRate;
    this.duration = audioBuffer.duration;
    this.fftSize = Math.min(4096, Math.max(256, config.fftSize || 2048));
    this.halfFft = this.fftSize >> 1;

    // Mix down to mono Float32Array for fast FFT analysis
    const len = audioBuffer.length;
    const ch0 = audioBuffer.getChannelData(0);
    if (audioBuffer.numberOfChannels > 1) {
      const ch1 = audioBuffer.getChannelData(1);
      this.mono = new Float32Array(len);
      for (let i = 0; i < len; i++) this.mono[i] = (ch0[i] + ch1[i]) * 0.5;
    } else {
      this.mono = ch0;
    }

    // Precompute Hann window
    this.hann = new Float32Array(this.fftSize);
    for (let i = 0; i < this.fftSize; i++) {
      this.hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (this.fftSize - 1)));
    }

    this.re = new Float32Array(this.fftSize);
    this.im = new Float32Array(this.fftSize);
    this.smoothMag = new Float32Array(this.halfFft);
    this.freqData = new Uint8Array(this.halfFft);
    this.timeData = new Uint8Array(this.fftSize);
    this.peakCaps = new Float32Array(256);
    this.bins = new Float32Array(config.density);

    this.energyHistory = [];
    this.lastBeatMs = -1000;
    this.beatIntervals = [];
    this.bpm = 0;
    this.beatEnvelope = 0;
  }

  analyzeAt(timeSec, config) {
    const n = this.fftSize;
    const half = this.halfFft;
    const startSample = Math.floor(timeSec * this.sampleRate);
    const mono = this.mono;
    const totalSamples = mono.length;

    let sq = 0;
    for (let i = 0; i < n; i++) {
      const idx = startSample + i;
      const sample = idx >= 0 && idx < totalSamples ? mono[idx] : 0;
      this.re[i] = sample * this.hann[i];
      this.im[i] = 0;
      this.timeData[i] = Math.max(0, Math.min(255, Math.round(sample * 128 + 128)));
      sq += sample * sample;
    }

    fftRadix2(this.re, this.im);

    // Convert FFT magnitudes to dB -> 0..255 matching Web Audio AnalyserNode (-100 dB .. -30 dB)
    const smoothing = Math.max(0, Math.min(0.96, config.smoothing));
    const invN = 1 / n;
    for (let i = 0; i < half; i++) {
      const mag = Math.sqrt(this.re[i] * this.re[i] + this.im[i] * this.im[i]) * invN;
      const sm = smoothing * this.smoothMag[i] + (1 - smoothing) * mag;
      this.smoothMag[i] = sm;
      const db = sm > 1e-7 ? 20 * Math.log10(sm) : -100;
      const norm = (db + 96) / 68; // maps -96dB.. -28dB -> 0..1
      this.freqData[i] = norm <= 0 ? 0 : norm >= 1 ? 255 : (norm * 255) | 0;
    }

    const gain = config.gain;
    const bassW = config.bass;
    const midW = config.mid;
    const trebleW = config.treble;

    const bassEnd = Math.max(2, Math.floor(half * 0.08));
    const midEnd = Math.max(bassEnd + 2, Math.floor(half * 0.35));
    const trebleEnd = Math.max(midEnd + 2, Math.floor(half * 0.85));

    let bassSum = 0, midSum = 0, trebleSum = 0;
    for (let i = 0; i < bassEnd; i++) bassSum += this.freqData[i];
    for (let i = bassEnd; i < midEnd; i++) midSum += this.freqData[i];
    for (let i = midEnd; i < trebleEnd; i++) trebleSum += this.freqData[i];

    const bass = Math.min(1.8, (bassSum / (bassEnd * 255)) * gain * bassW);
    const mid = Math.min(1.8, (midSum / ((midEnd - bassEnd) * 255)) * gain * midW);
    const treble = Math.min(1.8, (trebleSum / ((trebleEnd - midEnd) * 255)) * gain * trebleW);
    const energy = bass * 0.5 + mid * 0.35 + treble * 0.15;

    const rms = Math.sqrt(sq / n);
    const rmsDb = rms > 0.0001 ? Math.max(-60, 20 * Math.log10(rms)) : -Infinity;

    const nowMs = timeSec * 1000;
    this.energyHistory.push(bass);
    if (this.energyHistory.length > 42) this.energyHistory.shift();
    let histSum = 0;
    for (let i = 0; i < this.energyHistory.length; i++) histSum += this.energyHistory[i];
    const avgBass = histSum / this.energyHistory.length;

    let isBeat = false;
    if (bass > Math.max(0.28, avgBass * 1.32) && nowMs - this.lastBeatMs > 240) {
      isBeat = true;
      const dt = nowMs - this.lastBeatMs;
      this.lastBeatMs = nowMs;
      if (dt > 250 && dt < 1500) {
        this.beatIntervals.push(dt);
        if (this.beatIntervals.length > 12) this.beatIntervals.shift();
        let s = 0;
        for (let i = 0; i < this.beatIntervals.length; i++) s += this.beatIntervals[i];
        this.bpm = Math.round(60000 / (s / this.beatIntervals.length));
      }
      this.beatEnvelope = 1.0;
    } else {
      this.beatEnvelope *= 0.88;
    }

    const count = config.density;
    if (this.bins.length !== count) this.bins = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const idx = Math.min(half - 1, Math.floor(Math.pow(t, 1.55) * (half * 0.72)));
      const weight = t < 0.22 ? bassW : t < 0.62 ? midW : trebleW;
      const val = Math.min(1.6, (this.freqData[idx] / 255) * gain * weight);
      this.bins[i] = val;
      if (i < this.peakCaps.length) {
        if (val > this.peakCaps[i]) this.peakCaps[i] = val;
        else this.peakCaps[i] = Math.max(0, this.peakCaps[i] - 0.012);
      }
    }

    return {
      active: true,
      bins: this.bins,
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
      rmsDb
    };
  }
}

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export class OfflineVideoExporter {
  constructor() {
    this.isExporting = false;
    this._canceled = false;
  }

  async probeSupport(width, height, fps, bitrateMbps, sampleRate = 48000, channels = 2) {
    if (typeof VideoEncoder === 'undefined' || typeof AudioEncoder === 'undefined' || typeof VideoFrame === 'undefined' || typeof AudioData === 'undefined') {
      return { supported: false, reason: '瀏覽器不支援 WebCodecs API' };
    }

    const evenW = Math.max(2, width & ~1);
    const evenH = Math.max(2, height & ~1);
    const videoCodecs = ['avc1.64002a', 'avc1.640033', 'avc1.4d002a', 'avc1.420028', 'avc1.42001f'];
    let chosenVideo = null;

    for (const codec of videoCodecs) {
      const cfg = {
        codec,
        width: evenW,
        height: evenH,
        bitrate: bitrateMbps * 1_000_000,
        framerate: fps,
        avc: { format: 'avc' }
      };
      try {
        const res = await VideoEncoder.isConfigSupported(cfg);
        if (res.supported) {
          chosenVideo = cfg;
          break;
        }
      } catch {}
    }

    if (!chosenVideo) {
      return { supported: false, reason: '硬體/瀏覽器不支援 H.264 離線編碼' };
    }

    const audioCfg = {
      codec: 'mp4a.40.2',
      numberOfChannels: Math.min(2, Math.max(1, channels)),
      sampleRate,
      bitrate: 192_000
    };
    let audioOk = false;
    try {
      const res = await AudioEncoder.isConfigSupported(audioCfg);
      audioOk = Boolean(res.supported);
    } catch {}

    if (!audioOk) {
      return { supported: false, reason: '瀏覽器不支援 AAC 離線音訊編碼' };
    }

    return { supported: true, videoConfig: chosenVideo, audioConfig: audioCfg };
  }

  cancel() {
    this._canceled = true;
  }

  async export({
    audioFile,
    audioCtx,
    config,
    width,
    height,
    fps,
    bitrateMbps,
    logoImage,
    bgImage,
    title,
    onProgress
  }) {
    if (this.isExporting) throw new Error('已有匯出工作進行中');
    this.isExporting = true;
    this._canceled = false;

    const evenW = Math.max(2, width & ~1);
    const evenH = Math.max(2, height & ~1);

    let videoEncoder = null;
    let audioEncoder = null;

    try {
      onProgress?.({ stage: 'decode', pct: 0, text: '正在解碼音訊檔…' });
      const arrayBuf = await audioFile.arrayBuffer();
      if (this._canceled) return { canceled: true };

      const audioBuffer = await audioCtx.decodeAudioData(arrayBuf.slice(0));
      if (this._canceled) return { canceled: true };

      const sampleRate = audioBuffer.sampleRate;
      const numChannels = Math.min(2, audioBuffer.numberOfChannels);
      const duration = audioBuffer.duration;
      const totalFrames = Math.max(1, Math.ceil(duration * fps));

      const probe = await this.probeSupport(evenW, evenH, fps, bitrateMbps, sampleRate, numChannels);
      if (!probe.supported) {
        return { fallback: true, reason: probe.reason };
      }

      const target = new ArrayBufferTarget();
      const muxer = new Muxer({
        target,
        video: { codec: 'avc', width: evenW, height: evenH },
        audio: { codec: 'aac', numberOfChannels: numChannels, sampleRate },
        fastStart: 'in-memory',
        firstTimestampBehavior: 'offset'
      });

      let encoderError = null;
      videoEncoder = new VideoEncoder({
        output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
        error: (e) => { encoderError = e; }
      });
      videoEncoder.configure(probe.videoConfig);

      audioEncoder = new AudioEncoder({
        output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        error: (e) => { encoderError = e; }
      });
      audioEncoder.configure(probe.audioConfig);

      // 1. Fast offline audio encoding (takes ~0.2s for a full song)
      onProgress?.({ stage: 'audio', pct: 2, text: '正在極速封裝音軌…' });
      const chunkFrames = 4096;
      const totalSamples = audioBuffer.length;
      const chData = [];
      for (let c = 0; c < numChannels; c++) chData.push(audioBuffer.getChannelData(c));

      for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
        if (this._canceled) break;
        if (encoderError) throw encoderError;

        const frames = Math.min(chunkFrames, totalSamples - offset);
        const planar = new Float32Array(frames * numChannels);
        for (let c = 0; c < numChannels; c++) {
          planar.set(chData[c].subarray(offset, offset + frames), c * frames);
        }

        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate,
          numberOfFrames: frames,
          numberOfChannels: numChannels,
          timestamp: Math.round((offset / sampleRate) * 1_000_000),
          data: planar
        });
        audioEncoder.encode(audioData);
        audioData.close();

        if (audioEncoder.encodeQueueSize > 16) {
          await new Promise((r) => setTimeout(r, 2));
        }
      }

      if (this._canceled) return { canceled: true };
      await audioEncoder.flush();

      // 2. Maximum-speed offscreen video rendering (completely decoupled from live preview!)
      const offCanvas = document.createElement('canvas');
      offCanvas.width = evenW;
      offCanvas.height = evenH;
      const offCtx = offCanvas.getContext('2d', { alpha: false });
      offCtx.fillStyle = config.bgColor;
      offCtx.fillRect(0, 0, evenW, evenH);

      const exportRenderer = new VisualizerRenderer();
      exportRenderer.setLogoImage(logoImage);
      exportRenderer.setBgImage(bgImage);

      const analyzer = new OfflineAudioAnalyzer(audioBuffer, config);
      const dt = 1 / fps;
      const frameDurUs = Math.round(1_000_000 / fps);
      const keyframeInterval = Math.max(15, fps * 2);
      const durText = formatTime(duration);
      const startWall = performance.now();
      let lastUiYield = startWall;

      for (let i = 0; i < totalFrames; i++) {
        if (this._canceled) break;
        if (encoderError) throw encoderError;

        const tSec = i * dt;
        const audioFrame = analyzer.analyzeAt(tSec, config);
        exportRenderer.update(dt, audioFrame, config);
        exportRenderer.render(offCtx, evenW, evenH, audioFrame, config, {
          title,
          timeLabel: `${formatTime(tSec)} / ${durText}`,
          isExport: true
        });

        const vFrame = new VideoFrame(offCanvas, {
          timestamp: Math.round(tSec * 1_000_000),
          duration: frameDurUs
        });
        videoEncoder.encode(vFrame, { keyFrame: i % keyframeInterval === 0 });
        vFrame.close();

        // Backpressure so encoder memory stays flat and browser never freezes
        while (videoEncoder.encodeQueueSize > 8 && !this._canceled && !encoderError) {
          await new Promise((r) => setTimeout(r, 4));
        }

        // Periodic UI yield (~20Hz) so progress bar & Cancel button stay silky responsive
        const now = performance.now();
        if (now - lastUiYield > 50 || i === totalFrames - 1) {
          lastUiYield = now;
          const elapsedSec = Math.max(0.05, (now - startWall) / 1000);
          const speedX = (tSec / elapsedSec).toFixed(1);
          const pct = Math.min(99, Math.round(((i + 1) / totalFrames) * 97) + 2);
          onProgress?.({
            stage: 'video',
            pct,
            currentSec: tSec,
            durationSec: duration,
            speedX,
            text: `極速離線匯出中 · ${speedX}x 速度`
          });
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      if (this._canceled) return { canceled: true };
      if (encoderError) throw encoderError;

      onProgress?.({ stage: 'finalize', pct: 99, text: '正在封裝 MP4 檔案…' });
      await videoEncoder.flush();
      muxer.finalize();

      const blob = new Blob([target.buffer], { type: 'video/mp4' });
      if (blob.size < 1024) {
        throw new Error('匯出的 MP4 檔案異常空白');
      }

      const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const safeBase = (title || 'wusper-dynamic').replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]+/g, '_');
      const filename = `${safeBase}_${evenW}x${evenH}_${ts}.mp4`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 30000);

      const totalElapsed = ((performance.now() - startWall) / 1000).toFixed(1);
      const sizeMb = (blob.size / (1024 * 1024)).toFixed(2);
      return {
        canceled: false,
        filename,
        sizeLabel: `${sizeMb} MB`,
        ext: 'MP4',
        elapsedSec: totalElapsed
      };
    } finally {
      try { videoEncoder?.close(); } catch {}
      try { audioEncoder?.close(); } catch {}
      this.isExporting = false;
    }
  }
}
