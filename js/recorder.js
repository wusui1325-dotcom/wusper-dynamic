// Video Recorder & Imported-Audio Video Exporter
// Hardened: properly stops captureStream tracks on stop/error, broad mobile/desktop codec detection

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

    this.mimeInfo = this.detectBestMimeType();
  }

  detectBestMimeType() {
    if (typeof MediaRecorder === 'undefined') {
      return { mimeType: '', ext: 'webm', label: '此瀏覽器不支援 MediaRecorder' };
    }
    const candidates = [
      { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264 + AAC)' },
      { mimeType: 'video/mp4;codecs=avc1', ext: 'mp4', label: 'MP4 (H.264)' },
      { mimeType: 'video/mp4', ext: 'mp4', label: 'MP4 (原生編碼)' },
      { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm', label: 'WebM (VP9 + Opus)' },
      { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm', label: 'WebM (VP8 + Opus)' },
      { mimeType: 'video/webm;codecs=vp9', ext: 'webm', label: 'WebM (VP9)' },
      { mimeType: 'video/webm;codecs=vp8', ext: 'webm', label: 'WebM (VP8)' },
      { mimeType: 'video/webm', ext: 'webm', label: 'WebM (標準編碼)' }
    ];
    for (const c of candidates) {
      try {
        if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
      } catch {}
    }
    return { mimeType: '', ext: 'webm', label: '瀏覽器預設影片格式' };
  }

  setSettings({ width, height, fps, bitrateMbps }) {
    if (width) this.width = width;
    if (height) this.height = height;
    if (fps) this.fps = fps;
    if (bitrateMbps) this.bitrateMbps = bitrateMbps;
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

  start({ kind, audioStream, bgColor, filenameBase, onFinish, onError }) {
    if (this.isRecording) return false;
    if (typeof MediaRecorder === 'undefined' || typeof this.exportCanvas.captureStream !== 'function') {
      onError?.(new Error('此瀏覽器不支援畫布影片錄製（MediaRecorder / captureStream）'));
      return false;
    }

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
      audioStream.getAudioTracks().forEach((t) => tracks.push(t));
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
      if (e.data && e.data.size > 0) this.chunks.push(e.data);
    };

    this.mediaRecorder.onerror = (e) => {
      this.isRecording = false;
      this.recordingKind = null;
      this.cleanupVideoStream();
      this.chunks = [];
      onError?.(e.error || new Error('錄製過程發生錯誤'));
    };

    this.mediaRecorder.onstop = () => {
      this.isRecording = false;
      const finishedKind = this.recordingKind;
      this.recordingKind = null;
      this.cleanupVideoStream();

      if (this._canceled) {
        this.chunks = [];
        onFinish?.({ canceled: true, kind: finishedKind });
        return;
      }

      const blobType = this.mimeInfo.mimeType || 'video/webm';
      const blob = new Blob(this.chunks, { type: blobType });
      this.chunks = [];

      const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const safeBase = (filenameBase || 'wusper-dynamic').replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]+/g, '_');
      const filename = `${safeBase}_${this.width}x${this.height}_${ts}.${this.mimeInfo.ext}`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 15000);

      onFinish?.({ canceled: false, kind: finishedKind, filename, size: blob.size });
    };

    try {
      this.mediaRecorder.start(500);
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
      if (this.mediaRecorder.state !== 'inactive') {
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
