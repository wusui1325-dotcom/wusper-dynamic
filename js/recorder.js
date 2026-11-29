// Video Recorder & Imported-Audio Video Exporter
// Fixed: prevents corrupted files caused by MIME/extension mismatch, 480p-capped avc1.42E01E,
// Chrome Android broken fMP4 muxing with WebAudio, and missing initial keyframe.

export class VideoRecorder {
  constructor() {
    this.mediaRecorder = null;
    this.activeVideoStream = null;
    this.chunks = [];
    this.isRecording = false;
    this.recordingKind = null; // 'mic' | 'file-export'
    this.startTime = 0;

    this.exportCanvas = document.createElement('canvas');
    this.exportCtx = this.exportCanvas.getContext('2d', { alpha: false });
    this.width = 1920;
    this.height = 1080;
    this.fps = 60;
    this.bitrateMbps = 12;
    this.preferredFormat = 'auto'; // 'auto' | 'webm' | 'mp4'

    this.mimeInfo = this.detectBestMimeType('auto');
  }

  detectBestMimeType(preference = 'auto') {
    if (typeof MediaRecorder === 'undefined') {
      return { mimeType: '', ext: 'webm', label: '此瀏覽器不支援 MediaRecorder' };
    }

    // WebM VP8/VP9 + Opus is the most reliable, non-corrupting pipeline on Chrome/Edge/Android/Firefox.
    // Safari/iOS does not support WebM MediaRecorder and will naturally select MP4.
    const webmCandidates = [
      { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm', label: 'WebM (VP9 + Opus)' },
      { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm', label: 'WebM (VP8 + Opus)' },
      { mimeType: 'video/webm;codecs=vp9', ext: 'webm', label: 'WebM (VP9)' },
      { mimeType: 'video/webm;codecs=vp8', ext: 'webm', label: 'WebM (VP8)' },
      { mimeType: 'video/webm', ext: 'webm', label: 'WebM (標準)' }
    ];

    // Never use avc1.42E01E (Level 3.0 max 480p, corrupts 720p/1080p!).
    // Use High/Main Level 4.2 or generic video/mp4 so the browser picks the right level for resolution.
    const mp4Candidates = [
      { mimeType: 'video/mp4;codecs=avc1.64002a,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264 High + AAC)' },
      { mimeType: 'video/mp4;codecs=avc1.4d002a,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264 Main + AAC)' },
      { mimeType: 'video/mp4', ext: 'mp4', label: 'MP4 (原生編碼)' }
    ];

    const list =
      preference === 'mp4' ? [...mp4Candidates, ...webmCandidates] :
      preference === 'webm' ? [...webmCandidates, ...mp4Candidates] :
      [...webmCandidates, ...mp4Candidates];

    for (const c of list) {
      try {
        if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
      } catch {}
    }
    return { mimeType: '', ext: 'webm', label: '瀏覽器預設格式' };
  }

  setSettings({ width, height, fps, bitrateMbps, format }) {
    // Force even dimensions (required by H.264 / VP8 / VP9 encoders)
    if (width) this.width = Math.max(2, width & ~1);
    if (height) this.height = Math.max(2, height & ~1);
    if (fps) this.fps = fps;
    if (bitrateMbps) this.bitrateMbps = bitrateMbps;
    if (format) {
      this.preferredFormat = format;
      this.mimeInfo = this.detectBestMimeType(format);
    }
  }

  prepareCanvas(bgColor = '#050507') {
    this.exportCanvas.width = this.width;
    this.exportCanvas.height = this.height;
    this.exportCtx.fillStyle = bgColor;
    this.exportCtx.fillRect(0, 0, this.width, this.height);
  }

  cleanupVideoStream() {
    if (this.activeVideoStream) {
      this.activeVideoStream.getTracks().forEach((t) => {
        try { t.stop(); } catch {}
      });
      this.activeVideoStream = null;
    }
  }

  extFromMime(mime) {
    const m = (mime || '').toLowerCase();
    if (m.includes('mp4') || m.includes('m4v')) return 'mp4';
    if (m.includes('matroska') || m.includes('mkv')) return 'mkv';
    return 'webm';
  }

  start({ kind, audioStream, bgColor, filenameBase, onFinish, onError }) {
    if (this.isRecording) return false;
    if (typeof MediaRecorder === 'undefined' || typeof this.exportCanvas.captureStream !== 'function') {
      onError?.(new Error('此瀏覽器不支援畫布影片錄製（MediaRecorder / captureStream）'));
      return false;
    }

    this.mimeInfo = this.detectBestMimeType(this.preferredFormat);
    this.prepareCanvas(bgColor);

    let videoStream;
    try {
      videoStream = this.exportCanvas.captureStream(this.fps);
    } catch (err) {
      onError?.(new Error(`無法啟動畫布串流：${err.message}`));
      return false;
    }

    this.activeVideoStream = videoStream;
    const tracks = [...videoStream.getVideoTracks()];
    if (audioStream) {
      const aTracks = audioStream.getAudioTracks().filter((t) => t.readyState === 'live');
      aTracks.forEach((t) => tracks.push(t));
    }
    const combinedStream = new MediaStream(tracks);

    const options = {
      videoBitsPerSecond: this.bitrateMbps * 1_000_000,
      audioBitsPerSecond: 192_000
    };
    if (this.mimeInfo.mimeType) {
      options.mimeType = this.mimeInfo.mimeType;
    }

    try {
      this.mediaRecorder = new MediaRecorder(combinedStream, options);
    } catch {
      try {
        this.mediaRecorder = new MediaRecorder(combinedStream);
      } catch (err) {
        this.cleanupVideoStream();
        onError?.(new Error(`無法初始化錄影器：${err.message}`));
        return false;
      }
    }

    this.chunks = [];
    this.isRecording = true;
    this.recordingKind = kind;
    this.startTime = performance.now();
    this._canceled = false;

    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        this.chunks.push(e.data);
      }
    };

    this.mediaRecorder.onerror = (e) => {
      this.isRecording = false;
      this.recordingKind = null;
      this.cleanupVideoStream();
      this.chunks = [];
      onError?.(e.error || new Error('錄製過程發生編碼錯誤'));
    };

    this.mediaRecorder.onstop = () => {
      this.isRecording = false;
      const finishedKind = this.recordingKind;
      const actualMime = this.mediaRecorder?.mimeType || this.mimeInfo.mimeType || 'video/webm';
      this.recordingKind = null;
      this.cleanupVideoStream();

      if (this._canceled) {
        this.chunks = [];
        onFinish?.({ canceled: true, kind: finishedKind });
        return;
      }

      const blob = new Blob(this.chunks, { type: actualMime });
      this.chunks = [];

      if (blob.size < 1024) {
        onError?.(new Error('錄製時間過短或編碼器未收到有效畫面，請重試'));
        return;
      }

      // Always match file extension to the ACTUAL MediaRecorder mimeType (prevents corrupted file errors!)
      const actualExt = this.extFromMime(actualMime);
      const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const safeBase = (filenameBase || 'wusper-dynamic').replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]+/g, '_');
      const filename = `${safeBase}_${this.width}x${this.height}_${ts}.${actualExt}`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 30000);

      const sizeMb = (blob.size / (1024 * 1024)).toFixed(2);
      onFinish?.({
        canceled: false,
        kind: finishedKind,
        filename,
        size: blob.size,
        sizeLabel: `${sizeMb} MB`,
        ext: actualExt.toUpperCase()
      });
    };

    try {
      // No small timeslice: lets browser write a single clean container header/moov/cluster structure
      this.mediaRecorder.start();
    } catch (err) {
      this.isRecording = false;
      this.recordingKind = null;
      this.cleanupVideoStream();
      onError?.(new Error(`啟動錄製失敗：${err.message}`));
      return false;
    }
    return true;
  }

  stop(cancel = false) {
    if (!this.isRecording || !this.mediaRecorder) return;
    this._canceled = cancel;
    try {
      if (this.mediaRecorder.state === 'recording') {
        try { this.mediaRecorder.requestData(); } catch {}
        this.mediaRecorder.stop();
      } else if (this.mediaRecorder.state === 'paused') {
        this.mediaRecorder.stop();
      }
    } catch {
      this.isRecording = false;
      this.recordingKind = null;
      this.cleanupVideoStream();
    }
  }

  getElapsedSeconds() {
    if (!this.isRecording) return 0;
    return (performance.now() - this.startTime) / 1000;
  }
}
