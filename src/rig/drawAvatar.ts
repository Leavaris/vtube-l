import { clamp, EXPRESSION_PRESETS, SHIRT_PALETTES } from './kinematics';
import { RigPose, RigSettings } from './types';

// Deterministic hair/beard stroke offsets so texture never flickers between frames
const BUZZ_STROKES: Array<{ x: number; y: number; len: number; angle: number; light: boolean }> =
  Array.from({ length: 110 }, (_, i) => {
    const t = i / 110;
    const angleBand = -Math.PI * 0.92 + t * Math.PI * 0.84;
    const radiusX = 112 + ((i * 19) % 24);
    const radiusY = 104 + ((i * 13) % 26);
    const x = 400 + Math.cos(angleBand) * radiusX;
    const y = 268 + Math.sin(angleBand) * radiusY;
    return {
      x,
      y,
      len: 5 + (i % 4),
      angle: angleBand + Math.PI * 0.5,
      light: i % 3 === 0,
    };
  });

const BEARD_STROKES: Array<{ dx: number; dy: number; len: number; angle: number; shade: string }> =
  Array.from({ length: 160 }, (_, i) => {
    const t = (i / 160) * Math.PI; // 0 to PI along lower jaw arc
    const ring = (i % 5) / 5;
    const rx = 122 - ring * 26;
    const ry = 108 - ring * 24;
    const dx = Math.cos(t) * rx + ((i * 7) % 9) - 4;
    const dy = 20 + Math.sin(t) * ry + ((i * 11) % 7) - 3;
    const shade =
      i % 4 === 0 ? '#9CA3AF' : i % 4 === 1 ? '#6B7280' : i % 4 === 2 ? '#4B3E39' : '#2D2522';
    return {
      dx,
      dy,
      len: 7 + (i % 6),
      angle: Math.PI * 0.5 + (Math.cos(t) * -0.45),
      shade,
    };
  });

// Reusable offscreen canvases for crisp dynamic white sticker outline
let charBuffer: HTMLCanvasElement | null = null;
let silhouetteBuffer: HTMLCanvasElement | null = null;

function ensureOutlineBuffers(width: number, height: number): {
  charCtx: CanvasRenderingContext2D;
  silCtx: CanvasRenderingContext2D;
  charCanvas: HTMLCanvasElement;
  silCanvas: HTMLCanvasElement;
  silSize: number;
} | null {
  if (typeof document === 'undefined') return null;
  const silSize = Math.round(width / 2);
  if (!charBuffer) {
    charBuffer = document.createElement('canvas');
  }
  if (!silhouetteBuffer) {
    silhouetteBuffer = document.createElement('canvas');
  }
  if (charBuffer.width !== width || charBuffer.height !== height) {
    charBuffer.width = width;
    charBuffer.height = height;
  }
  if (silhouetteBuffer.width !== silSize || silhouetteBuffer.height !== silSize) {
    silhouetteBuffer.width = silSize;
    silhouetteBuffer.height = silSize;
  }
  const charCtx = charBuffer.getContext('2d');
  const silCtx = silhouetteBuffer.getContext('2d');
  if (!charCtx || !silCtx) return null;
  return { charCtx, silCtx, charCanvas: charBuffer, silCanvas: silhouetteBuffer, silSize };
}

export function drawStageBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  settings: RigSettings
): void {
  ctx.clearRect(0, 0, width, height);

  if (settings.background === 'transparent') {
    return;
  }

  if (settings.background === 'green') {
    ctx.fillStyle = '#00FF00';
    ctx.fillRect(0, 0, width, height);
    return;
  }

  if (settings.background === 'blue') {
    ctx.fillStyle = '#0000FF';
    ctx.fillRect(0, 0, width, height);
    return;
  }

  if (settings.background === 'dark') {
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      width * 0.08,
      width * 0.5,
      height * 0.5,
      width * 0.72
    );
    grad.addColorStop(0, '#181C2B');
    grad.addColorStop(1, '#0B0D14');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  // 'studio' — faithful diagonal purple/slate graphic backdrop from the reference avatar
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, '#2A1E45');
  bgGrad.addColorStop(0.45, '#1D1833');
  bgGrad.addColorStop(1, '#151526');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate(-0.58);
  const stripePositions = [-360, -210, -70, 90, 240, 380];
  const stripeColors = [
    'rgba(124, 58, 237, 0.14)',
    'rgba(59, 130, 246, 0.09)',
    'rgba(139, 92, 246, 0.12)',
    'rgba(30, 41, 59, 0.25)',
    'rgba(124, 58, 237, 0.11)',
    'rgba(99, 102, 241, 0.08)',
  ];
  stripePositions.forEach((pos, idx) => {
    ctx.fillStyle = stripeColors[idx % stripeColors.length];
    ctx.fillRect(-width, pos, width * 2, 68);
  });
  ctx.restore();

  // Soft studio rim vignette
  const vignette = ctx.createRadialGradient(
    width * 0.5,
    height * 0.48,
    width * 0.22,
    width * 0.5,
    height * 0.5,
    width * 0.7
  );
  vignette.addColorStop(0, 'rgba(139, 92, 246, 0.08)');
  vignette.addColorStop(1, 'rgba(8, 10, 18, 0.55)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
}

function drawCharacterRigCore(
  ctx: CanvasRenderingContext2D,
  settings: RigSettings,
  pose: RigPose
): void {
  const preset = EXPRESSION_PRESETS[settings.expression];
  const shirt = SHIRT_PALETTES[settings.shirtTheme];

  const px = clamp(pose.headX * 34 * settings.headMotionRange, -56, 56);
  const py = clamp(pose.headY * 24 * settings.headMotionRange, -40, 40) + pose.bounceY;
  const breath = pose.breathY * settings.breathingIntensity;
  const jawDrop = pose.mouthOpen * 23 * settings.jawFlexAmount;

  ctx.save();
  // Apply stage zoom, offset, and horizontal mirror
  ctx.translate(400, 430 + settings.offsetY);
  ctx.scale(settings.flipHorizontal ? -settings.zoom : settings.zoom, settings.zoom);
  ctx.translate(-400, -430);

  // =====================================================
  // 1. TORSO & PURPLE STREAMER TEE
  // =====================================================
  ctx.save();
  ctx.translate(px * 0.36, breath + py * 0.18);
  ctx.rotate(pose.bodySway + clamp(pose.headX * 0.045 * settings.headMotionRange, -0.09, 0.09));

  // Shoulders & shirt silhouette
  const shirtGrad = ctx.createLinearGradient(180, 560, 620, 810);
  shirtGrad.addColorStop(0, shirt.highlight);
  shirtGrad.addColorStop(0.45, shirt.base);
  shirtGrad.addColorStop(1, shirt.shadow);

  ctx.beginPath();
  ctx.moveTo(85, 815);
  ctx.quadraticCurveTo(105, 650, 215, 610);
  ctx.quadraticCurveTo(310, 578, 400, 582);
  ctx.quadraticCurveTo(490, 578, 585, 610);
  ctx.quadraticCurveTo(695, 650, 715, 815);
  ctx.closePath();
  ctx.fillStyle = shirtGrad;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#14111B';
  ctx.stroke();

  // Shirt shoulder fold lines
  ctx.beginPath();
  ctx.moveTo(195, 668);
  ctx.quadraticCurveTo(220, 720, 224, 795);
  ctx.moveTo(605, 668);
  ctx.quadraticCurveTo(580, 720, 576, 795);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(20, 14, 34, 0.35)';
  ctx.stroke();

  // Neck base
  const neckGrad = ctx.createLinearGradient(335, 520, 465, 650);
  neckGrad.addColorStop(0, '#E3A17B');
  neckGrad.addColorStop(1, '#C57B59');
  ctx.beginPath();
  ctx.moveTo(332, 525);
  ctx.lineTo(324, 625);
  ctx.quadraticCurveTo(400, 678, 476, 625);
  ctx.lineTo(468, 525);
  ctx.closePath();
  ctx.fillStyle = neckGrad;
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#14111B';
  ctx.stroke();

  // Collar rim around neck
  ctx.beginPath();
  ctx.moveTo(304, 608);
  ctx.quadraticCurveTo(400, 694, 496, 608);
  ctx.quadraticCurveTo(510, 618, 504, 634);
  ctx.quadraticCurveTo(400, 722, 296, 634);
  ctx.quadraticCurveTo(290, 618, 304, 608);
  ctx.closePath();
  ctx.fillStyle = shirt.shadow;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#14111B';
  ctx.stroke();

  // Chin cast shadow on neck
  ctx.beginPath();
  ctx.ellipse(400, 576, 72, 34, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(72, 30, 18, 0.28)';
  ctx.fill();

  ctx.restore();

  // =====================================================
  // 2. HEAD ASSEMBLY (HEAD, HAIR, FACE, BEARD, GLASSES, HEADSET)
  // =====================================================
  ctx.save();
  ctx.translate(400 + px, 385 + py + breath * 0.6);
  ctx.rotate(pose.headRoll);
  ctx.translate(-400, -385);

  // --- Back Headset Band ---
  ctx.save();
  ctx.beginPath();
  ctx.arc(400, 355, 206, Math.PI * 1.07, Math.PI * 1.93);
  ctx.lineWidth = 34;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#171921';
  ctx.stroke();

  // Outer outline for headband
  ctx.beginPath();
  ctx.arc(400, 355, 222, Math.PI * 1.08, Math.PI * 1.92);
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#0D0E13';
  ctx.stroke();

  // Subtle top highlight on leather headband
  ctx.beginPath();
  ctx.arc(400, 355, 212, Math.PI * 1.24, Math.PI * 1.76);
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.stroke();

  // Signature red HyperX stitching along headband
  ctx.beginPath();
  ctx.arc(400, 355, 206, Math.PI * 1.16, Math.PI * 1.84);
  ctx.setLineDash([7, 7]);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#DC2626';
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // --- Ears (peek slightly under headset pads, shift opposite for 2.5D depth) ---
  [-1, 1].forEach((side) => {
    const ex = 400 + side * 162 - px * 0.28;
    const ey = 398 - py * 0.14;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 22, 38, side * 0.12, 0, Math.PI * 2);
    ctx.fillStyle = '#D99371';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#14111B';
    ctx.stroke();
  });

  // --- Head / Cranium Base ---
  const skinGrad = ctx.createRadialGradient(
    385 + px * 0.25,
    310,
    30,
    400,
    375,
    210
  );
  skinGrad.addColorStop(0, '#F7C7A8');
  skinGrad.addColorStop(0.55, '#EAB08C');
  skinGrad.addColorStop(1, '#CE8562');

  ctx.beginPath();
  // Broad forehead curving into friendly cheeks and strong jawline
  ctx.moveTo(400, 172);
  ctx.bezierCurveTo(508, 172, 560, 240, 562, 342);
  ctx.bezierCurveTo(564, 428, 536, 512, 470, 558 + jawDrop * 0.5);
  ctx.quadraticCurveTo(400, 602 + jawDrop * 0.75, 330, 558 + jawDrop * 0.5);
  ctx.bezierCurveTo(264, 512, 236, 428, 238, 342);
  ctx.bezierCurveTo(240, 240, 292, 172, 400, 172);
  ctx.closePath();
  ctx.fillStyle = skinGrad;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#14111B';
  ctx.stroke();

  // Forehead temple & cheek warm shading
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(182, 95, 62, 0.18)';
  ctx.beginPath();
  ctx.ellipse(252, 358, 34, 88, -0.1, 0, Math.PI * 2);
  ctx.ellipse(548, 358, 34, 88, 0.1, 0, Math.PI * 2);
  ctx.fill();

  // Rosy warm cheek glow (stronger when smiling/laughing)
  const blushAlpha = 0.08 + preset.happySquint * 0.16;
  ctx.fillStyle = `rgba(225, 92, 85, ${blushAlpha.toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(308 + px * 0.25, 412, 32, 18, -0.12, 0, Math.PI * 2);
  ctx.ellipse(492 + px * 0.25, 412, 32, 18, 0.12, 0, Math.PI * 2);
  ctx.fill();

  // --- Buzzcut Hair with Subtle Widow's Peak ---
  ctx.save();
  const hairGrad = ctx.createLinearGradient(260, 170, 540, 310);
  hairGrad.addColorStop(0, '#7B6356');
  hairGrad.addColorStop(0.5, '#624E44');
  hairGrad.addColorStop(1, '#43352F');

  ctx.beginPath();
  ctx.moveTo(234, 345);
  ctx.bezierCurveTo(234, 212, 305, 166, 400, 166);
  ctx.bezierCurveTo(495, 166, 566, 212, 566, 345);
  // Temple + receding widow's peak hairline matching portrait
  ctx.quadraticCurveTo(548, 298, 526, 282);
  ctx.bezierCurveTo(506, 224, 444, 206, 400, 226);
  ctx.bezierCurveTo(356, 206, 294, 224, 274, 282);
  ctx.quadraticCurveTo(252, 298, 234, 345);
  ctx.closePath();
  ctx.globalAlpha = 0.88;
  ctx.fillStyle = hairGrad;
  ctx.fill();
  ctx.globalAlpha = 1;

  // Deterministic salt-and-pepper buzzcut strokes (batched by shade for fast 60fps)
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const s of BUZZ_STROKES) {
    if (!s.light || (s.y > 292 && s.x > 295 && s.x < 505)) continue;
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(s.x + Math.cos(s.angle) * s.len, s.y + Math.sin(s.angle) * s.len);
  }
  ctx.strokeStyle = 'rgba(215, 205, 198, 0.42)';
  ctx.stroke();

  ctx.beginPath();
  for (const s of BUZZ_STROKES) {
    if (s.light || (s.y > 292 && s.x > 295 && s.x < 505)) continue;
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(s.x + Math.cos(s.angle) * s.len, s.y + Math.sin(s.angle) * s.len);
  }
  ctx.strokeStyle = 'rgba(42, 31, 26, 0.45)';
  ctx.stroke();
  ctx.restore();
  ctx.restore(); // end head clip

  // Re-stroke clean head outer contour over hair edge
  ctx.beginPath();
  ctx.moveTo(400, 172);
  ctx.bezierCurveTo(508, 172, 560, 240, 562, 342);
  ctx.bezierCurveTo(564, 428, 536, 512, 470, 558 + jawDrop * 0.5);
  ctx.quadraticCurveTo(400, 602 + jawDrop * 0.75, 330, 558 + jawDrop * 0.5);
  ctx.bezierCurveTo(264, 512, 236, 428, 238, 342);
  ctx.bezierCurveTo(240, 240, 292, 172, 400, 172);
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#14111B';
  ctx.stroke();

  // =====================================================
  // 3. FACIAL FEATURES (2.5D PARALLAX OFFSET)
  // =====================================================
  const faceX = px * 0.85;
  const faceY = py * 0.72;

  // --- Eyes & Eyebrows ---
  const eyePositions = [
    {
      side: -1,
      cx: 332 + faceX,
      cy: 348 + faceY,
      browLift: preset.leftBrowLift,
      browTilt: preset.leftBrowTilt,
      wink: pose.winkLeft,
    },
    {
      side: 1,
      cx: 468 + faceX,
      cy: 348 + faceY,
      browLift: preset.rightBrowLift,
      browTilt: preset.rightBrowTilt,
      wink: pose.winkRight,
    },
  ];

  for (const eye of eyePositions) {
    const effectiveOpen = clamp(
      preset.eyeOpenness * (1 - pose.blinkAmount) * (1 - eye.wink),
      0,
      1.25
    );
    const squint = Math.max(preset.happySquint, eye.wink * 0.85);

    // Smile crinkle lines at outer eye corner
    if (squint > 0.15 || effectiveOpen < 0.45) {
      ctx.save();
      ctx.strokeStyle = 'rgba(92, 46, 28, 0.55)';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      const cornerX = eye.cx + eye.side * 36;
      ctx.beginPath();
      ctx.moveTo(cornerX, eye.cy + 2);
      ctx.lineTo(cornerX + eye.side * 12, eye.cy - 3);
      ctx.moveTo(cornerX, eye.cy + 7);
      ctx.lineTo(cornerX + eye.side * 10, eye.cy + 8);
      ctx.stroke();
      ctx.restore();
    }

    if (effectiveOpen < 0.22) {
      // Closed / Happy Laughing / Wink eye arc
      ctx.beginPath();
      if (squint > 0.45) {
        // Cheerful upward ^^ arc
        ctx.moveTo(eye.cx - 28, eye.cy + 4);
        ctx.quadraticCurveTo(eye.cx, eye.cy - 16, eye.cx + 28, eye.cy + 4);
      } else {
        // Relaxed blink downward arc
        ctx.moveTo(eye.cx - 28, eye.cy);
        ctx.quadraticCurveTo(eye.cx, eye.cy + 10, eye.cx + 28, eye.cy);
      }
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#181216';
      ctx.stroke();
    } else {
      // Open animated eye
      const eyeW = 31;
      const eyeH = 16 * effectiveOpen;
      const lowerLift = squint * 7;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(eye.cx - eyeW, eye.cy + 2);
      ctx.quadraticCurveTo(eye.cx, eye.cy - eyeH, eye.cx + eyeW, eye.cy + 2);
      ctx.quadraticCurveTo(
        eye.cx,
        eye.cy + Math.max(2, eyeH * 0.72 - lowerLift),
        eye.cx - eyeW,
        eye.cy + 2
      );
      ctx.closePath();

      // Sclera
      ctx.fillStyle = '#FAF8F5';
      ctx.fill();
      ctx.clip();

      // Iris & Pupil with gaze tracking
      const irisX = eye.cx + pose.gazeX * 8;
      const irisY = eye.cy + pose.gazeY * 4;

      const irisGrad = ctx.createRadialGradient(irisX, irisY, 2, irisX, irisY, 15);
      irisGrad.addColorStop(0, '#2B180E');
      irisGrad.addColorStop(0.55, '#4A2B18');
      irisGrad.addColorStop(1, '#26140B');

      ctx.beginPath();
      ctx.arc(irisX, irisY, 14.5, 0, Math.PI * 2);
      ctx.fillStyle = irisGrad;
      ctx.fill();

      // Deep pupil
      ctx.beginPath();
      ctx.arc(irisX, irisY, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#0E0A08';
      ctx.fill();

      // Crisp specular catchlights (matching reference photo!)
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(irisX - 5, irisY - 5, 3.6, 0, Math.PI * 2);
      ctx.arc(irisX + 5.5, irisY - 3, 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Subtle upper lid shadow
      ctx.fillStyle = 'rgba(30, 15, 10, 0.14)';
      ctx.fillRect(eye.cx - eyeW - 4, eye.cy - eyeH - 2, eyeW * 2 + 8, 9);

      ctx.restore();

      // Thick upper lash line + subtle lower rim
      ctx.beginPath();
      ctx.moveTo(eye.cx - eyeW, eye.cy + 2);
      ctx.quadraticCurveTo(eye.cx, eye.cy - eyeH, eye.cx + eyeW, eye.cy + 2);
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#14111B';
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(eye.cx - eyeW + 4, eye.cy + 3);
      ctx.quadraticCurveTo(
        eye.cx,
        eye.cy + Math.max(2, eyeH * 0.72 - lowerLift),
        eye.cx + eyeW - 4,
        eye.cy + 3
      );
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = 'rgba(28, 18, 16, 0.65)';
      ctx.stroke();
    }

    // --- Expressive Thick Dark Eyebrow ---
    const browY = eye.cy - 36 - eye.browLift * 14 - pose.mouthOpen * 3;
    ctx.save();
    ctx.translate(eye.cx, browY);
    ctx.rotate(eye.browTilt);
    ctx.beginPath();
    if (eye.side === -1) {
      ctx.moveTo(-36, 5);
      ctx.quadraticCurveTo(-8, -11, 33, -4);
      ctx.quadraticCurveTo(35, 3, 30, 7);
      ctx.quadraticCurveTo(-6, 1, -34, 11);
    } else {
      ctx.moveTo(36, 5);
      ctx.quadraticCurveTo(8, -11, -33, -4);
      ctx.quadraticCurveTo(-35, 3, -30, 7);
      ctx.quadraticCurveTo(6, 1, 34, 11);
    }
    ctx.closePath();
    ctx.fillStyle = '#231A17';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#120D0C';
    ctx.stroke();
    ctx.restore();
  }

  // --- Nose (2.5D shifted slightly further than eyes for depth) ---
  const noseX = 400 + faceX * 1.25;
  const noseY = 405 + faceY * 1.05;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(noseX - 6, noseY - 42);
  ctx.quadraticCurveTo(noseX - 11, noseY - 12, noseX - 14, noseY + 4);
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(155, 88, 60, 0.35)';
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(noseX - 24, noseY + 6);
  ctx.quadraticCurveTo(noseX - 28, noseY + 18, noseX - 10, noseY + 18);
  ctx.quadraticCurveTo(noseX, noseY + 23, noseX + 10, noseY + 18);
  ctx.quadraticCurveTo(noseX + 28, noseY + 18, noseX + 24, noseY + 6);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#2B1914';
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(noseX, noseY + 4, 13, 8, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 224, 200, 0.42)';
  ctx.fill();
  ctx.restore();

  // =====================================================
  // 4. SALT-AND-PEPPER BEARD, JAW ARTICULATION & MOUTH
  // =====================================================
  const mouthCenterX = 400 + faceX * 1.05;
  const mouthCenterY = 468 + faceY * 0.9;

  // --- Lower Beard Base (moves down with jawDrop!) ---
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(240, 388);
  ctx.bezierCurveTo(234, 488, 290, 588 + jawDrop * 0.85, 400, 604 + jawDrop * 0.95);
  ctx.bezierCurveTo(510, 588 + jawDrop * 0.85, 566, 488, 560, 388);
  ctx.quadraticCurveTo(540, 442, 492, 466);
  ctx.quadraticCurveTo(458, 434, 400, 434);
  ctx.quadraticCurveTo(342, 434, 308, 466);
  ctx.quadraticCurveTo(260, 442, 240, 388);
  ctx.closePath();

  const beardGrad = ctx.createLinearGradient(400, 410, 400, 610 + jawDrop);
  beardGrad.addColorStop(0, '#2B2422');
  beardGrad.addColorStop(0.6, '#231D1C');
  beardGrad.addColorStop(1, '#191413');
  ctx.fillStyle = beardGrad;
  ctx.fill();
  ctx.lineWidth = 4.2;
  ctx.strokeStyle = '#120E0E';
  ctx.stroke();

  // Deterministic salt-and-pepper beard hair texture (batched by shade)
  ctx.save();
  ctx.clip();
  ctx.lineCap = 'round';
  ctx.lineWidth = 2.1;
  const beardShades = ['#9CA3AF', '#6B7280', '#4B3E39', '#2D2522'];
  for (const shade of beardShades) {
    ctx.beginPath();
    for (const bs of BEARD_STROKES) {
      if (bs.shade !== shade) continue;
      const sy = 438 + bs.dy + jawDrop * (bs.dy > 55 ? 0.8 : 0.3);
      const sx = 400 + bs.dx + faceX * 0.4;
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(bs.angle) * bs.len, sy + Math.sin(bs.angle) * bs.len);
    }
    ctx.strokeStyle = shade;
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();

  // --- Mouth / Lip-Sync Viseme Cavity ---
  const activeViseme =
    pose.mouthOpen > 0.12 ? pose.viseme : preset.defaultMouth;
  const openAmt =
    pose.mouthOpen > 0.12
      ? pose.mouthOpen
      : activeViseme === 'smile'
        ? 0.42
        : activeViseme === 'aa'
          ? 0.55
          : 0.05;

  ctx.save();
  if (activeViseme === 'closed' && pose.mouthOpen <= 0.12) {
    ctx.beginPath();
    ctx.moveTo(mouthCenterX - 42, mouthCenterY - 2);
    ctx.quadraticCurveTo(mouthCenterX, mouthCenterY + 12, mouthCenterX + 42, mouthCenterY - 4);
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#181012';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(mouthCenterX - 18, mouthCenterY + 14);
    ctx.quadraticCurveTo(mouthCenterX, mouthCenterY + 18, mouthCenterX + 18, mouthCenterY + 14);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#B9786B';
    ctx.stroke();
  } else if (activeViseme === 'oh') {
    const rw = 26 + openAmt * 10;
    const rh = 16 + openAmt * 22;
    ctx.beginPath();
    ctx.ellipse(mouthCenterX, mouthCenterY + 10 + jawDrop * 0.25, rw, rh, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#330F17';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#C97B70';
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#160D10';
    ctx.stroke();
  } else {
    const mouthW = activeViseme === 'ee' ? 62 : 56 + openAmt * 6;
    const dropH =
      activeViseme === 'smile'
        ? 28
        : clamp(14 + openAmt * 38, 14, 52);

    ctx.beginPath();
    ctx.moveTo(mouthCenterX - mouthW, mouthCenterY - 4);
    ctx.quadraticCurveTo(mouthCenterX, mouthCenterY + 4, mouthCenterX + mouthW, mouthCenterY - 4);
    ctx.bezierCurveTo(
      mouthCenterX + mouthW * 0.85,
      mouthCenterY + dropH,
      mouthCenterX - mouthW * 0.85,
      mouthCenterY + dropH,
      mouthCenterX - mouthW,
      mouthCenterY - 4
    );
    ctx.closePath();

    ctx.fillStyle = activeViseme === 'smile' ? '#56212A' : '#3A111A';
    ctx.fill();

    ctx.save();
    ctx.clip();

    if (activeViseme !== 'smile' && openAmt > 0.28) {
      ctx.beginPath();
      ctx.ellipse(
        mouthCenterX,
        mouthCenterY + dropH - 2,
        mouthW * 0.56,
        dropH * 0.45,
        0,
        0,
        Math.PI * 2
      );
      ctx.fillStyle = '#D96B77';
      ctx.fill();
    }

    ctx.beginPath();
    ctx.moveTo(mouthCenterX - mouthW, mouthCenterY - 4);
    ctx.lineTo(mouthCenterX + mouthW, mouthCenterY - 4);
    ctx.lineTo(mouthCenterX + mouthW - 6, mouthCenterY + 14);
    ctx.quadraticCurveTo(mouthCenterX, mouthCenterY + 18, mouthCenterX - mouthW + 6, mouthCenterY + 14);
    ctx.closePath();
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    ctx.strokeStyle = 'rgba(180, 190, 205, 0.45)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    [-26, -13, 0, 13, 26].forEach((tx) => {
      ctx.moveTo(mouthCenterX + tx, mouthCenterY - 2);
      ctx.lineTo(mouthCenterX + tx, mouthCenterY + 14);
    });
    ctx.stroke();

    if (activeViseme === 'smile' || openAmt > 0.55) {
      ctx.beginPath();
      ctx.moveTo(mouthCenterX - mouthW + 12, mouthCenterY + dropH - 12);
      ctx.quadraticCurveTo(
        mouthCenterX,
        mouthCenterY + dropH - 15,
        mouthCenterX + mouthW - 12,
        mouthCenterY + dropH - 12
      );
      ctx.lineTo(mouthCenterX + mouthW - 8, mouthCenterY + dropH + 4);
      ctx.lineTo(mouthCenterX - mouthW + 8, mouthCenterY + dropH + 4);
      ctx.closePath();
      ctx.fillStyle = '#F3F4F6';
      ctx.fill();
    }

    ctx.restore();

    ctx.lineWidth = 4.2;
    ctx.strokeStyle = '#181013';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(mouthCenterX - mouthW * 0.65, mouthCenterY + dropH * 0.78);
    ctx.quadraticCurveTo(
      mouthCenterX,
      mouthCenterY + dropH + 9,
      mouthCenterX + mouthW * 0.65,
      mouthCenterY + dropH * 0.78
    );
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#C67B71';
    ctx.stroke();
  }
  ctx.restore();

  // --- Mustache framing upper lip ---
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(mouthCenterX - 66, mouthCenterY + 6);
  ctx.quadraticCurveTo(mouthCenterX - 42, mouthCenterY - 25, mouthCenterX, mouthCenterY - 19);
  ctx.quadraticCurveTo(mouthCenterX + 42, mouthCenterY - 25, mouthCenterX + 66, mouthCenterY + 6);
  ctx.quadraticCurveTo(mouthCenterX + 42, mouthCenterY - 6, mouthCenterX, mouthCenterY - 4);
  ctx.quadraticCurveTo(mouthCenterX - 42, mouthCenterY - 6, mouthCenterX - 66, mouthCenterY + 6);
  ctx.closePath();
  ctx.fillStyle = '#261F1E';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#120E0E';
  ctx.stroke();

  ctx.strokeStyle = 'rgba(180, 185, 195, 0.45)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  [-44, -30, -16, 16, 30, 44].forEach((mx) => {
    ctx.moveTo(mouthCenterX + mx, mouthCenterY - 14);
    ctx.lineTo(mouthCenterX + mx * 1.08, mouthCenterY - 4);
  });
  ctx.stroke();
  ctx.restore();

  // =====================================================
  // 5. BLACK RECTANGULAR GLASSES (WITH SPECULAR GLARE)
  // =====================================================
  ctx.save();
  const gx = faceX * 1.15;
  const gy = faceY * 0.95;

  // Temple arms connecting to headset edge
  ctx.strokeStyle = '#111217';
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.moveTo(240, 340 + gy * 0.4);
  ctx.lineTo(274 + gx, 338 + gy);
  ctx.moveTo(560, 340 + gy * 0.4);
  ctx.lineTo(526 + gx, 338 + gy);
  ctx.stroke();

  // Left & Right lens frames
  const lensOffsets = [-68, 68];
  lensOffsets.forEach((offset) => {
    const lw = 108;
    const lh = 48;
    const lx = 400 + offset + gx - lw / 2;
    const ly = 324 + gy;

    ctx.beginPath();
    ctx.roundRect(lx, ly, lw, lh, [9, 9, 16, 16]);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.fill();

    // Specular diagonal lens reflection (inside saved clip, then re-establish frame path before stroke!)
    if (settings.glassesGlare) {
      ctx.save();
      ctx.clip();
      const glareShift = px * 1.2;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.beginPath();
      ctx.moveTo(lx + 16 + glareShift, ly - 5);
      ctx.lineTo(lx + 34 + glareShift, ly - 5);
      ctx.lineTo(lx + 10 + glareShift, ly + lh + 5);
      ctx.lineTo(lx - 8 + glareShift, ly + lh + 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Re-create rounded rectangle path for crisp full frame outline
    ctx.beginPath();
    ctx.roundRect(lx, ly, lw, lh, [9, 9, 16, 16]);
    ctx.lineWidth = 5.8;
    ctx.strokeStyle = '#121319';
    ctx.stroke();
  });

  // Center glasses bridge
  ctx.beginPath();
  ctx.moveTo(385 + gx, 334 + gy);
  ctx.quadraticCurveTo(400 + gx, 330 + gy, 415 + gx, 334 + gy);
  ctx.lineWidth = 6.5;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#121319';
  ctx.stroke();
  ctx.restore();

  // =====================================================
  // 6. FOREGROUND GAMING HEADSET (RED FORKS, EARCUP, BOOM MIC)
  // =====================================================
  [-1, 1].forEach((side) => {
    const cupX = 400 + side * 195 - px * 0.22;
    const cupY = 385 - py * 0.12;
    const depthScaleX = clamp(1 - side * pose.headX * 0.12 * settings.headMotionRange, 0.72, 1.18);

    ctx.save();
    ctx.translate(cupX, cupY);
    ctx.scale(depthScaleX, 1);
    ctx.rotate(side * -0.04);

    // Padded leather ear cushion touching head
    ctx.beginPath();
    ctx.ellipse(side * -14, 0, 28, 72, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#1D1F28';
    ctx.fill();
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = '#0B0C10';
    ctx.stroke();

    // Outer metallic earcup shell
    const cupGrad = ctx.createLinearGradient(-24, -60, 28, 60);
    cupGrad.addColorStop(0, '#303442');
    cupGrad.addColorStop(0.5, '#1B1D26');
    cupGrad.addColorStop(1, '#101117');

    ctx.beginPath();
    ctx.ellipse(side * 6, 0, 26, 62, 0, 0, Math.PI * 2);
    ctx.fillStyle = cupGrad;
    ctx.fill();
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = '#0B0C10';
    ctx.stroke();

    // Iconic red fork bracket connecting headband to earcup
    ctx.beginPath();
    ctx.moveTo(side * -4, -108);
    ctx.lineTo(side * 12, -52);
    ctx.lineTo(side * 14, 24);
    ctx.moveTo(side * 12, -52);
    ctx.lineTo(side * -2, 22);
    ctx.lineWidth = 8.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#C81E2B';
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#F87171';
    ctx.stroke();

    // Red HyperX-style emblem on outer shell
    ctx.beginPath();
    ctx.moveTo(side * 2, -12);
    ctx.lineTo(side * 12, 12);
    ctx.moveTo(side * 12, -12);
    ctx.lineTo(side * 2, 12);
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = '#DC2626';
    ctx.stroke();

    // Top adjustment slider block
    ctx.beginPath();
    ctx.roundRect(-16, -126, 32, 24, 6);
    ctx.fillStyle = '#252834';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#0B0C10';
    ctx.stroke();

    ctx.restore();
  });

  // --- Curved Boom Microphone ---
  if (settings.headsetMicVisible) {
    const micBob = jawDrop * 0.12;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(582 - px * 0.25, 444);
    ctx.bezierCurveTo(586 - px * 0.2, 542, 526, 558 + micBob, 456, 536 + micBob);
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#14151C';
    ctx.stroke();

    ctx.lineWidth = 4;
    ctx.strokeStyle = '#333848';
    ctx.stroke();

    ctx.save();
    ctx.translate(438, 532 + micBob);
    ctx.rotate(-0.18);
    ctx.beginPath();
    ctx.roundRect(-24, -14, 48, 28, 14);
    const micGrad = ctx.createLinearGradient(-24, -14, 24, 14);
    micGrad.addColorStop(0, '#323644');
    micGrad.addColorStop(1, '#15171E');
    ctx.fillStyle = micGrad;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#090A0E';
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  ctx.restore(); // end head assembly
  ctx.restore(); // end zoom/offset/flip
}

function drawPlatformOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  settings: RigSettings
): void {
  if (settings.platformFrame === 'none') return;

  const isTwitch = settings.platformFrame === 'twitch';
  const accent = isTwitch ? '#9146FF' : '#EF4444';
  const label = isTwitch ? 'TWITCH' : 'YOUTUBE';
  const handle = settings.channelName.trim() || 'LeavarisTV';

  ctx.save();
  // Clean broadcast lower-third bar
  const barW = 320;
  const barH = 44;
  const x = (width - barW) / 2;
  const y = height - 66;

  ctx.beginPath();
  ctx.roundRect(x, y, barW, barH, 10);
  ctx.fillStyle = 'rgba(13, 16, 25, 0.88)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.stroke();

  // Accent bar segment
  ctx.beginPath();
  ctx.roundRect(x + 8, y + 8, 84, 28, 6);
  ctx.fillStyle = accent;
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 50, y + 22);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(handle, x + 106, y + 22);
  ctx.restore();
}

/**
 * Renders the full articulated VTuber frame onto an 800x800 logical canvas.
 */
export function renderVtuberFrame(
  ctx: CanvasRenderingContext2D,
  settings: RigSettings,
  pose: RigPose,
  logicalSize = 800
): void {
  drawStageBackground(ctx, logicalSize, logicalSize, settings);

  if (settings.whiteOutline) {
    const buffers = ensureOutlineBuffers(logicalSize, logicalSize);
    if (buffers) {
      const { charCtx, silCtx, charCanvas, silCanvas, silSize } = buffers;
      charCtx.clearRect(0, 0, logicalSize, logicalSize);
      drawCharacterRigCore(charCtx, settings, pose);

      // Build crisp white silhouette for sticker border at half-res for speed
      silCtx.clearRect(0, 0, silSize, silSize);
      silCtx.globalCompositeOperation = 'source-over';
      silCtx.drawImage(charCanvas, 0, 0, silSize, silSize);
      silCtx.globalCompositeOperation = 'source-in';
      silCtx.fillStyle = '#FFFFFF';
      silCtx.fillRect(0, 0, silSize, silSize);
      silCtx.globalCompositeOperation = 'source-over';

      // Draw sticker border in 8 radial offsets
      const r = 9;
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        ctx.drawImage(
          silCanvas,
          Math.cos(angle) * r,
          Math.sin(angle) * r,
          logicalSize,
          logicalSize
        );
      }
      ctx.drawImage(charCanvas, 0, 0);
    } else {
      drawCharacterRigCore(ctx, settings, pose);
    }
  } else {
    drawCharacterRigCore(ctx, settings, pose);
  }

  drawPlatformOverlay(ctx, logicalSize, logicalSize, settings);
}
