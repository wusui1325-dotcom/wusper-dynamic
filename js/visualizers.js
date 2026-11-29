// 12 High-FPS Audio-Reactive Visualizer Shapes
// Performance-hardened: separate update() & render(), zero shadowBlur inside heavy loops

function hexToRgb(hex) {
  const h = (hex || '#ffffff').replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0');
  const num = parseInt(full, 16) || 0;
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function colorAt(config, t, time, alpha = 1) {
  if (config.rainbow) {
    const hue = ((t * 360) + time * 45) % 360;
    return `hsla(${hue.toFixed(0)}, 92%, 62%, ${alpha})`;
  }
  const a = hexToRgb(config.color1);
  const b = hexToRgb(config.color2);
  const clamped = t < 0 ? 0 : t > 1 ? 1 : t;
  const r = (a.r + (b.r - a.r) * clamped) | 0;
  const g = (a.g + (b.g - a.g) * clamped) | 0;
  const bl = (a.b + (b.b - a.b) * clamped) | 0;
  return `rgba(${r},${g},${bl},${alpha})`;
}

function isLightBg(hex) {
  const { r, g, b } = hexToRgb(hex);
  return (r * 0.299 + g * 0.587 + b * 0.114) > 150;
}

export class VisualizerRenderer {
  constructor() {
    this.time = 0;
    this.angle = 0;

    // Stateful entities (updated ONCE per frame in update(), never inside render())
    this.particles = Array.from({ length: 160 }, () => this.makeParticle());
    this.ripples = [];
    this.terrainHistory = [];
    this.tunnelRings = Array.from({ length: 20 }, (_, i) => ({ z: i / 20, sides: 6, energy: 0 }));

    this.logoImage = null;
    this.bgImage = null;
  }

  makeParticle() {
    return {
      angle: Math.random() * Math.PI * 2,
      dist: 0.08 + Math.random() * 0.44,
      speed: (Math.random() * 0.6 + 0.2) * (Math.random() < 0.5 ? 1 : -1),
      size: Math.random() * 2.4 + 1.1,
      band: Math.random(),
      vr: 0
    };
  }

  setLogoImage(img) {
    this.logoImage = img;
  }

  setBgImage(img) {
    this.bgImage = img;
  }

  // Called ONCE per animation frame with real clamped delta time
  update(dt, audio, config) {
    const safeDt = Math.min(0.05, Math.max(0.004, dt));
    const scale60 = safeDt * 60;
    this.time += safeDt;
    this.angle += config.rotation * safeDt * (1 + audio.bass * 0.5);

    // Update Ripples
    if (config.shape === 'ripples') {
      if ((audio.isBeat || (audio.active && Math.random() < audio.bass * 0.1)) && this.ripples.length < 20) {
        this.ripples.push({
          rNorm: 0.04,
          speedNorm: 0.28 + audio.bass * 0.32,
          alpha: 1,
          hueT: (this.time * 0.25) % 1,
          w: config.lineWidth * (1.2 + audio.bass * 1.2)
        });
      }
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const rp = this.ripples[i];
        rp.rNorm += rp.speedNorm * safeDt;
        rp.alpha -= 0.015 * scale60;
        if (rp.alpha <= 0 || rp.rNorm > 0.78) {
          this.ripples.splice(i, 1);
        }
      }
    }

    // Update Particles
    if (config.shape === 'particles') {
      const activeCount = Math.max(24, Math.min(this.particles.length, config.density));
      const bins = audio.bins;
      for (let i = 0; i < activeCount; i++) {
        const p = this.particles[i];
        const v = bins[Math.min(bins.length - 1, (p.band * bins.length) | 0)] || 0;
        p.angle += (p.speed * 0.008 + config.rotation * 0.012) * (1 + v * 2.0) * scale60;
        if (audio.isBeat) p.vr = Math.min(0.16, p.vr + 0.024 * (0.5 + p.band));
        p.vr *= Math.pow(0.9, scale60);
      }
    }

    // Update Terrain History
    if (config.shape === 'terrain') {
      const cols = Math.max(16, Math.min(56, Math.floor(config.density * 0.55)));
      const row = new Float32Array(cols);
      const bins = audio.bins;
      for (let i = 0; i < cols; i++) {
        const binIdx = Math.min(bins.length - 1, Math.floor((i / cols) * bins.length));
        row[i] = bins[binIdx] || 0;
      }
      this.terrainHistory.unshift(row);
      if (this.terrainHistory.length > 22) this.terrainHistory.pop();
    }

    // Update Tunnel Rings
    if (config.shape === 'tunnel') {
      const speed = (0.008 + audio.bass * 0.024 + audio.beat * 0.014) * scale60;
      const sides = Math.max(3, Math.min(10, Math.round(config.density / 24) + 3));
      for (let i = 0; i < this.tunnelRings.length; i++) {
        const ring = this.tunnelRings[i];
        ring.z -= speed;
        if (ring.z <= 0.02) {
          ring.z = 1.0;
          ring.energy = audio.energy;
          ring.sides = sides;
        }
      }
    }
  }

  render(ctx, width, height, audio, config, meta = {}) {
    if (!ctx || width <= 0 || height <= 0) return;

    // 1. Background + Motion Trail
    const bgRgb = hexToRgb(config.bgColor);
    const fadeAlpha = 1 - Math.min(0.92, config.trail);
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(${bgRgb.r},${bgRgb.g},${bgRgb.b},${fadeAlpha})`;
    ctx.fillRect(0, 0, width, height);

    // Optional Custom Background Image
    if (this.bgImage && this.bgImage.width > 0) {
      ctx.save();
      ctx.globalAlpha = config.bgOpacity * fadeAlpha;
      const imgRatio = this.bgImage.width / this.bgImage.height;
      const canRatio = width / height;
      let dw = width, dh = height, dx = 0, dy = 0;
      if (canRatio > imgRatio) {
        dh = width / imgRatio;
        dy = (height - dh) / 2;
      } else {
        dw = height * imgRatio;
        dx = (width - dw) / 2;
      }
      ctx.drawImage(this.bgImage, dx, dy, dw, dh);
      ctx.restore();
    }

    // Optional Architectural Reference Grid
    if (config.bgGrid) {
      this.drawGrid(ctx, width, height, config);
    }

    // 2. Camera Transform (Beat Pulse + Shake + Scale)
    const cx = width * 0.5;
    const cy = height * 0.5;
    const pulse = 1 + audio.beat * config.beatPulse * 0.16 + audio.bass * config.beatPulse * 0.08;
    const shakeMag = audio.beat * config.shake * 14;
    const sx = shakeMag > 0.1 ? (Math.random() - 0.5) * shakeMag : 0;
    const sy = shakeMag > 0.1 ? (Math.random() - 0.5) * shakeMag : 0;

    ctx.save();
    ctx.translate(cx + sx, cy + sy);
    ctx.scale(config.scale * pulse, config.scale * pulse);

    // Performance-safe Glow:
    // Only enable real shadowBlur on low-draw-call shapes; for multi-element shapes, use lightweight lighter composite
    const heavyShapes = config.shape === 'particles' || config.shape === 'matrix' || config.shape === 'bars' || config.shape === 'radial';
    const isQuad = config.symmetry === 'quad';
    const useCanvasShadow = config.glow > 0 && !heavyShapes && !isQuad && !isLightBg(config.bgColor);

    if (useCanvasShadow) {
      ctx.shadowBlur = Math.min(18, config.glow * (0.8 + audio.beat * 0.35));
      ctx.shadowColor = config.rainbow ? colorAt(config, 0.2, this.time, 0.85) : config.color1;
    } else {
      ctx.shadowBlur = 0;
      if (config.glow > 8 && !isLightBg(config.bgColor)) {
        ctx.globalCompositeOperation = 'lighter';
      }
    }

    // Apply Symmetry Modes
    const passes = this.getSymmetryPasses(config.symmetry);
    for (let p = 0; p < passes.length; p++) {
      ctx.save();
      ctx.scale(passes[p].sx, passes[p].sy);
      this.drawShape(ctx, width, height, audio, config);
      ctx.restore();
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowBlur = 0;

    // Optional Center Logo Image (pulses with beat)
    if (this.logoImage && this.logoImage.width > 0) {
      const baseR = Math.min(width, height) * 0.11 * (1 + audio.beat * 0.12);
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, baseR, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(this.logoImage, -baseR, -baseR, baseR * 2, baseR * 2);
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, baseR, 0, Math.PI * 2);
      ctx.strokeStyle = config.color1;
      ctx.lineWidth = Math.max(1.5, config.lineWidth * 0.8);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore(); // camera
    ctx.restore(); // root

    // 3. Optional HUD Overlay
    if (config.showHud) {
      this.drawHud(ctx, width, height, audio, config, meta);
    }
  }

  getSymmetryPasses(sym) {
    if (sym === 'mirrorX') return [{ sx: 1, sy: 1 }, { sx: -1, sy: 1 }];
    if (sym === 'mirrorY') return [{ sx: 1, sy: 1 }, { sx: 1, sy: -1 }];
    if (sym === 'quad') return [{ sx: 1, sy: 1 }, { sx: -1, sy: 1 }, { sx: 1, sy: -1 }, { sx: -1, sy: -1 }];
    return [{ sx: 1, sy: 1 }];
  }

  drawGrid(ctx, width, height, config) {
    const light = isLightBg(config.bgColor);
    ctx.save();
    ctx.strokeStyle = light ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    const step = Math.max(36, Math.round(Math.min(width, height) / 14));
    ctx.beginPath();
    for (let x = (width * 0.5) % step; x < width; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = (height * 0.5) % step; y < height; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();

    ctx.strokeStyle = light ? 'rgba(0,0,0,0.11)' : 'rgba(255,255,255,0.09)';
    ctx.beginPath();
    ctx.moveTo(width * 0.5, 0);
    ctx.lineTo(width * 0.5, height);
    ctx.moveTo(0, height * 0.5);
    ctx.lineTo(width, height * 0.5);
    ctx.stroke();
    ctx.restore();
  }

  drawHud(ctx, width, height, audio, config, meta) {
    const light = isLightBg(config.bgColor);
    const ink = light ? 'rgba(9,9,11,0.72)' : 'rgba(250,250,250,0.72)';
    const muted = light ? 'rgba(9,9,11,0.42)' : 'rgba(250,250,250,0.42)';
    const pad = Math.round(Math.min(width, height) * 0.035);
    const fontSize = Math.max(10, Math.round(Math.min(width, height) * 0.015));

    ctx.save();
    ctx.shadowBlur = 0;
    ctx.font = `700 ${fontSize}px "Inter", system-ui, sans-serif`;
    ctx.fillStyle = ink;
    ctx.textBaseline = 'bottom';

    const title = (config.hudTitle && config.hudTitle.trim()) || meta.title || 'WUSPER DYNAMIC';
    const bottomSafe = meta.isExport ? pad : Math.max(pad, width <= 820 ? 116 : 92);
    const yPos = height - bottomSafe;
    ctx.textAlign = 'left';
    ctx.fillText(title.toUpperCase(), pad, yPos);

    ctx.font = `500 ${Math.max(9, Math.round(fontSize * 0.82))}px ui-monospace, monospace`;
    ctx.fillStyle = muted;
    const bpmText = audio.bpm > 0 ? `${audio.bpm} BPM` : 'LIVE';
    const subText = `${config.shape.toUpperCase()} · ${bpmText}${meta.timeLabel ? ' · ' + meta.timeLabel : ''}`;
    ctx.fillText(subText, pad, yPos + fontSize * 1.15);

    if (width >= 420) {
      ctx.textAlign = 'right';
      ctx.fillText('dynamic.wusper.com', width - pad, yPos + fontSize * 1.15);
    }
    ctx.restore();
  }

  drawShape(ctx, width, height, audio, config) {
    const minDim = Math.min(width, height);
    switch (config.shape) {
      case 'radial':    return this.drawRadial(ctx, minDim, audio, config);
      case 'orb':       return this.drawOrb(ctx, minDim, audio, config);
      case 'ripples':   return this.drawRipples(ctx, minDim, audio, config);
      case 'bars':      return this.drawBars(ctx, width, height, audio, config);
      case 'wave':      return this.drawWave(ctx, width, height, audio, config);
      case 'mandala':   return this.drawMandala(ctx, minDim, audio, config);
      case 'particles': return this.drawParticles(ctx, minDim, audio, config);
      case 'terrain':   return this.drawTerrain(ctx, width, height, audio, config);
      case 'helix':     return this.drawHelix(ctx, width, height, audio, config);
      case 'lissajous': return this.drawLissajous(ctx, minDim, audio, config);
      case 'tunnel':    return this.drawTunnel(ctx, minDim, audio, config);
      case 'matrix':    return this.drawMatrix(ctx, width, height, audio, config);
      default:          return this.drawRadial(ctx, minDim, audio, config);
    }
  }

  // 1. RADIAL BARS
  drawRadial(ctx, minDim, audio, config) {
    const bins = audio.bins;
    const count = bins.length;
    const baseR = minDim * 0.18;
    const maxLen = minDim * 0.24;

    ctx.save();
    ctx.rotate(this.angle);

    ctx.beginPath();
    ctx.arc(0, 0, baseR * (0.92 + audio.bass * 0.08), 0, Math.PI * 2);
    ctx.strokeStyle = colorAt(config, 0.2, this.time, 0.55);
    ctx.lineWidth = Math.max(1.2, config.lineWidth * 0.7);
    ctx.stroke();

    const barWidth = config.renderStyle === 'stroke'
      ? Math.max(1, config.lineWidth * 0.7)
      : Math.max(1.5, (minDim * 0.82) / count * 0.55);
    ctx.lineCap = 'round';
    ctx.lineWidth = barWidth;

    for (let i = 0; i < count; i++) {
      const t = i / count;
      const a = t * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const v = bins[i];
      const len = Math.max(3, v * maxLen);
      const r1 = baseR + len;

      const col = colorAt(config, t, this.time, 0.92);
      if (config.renderStyle === 'dots') {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(cosA * r1, sinA * r1, Math.max(1.8, config.lineWidth * 0.85), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = col;
        ctx.beginPath();
        ctx.moveTo(cosA * baseR, sinA * baseR);
        ctx.lineTo(cosA * r1, sinA * r1);
        ctx.stroke();
      }

      if (config.peakCaps && i < audio.peakCaps.length) {
        const pr = baseR + audio.peakCaps[i] * maxLen + 7;
        ctx.fillStyle = colorAt(config, t, this.time, 0.55);
        ctx.beginPath();
        ctx.arc(cosA * pr, sinA * pr, Math.max(1.2, config.lineWidth * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 2. LIQUID ORB / ORGANIC BLOB
  drawOrb(ctx, minDim, audio, config) {
    const bins = audio.bins;
    const layers = 3;
    const ptsCount = Math.max(24, Math.min(96, Math.floor(bins.length * 0.7)));

    ctx.save();
    ctx.rotate(this.angle * 0.7);

    for (let layer = layers - 1; layer >= 0; layer--) {
      const baseR = minDim * (0.14 + layer * 0.055);
      const amp = minDim * (0.14 + layer * 0.035);
      const pts = [];

      for (let i = 0; i < ptsCount; i++) {
        const t = i / ptsCount;
        const a = t * Math.PI * 2;
        const binIdx = Math.floor(Math.abs(Math.sin(t * Math.PI)) * (bins.length - 1));
        const wave = Math.sin(a * 3 + this.time * (2.2 + layer)) * 0.14 + Math.cos(a * 5 - this.time * 1.6) * 0.09;
        const r = baseR + (bins[binIdx] * 0.85 + wave * (0.4 + audio.energy)) * amp;
        pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
      }

      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const p0 = pts[i];
        const p1 = pts[(i + 1) % pts.length];
        const mx = (p0.x + p1.x) * 0.5;
        const my = (p0.y + p1.y) * 0.5;
        if (i === 0) ctx.moveTo(mx, my);
        else ctx.quadraticCurveTo(p0.x, p0.y, mx, my);
      }
      ctx.closePath();

      const col = colorAt(config, layer / layers, this.time, 0.85 - layer * 0.18);
      if (config.renderStyle === 'fill' || config.renderStyle === 'both') {
        const grad = ctx.createRadialGradient(0, 0, baseR * 0.1, 0, 0, baseR + amp);
        grad.addColorStop(0, colorAt(config, 0, this.time, 0.32 - layer * 0.08));
        grad.addColorStop(1, colorAt(config, 1, this.time, 0.05));
        ctx.fillStyle = grad;
        ctx.fill();
      }
      if (config.renderStyle === 'dots') {
        ctx.fillStyle = col;
        const dotR = Math.max(1.5, config.lineWidth * 0.75);
        for (let i = 0; i < pts.length; i++) {
          ctx.beginPath();
          ctx.arc(pts[i].x, pts[i].y, dotR, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (config.renderStyle !== 'fill') {
        ctx.strokeStyle = col;
        ctx.lineWidth = config.lineWidth * (1.2 - layer * 0.25);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 3. CONCENTRIC RIPPLES
  drawRipples(ctx, minDim, audio, config) {
    for (let i = 0; i < this.ripples.length; i++) {
      const rp = this.ripples[i];
      ctx.beginPath();
      ctx.arc(0, 0, rp.rNorm * minDim, 0, Math.PI * 2);
      ctx.strokeStyle = colorAt(config, rp.hueT, this.time, rp.alpha * 0.85);
      ctx.lineWidth = Math.max(1, rp.w * rp.alpha);
      ctx.stroke();
    }

    const ringCount = Math.max(5, Math.min(14, Math.floor(config.density / 10)));
    const bins = audio.bins;
    ctx.save();
    ctx.rotate(this.angle * 0.4);
    for (let rIdx = 0; rIdx < ringCount; rIdx++) {
      const t = rIdx / ringCount;
      const v = bins[Math.floor(t * (bins.length - 1))];
      const radius = minDim * (0.06 + t * 0.36) + v * minDim * 0.045;
      const segs = 60;

      ctx.beginPath();
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const wob = Math.sin(a * (3 + (rIdx % 5)) + this.time * 2.5 + rIdx) * v * minDim * 0.025;
        const x = Math.cos(a) * (radius + wob);
        const y = Math.sin(a) * (radius + wob);
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();

      const col = colorAt(config, t, this.time, 0.3 + v * 0.65);
      if (config.renderStyle === 'dots') {
        ctx.fillStyle = col;
        const dotR = Math.max(1.2, config.lineWidth * 0.55);
        for (let s = 0; s < 32; s++) {
          const a = (s / 32) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * radius, Math.sin(a) * radius, dotR, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(1, config.lineWidth * (0.5 + v * 0.85));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 4. MIRRORED BARS
  drawBars(ctx, width, height, audio, config) {
    const bins = audio.bins;
    const count = bins.length;
    const totalW = width * 0.78;
    const barW = totalW / count;
    const maxH = height * 0.34;
    const startX = -totalW * 0.5;
    const bw = Math.max(1.5, barW * 0.68);

    for (let i = 0; i < count; i++) {
      const t = i / count;
      const v = bins[i];
      const h = Math.max(2, v * maxH);
      const x = startX + i * barW;
      const col = colorAt(config, t, this.time, 0.94);

      ctx.fillStyle = col;
      ctx.strokeStyle = col;

      if (config.renderStyle === 'dots') {
        const dotR = Math.max(2, bw * 0.45);
        ctx.beginPath();
        ctx.arc(x + bw * 0.5, -h, dotR, 0, Math.PI * 2);
        ctx.arc(x + bw * 0.5, h, dotR, 0, Math.PI * 2);
        ctx.fill();
      } else if (config.renderStyle === 'stroke') {
        ctx.lineWidth = Math.max(1, config.lineWidth * 0.7);
        ctx.strokeRect(x, -h, bw, h * 2);
      } else {
        const radius = Math.min(bw * 0.5, h, 6);
        this.roundRect(ctx, x, -h, bw, h * 2, radius);
        ctx.fill();
      }

      if (config.peakCaps && i < audio.peakCaps.length) {
        const ph = audio.peakCaps[i] * maxH + 6;
        ctx.fillStyle = colorAt(config, t, this.time, 0.6);
        ctx.fillRect(x, -ph - 2, bw, 2.5);
        ctx.fillRect(x, ph, bw, 2.5);
      }
    }
  }

  roundRect(ctx, x, y, w, h, r) {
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

  // 5. STREAMLINE WAVE
  drawWave(ctx, width, height, audio, config) {
    const td = audio.timeData;
    const spanW = width * 0.86;
    const startX = -spanW * 0.5;
    const amp = height * 0.24 * config.gain;
    const layers = 4;
    const step = Math.max(2, Math.floor(td.length / Math.max(48, config.density)));

    for (let l = 0; l < layers; l++) {
      const tLayer = l / (layers - 1);
      const phase = this.time * (1.8 + l * 0.55);

      ctx.beginPath();
      let first = true;
      for (let i = 0; i < td.length; i += step) {
        const u = i / (td.length - 1);
        const x = startX + u * spanW;
        const env = Math.sin(u * Math.PI);
        const sample = (td[i] - 128) / 128;
        const harmonic = Math.sin(u * Math.PI * (4 + l * 2) + phase) * audio.energy * 0.22;
        const y = (sample * (1 - l * 0.16) + harmonic) * amp * env;

        if (config.renderStyle === 'dots') {
          ctx.fillStyle = colorAt(config, u, this.time, 0.9 - l * 0.18);
          ctx.beginPath();
          ctx.arc(x, y, Math.max(1.5, config.lineWidth * 0.65), 0, Math.PI * 2);
          ctx.fill();
        } else {
          if (first) { ctx.moveTo(x, y); first = false; }
          else ctx.lineTo(x, y);
        }
      }

      if (config.renderStyle !== 'dots') {
        const grad = ctx.createLinearGradient(startX, 0, -startX, 0);
        grad.addColorStop(0, colorAt(config, 0, this.time, 0.15));
        grad.addColorStop(0.5, colorAt(config, tLayer, this.time, 0.92 - l * 0.18));
        grad.addColorStop(1, colorAt(config, 1, this.time, 0.15));

        ctx.strokeStyle = grad;
        ctx.lineWidth = Math.max(1, config.lineWidth * (1.2 - l * 0.2));
        ctx.stroke();

        if ((config.renderStyle === 'fill' || config.renderStyle === 'both') && l === 0) {
          ctx.lineTo(-startX, 0);
          ctx.lineTo(startX, 0);
          ctx.closePath();
          ctx.fillStyle = colorAt(config, 0.35, this.time, 0.13);
          ctx.fill();
        }
      }
    }
  }

  // 6. POLAR MANDALA / LOTUS
  drawMandala(ctx, minDim, audio, config) {
    const bins = audio.bins;
    const petals = Math.max(6, Math.min(18, Math.round(config.density / 8)));
    const maxR = minDim * 0.38;

    ctx.save();
    ctx.rotate(this.angle * 0.6);

    for (let ring = 0; ring < 3; ring++) {
      const k = petals + ring * 2;
      const ringScale = 1 - ring * 0.22;
      const steps = 150;

      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const a = u * Math.PI * 2;
        const bin = bins[Math.floor(Math.abs(Math.sin(a * k * 0.5)) * (bins.length - 1))];
        const rose = Math.abs(Math.cos(a * k * 0.5));
        const r = (minDim * 0.08 + rose * maxR * (0.45 + bin * 0.85)) * ringScale;
        const x = Math.cos(a + ring * 0.2) * r;
        const y = Math.sin(a + ring * 0.2) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();

      const col = colorAt(config, ring / 2, this.time, 0.9 - ring * 0.2);
      if (config.renderStyle === 'fill' || config.renderStyle === 'both') {
        ctx.fillStyle = colorAt(config, ring / 2, this.time, 0.12);
        ctx.fill();
      }
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1, config.lineWidth * (1 - ring * 0.2));
      ctx.stroke();
    }
    ctx.restore();
  }

  // 7. PARTICLE FIELD (Optimized: bounded neighbor checks, squared distance)
  drawParticles(ctx, minDim, audio, config) {
    const activeCount = Math.max(24, Math.min(this.particles.length, config.density));
    const bins = audio.bins;
    const pts = new Array(activeCount);

    for (let i = 0; i < activeCount; i++) {
      const p = this.particles[i];
      const v = bins[Math.min(bins.length - 1, (p.band * bins.length) | 0)] || 0;
      const r = minDim * (p.dist + p.vr + v * 0.12);
      pts[i] = { x: Math.cos(p.angle) * r, y: Math.sin(p.angle) * r, v, p };
    }

    if (config.renderStyle !== 'dots') {
      const maxDist = minDim * 0.13;
      const maxDistSq = maxDist * maxDist;
      ctx.lineWidth = Math.max(0.7, config.lineWidth * 0.4);
      for (let i = 0; i < activeCount; i++) {
        const a = pts[i];
        const limit = Math.min(activeCount, i + 8);
        for (let j = i + 1; j < limit; j++) {
          const b = pts[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dSq = dx * dx + dy * dy;
          if (dSq < maxDistSq) {
            const alpha = (1 - Math.sqrt(dSq) / maxDist) * 0.42 * (0.4 + audio.energy);
            ctx.strokeStyle = colorAt(config, a.p.band, this.time, alpha);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }
    }

    for (let i = 0; i < activeCount; i++) {
      const pt = pts[i];
      const sz = pt.p.size * (1 + pt.v * 2.0);
      ctx.fillStyle = colorAt(config, pt.p.band, this.time, 0.92);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, sz, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 8. 3D PERSPECTIVE TERRAIN GRID
  drawTerrain(ctx, width, height, audio, config) {
    const maxRows = 22;
    const horizonY = -height * 0.22;
    const baseH = height * 0.22;

    for (let r = this.terrainHistory.length - 1; r >= 0; r--) {
      const depth = r / maxRows;
      const persp = 1 - depth * 0.72;
      const yBase = horizonY + (1 - depth) * height * 0.52;
      const rowW = width * 0.95 * persp;
      const startX = -rowW * 0.5;
      const data = this.terrainHistory[r];

      ctx.beginPath();
      for (let c = 0; c < data.length; c++) {
        const u = c / (data.length - 1);
        const x = startX + u * rowW;
        const y = yBase - data[c] * baseH * persp;
        if (c === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      const alpha = (1 - depth) * 0.9;
      ctx.strokeStyle = colorAt(config, depth, this.time, alpha);
      ctx.lineWidth = Math.max(0.8, config.lineWidth * (1 - depth * 0.55));
      ctx.stroke();

      if (config.renderStyle === 'fill' || config.renderStyle === 'both') {
        ctx.lineTo(startX + rowW, yBase + 20);
        ctx.lineTo(startX, yBase + 20);
        ctx.closePath();
        ctx.fillStyle = colorAt(config, depth, this.time, alpha * 0.08);
        ctx.fill();
      }
    }
  }

  // 9. DNA DOUBLE HELIX
  drawHelix(ctx, width, height, audio, config) {
    const spanW = width * 0.82;
    const startX = -spanW * 0.5;
    const count = Math.max(20, Math.min(84, Math.floor(config.density * 0.65)));
    const amp = height * 0.16;
    const bins = audio.bins;

    const topPts = [];
    const botPts = [];

    for (let i = 0; i < count; i++) {
      const u = i / (count - 1);
      const x = startX + u * spanW;
      const v = bins[Math.floor(u * (bins.length - 1))];
      const phase = u * Math.PI * 4 + this.time * (2.4 + config.rotation * 1.5);
      const spread = amp * (0.7 + v * 0.95);
      const s = Math.sin(phase) * spread;
      const c = Math.cos(phase);
      topPts.push({ x, y: s, u, v, z: c });
      botPts.push({ x, y: -s, u, v, z: -c });
    }

    for (let i = 0; i < count; i += 2) {
      const a = topPts[i];
      const b = botPts[i];
      ctx.strokeStyle = colorAt(config, a.u, this.time, 0.35 + a.v * 0.5);
      ctx.lineWidth = Math.max(1, config.lineWidth * 0.55);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    [topPts, botPts].forEach((strand, sIdx) => {
      if (config.renderStyle !== 'dots') {
        ctx.beginPath();
        strand.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.strokeStyle = colorAt(config, sIdx, this.time, 0.94);
        ctx.lineWidth = config.lineWidth * 1.1;
        ctx.stroke();
      }
      for (let i = 0; i < strand.length; i++) {
        const p = strand[i];
        const r = Math.max(2, config.lineWidth * (0.85 + p.v) * (0.75 + p.z * 0.25));
        ctx.fillStyle = colorAt(config, p.u, this.time, 0.94);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  // 10. LISSAJOUS / XY OSCILLOSCOPE
  drawLissajous(ctx, minDim, audio, config) {
    const td = audio.timeData;
    const len = td.length;
    const radius = minDim * 0.34;
    const phaseShift = Math.floor(len * (0.25 + Math.sin(this.time * 0.5) * 0.08));
    const step = Math.max(2, Math.floor(len / Math.max(100, config.density * 2.5)));
    const idle = audio.active ? 0.18 : 0.65;

    ctx.save();
    ctx.rotate(this.angle * 0.5);
    ctx.beginPath();

    let first = true;
    for (let i = 0; i < len; i += step) {
      const u = i / len;
      const sx = (td[i] - 128) / 128;
      const sy = (td[(i + phaseShift) % len] - 128) / 128;
      const px = (sx * config.gain * 1.4 + Math.sin(u * Math.PI * 6 + this.time * 2) * idle) * radius;
      const py = (sy * config.gain * 1.4 + Math.cos(u * Math.PI * 4 - this.time * 1.5) * idle) * radius;

      if (config.renderStyle === 'dots') {
        ctx.fillStyle = colorAt(config, u, this.time, 0.9);
        ctx.beginPath();
        ctx.arc(px, py, Math.max(1.5, config.lineWidth * 0.65), 0, Math.PI * 2);
        ctx.fill();
      } else {
        if (first) { ctx.moveTo(px, py); first = false; }
        else ctx.lineTo(px, py);
      }
    }

    if (config.renderStyle !== 'dots') {
      ctx.strokeStyle = colorAt(config, 0.25, this.time, 0.92);
      ctx.lineWidth = config.lineWidth;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 11. GEOMETRIC PERSPECTIVE TUNNEL
  drawTunnel(ctx, minDim, audio, config) {
    for (let i = 0; i < this.tunnelRings.length; i++) {
      const ring = this.tunnelRings[i];
      const r = (minDim * 0.055) / ring.z;
      if (r > minDim * 1.1) continue;

      const alpha = Math.min(1, (1 - ring.z) * 1.35) * Math.min(1, ring.z * 5);
      const rot = this.angle + ring.z * 2.2;

      ctx.beginPath();
      for (let s = 0; s <= ring.sides; s++) {
        const a = rot + (s / ring.sides) * Math.PI * 2;
        const bin = audio.bins[Math.floor((s / ring.sides) * (audio.bins.length - 1))];
        const rr = r * (1 + bin * 0.18);
        const x = Math.cos(a) * rr;
        const y = Math.sin(a) * rr;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();

      ctx.strokeStyle = colorAt(config, 1 - ring.z, this.time, alpha);
      ctx.lineWidth = Math.max(0.8, config.lineWidth * (1.2 - ring.z * 0.7));
      ctx.stroke();

      if (config.renderStyle === 'fill') {
        ctx.fillStyle = colorAt(config, 1 - ring.z, this.time, alpha * 0.07);
        ctx.fill();
      }
    }
  }

  // 12. ARCHITECTURAL DOT MATRIX LED (Capped count for rock-solid mobile 60fps)
  drawMatrix(ctx, width, height, audio, config) {
    const cols = Math.max(10, Math.min(26, Math.round(Math.sqrt(config.density) * 1.8)));
    const rows = Math.max(6, Math.min(22, Math.round(cols * (height / width))));
    const gridW = width * 0.8;
    const gridH = height * 0.68;
    const cellX = gridW / cols;
    const cellY = gridH / rows;
    const startX = -gridW * 0.5 + cellX * 0.5;
    const startY = -gridH * 0.5 + cellY * 0.5;
    const maxR = Math.min(cellX, cellY) * 0.44;
    const bins = audio.bins;
    const invHalfW = 2 / gridW;
    const invHalfH = 2 / gridH;

    for (let r = 0; r < rows; r++) {
      const y = startY + r * cellY;
      const yn = y * invHalfH;
      for (let c = 0; c < cols; c++) {
        const x = startX + c * cellX;
        const xn = x * invHalfW;
        const distNorm = Math.sqrt(xn * xn + yn * yn);
        const clampedD = distNorm > 1 ? 1 : distNorm;
        const binIdx = Math.min(bins.length - 1, (clampedD * (bins.length - 1)) | 0);
        const ripple = (Math.sin(distNorm * 6 - this.time * 4) + 1) * 0.14;
        const v = Math.min(1.4, bins[binIdx] + ripple * audio.energy);
        const rad = Math.max(1.4, maxR * (0.18 + v * 0.82));

        const col = colorAt(config, clampedD, this.time, 0.25 + Math.min(0.75, v * 0.8));
        if (config.renderStyle === 'stroke') {
          ctx.strokeStyle = col;
          ctx.lineWidth = Math.max(1, config.lineWidth * 0.55);
          ctx.strokeRect(x - rad, y - rad, rad * 2, rad * 2);
        } else {
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(x, y, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
}
