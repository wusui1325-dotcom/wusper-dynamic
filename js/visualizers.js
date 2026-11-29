// 12 High-FPS Audio-Reactive Visualizer Shapes + Symmetry + Assets + HUD Overlay

function hexToRgb(hex) {
  const h = (hex || '#ffffff').replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0');
  const num = parseInt(full, 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function lerpColor(c1, c2, t) {
  const a = hexToRgb(c1);
  const b = hexToRgb(c2);
  const r = Math.round(a.r + (b.r - a.r) * t);
  const g = Math.round(a.g + (b.g - a.g) * t);
  const bl = Math.round(a.b + (b.b - a.b) * t);
  return `rgb(${r},${g},${bl})`;
}

function colorAt(config, t, time, alpha = 1) {
  if (config.rainbow) {
    const hue = ((t * 360) + time * 45) % 360;
    return `hsla(${hue.toFixed(1)}, 92%, 62%, ${alpha})`;
  }
  const a = hexToRgb(config.color1);
  const b = hexToRgb(config.color2);
  const clamped = Math.max(0, Math.min(1, t));
  const r = Math.round(a.r + (b.r - a.r) * clamped);
  const g = Math.round(a.g + (b.g - a.g) * clamped);
  const bl = Math.round(a.b + (b.b - a.b) * clamped);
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

    // Stateful particles, ripples, terrain history, tunnel rings
    this.particles = Array.from({ length: 180 }, () => this.makeParticle());
    this.ripples = [];
    this.terrainHistory = [];
    this.tunnelRings = Array.from({ length: 22 }, (_, i) => ({ z: i / 22, sides: 6, energy: 0 }));

    // Custom user assets
    this.logoImage = null;
    this.bgImage = null;
  }

  makeParticle() {
    const a = Math.random() * Math.PI * 2;
    const dist = 0.08 + Math.random() * 0.44;
    return {
      angle: a,
      dist,
      speed: (Math.random() * 0.6 + 0.2) * (Math.random() < 0.5 ? 1 : -1),
      size: Math.random() * 2.6 + 1.1,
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

  render(ctx, width, height, audio, config, meta = {}) {
    const dt = 1 / 60;
    this.time += dt;
    this.angle += config.rotation * dt * (1 + audio.bass * 0.5);

    // 1. Background + Motion Trail
    const bgRgb = hexToRgb(config.bgColor);
    const fadeAlpha = 1 - Math.min(0.94, config.trail);
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(${bgRgb.r},${bgRgb.g},${bgRgb.b},${fadeAlpha})`;
    ctx.fillRect(0, 0, width, height);

    // Optional Custom Background Image
    if (this.bgImage) {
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
    const cx = width / 2;
    const cy = height / 2;
    const pulse = 1 + audio.beat * config.beatPulse * 0.16 + audio.bass * config.beatPulse * 0.08;
    const shakeMag = audio.beat * config.shake * 14;
    const sx = (Math.random() - 0.5) * shakeMag;
    const sy = (Math.random() - 0.5) * shakeMag;

    ctx.save();
    ctx.translate(cx + sx, cy + sy);
    ctx.scale(config.scale * pulse, config.scale * pulse);

    // Glow setup
    if (config.glow > 0) {
      ctx.shadowBlur = config.glow * (1 + audio.beat * 0.5);
      ctx.shadowColor = config.rainbow ? colorAt(config, 0.2, this.time, 0.9) : config.color1;
    } else {
      ctx.shadowBlur = 0;
    }

    // Apply Symmetry Modes
    const passes = this.getSymmetryPasses(config.symmetry);
    for (const pass of passes) {
      ctx.save();
      ctx.scale(pass.sx, pass.sy);
      this.drawShape(ctx, width, height, audio, config);
      ctx.restore();
    }

    // Optional Center Logo Image (pulses with beat)
    if (this.logoImage) {
      const baseR = Math.min(width, height) * 0.11 * (1 + audio.beat * 0.12);
      ctx.save();
      ctx.shadowBlur = config.glow * 0.5;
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

    // 3. Optional HUD Overlay (included in exports & snapshots)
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
    for (let x = (width / 2) % step; x < width; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = (height / 2) % step; y < height; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();

    // Crosshair axes
    ctx.strokeStyle = light ? 'rgba(0,0,0,0.11)' : 'rgba(255,255,255,0.09)';
    ctx.beginPath();
    ctx.moveTo(width / 2, 0);
    ctx.lineTo(width / 2, height);
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();
    ctx.restore();
  }

  drawHud(ctx, width, height, audio, config, meta) {
    const light = isLightBg(config.bgColor);
    const ink = light ? 'rgba(9,9,11,0.72)' : 'rgba(250,250,250,0.72)';
    const muted = light ? 'rgba(9,9,11,0.42)' : 'rgba(250,250,250,0.42)';
    const pad = Math.round(Math.min(width, height) * 0.035);
    const fontSize = Math.max(11, Math.round(Math.min(width, height) * 0.015));

    ctx.save();
    ctx.shadowBlur = 0;
    ctx.font = `700 ${fontSize}px "Inter", system-ui, sans-serif`;
    ctx.fillStyle = ink;
    ctx.textBaseline = 'bottom';

    const title = (config.hudTitle && config.hudTitle.trim()) || meta.title || 'WUSPER DYNAMIC';
    const yPos = meta.isExport ? height - pad : height - Math.max(pad, 92);
    ctx.textAlign = 'left';
    ctx.fillText(title.toUpperCase(), pad, yPos);

    ctx.font = `500 ${Math.max(10, Math.round(fontSize * 0.82))}px ui-monospace, monospace`;
    ctx.fillStyle = muted;
    const bpmText = audio.bpm > 0 ? `${audio.bpm} BPM` : 'LIVE';
    const subText = `${config.shape.toUpperCase()} · ${bpmText}${meta.timeLabel ? ' · ' + meta.timeLabel : ''}`;
    ctx.fillText(subText, pad, yPos + fontSize * 1.15);

    ctx.textAlign = 'right';
    ctx.fillText('dynamic.wusper.com', width - pad, yPos + fontSize * 1.15);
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

    // Breathing inner core ring
    ctx.beginPath();
    ctx.arc(0, 0, baseR * (0.92 + audio.bass * 0.08), 0, Math.PI * 2);
    ctx.strokeStyle = colorAt(config, 0.2, this.time, 0.55);
    ctx.lineWidth = Math.max(1.2, config.lineWidth * 0.7);
    ctx.stroke();

    for (let i = 0; i < count; i++) {
      const t = i / count;
      const a = t * Math.PI * 2;
      const v = bins[i];
      const len = Math.max(3, v * maxLen);
      const r0 = baseR;
      const r1 = baseR + len;

      const x0 = Math.cos(a) * r0;
      const y0 = Math.sin(a) * r0;
      const x1 = Math.cos(a) * r1;
      const y1 = Math.sin(a) * r1;

      const col = colorAt(config, t, this.time, 0.95);
      ctx.strokeStyle = col;
      ctx.fillStyle = col;

      if (config.renderStyle === 'dots') {
        ctx.beginPath();
        ctx.arc(x1, y1, Math.max(1.8, config.lineWidth * 0.85), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.lineWidth = config.renderStyle === 'stroke' ? Math.max(1, config.lineWidth * 0.7) : Math.max(1.5, (minDim * 0.85) / count * 0.55);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }

      if (config.peakCaps && i < audio.peakCaps.length) {
        const pr = baseR + audio.peakCaps[i] * maxLen + 7;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * pr, Math.sin(a) * pr, Math.max(1.2, config.lineWidth * 0.55), 0, Math.PI * 2);
        ctx.fillStyle = colorAt(config, t, this.time, 0.6);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 2. LIQUID ORB / ORGANIC BLOB
  drawOrb(ctx, minDim, audio, config) {
    const bins = audio.bins;
    const layers = 3;
    const ptsCount = Math.max(24, Math.min(120, Math.floor(bins.length * 0.75)));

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
        const mx = (p0.x + p1.x) / 2;
        const my = (p0.y + p1.y) / 2;
        if (i === 0) ctx.moveTo(mx, my);
        else ctx.quadraticCurveTo(p0.x, p0.y, mx, my);
      }
      ctx.closePath();

      const col = colorAt(config, layer / layers, this.time, 0.85 - layer * 0.18);
      if (config.renderStyle === 'fill' || config.renderStyle === 'both') {
        const grad = ctx.createRadialGradient(0, 0, baseR * 0.1, 0, 0, baseR + amp);
        grad.addColorStop(0, colorAt(config, 0, this.time, 0.35 - layer * 0.08));
        grad.addColorStop(1, colorAt(config, 1, this.time, 0.06));
        ctx.fillStyle = grad;
        ctx.fill();
      }
      if (config.renderStyle === 'dots') {
        ctx.fillStyle = col;
        for (const p of pts) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(1.5, config.lineWidth * 0.8), 0, Math.PI * 2);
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
    if (audio.isBeat || (audio.active && Math.random() < audio.bass * 0.12)) {
      this.ripples.push({
        r: minDim * 0.04,
        speed: minDim * (0.28 + audio.bass * 0.32),
        alpha: 1,
        hueT: (this.time * 0.25) % 1,
        w: config.lineWidth * (1.2 + audio.bass * 1.4)
      });
    }

    // Update & draw expanding shockwave rings
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.r += rp.speed / 60;
      rp.alpha -= 0.014;
      if (rp.alpha <= 0 || rp.r > minDim * 0.75) {
        this.ripples.splice(i, 1);
        continue;
      }
      ctx.beginPath();
      ctx.arc(0, 0, rp.r, 0, Math.PI * 2);
      ctx.strokeStyle = colorAt(config, rp.hueT, this.time, rp.alpha * 0.85);
      ctx.lineWidth = Math.max(1, rp.w * rp.alpha);
      ctx.stroke();
    }

    // Continuous harmonic frequency rings
    const ringCount = Math.max(5, Math.min(18, Math.floor(config.density / 8)));
    const bins = audio.bins;
    ctx.save();
    ctx.rotate(this.angle * 0.4);
    for (let rIdx = 0; rIdx < ringCount; rIdx++) {
      const t = rIdx / ringCount;
      const v = bins[Math.floor(t * (bins.length - 1))];
      const radius = minDim * (0.06 + t * 0.36) + v * minDim * 0.045;
      const segs = 72;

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
        for (let s = 0; s < 36; s++) {
          const a = (s / 36) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * radius, Math.sin(a) * radius, Math.max(1.2, config.lineWidth * 0.6), 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(1, config.lineWidth * (0.5 + v * 0.9));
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
    const startX = -totalW / 2;

    for (let i = 0; i < count; i++) {
      const t = i / count;
      const v = bins[i];
      const h = Math.max(2, v * maxH);
      const x = startX + i * barW;
      const bw = Math.max(1.5, barW * 0.68);
      const col = colorAt(config, t, this.time, 0.95);

      ctx.fillStyle = col;
      ctx.strokeStyle = col;

      if (config.renderStyle === 'dots') {
        ctx.beginPath();
        ctx.arc(x + bw / 2, -h, Math.max(2, bw * 0.45), 0, Math.PI * 2);
        ctx.arc(x + bw / 2, h, Math.max(2, bw * 0.45), 0, Math.PI * 2);
        ctx.fill();
      } else if (config.renderStyle === 'stroke') {
        ctx.lineWidth = Math.max(1, config.lineWidth * 0.7);
        ctx.strokeRect(x, -h, bw, h * 2);
      } else {
        const radius = Math.min(bw / 2, h, 6);
        this.roundRect(ctx, x, -h, bw, h * 2, radius);
        ctx.fill();
      }

      if (config.peakCaps && i < audio.peakCaps.length) {
        const ph = audio.peakCaps[i] * maxH + 6;
        ctx.fillStyle = colorAt(config, t, this.time, 0.65);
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

  // 5. STREAMLINE WAVE (Multi-layered Ribbon Oscilloscope)
  drawWave(ctx, width, height, audio, config) {
    const td = audio.timeData;
    const spanW = width * 0.86;
    const startX = -spanW / 2;
    const amp = height * 0.24 * config.gain;
    const layers = 4;

    for (let l = 0; l < layers; l++) {
      const tLayer = l / (layers - 1);
      const phase = this.time * (1.8 + l * 0.55);
      const step = Math.max(1, Math.floor(td.length / Math.max(48, config.density)));

      ctx.beginPath();
      let first = true;
      for (let i = 0; i < td.length; i += step) {
        const u = i / (td.length - 1);
        const x = startX + u * spanW;
        const env = Math.sin(u * Math.PI); // Taper at edges
        const sample = (td[i] - 128) / 128;
        const harmonic = Math.sin(u * Math.PI * (4 + l * 2) + phase) * audio.energy * 0.22;
        const y = (sample * (1 - l * 0.16) + harmonic) * amp * env;

        if (config.renderStyle === 'dots') {
          ctx.fillStyle = colorAt(config, u, this.time, 0.9 - l * 0.18);
          ctx.beginPath();
          ctx.arc(x, y, Math.max(1.5, config.lineWidth * 0.7), 0, Math.PI * 2);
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
          ctx.fillStyle = colorAt(config, 0.35, this.time, 0.14);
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
      const steps = 180;

      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const a = u * Math.PI * 2;
        const bin = bins[Math.floor((Math.abs(Math.sin(a * k * 0.5)) * (bins.length - 1)))];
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

  // 7. PARTICLE FIELD / GRAVITY NEBULA
  drawParticles(ctx, minDim, audio, config) {
    const activeCount = Math.max(30, Math.min(this.particles.length, config.density));
    const bins = audio.bins;
    const pts = [];

    for (let i = 0; i < activeCount; i++) {
      const p = this.particles[i];
      const v = bins[Math.floor(p.band * (bins.length - 1))];
      p.angle += (p.speed * 0.008 + config.rotation * 0.012) * (1 + v * 2.2);
      if (audio.isBeat) p.vr += 0.025 * (0.5 + p.band);
      p.vr *= 0.9;
      const r = minDim * (p.dist + p.vr + v * 0.12);
      const x = Math.cos(p.angle) * r;
      const y = Math.sin(p.angle) * r;
      pts.push({ x, y, v, p });
    }

    // Constellation links
    if (config.renderStyle !== 'dots') {
      const maxDist = minDim * 0.14;
      ctx.lineWidth = Math.max(0.7, config.lineWidth * 0.4);
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < Math.min(pts.length, i + 14); j++) {
          const dx = pts[i].x - pts[j].x;
          const dy = pts[i].y - pts[j].y;
          const d = Math.hypot(dx, dy);
          if (d < maxDist) {
            const alpha = (1 - d / maxDist) * 0.45 * (0.4 + audio.energy);
            ctx.strokeStyle = colorAt(config, pts[i].p.band, this.time, alpha);
            ctx.beginPath();
            ctx.moveTo(pts[i].x, pts[i].y);
            ctx.lineTo(pts[j].x, pts[j].y);
            ctx.stroke();
          }
        }
      }
    }

    // Draw stars
    for (const pt of pts) {
      const sz = pt.p.size * (1 + pt.v * 2.2);
      ctx.fillStyle = colorAt(config, pt.p.band, this.time, 0.92);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, sz, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 8. 3D PERSPECTIVE TERRAIN GRID
  drawTerrain(ctx, width, height, audio, config) {
    const cols = Math.max(18, Math.min(64, Math.floor(config.density * 0.6)));
    const row = new Float32Array(cols);
    for (let i = 0; i < cols; i++) {
      const binIdx = Math.floor((i / cols) * (audio.bins.length - 1));
      row[i] = audio.bins[binIdx];
    }
    this.terrainHistory.unshift(row);
    const maxRows = 24;
    if (this.terrainHistory.length > maxRows) this.terrainHistory.pop();

    const horizonY = -height * 0.22;
    const baseH = height * 0.22;

    for (let r = this.terrainHistory.length - 1; r >= 0; r--) {
      const depth = r / maxRows; // 0 = front, 1 = far
      const persp = 1 - depth * 0.72;
      const yBase = horizonY + (1 - depth) * height * 0.52;
      const rowW = width * 0.95 * persp;
      const startX = -rowW / 2;
      const data = this.terrainHistory[r];

      ctx.beginPath();
      for (let c = 0; c < data.length; c++) {
        const u = c / (data.length - 1);
        const x = startX + u * rowW;
        const elev = data[c] * baseH * persp;
        const y = yBase - elev;
        if (c === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      const alpha = (1 - depth) * 0.92;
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
    const startX = -spanW / 2;
    const count = Math.max(20, Math.min(90, Math.floor(config.density * 0.7)));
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
      const y1 = Math.sin(phase) * spread;
      const y2 = -Math.sin(phase) * spread;
      topPts.push({ x, y: y1, u, v, z: Math.cos(phase) });
      botPts.push({ x, y: y2, u, v, z: -Math.cos(phase) });
    }

    // Cross rungs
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

    // Two strands
    [topPts, botPts].forEach((strand, sIdx) => {
      if (config.renderStyle !== 'dots') {
        ctx.beginPath();
        strand.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.strokeStyle = colorAt(config, sIdx, this.time, 0.95);
        ctx.lineWidth = config.lineWidth * 1.1;
        ctx.stroke();
      }
      for (const p of strand) {
        const r = Math.max(2, config.lineWidth * (0.9 + p.v * 1.1) * (0.75 + p.z * 0.25));
        ctx.fillStyle = colorAt(config, p.u, this.time, 0.95);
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
    const step = Math.max(1, Math.floor(len / Math.max(120, config.density * 3)));

    ctx.save();
    ctx.rotate(this.angle * 0.5);
    ctx.beginPath();

    let first = true;
    for (let i = 0; i < len; i += step) {
      const u = i / len;
      const sx = (td[i] - 128) / 128;
      const sy = (td[(i + phaseShift) % len] - 128) / 128;

      // Blend pure time-domain XY with harmonic parametric Lissajous when quiet
      const idle = audio.active ? 0.18 : 0.65;
      const px = (sx * config.gain * 1.4 + Math.sin(u * Math.PI * 6 + this.time * 2) * idle) * radius;
      const py = (sy * config.gain * 1.4 + Math.cos(u * Math.PI * 4 - this.time * 1.5) * idle) * radius;

      if (config.renderStyle === 'dots') {
        ctx.fillStyle = colorAt(config, u, this.time, 0.9);
        ctx.beginPath();
        ctx.arc(px, py, Math.max(1.5, config.lineWidth * 0.7), 0, Math.PI * 2);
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
    const speed = 0.008 + audio.bass * 0.025 + audio.beat * 0.015;
    const sides = Math.max(3, Math.min(10, Math.round(config.density / 24) + 3));

    for (const ring of this.tunnelRings) {
      ring.z -= speed;
      if (ring.z <= 0.02) {
        ring.z = 1.0;
        ring.energy = audio.energy;
        ring.sides = sides;
      }

      const scale = 1 / ring.z;
      const r = minDim * 0.055 * scale;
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

  // 12. ARCHITECTURAL DOT MATRIX LED
  drawMatrix(ctx, width, height, audio, config) {
    const cols = Math.max(10, Math.min(36, Math.round(Math.sqrt(config.density) * 2.2)));
    const rows = Math.max(6, Math.round(cols * (height / width)));
    const gridW = width * 0.8;
    const gridH = height * 0.68;
    const cellX = gridW / cols;
    const cellY = gridH / rows;
    const startX = -gridW / 2 + cellX / 2;
    const startY = -gridH / 2 + cellY / 2;
    const maxR = Math.min(cellX, cellY) * 0.44;
    const bins = audio.bins;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = startX + c * cellX;
        const y = startY + r * cellY;
        const distNorm = Math.hypot(x / (gridW * 0.5), y / (gridH * 0.5));
        const binIdx = Math.min(bins.length - 1, Math.floor(Math.min(1, distNorm) * (bins.length - 1)));
        const ripple = (Math.sin(distNorm * 6 - this.time * 4) + 1) * 0.15;
        const v = Math.min(1.4, bins[binIdx] + ripple * audio.energy);
        const rad = Math.max(1.4, maxR * (0.18 + v * 0.85));

        const col = colorAt(config, Math.min(1, distNorm), this.time, 0.25 + Math.min(0.75, v * 0.8));
        ctx.fillStyle = col;
        ctx.strokeStyle = col;

        if (config.renderStyle === 'stroke') {
          ctx.lineWidth = Math.max(1, config.lineWidth * 0.55);
          ctx.strokeRect(x - rad, y - rad, rad * 2, rad * 2);
        } else {
          ctx.beginPath();
          ctx.arc(x, y, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
}
