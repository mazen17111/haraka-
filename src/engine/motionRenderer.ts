import type {
  AspectRatio,
  ExportQuality,
  MotionScene,
  ResolvedLanguage,
  StoryboardPlan,
  TransitionType,
  VideoColors,
  VideoLanguage,
} from '../types/motion';

export interface RenderOptions {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  currentTime: number;
  totalDuration: number;
  plan: StoryboardPlan;
  colors: VideoColors;
  language: VideoLanguage;
  aspectRatio: AspectRatio;
  transition?: TransitionType;
  logoImage: HTMLImageElement | null;
  screenshotImages: HTMLImageElement[];
  videoElements?: HTMLVideoElement[];
  showSubtitles: boolean;
}

function clamp(val: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, val));
}

function easeOutExpo(t: number): number {
  const x = clamp(t);
  return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

function easeOutBack(t: number): number {
  const x = clamp(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function easeInOutCubic(t: number): number {
  const x = clamp(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return `rgba(255,255,255,${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function isLightColor(hex: string): boolean {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return false;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.6;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3
): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        // Append remaining words gracefully if near limit
        const rest = words.slice(i + 1).join(' ');
        if (rest) {
          const candidate = `${current} ${rest}`;
          if (ctx.measureText(candidate).width <= maxWidth) {
            current = candidate;
          } else {
            let trimmed = candidate;
            while (trimmed.length > 4 && ctx.measureText(trimmed + '…').width > maxWidth) {
              trimmed = trimmed.slice(0, -1);
            }
            current = trimmed + '…';
          }
        }
        break;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

function getFontFamily(language: ResolvedLanguage, weight: 'display' | 'body' | 'mono'): string {
  if (weight === 'mono') return '"JetBrains Mono", monospace';
  if (language === 'ar') {
    return weight === 'display'
      ? '"Cairo", "IBM Plex Sans Arabic", sans-serif'
      : '"IBM Plex Sans Arabic", "Cairo", sans-serif';
  }
  return weight === 'display' ? '"Outfit", "Cairo", sans-serif' : '"Outfit", "IBM Plex Sans Arabic", sans-serif';
}

export function getCanvasResolution(
  aspectRatio: AspectRatio,
  mode: 'preview' | 'export',
  quality: ExportQuality = '720p'
): { width: number; height: number } {
  const scale = mode === 'preview' ? 0.65 : quality === '1080p' ? 1 : 0.67;
  const toEven = (v: number) => Math.max(2, Math.round((v * scale) / 2) * 2);
  if (aspectRatio === '9:16') {
    return { width: toEven(1080), height: toEven(1920) };
  }
  if (aspectRatio === '1:1') {
    return { width: toEven(1080), height: toEven(1080) };
  }
  return { width: toEven(1920), height: toEven(1080) };
}

function drawAnimatedBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  t: number,
  colors: VideoColors,
  designVariant = 0
) {
  const variant = ((Math.round(designVariant) % 6) + 6) % 6;
  const lightBg = isLightColor(colors.background);

  // Base fill
  ctx.fillStyle = colors.background;
  ctx.fillRect(0, 0, width, height);

  // Variant 1: Diagonal Slash Brutalist
  if (variant === 1) {
    const slide = Math.sin(t * 0.4) * width * 0.03;
    ctx.save();
    ctx.fillStyle = hexToRgba(colors.surface, 0.95);
    ctx.beginPath();
    ctx.moveTo(width * 0.42 + slide, 0);
    ctx.lineTo(width, 0);
    ctx.lineTo(width, height);
    ctx.lineTo(width * 0.22 + slide, height);
    ctx.closePath();
    ctx.fill();

    // Bold diagonal accent ribbon
    ctx.strokeStyle = hexToRgba(colors.primary, 0.75);
    ctx.lineWidth = Math.max(6, Math.round(Math.min(width, height) * 0.012));
    ctx.beginPath();
    ctx.moveTo(width * 0.42 + slide, 0);
    ctx.lineTo(width * 0.22 + slide, height);
    ctx.stroke();

    // Parallel geometric stripes
    ctx.strokeStyle = hexToRgba(colors.accent, 0.18);
    ctx.lineWidth = 2;
    for (let i = -2; i <= 3; i++) {
      const xOff = i * 44;
      ctx.beginPath();
      ctx.moveTo(width * 0.42 + slide + xOff, 0);
      ctx.lineTo(width * 0.22 + slide + xOff, height);
      ctx.stroke();
    }

    // Corner framing brackets
    const pad = Math.round(Math.min(width, height) * 0.05);
    const arm = Math.round(Math.min(width, height) * 0.06);
    ctx.strokeStyle = hexToRgba(colors.primary, 0.55);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(pad, pad + arm);
    ctx.lineTo(pad, pad);
    ctx.lineTo(pad + arm, pad);
    ctx.moveTo(width - pad - arm, height - pad);
    ctx.lineTo(width - pad, height - pad);
    ctx.lineTo(width - pad, height - pad - arm);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Variant 2: Editorial Split Panel
  if (variant === 2) {
    ctx.save();
    const panelW = width * 0.24;
    const pulse = Math.sin(t * 0.5) * 8;
    ctx.fillStyle = hexToRgba(colors.primary, lightBg ? 0.16 : 0.2);
    ctx.fillRect(0, 0, panelW + pulse, height);

    ctx.fillStyle = colors.primary;
    ctx.fillRect(panelW + pulse - 4, 0, 4, height);

    // Subtle horizontal editorial hairlines
    ctx.strokeStyle = lightBg ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1;
    const rows = 6;
    for (let r = 1; r < rows; r++) {
      const y = (height / rows) * r;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Accent corner orb
    const g = ctx.createRadialGradient(width * 0.85, height * 0.2, 0, width * 0.85, height * 0.2, width * 0.45);
    g.addColorStop(0, hexToRgba(colors.accent, 0.24));
    g.addColorStop(1, hexToRgba(colors.accent, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
    return;
  }

  // Variant 3: Cyber Horizon Perspective Grid
  if (variant === 3) {
    ctx.save();
    const horizonY = height * 0.46;
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
    skyGrad.addColorStop(0, colors.background);
    skyGrad.addColorStop(1, hexToRgba(colors.primary, 0.22));
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, horizonY);

    // Horizon glow line
    ctx.strokeStyle = colors.accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(width, horizonY);
    ctx.stroke();

    // Perspective converging rays
    ctx.strokeStyle = hexToRgba(colors.primary, 0.24);
    ctx.lineWidth = 1.2;
    const vpX = width * 0.5;
    for (let i = -8; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(vpX + i * (width * 0.04), horizonY);
      ctx.lineTo(vpX + i * (width * 0.22), height);
      ctx.stroke();
    }
    // Scrolling horizontal depth lines
    for (let j = 0; j < 7; j++) {
      const prog = ((j / 7) + (t * 0.18)) % 1;
      const y = horizonY + Math.pow(prog, 2) * (height - horizonY);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Variant 4: Bauhaus Geometric Blocks
  if (variant === 4) {
    ctx.save();
    const s = Math.min(width, height);
    const drift = Math.sin(t * 0.6) * 18;
    const drift2 = Math.cos(t * 0.5) * 14;

    // Large solid circle top-left
    ctx.fillStyle = hexToRgba(colors.primary, lightBg ? 0.18 : 0.24);
    ctx.beginPath();
    ctx.arc(width * 0.12, height * 0.2 + drift, s * 0.24, 0, Math.PI * 2);
    ctx.fill();

    // Solid accent block bottom-right
    drawRoundedRect(ctx, width * 0.72 + drift2, height * 0.64, s * 0.36, s * 0.36, 28);
    ctx.fillStyle = hexToRgba(colors.accent, lightBg ? 0.18 : 0.2);
    ctx.fill();

    // Hollow bold ring center-right
    ctx.strokeStyle = hexToRgba(colors.primary, 0.4);
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(width * 0.82, height * 0.25 - drift * 0.6, s * 0.11, 0, Math.PI * 2);
    ctx.stroke();

    // Crisp dot matrix accent
    ctx.fillStyle = hexToRgba(colors.text, 0.14);
    for (let gx = 0; gx < 5; gx++) {
      for (let gy = 0; gy < 4; gy++) {
        ctx.beginPath();
        ctx.arc(width * 0.08 + gx * 22, height * 0.74 + gy * 22, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  // Variant 5: Aurora Wave & Bokeh Spotlight
  if (variant === 5) {
    ctx.save();
    const gradTop = ctx.createRadialGradient(width * 0.5, height * 0.15, 0, width * 0.5, height * 0.15, Math.max(width, height) * 0.65);
    gradTop.addColorStop(0, hexToRgba(colors.accent, 0.22));
    gradTop.addColorStop(1, hexToRgba(colors.background, 0));
    ctx.fillStyle = gradTop;
    ctx.fillRect(0, 0, width, height);

    // Layered flowing bezier waves
    for (let w = 0; w < 2; w++) {
      ctx.beginPath();
      const baseY = height * (0.68 + w * 0.12);
      ctx.moveTo(0, baseY);
      ctx.bezierCurveTo(
        width * 0.3,
        baseY - 60 * Math.sin(t * 0.7 + w),
        width * 0.65,
        baseY + 70 * Math.cos(t * 0.6 + w),
        width,
        baseY - 20
      );
      ctx.lineTo(width, height);
      ctx.lineTo(0, height);
      ctx.closePath();
      ctx.fillStyle = hexToRgba(w === 0 ? colors.primary : colors.accent, w === 0 ? 0.18 : 0.14);
      ctx.fill();
    }

    // Soft floating bokeh circles
    for (let b = 0; b < 6; b++) {
      const bx = width * ((0.14 + b * 0.16 + Math.sin(t * 0.3 + b) * 0.03) % 1);
      const by = height * (0.2 + ((b * 0.23 + Math.cos(t * 0.4 + b) * 0.05) % 0.6));
      ctx.fillStyle = hexToRgba(b % 2 === 0 ? colors.primary : colors.accent, 0.14);
      ctx.beginPath();
      ctx.arc(bx, by, 14 + (b % 3) * 12, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  // Variant 0 (Default): Orbit Ring Studio
  const orb1X = width * (0.25 + 0.12 * Math.sin(t * 0.45));
  const orb1Y = height * (0.28 + 0.1 * Math.cos(t * 0.35));
  const grad1 = ctx.createRadialGradient(orb1X, orb1Y, 0, orb1X, orb1Y, Math.max(width, height) * 0.55);
  grad1.addColorStop(0, hexToRgba(colors.primary, lightBg ? 0.14 : 0.22));
  grad1.addColorStop(1, hexToRgba(colors.primary, 0));
  ctx.fillStyle = grad1;
  ctx.fillRect(0, 0, width, height);

  const orb2X = width * (0.78 + 0.1 * Math.cos(t * 0.38));
  const orb2Y = height * (0.75 + 0.12 * Math.sin(t * 0.42));
  const grad2 = ctx.createRadialGradient(orb2X, orb2Y, 0, orb2X, orb2Y, Math.max(width, height) * 0.5);
  grad2.addColorStop(0, hexToRgba(colors.accent, lightBg ? 0.12 : 0.16));
  grad2.addColorStop(1, hexToRgba(colors.accent, 0));
  ctx.fillStyle = grad2;
  ctx.fillRect(0, 0, width, height);

  const gridSpacing = Math.round(Math.min(width, height) / 10);
  const offset = (t * 14) % gridSpacing;
  ctx.strokeStyle = lightBg ? 'rgba(15, 23, 42, 0.045)' : 'rgba(255, 255, 255, 0.04)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = -gridSpacing + offset; x < width + gridSpacing; x += gridSpacing) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let y = -gridSpacing + offset * 0.5; y < height + gridSpacing; y += gridSpacing) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  ctx.save();
  ctx.strokeStyle = hexToRgba(colors.primary, lightBg ? 0.14 : 0.16);
  ctx.lineWidth = 1.5;
  const ringR = Math.min(width, height) * 0.32;
  ctx.translate(width * 0.5, height * 0.5);
  ctx.rotate(t * 0.08);
  ctx.setLineDash([12, 18]);
  ctx.beginPath();
  ctx.arc(0, 0, ringR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.rotate(-t * 0.15);
  ctx.strokeStyle = hexToRgba(colors.accent, lightBg ? 0.12 : 0.12);
  ctx.setLineDash([6, 24]);
  ctx.beginPath();
  ctx.arc(0, 0, ringR * 1.24, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawLogoMark(
  ctx: CanvasRenderingContext2D,
  logoImage: HTMLImageElement | null,
  brandName: string,
  cx: number,
  cy: number,
  size: number,
  colors: VideoColors,
  language: ResolvedLanguage,
  progress: number
) {
  const s = easeOutBack(progress);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);

  // Subtle glow ring behind logo
  const halo = ctx.createRadialGradient(0, 0, size * 0.2, 0, 0, size * 0.95);
  halo.addColorStop(0, hexToRgba(colors.primary, 0.28));
  halo.addColorStop(1, hexToRgba(colors.primary, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.95, 0, Math.PI * 2);
  ctx.fill();

  // Container plate
  drawRoundedRect(ctx, -size * 0.52, -size * 0.52, size * 1.04, size * 1.04, size * 0.24);
  ctx.fillStyle = hexToRgba(colors.surface, 0.92);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = hexToRgba(colors.primary, 0.45);
  ctx.stroke();

  if (logoImage && logoImage.complete && logoImage.naturalWidth > 0) {
    const pad = size * 0.16;
    const maxW = size - pad * 2;
    const maxH = size - pad * 2;
    const ratio = Math.min(maxW / logoImage.naturalWidth, maxH / logoImage.naturalHeight);
    const drawW = logoImage.naturalWidth * ratio;
    const drawH = logoImage.naturalHeight * ratio;
    ctx.drawImage(logoImage, -drawW / 2, -drawH / 2, drawW, drawH);
  } else {
    // Sleek geometric monogram fallback
    const initial = (brandName || 'H').trim().charAt(0).toUpperCase();
    ctx.fillStyle = colors.primary;
    ctx.font = `800 ${Math.round(size * 0.48)}px ${getFontFamily(language, 'display')}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initial, 0, size * 0.03);
  }

  ctx.restore();
}

function drawLogoCornerBug(
  ctx: CanvasRenderingContext2D,
  logoImage: HTMLImageElement | null,
  brandName: string,
  width: number,
  height: number,
  colors: VideoColors,
  language: ResolvedLanguage
) {
  const pad = Math.round(Math.min(width, height) * 0.045);
  const badgeH = Math.round(Math.min(width, height) * 0.055);
  const isRtl = language === 'ar';

  ctx.save();
  ctx.globalAlpha = 0.85;
  const x = isRtl ? width - pad - badgeH : pad;
  const y = pad;

  if (logoImage && logoImage.complete && logoImage.naturalWidth > 0) {
    drawRoundedRect(ctx, x, y, badgeH, badgeH, badgeH * 0.25);
    ctx.fillStyle = hexToRgba(colors.surface, 0.85);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(colors.text, 0.15);
    ctx.lineWidth = 1;
    ctx.stroke();

    const inner = badgeH * 0.72;
    const r = Math.min(inner / logoImage.naturalWidth, inner / logoImage.naturalHeight);
    const dw = logoImage.naturalWidth * r;
    const dh = logoImage.naturalHeight * r;
    ctx.drawImage(logoImage, x + (badgeH - dw) / 2, y + (badgeH - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = hexToRgba(colors.text, 0.7);
    ctx.font = `700 ${Math.round(badgeH * 0.45)}px ${getFontFamily(language, 'display')}`;
    ctx.textAlign = isRtl ? 'right' : 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(brandName, isRtl ? width - pad : pad, y + badgeH / 2, width * 0.38);
  }
  ctx.restore();
}

function drawSceneContent(
  ctx: CanvasRenderingContext2D,
  scene: MotionScene,
  localTime: number,
  sceneDuration: number,
  opts: RenderOptions,
  resolvedLanguage: ResolvedLanguage,
  sceneOpacityScale = 1
) {
  const { width, height, plan, aspectRatio, logoImage, screenshotImages, videoElements = [] } = opts;
  const colors = scene.sceneColors || opts.colors;
  const language = resolvedLanguage;
  const progress = clamp(localTime / Math.max(0.1, sceneDuration));
  const enter = easeOutExpo(clamp(localTime / 0.55));
  const alpha = clamp(enter * sceneOpacityScale);

  const isPortrait = aspectRatio === '9:16';
  const baseScale = Math.min(width, height);
  const isRtl = language === 'ar';
  ctx.direction = isRtl ? 'rtl' : 'ltr';

  ctx.save();
  ctx.globalAlpha = alpha;

  // 1. LOGO INTRO
  if (scene.type === 'logo_intro') {
    const logoSize = Math.round(baseScale * (isPortrait ? 0.22 : 0.23));
    const logoY = height * 0.36;
    drawLogoMark(ctx, logoImage, plan.brandName, width / 2, logoY, logoSize, colors, language, clamp(localTime / 0.7));

    const textEnter = easeOutExpo(clamp((localTime - 0.25) / 0.65));
    const slideY = (1 - textEnter) * 28;

    ctx.save();
    ctx.globalAlpha = alpha * textEnter;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Headline
    const titleSize = Math.round(baseScale * (isPortrait ? 0.068 : 0.072));
    ctx.font = `800 ${titleSize}px ${getFontFamily(language, 'display')}`;
    ctx.fillStyle = colors.text;
    const headlineLines = wrapTextLines(ctx, scene.headline || plan.brandName, width * 0.82, 2);
    const lineH = titleSize * 1.25;
    const startY = height * 0.58 + slideY;
    headlineLines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, startY + idx * lineH);
    });

    // Accent bar wipe
    const barW = Math.round(baseScale * 0.16 * easeOutExpo(clamp((localTime - 0.45) / 0.5)));
    drawRoundedRect(ctx, width / 2 - barW / 2, startY + headlineLines.length * lineH - titleSize * 0.1, barW, 5, 3);
    ctx.fillStyle = colors.primary;
    ctx.fill();

    // Subheadline
    const subSize = Math.round(baseScale * (isPortrait ? 0.032 : 0.033));
    ctx.font = `500 ${subSize}px ${getFontFamily(language, 'body')}`;
    ctx.fillStyle = hexToRgba(colors.text, 0.78);
    const subLines = wrapTextLines(ctx, scene.subheadline || plan.tagline, width * 0.76, 2);
    subLines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, startY + headlineLines.length * lineH + subSize * 1.3 + idx * subSize * 1.35);
    });
    ctx.restore();
  }

  // 2. KINETIC TYPOGRAPHY
  else if (scene.type === 'kinetic_typography') {
    const t1 = easeOutExpo(clamp(localTime / 0.55));
    const t2 = easeOutExpo(clamp((localTime - 0.22) / 0.6));
    const t3 = easeOutExpo(clamp((localTime - 0.4) / 0.6));

    // Kinetic accent bar behind headline
    ctx.save();
    const blockW = width * 0.78;
    const blockX = (width - blockW) / 2;

    if (scene.badgeText) {
      ctx.globalAlpha = alpha * t1;
      ctx.textAlign = 'center';
      ctx.font = `600 ${Math.round(baseScale * 0.026)}px ${getFontFamily(language, 'body')}`;
      ctx.fillStyle = colors.accent;
      ctx.fillText(scene.badgeText, width / 2, height * 0.31 + (1 - t1) * 18);
    }

    ctx.globalAlpha = alpha * t2;
    const headSize = Math.round(baseScale * (isPortrait ? 0.072 : 0.078));
    ctx.font = `800 ${headSize}px ${getFontFamily(language, 'display')}`;
    ctx.fillStyle = colors.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines = wrapTextLines(ctx, scene.headline, blockW, 3);
    const lineH = headSize * 1.28;
    const baseY = height * 0.44 - ((lines.length - 1) * lineH) / 2 + (1 - t2) * 32;

    if (lines.length > 0) {
      lines.forEach((line, idx) => {
        // Subtle highlight underline on first line
        if (idx === 0) {
          const m = ctx.measureText(line).width;
          const uw = m * t2;
          ctx.fillStyle = hexToRgba(colors.primary, 0.28);
          drawRoundedRect(ctx, width / 2 - uw / 2, baseY + headSize * 0.24, uw, headSize * 0.26, 6);
          ctx.fill();
        }
        ctx.fillStyle = colors.text;
        ctx.fillText(line, width / 2, baseY + idx * lineH);
      });
    }

    if ((scene.subheadline || '').trim()) {
      ctx.globalAlpha = alpha * t3;
      const subSize = Math.round(baseScale * 0.032);
      ctx.font = `500 ${subSize}px ${getFontFamily(language, 'body')}`;
      ctx.fillStyle = hexToRgba(colors.text, 0.78);
      const subLines = wrapTextLines(ctx, scene.subheadline, width * 0.72, 2);
      subLines.forEach((line, idx) => {
        ctx.fillText(line, width / 2, baseY + lines.length * lineH + subSize * 0.9 + idx * subSize * 1.4);
      });
    }
    ctx.restore();
  }

  // 3. WEBSITE SHOWCASE (Uses uploaded screenshot if present, or crisp animated UI mockup)
  else if (scene.type === 'website_showcase') {
    const frameEnter = easeOutExpo(clamp(localTime / 0.75));
    const textEnter = easeOutExpo(clamp((localTime - 0.15) / 0.6));
    const hasTitleText = Boolean(
      (scene.headline || '').trim() || (scene.subheadline || '').trim() || (scene.badgeText || '').trim()
    );

    // Layout differs slightly for Portrait vs Landscape/Square or empty-text full showcase
    const frameW = !hasTitleText
      ? width * 0.84
      : isPortrait
        ? width * 0.86
        : aspectRatio === '1:1'
          ? width * 0.78
          : width * 0.56;
    const frameH = !hasTitleText
      ? height * 0.76
      : isPortrait
        ? height * 0.42
        : aspectRatio === '1:1'
          ? height * 0.44
          : height * 0.64;
    const frameX = !hasTitleText || isPortrait || aspectRatio === '1:1'
      ? (width - frameW) / 2
      : isRtl
        ? width * 0.06
        : width * 0.38;
    const frameY = !hasTitleText
      ? (height - frameH) / 2 + (1 - frameEnter) * 28
      : isPortrait || aspectRatio === '1:1'
        ? height * 0.36 + (1 - frameEnter) * 40
        : (height - frameH) / 2 + (1 - frameEnter) * 32;

    // Text block (only rendered if user entered text)
    if (hasTitleText) {
      ctx.save();
      ctx.globalAlpha = alpha * textEnter;
      const textX = isPortrait || aspectRatio === '1:1'
        ? width / 2
        : isRtl
          ? width * 0.94
          : width * 0.06;
      ctx.textAlign = isPortrait || aspectRatio === '1:1' ? 'center' : isRtl ? 'right' : 'left';
      ctx.textBaseline = 'middle';

      const textMaxW = isPortrait || aspectRatio === '1:1' ? width * 0.84 : width * 0.28;
      const textBaseY = isPortrait || aspectRatio === '1:1' ? height * 0.17 : height * 0.42;

      if (scene.badgeText) {
        ctx.font = `600 ${Math.round(baseScale * 0.024)}px ${getFontFamily(language, 'body')}`;
        ctx.fillStyle = colors.primary;
        ctx.fillText(scene.badgeText, textX, textBaseY - baseScale * 0.065);
      }

      const headSize = Math.round(baseScale * (isPortrait ? 0.052 : 0.048));
      ctx.font = `800 ${headSize}px ${getFontFamily(language, 'display')}`;
      ctx.fillStyle = colors.text;
      const headLines = wrapTextLines(ctx, scene.headline, textMaxW, 3);
      headLines.forEach((line, i) => {
        ctx.fillText(line, textX, textBaseY + i * headSize * 1.25);
      });

      const subSize = Math.round(baseScale * (isPortrait ? 0.028 : 0.025));
      ctx.font = `400 ${subSize}px ${getFontFamily(language, 'body')}`;
      ctx.fillStyle = hexToRgba(colors.text, 0.76);
      const subLines = wrapTextLines(ctx, scene.subheadline, textMaxW, 3);
      subLines.forEach((line, i) => {
        ctx.fillText(line, textX, textBaseY + headLines.length * headSize * 1.25 + subSize * 0.8 + i * subSize * 1.38);
      });
      ctx.restore();
    }

    // Showcase Card Frame (Clean Photo vs Browser Chrome)
    const isCleanFrame = scene.frameStyle === 'clean';
    ctx.save();
    ctx.globalAlpha = alpha * frameEnter;

    // Shadow
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 18;
    drawRoundedRect(ctx, frameX, frameY, frameW, frameH, isCleanFrame ? 20 : 16);
    ctx.fillStyle = colors.surface;
    ctx.fill();
    ctx.shadowColor = 'transparent';

    // Border
    ctx.lineWidth = isCleanFrame ? 2 : 1.5;
    ctx.strokeStyle = isCleanFrame ? hexToRgba(colors.primary, 0.45) : hexToRgba(colors.text, 0.16);
    ctx.stroke();

    let chromeH = 0;
    if (!isCleanFrame) {
      // Window Chrome Bar
      chromeH = Math.round(frameH * 0.08);
      drawRoundedRect(ctx, frameX, frameY, frameW, chromeH, 16);
      ctx.fillStyle = hexToRgba(colors.background, 0.65);
      ctx.fill();

      // Window Dots
      const dotY = frameY + chromeH / 2;
      const dotColors = ['#EF4444', '#F59E0B', '#10B981'];
      dotColors.forEach((dc, idx) => {
        ctx.beginPath();
        ctx.arc(frameX + 20 + idx * 16, dotY, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = dc;
        ctx.fill();
      });
    }

    // Clip Viewport Content
    const viewX = frameX + 2;
    const viewY = frameY + (isCleanFrame ? 2 : chromeH);
    const viewW = frameW - 4;
    const viewH = frameH - (isCleanFrame ? 4 : chromeH + 2);

    ctx.save();
    drawRoundedRect(ctx, viewX, viewY, viewW, viewH, isCleanFrame ? 18 : 0);
    ctx.clip();

    const activeScreenshot =
      screenshotImages.length > 0
        ? screenshotImages[(Math.max(0, scene.imageIndex ?? 0)) % screenshotImages.length]
        : null;

    if (activeScreenshot && activeScreenshot.complete && activeScreenshot.naturalWidth > 0) {
      // Smooth Ken Burns zoom & pan toward normalized focusPoint (0..1)
      const zoom = 1.0 + 0.1 * easeInOutCubic(progress);
      const rawFpX = scene.focusPoint?.x ?? 0.5;
      const rawFpY = scene.focusPoint?.y ?? 0.45;
      const fpX = clamp(rawFpX > 1 ? rawFpX / 100 : rawFpX, 0.05, 0.95);
      const fpY = clamp(rawFpY > 1 ? rawFpY / 100 : rawFpY, 0.05, 0.95);
      const imgAspect = activeScreenshot.naturalWidth / activeScreenshot.naturalHeight;

      let drawW = viewW * zoom;
      let drawH = drawW / imgAspect;
      if (drawH < viewH * zoom) {
        drawH = viewH * zoom;
        drawW = drawH * imgAspect;
      }

      const maxPanX = Math.max(0, drawW - viewW);
      const maxPanY = Math.max(0, drawH - viewH);
      const imgX = viewX - maxPanX * fpX * easeInOutCubic(progress);
      const imgY = viewY - maxPanY * fpY * easeInOutCubic(progress);

      ctx.drawImage(activeScreenshot, imgX, imgY, drawW, drawH);

      // Animated spotlight cursor highlight
      const curProgress = easeInOutCubic(clamp((localTime - 0.6) / (sceneDuration * 0.65)));
      const curX = viewX + viewW * (0.25 + (fpX - 0.25) * curProgress);
      const curY = viewY + viewH * (0.65 + (fpY - 0.65) * curProgress);

      // Pulse ring
      const pulse = (Math.sin(localTime * 5) + 1) * 0.5;
      ctx.beginPath();
      ctx.arc(curX, curY, 16 + pulse * 10, 0, Math.PI * 2);
      ctx.strokeStyle = hexToRgba(colors.primary, 0.65 - pulse * 0.35);
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(curX, curY, 6, 0, Math.PI * 2);
      ctx.fillStyle = colors.primary;
      ctx.fill();
    } else {
      // Clean animated UI wireframe mockup when no screenshot uploaded
      ctx.fillStyle = colors.background;
      ctx.fillRect(viewX, viewY, viewW, viewH);

      const pad = viewW * 0.06;
      // Top mock nav
      drawRoundedRect(ctx, viewX + pad, viewY + pad * 0.6, viewW - pad * 2, viewH * 0.12, 8);
      ctx.fillStyle = hexToRgba(colors.surface, 0.9);
      ctx.fill();

      // Hero banner card inside mockup
      const heroY = viewY + pad * 0.6 + viewH * 0.16;
      drawRoundedRect(ctx, viewX + pad, heroY, viewW - pad * 2, viewH * 0.36, 10);
      const heroGrad = ctx.createLinearGradient(viewX + pad, heroY, viewX + viewW - pad, heroY + viewH * 0.36);
      heroGrad.addColorStop(0, hexToRgba(colors.primary, 0.35));
      heroGrad.addColorStop(1, hexToRgba(colors.accent, 0.2));
      ctx.fillStyle = heroGrad;
      ctx.fill();

      // 3 animated KPI/feature tiles inside mockup
      const cardY = heroY + viewH * 0.42;
      const cardW = (viewW - pad * 2 - pad * 0.8) / 3;
      const cardH = viewH * 0.28;
      for (let i = 0; i < 3; i++) {
        const cx = viewX + pad + i * (cardW + pad * 0.4);
        const barRise = easeOutExpo(clamp((localTime - 0.3 - i * 0.15) / 0.6));
        drawRoundedRect(ctx, cx, cardY + (1 - barRise) * 14, cardW, cardH, 8);
        ctx.fillStyle = hexToRgba(colors.surface, 0.95);
        ctx.fill();
        ctx.fillStyle = i === 1 ? colors.accent : colors.primary;
        drawRoundedRect(ctx, cx + 12, cardY + 14 + (1 - barRise) * 14, cardW * 0.45, 8, 4);
        ctx.fill();
      }
    }

    ctx.restore();
    ctx.restore();
  }

  // 4. FEATURE CARDS
  else if (scene.type === 'feature_cards') {
    const headEnter = easeOutExpo(clamp(localTime / 0.55));
    const bullets = (scene.bullets && scene.bullets.length > 0
      ? scene.bullets
      : [scene.subheadline, plan.tagline]
    ).slice(0, 3);

    ctx.save();
    ctx.globalAlpha = alpha * headEnter;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const headSize = Math.round(baseScale * (isPortrait ? 0.056 : 0.055));
    ctx.font = `800 ${headSize}px ${getFontFamily(language, 'display')}`;
    ctx.fillStyle = colors.text;
    ctx.fillText(scene.headline, width / 2, height * (isPortrait ? 0.18 : 0.22) + (1 - headEnter) * 20, width * 0.88);
    ctx.restore();

    const cols = isPortrait ? 1 : bullets.length;
    const gap = Math.round(baseScale * 0.032);
    const totalW = isPortrait ? width * 0.82 : width * 0.84;
    const cardW = isPortrait ? totalW : (totalW - gap * (cols - 1)) / cols;
    const cardH = isPortrait ? height * 0.14 : height * 0.38;
    const startX = (width - totalW) / 2;

    bullets.forEach((item, idx) => {
      const cardDelay = 0.18 + idx * 0.16;
      const ce = easeOutBack(clamp((localTime - cardDelay) / 0.55));
      if (ce <= 0.01) return;

      const x = isPortrait ? startX : startX + (isRtl ? (cols - 1 - idx) : idx) * (cardW + gap);
      const y = isPortrait
        ? height * 0.29 + idx * (cardH + gap * 0.75) + (1 - ce) * 24
        : height * 0.36 + (1 - ce) * 30;

      ctx.save();
      ctx.globalAlpha = alpha * clamp((localTime - cardDelay) / 0.35);

      drawRoundedRect(ctx, x, y, cardW, cardH, 16);
      ctx.fillStyle = hexToRgba(colors.surface, 0.92);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = hexToRgba(colors.primary, 0.32);
      ctx.stroke();

      // Index numeral
      const numStr = `0${idx + 1}`;
      ctx.font = `700 ${Math.round(baseScale * 0.038)}px ${getFontFamily(language, 'mono')}`;
      ctx.fillStyle = colors.primary;
      if (isPortrait) {
        ctx.textAlign = isRtl ? 'right' : 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(numStr, isRtl ? x + cardW - 24 : x + 24, y + cardH / 2);

        ctx.font = `700 ${Math.round(baseScale * 0.032)}px ${getFontFamily(language, 'display')}`;
        ctx.fillStyle = colors.text;
        const lines = wrapTextLines(ctx, item, cardW - 110, 2);
        lines.forEach((line, li) => {
          ctx.fillText(
            line,
            isRtl ? x + cardW - 86 : x + 86,
            y + cardH / 2 + (li - (lines.length - 1) / 2) * baseScale * 0.042
          );
        });
      } else {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(numStr, x + cardW / 2, y + cardH * 0.28);

        // Accent dot bar
        drawRoundedRect(ctx, x + cardW / 2 - 20, y + cardH * 0.41, 40, 4, 2);
        ctx.fillStyle = colors.accent;
        ctx.fill();

        const itemSize = Math.round(baseScale * 0.032);
        ctx.font = `700 ${itemSize}px ${getFontFamily(language, 'display')}`;
        ctx.fillStyle = colors.text;
        const lines = wrapTextLines(ctx, item, cardW * 0.84, 3);
        lines.forEach((line, li) => {
          ctx.fillText(line, x + cardW / 2, y + cardH * 0.62 + li * itemSize * 1.35);
        });
      }

      ctx.restore();
    });
  }

  // 5. METRIC IMPACT
  else if (scene.type === 'metric_impact') {
    const t1 = easeOutBack(clamp(localTime / 0.65));
    const t2 = easeOutExpo(clamp((localTime - 0.25) / 0.6));

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Animated radial gauge arc
    const arcR = baseScale * 0.22;
    const cy = height * 0.42;
    ctx.beginPath();
    ctx.arc(width / 2, cy, arcR, 0, Math.PI * 2);
    ctx.strokeStyle = hexToRgba(colors.text, 0.08);
    ctx.lineWidth = 10;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(width / 2, cy, arcR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * 0.78 * t1);
    ctx.strokeStyle = colors.primary;
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Stat Value
    const statVal = scene.statValue || '10x';
    const statSize = Math.round(baseScale * 0.11);
    ctx.font = `800 ${statSize}px ${getFontFamily(language, 'mono')}`;
    ctx.fillStyle = colors.accent;
    ctx.fillText(statVal, width / 2, cy);

    // Headline & Label
    ctx.globalAlpha = alpha * t2;
    const headSize = Math.round(baseScale * 0.052);
    ctx.font = `800 ${headSize}px ${getFontFamily(language, 'display')}`;
    ctx.fillStyle = colors.text;
    ctx.fillText(scene.headline, width / 2, height * 0.7 + (1 - t2) * 20, width * 0.86);

    const subSize = Math.round(baseScale * 0.03);
    ctx.font = `500 ${subSize}px ${getFontFamily(language, 'body')}`;
    ctx.fillStyle = hexToRgba(colors.text, 0.75);
    ctx.fillText(scene.statLabel || scene.subheadline, width / 2, height * 0.78 + (1 - t2) * 20, width * 0.84);
    ctx.restore();
  }

  // 6. EXTERNAL VIDEO CLIP (framed in same studio design + editable text/logo overlays)
  else if (scene.type === 'video_clip') {
    const frameEnter = easeOutExpo(clamp(localTime / 0.65));
    const textEnter = easeOutExpo(clamp((localTime - 0.15) / 0.55));
    const hasTitleText = Boolean((scene.headline || '').trim() || (scene.subheadline || '').trim());

    const frameW = hasTitleText
      ? isPortrait
        ? width * 0.88
        : aspectRatio === '1:1'
          ? width * 0.82
          : width * 0.62
      : width * 0.88;
    const frameH = hasTitleText
      ? isPortrait
        ? height * 0.48
        : aspectRatio === '1:1'
          ? height * 0.5
          : height * 0.68
      : height * 0.78;

    const frameX = !hasTitleText || isPortrait || aspectRatio === '1:1'
      ? (width - frameW) / 2
      : isRtl
        ? width * 0.055
        : width * 0.325;
    const frameY = !hasTitleText
      ? (height - frameH) / 2 + (1 - frameEnter) * 24
      : isPortrait || aspectRatio === '1:1'
        ? height * 0.33 + (1 - frameEnter) * 32
        : (height - frameH) / 2 + (1 - frameEnter) * 24;

    if (hasTitleText) {
      ctx.save();
      ctx.globalAlpha = alpha * textEnter;
      const textX = isPortrait || aspectRatio === '1:1'
        ? width / 2
        : isRtl
          ? width * 0.945
          : width * 0.055;
      ctx.textAlign = isPortrait || aspectRatio === '1:1' ? 'center' : isRtl ? 'right' : 'left';
      ctx.textBaseline = 'middle';
      const textMaxW = isPortrait || aspectRatio === '1:1' ? width * 0.84 : width * 0.24;
      const textBaseY = isPortrait || aspectRatio === '1:1' ? height * 0.15 : height * 0.42;

      if (scene.badgeText) {
        ctx.font = `600 ${Math.round(baseScale * 0.024)}px ${getFontFamily(language, 'body')}`;
        ctx.fillStyle = colors.primary;
        ctx.fillText(scene.badgeText, textX, textBaseY - baseScale * 0.06, textMaxW);
      }

      const headSize = Math.round(baseScale * (isPortrait ? 0.05 : 0.045));
      ctx.font = `800 ${headSize}px ${getFontFamily(language, 'display')}`;
      ctx.fillStyle = colors.text;
      const headLines = wrapTextLines(ctx, scene.headline, textMaxW, 3);
      headLines.forEach((line, i) => {
        ctx.fillText(line, textX, textBaseY + i * headSize * 1.25);
      });

      const subSize = Math.round(baseScale * (isPortrait ? 0.027 : 0.024));
      ctx.font = `400 ${subSize}px ${getFontFamily(language, 'body')}`;
      ctx.fillStyle = hexToRgba(colors.text, 0.78);
      const subLines = wrapTextLines(ctx, scene.subheadline, textMaxW, 3);
      subLines.forEach((line, i) => {
        ctx.fillText(line, textX, textBaseY + headLines.length * headSize * 1.25 + subSize * 0.8 + i * subSize * 1.35);
      });
      ctx.restore();
    }

    // Video Frame Card
    ctx.save();
    ctx.globalAlpha = alpha * frameEnter;
    ctx.shadowColor = 'rgba(0,0,0,0.48)';
    ctx.shadowBlur = 36;
    ctx.shadowOffsetY = 16;
    drawRoundedRect(ctx, frameX, frameY, frameW, frameH, 18);
    ctx.fillStyle = colors.surface;
    ctx.fill();
    ctx.shadowColor = 'transparent';

    ctx.lineWidth = 2;
    ctx.strokeStyle = hexToRgba(colors.primary, 0.45);
    ctx.stroke();

    ctx.save();
    drawRoundedRect(ctx, frameX + 2, frameY + 2, frameW - 4, frameH - 4, 16);
    ctx.clip();

    const activeVideo =
      videoElements.length > 0
        ? videoElements[Math.max(0, scene.videoIndex ?? 0) % videoElements.length]
        : null;

    if (activeVideo && activeVideo.readyState >= 2 && activeVideo.videoWidth > 0) {
      const vidAspect = activeVideo.videoWidth / Math.max(1, activeVideo.videoHeight);
      const zoom = 1 + 0.03 * (1 - frameEnter);
      let drawW = frameW * zoom;
      let drawH = drawW / vidAspect;
      if (drawH < frameH * zoom) {
        drawH = frameH * zoom;
        drawW = drawH * vidAspect;
      }
      const dx = frameX + (frameW - drawW) / 2;
      const dy = frameY + (frameH - drawH) / 2;
      ctx.drawImage(activeVideo, dx, dy, drawW, drawH);

      // Subtle inner vignette polish
      const vig = ctx.createLinearGradient(frameX, frameY + frameH * 0.7, frameX, frameY + frameH);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(9,10,15,0.28)');
      ctx.fillStyle = vig;
      ctx.fillRect(frameX, frameY, frameW, frameH);
    } else {
      ctx.fillStyle = hexToRgba(colors.background, 0.9);
      ctx.fillRect(frameX, frameY, frameW, frameH);
      ctx.fillStyle = hexToRgba(colors.text, 0.65);
      ctx.font = `600 ${Math.round(baseScale * 0.03)}px ${getFontFamily(language, 'body')}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        language === 'ar' ? 'ارفع فيديو خارجي لعرضه هنا' : 'Upload an external video to display here',
        frameX + frameW / 2,
        frameY + frameH / 2,
        frameW * 0.8
      );
    }

    ctx.restore();
    ctx.restore();
  }

  // 7. CTA OUTRO
  else {
    const logoSize = Math.round(baseScale * 0.16);
    drawLogoMark(ctx, logoImage, plan.brandName, width / 2, height * 0.29, logoSize, colors, language, clamp(localTime / 0.6));

    const t2 = easeOutExpo(clamp((localTime - 0.2) / 0.6));
    const t3 = easeOutBack(clamp((localTime - 0.45) / 0.5));

    ctx.save();
    ctx.globalAlpha = alpha * t2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const headSize = Math.round(baseScale * (isPortrait ? 0.062 : 0.064));
    ctx.font = `800 ${headSize}px ${getFontFamily(language, 'display')}`;
    ctx.fillStyle = colors.text;
    const headLines = wrapTextLines(ctx, scene.headline, width * 0.82, 2);
    headLines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, height * 0.49 + idx * headSize * 1.25 + (1 - t2) * 20);
    });

    const subSize = Math.round(baseScale * 0.03);
    ctx.font = `500 ${subSize}px ${getFontFamily(language, 'body')}`;
    ctx.fillStyle = hexToRgba(colors.text, 0.76);
    ctx.fillText(scene.subheadline || plan.tagline, width / 2, height * 0.62 + (1 - t2) * 20, width * 0.84);

    // Animated CTA Button
    const ctaText = scene.badgeText || (language === 'ar' ? 'ابدأ الآن' : 'Get Started');
    ctx.font = `700 ${Math.round(baseScale * 0.03)}px ${getFontFamily(language, 'display')}`;
    const btnW = Math.max(baseScale * 0.28, ctx.measureText(ctaText).width + 64);
    const btnH = Math.round(baseScale * 0.085);
    const btnX = width / 2 - btnW / 2;
    const btnY = height * 0.72;

    ctx.save();
    ctx.translate(width / 2, btnY + btnH / 2);
    const pulseScale = 1 + 0.03 * Math.sin(localTime * 5);
    ctx.scale(t3 * pulseScale, t3 * pulseScale);
    drawRoundedRect(ctx, -btnW / 2, -btnH / 2, btnW, btnH, btnH / 2);
    ctx.fillStyle = colors.primary;
    ctx.fill();

    ctx.fillStyle = isLightColor(colors.primary) ? '#0F172A' : '#FFFFFF';
    ctx.fillText(ctaText, 0, 2);
    ctx.restore();

    ctx.restore();
  }

  // Optional floating photo inset inside non-showcase scenes (e.g. text/video/intro/outro)
  if (
    scene.type !== 'website_showcase' &&
    typeof scene.overlayImageIndex === 'number' &&
    screenshotImages.length > 0
  ) {
    const insetImg =
      screenshotImages[Math.max(0, scene.overlayImageIndex) % screenshotImages.length];
    if (insetImg && insetImg.complete && insetImg.naturalWidth > 0) {
      const insetEnter = easeOutBack(clamp((localTime - 0.12) / 0.55));
      if (insetEnter > 0.02) {
        const insetW = Math.round(width * (isPortrait ? 0.34 : 0.22));
        const insetH = Math.round(insetW * 0.66);
        const padX = Math.round(width * 0.045);
        const padY = Math.round(height * 0.12);
        const insetX = isRtl ? padX : width - padX - insetW;
        const insetY = height - padY - insetH + (1 - insetEnter) * 24;

        ctx.save();
        ctx.globalAlpha = alpha * insetEnter;
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 24;
        ctx.shadowOffsetY = 10;
        drawRoundedRect(ctx, insetX, insetY, insetW, insetH, 14);
        ctx.fillStyle = colors.surface;
        ctx.fill();
        ctx.shadowColor = 'transparent';

        ctx.lineWidth = 2;
        ctx.strokeStyle = hexToRgba(colors.primary, 0.7);
        ctx.stroke();

        ctx.save();
        drawRoundedRect(ctx, insetX + 2, insetY + 2, insetW - 4, insetH - 4, 12);
        ctx.clip();

        const imgAspect = insetImg.naturalWidth / Math.max(1, insetImg.naturalHeight);
        let drawW = insetW;
        let drawH = drawW / imgAspect;
        if (drawH < insetH) {
          drawH = insetH;
          drawW = drawH * imgAspect;
        }
        ctx.drawImage(
          insetImg,
          insetX + (insetW - drawW) / 2,
          insetY + (insetH - drawH) / 2,
          drawW,
          drawH
        );
        ctx.restore();
        ctx.restore();
      }
    }
  }

  ctx.restore();
}

const TRANSITION_SEC = 0.55;
const MIXED_SEQUENCE: Array<Exclude<TransitionType, 'mixed'>> = ['slide', 'zoom', 'wipe', 'flip', 'fade'];

function resolveTransitionKind(transition: TransitionType, sceneIdx: number): Exclude<TransitionType, 'mixed'> {
  if (transition === 'mixed') {
    return MIXED_SEQUENCE[(sceneIdx - 1) % MIXED_SEQUENCE.length];
  }
  return transition;
}

function drawSceneWithTransition(
  ctx: CanvasRenderingContext2D,
  scene: MotionScene,
  localTime: number,
  globalTime: number,
  opts: RenderOptions,
  resolvedLang: ResolvedLanguage,
  kind: Exclude<TransitionType, 'mixed'>,
  role: 'in' | 'out',
  p: number,
  includeSceneBg: boolean
) {
  const { width, height } = opts;
  const activeColors = scene.sceneColors || opts.colors;
  const isRtl = resolvedLang === 'ar';
  const dir = isRtl ? -1 : 1;

  ctx.save();
  let opacity = 1;

  if (kind === 'fade') {
    const s = role === 'in' ? 0.96 + 0.04 * p : 1 + 0.03 * p;
    opacity = role === 'in' ? p : 1 - p;
    ctx.translate(width / 2, height / 2);
    ctx.scale(s, s);
    ctx.translate(-width / 2, -height / 2);
  } else if (kind === 'slide') {
    const offset = role === 'in' ? (1 - p) * width * 0.45 * dir : -p * width * 0.45 * dir;
    opacity = role === 'in' ? p : 1 - p;
    ctx.translate(offset, 0);
  } else if (kind === 'zoom') {
    const s = role === 'in' ? 0.84 + 0.16 * p : 1 + 0.18 * p;
    opacity = role === 'in' ? p : 1 - p;
    ctx.translate(width / 2, height / 2);
    ctx.scale(s, s);
    ctx.translate(-width / 2, -height / 2);
  } else if (kind === 'flip') {
    const scaleX = role === 'in' ? Math.max(0.05, p) : Math.max(0.05, 1 - p);
    opacity = role === 'in' ? (p > 0.15 ? 1 : 0) : p < 0.85 ? 1 - p : 0;
    ctx.translate(width / 2, height / 2);
    ctx.scale(scaleX, 1);
    ctx.translate(-width / 2, -height / 2);
  } else if (kind === 'wipe') {
    if (role === 'in') {
      const wipeX = isRtl ? width * (1 - p) : 0;
      const wipeW = width * p;
      ctx.beginPath();
      ctx.rect(wipeX, 0, wipeW, height);
      ctx.clip();
      opacity = 1;
    } else {
      opacity = 1 - p * 0.5;
    }
  }

  if (includeSceneBg) {
    ctx.save();
    ctx.globalAlpha = opacity;
    drawAnimatedBackground(ctx, width, height, globalTime, activeColors, scene.designVariant ?? 0);
    ctx.restore();
  }

  drawSceneContent(ctx, scene, localTime, scene.duration, opts, resolvedLang, opacity);
  ctx.restore();

  // Subtle accent beam on wipe transition edge
  if (kind === 'wipe' && role === 'in' && p > 0.02 && p < 0.98) {
    const edgeX = isRtl ? width * (1 - p) : width * p;
    ctx.save();
    ctx.fillStyle = hexToRgba(activeColors.primary, 0.75 * (1 - Math.abs(p - 0.5) * 1.4));
    ctx.fillRect(edgeX - 3, 0, 6, height);
    ctx.restore();
  }
}

export function renderMotionFrame(opts: RenderOptions): MotionScene | null {
  const { ctx, width, height, currentTime, totalDuration, plan, colors, language, showSubtitles } = opts;
  const resolvedLang: ResolvedLanguage =
    language === 'auto' ? plan.detectedLanguage || 'ar' : language;
  const transition: TransitionType = opts.transition || 'mixed';

  // 1. Find active scene & index
  const scenes = plan.scenes || [];
  if (scenes.length === 0) {
    drawAnimatedBackground(ctx, width, height, currentTime, colors, 0);
    return null;
  }

  let elapsed = 0;
  let activeIdx = 0;
  let localTime = currentTime;

  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    if (currentTime <= elapsed + scene.duration || i === scenes.length - 1) {
      activeIdx = i;
      localTime = Math.max(0, currentTime - elapsed);
      break;
    }
    elapsed += scene.duration;
  }

  const activeScene = scenes[activeIdx];
  const activeColors = activeScene.sceneColors || colors;
  const activeVariant = activeScene.designVariant ?? 0;
  const transDur = Math.min(TRANSITION_SEC, activeScene.duration * 0.35);
  const inTransition = activeIdx > 0 && localTime < transDur;

  if (inTransition) {
    const prevScene = scenes[activeIdx - 1];
    const prevColors = prevScene.sceneColors || colors;
    const prevVariant = prevScene.designVariant ?? 0;
    const bgDiffers =
      prevColors.background !== activeColors.background ||
      prevColors.primary !== activeColors.primary ||
      prevVariant !== activeVariant;

    if (!bgDiffers) {
      drawAnimatedBackground(ctx, width, height, currentTime, activeColors, activeVariant);
    } else {
      ctx.fillStyle = prevColors.background;
      ctx.fillRect(0, 0, width, height);
    }

    const p = easeInOutCubic(localTime / transDur);
    const kind = resolveTransitionKind(transition, activeIdx);
    drawSceneWithTransition(
      ctx,
      prevScene,
      prevScene.duration - 0.02,
      currentTime,
      opts,
      resolvedLang,
      kind,
      'out',
      p,
      bgDiffers
    );
    drawSceneWithTransition(
      ctx,
      activeScene,
      localTime,
      currentTime,
      opts,
      resolvedLang,
      kind,
      'in',
      p,
      bgDiffers
    );
  } else {
    drawAnimatedBackground(ctx, width, height, currentTime, activeColors, activeVariant);
    drawSceneContent(ctx, activeScene, localTime, activeScene.duration, opts, resolvedLang, 1);
  }

  // 4. Persistent subtle corner bug on non-intro/outro scenes (if enabled)
  if (
    activeScene.showLogo !== false &&
    activeScene.type !== 'logo_intro' &&
    activeScene.type !== 'cta_outro'
  ) {
    drawLogoCornerBug(ctx, opts.logoImage, plan.brandName, width, height, activeColors, resolvedLang);
  }

  // 5. Kinetic Subtitle Bar
  if (showSubtitles && activeScene.caption && activeScene.caption.trim()) {
    const baseScale = Math.min(width, height);
    const capSize = Math.round(baseScale * 0.026);
    ctx.save();
    ctx.direction = resolvedLang === 'ar' ? 'rtl' : 'ltr';
    ctx.font = `600 ${capSize}px ${getFontFamily(resolvedLang, 'body')}`;
    const lines = wrapTextLines(ctx, activeScene.caption, width * 0.78, 2);
    if (lines.length > 0) {
      const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const boxW = Math.min(width * 0.86, maxLineW + 44);
      const boxH = lines.length * (capSize * 1.4) + 18;
      const boxX = (width - boxW) / 2;
      const boxY = height - boxH - Math.round(height * 0.045);

      drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 12);
      ctx.fillStyle = 'rgba(9, 10, 15, 0.72)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#F8FAFC';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      lines.forEach((line, idx) => {
        ctx.fillText(line, width / 2, boxY + 14 + capSize * 0.65 + idx * capSize * 1.4);
      });
    }
    ctx.restore();
  }

  // 6. Subtle bottom timeline progress line
  const globalProg = clamp(currentTime / Math.max(0.1, totalDuration));
  ctx.fillStyle = hexToRgba(activeColors.text, 0.12);
  ctx.fillRect(0, height - 4, width, 4);
  ctx.fillStyle = activeColors.primary;
  ctx.fillRect(resolvedLang === 'ar' ? width * (1 - globalProg) : 0, height - 4, width * globalProg, 4);

  return activeScene;
}
