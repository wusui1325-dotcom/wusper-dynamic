export const SHAPES = [
  { id: 'radial', name: '放射環形', icon: 'shapeRadial' },
  { id: 'orb', name: '有機液態球', icon: 'shapeOrb' },
  { id: 'ripples', name: '同心波紋', icon: 'shapeRipples' },
  { id: 'bars', name: '雙向對稱柱', icon: 'shapeBars' },
  { id: 'wave', name: '流線波形', icon: 'shapeWave' },
  { id: 'mandala', name: '極座標花瓣', icon: 'shapeMandala' },
  { id: 'particles', name: '引力星雲', icon: 'shapeParticles' },
  { id: 'terrain', name: '3D 地形網格', icon: 'shapeTerrain' },
  { id: 'helix', name: 'DNA 雙螺旋', icon: 'shapeHelix' },
  { id: 'lissajous', name: '李薩如示波', icon: 'shapeLissajous' },
  { id: 'tunnel', name: '幾何隧道', icon: 'shapeTunnel' },
  { id: 'matrix', name: '點陣矩陣', icon: 'shapeMatrix' }
];

export const PALETTES = [
  { id: 'mono-dark', name: '極簡黑白', icon: 'contrast', c1: '#FFFFFF', c2: '#71717A', bg: '#050507', rainbow: false },
  { id: 'mono-light', name: '反轉墨白', icon: 'sun', c1: '#09090B', c2: '#71717A', bg: '#F4F4F5', rainbow: false },
  { id: 'cyber-cyan', name: '霓虹青藍', icon: 'zap', c1: '#00F5FF', c2: '#3B82F6', bg: '#040812', rainbow: false },
  { id: 'violet-pulse', name: '賽博紫紅', icon: 'sparkles', c1: '#F43F5E', c2: '#8B5CF6', bg: '#090512', rainbow: false },
  { id: 'aurora', name: '極光翠綠', icon: 'waves', c1: '#34D399', c2: '#06B6D4', bg: '#040D0C', rainbow: false },
  { id: 'ember', name: '熔金落日', icon: 'flame', c1: '#FBBF24', c2: '#EF4444', bg: '#0D0604', rainbow: false },
  { id: 'spectrum', name: '全彩光譜', icon: 'palette', c1: '#FF3B30', c2: '#00D4FF', bg: '#050508', rainbow: true },
  { id: 'silver-ice', name: '銀霜冷光', icon: 'droplet', c1: '#E2E8F0', c2: '#38BDF8', bg: '#060911', rainbow: false }
];

export const DEFAULT_CONFIG = {
  shape: 'radial',
  renderStyle: 'both', // fill | stroke | both | dots
  symmetry: 'none',    // none | mirrorX | mirrorY | quad
  gain: 1.35,
  smoothing: 0.78,
  fftSize: 2048,
  bass: 1.2,
  mid: 1.0,
  treble: 1.1,
  density: 96,
  scale: 1.0,
  rotation: 0.25,
  lineWidth: 2.5,
  beatPulse: 0.35,
  palette: 'mono-dark',
  color1: '#FFFFFF',
  color2: '#71717A',
  bgColor: '#050507',
  rainbow: false,
  trail: 0.22,
  glow: 14,
  shake: 0.15,
  bgGrid: true,
  peakCaps: true,
  showHud: true,
  hudTitle: '',
  bgOpacity: 0.35
};

export const PRESETS = [
  {
    id: 'arch-mono',
    name: '極簡黑白建築',
    icon: 'shapeRadial',
    patch: {
      shape: 'radial', renderStyle: 'both', symmetry: 'none',
      palette: 'mono-dark', color1: '#FFFFFF', color2: '#71717A', bgColor: '#050507', rainbow: false,
      density: 96, glow: 10, trail: 0.2, bgGrid: true, peakCaps: true, rotation: 0.2, beatPulse: 0.35
    }
  },
  {
    id: 'liquid-plasma',
    name: '液態電漿球',
    icon: 'shapeOrb',
    patch: {
      shape: 'orb', renderStyle: 'both', symmetry: 'none',
      palette: 'violet-pulse', color1: '#F43F5E', color2: '#8B5CF6', bgColor: '#090512', rainbow: false,
      density: 120, glow: 26, trail: 0.35, bgGrid: false, rotation: 0.4, beatPulse: 0.5
    }
  },
  {
    id: 'cyber-tunnel',
    name: '賽博幾何隧道',
    icon: 'shapeTunnel',
    patch: {
      shape: 'tunnel', renderStyle: 'stroke', symmetry: 'none',
      palette: 'cyber-cyan', color1: '#00F5FF', color2: '#3B82F6', bgColor: '#040812', rainbow: false,
      density: 64, glow: 22, trail: 0.45, bgGrid: false, rotation: 0.65, beatPulse: 0.45
    }
  },
  {
    id: 'aurora-wave',
    name: '極光流線波',
    icon: 'shapeWave',
    patch: {
      shape: 'wave', renderStyle: 'both', symmetry: 'mirrorY',
      palette: 'aurora', color1: '#34D399', color2: '#06B6D4', bgColor: '#040D0C', rainbow: false,
      density: 140, glow: 18, trail: 0.28, bgGrid: true, rotation: 0, beatPulse: 0.25
    }
  },
  {
    id: 'lotus-spectrum',
    name: '全彩花瓣曼陀羅',
    icon: 'shapeMandala',
    patch: {
      shape: 'mandala', renderStyle: 'both', symmetry: 'none',
      palette: 'spectrum', color1: '#FF3B30', color2: '#00D4FF', bgColor: '#050508', rainbow: true,
      density: 110, glow: 20, trail: 0.3, bgGrid: false, rotation: 0.35, beatPulse: 0.4
    }
  },
  {
    id: 'nebula-stars',
    name: '引力星雲粒子',
    icon: 'shapeParticles',
    patch: {
      shape: 'particles', renderStyle: 'both', symmetry: 'none',
      palette: 'silver-ice', color1: '#E2E8F0', color2: '#38BDF8', bgColor: '#060911', rainbow: false,
      density: 110, glow: 16, trail: 0.4, bgGrid: false, rotation: 0.3, beatPulse: 0.5
    }
  },
  {
    id: 'ink-terrain',
    name: '墨白 3D 地形',
    icon: 'shapeTerrain',
    patch: {
      shape: 'terrain', renderStyle: 'stroke', symmetry: 'none',
      palette: 'mono-light', color1: '#09090B', color2: '#71717A', bgColor: '#F4F4F5', rainbow: false,
      density: 72, glow: 0, trail: 0.12, bgGrid: false, rotation: 0, beatPulse: 0.2
    }
  },
  {
    id: 'ember-bars',
    name: '熔金對稱頻譜',
    icon: 'shapeBars',
    patch: {
      shape: 'bars', renderStyle: 'both', symmetry: 'mirrorX',
      palette: 'ember', color1: '#FBBF24', color2: '#EF4444', bgColor: '#0D0604', rainbow: false,
      density: 88, glow: 18, trail: 0.22, bgGrid: true, peakCaps: true, rotation: 0, beatPulse: 0.3
    }
  }
];

export function randomVisualConfig(current) {
  const shape = SHAPES[Math.floor(Math.random() * SHAPES.length)].id;
  const pal = PALETTES[Math.floor(Math.random() * PALETTES.length)];
  const styles = ['both', 'fill', 'stroke', 'dots'];
  const syms = ['none', 'none', 'mirrorX', 'mirrorY', 'quad'];
  return {
    ...current,
    shape,
    renderStyle: styles[Math.floor(Math.random() * styles.length)],
    symmetry: syms[Math.floor(Math.random() * syms.length)],
    palette: pal.id,
    color1: pal.c1,
    color2: pal.c2,
    bgColor: pal.bg,
    rainbow: pal.rainbow,
    density: 48 + Math.floor(Math.random() * 12) * 12,
    glow: pal.id === 'mono-light' ? 0 : Math.floor(Math.random() * 28) + 6,
    trail: +(Math.random() * 0.45 + 0.1).toFixed(2),
    rotation: +((Math.random() - 0.5) * 1.4).toFixed(2),
    beatPulse: +(Math.random() * 0.55 + 0.15).toFixed(2)
  };
}
