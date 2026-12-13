import {
  AudioFrameInput,
  BackgroundMode,
  ExpressionId,
  ExpressionPreset,
  PlatformFrame,
  ReactionId,
  RigSettings,
  ShirtTheme,
  SpringState,
  VisemeShape,
} from './types';

export const EXPRESSION_PRESETS: Record<ExpressionId, ExpressionPreset> = {
  chill: {
    id: 'chill',
    label: 'Chill Smile',
    hotkey: '1',
    description: 'Signature warm grin from your portrait',
    leftBrowLift: 0.15,
    rightBrowLift: 0.15,
    leftBrowTilt: -0.05,
    rightBrowTilt: 0.05,
    eyeOpenness: 0.95,
    happySquint: 0.28,
    defaultMouth: 'smile',
    headPitchOffset: 0,
  },
  hype: {
    id: 'hype',
    label: 'Hype',
    hotkey: '2',
    description: 'Wide eyes and raised brows for clutch plays',
    leftBrowLift: 0.85,
    rightBrowLift: 0.85,
    leftBrowTilt: -0.1,
    rightBrowTilt: 0.1,
    eyeOpenness: 1.24,
    happySquint: 0,
    defaultMouth: 'aa',
    headPitchOffset: -0.25,
  },
  laugh: {
    id: 'laugh',
    label: 'Laughing',
    hotkey: '3',
    description: 'Squinting happy eyes and big open laugh',
    leftBrowLift: 0.45,
    rightBrowLift: 0.45,
    leftBrowTilt: -0.08,
    rightBrowTilt: 0.08,
    eyeOpenness: 0.15,
    happySquint: 0.95,
    defaultMouth: 'aa',
    headPitchOffset: -0.15,
  },
  focused: {
    id: 'focused',
    label: 'Focused',
    hotkey: '4',
    description: 'Locked-in gamer brow and sharp gaze',
    leftBrowLift: -0.45,
    rightBrowLift: -0.45,
    leftBrowTilt: 0.16,
    rightBrowTilt: -0.16,
    eyeOpenness: 0.78,
    happySquint: 0.1,
    defaultMouth: 'closed',
    headPitchOffset: 0.18,
  },
  skeptical: {
    id: 'skeptical',
    label: 'Skeptical',
    hotkey: '5',
    description: 'One raised eyebrow for chat Sus moments',
    leftBrowLift: -0.25,
    rightBrowLift: 0.75,
    leftBrowTilt: 0.1,
    rightBrowTilt: -0.12,
    eyeOpenness: 0.86,
    happySquint: 0.08,
    defaultMouth: 'closed',
    headPitchOffset: -0.05,
  },
  sleepy: {
    id: 'sleepy',
    label: 'BRB Chill',
    hotkey: '6',
    description: 'Relaxed half-lidded eyes for stream breaks',
    leftBrowLift: -0.1,
    rightBrowLift: -0.1,
    leftBrowTilt: -0.04,
    rightBrowTilt: 0.04,
    eyeOpenness: 0.36,
    happySquint: 0.15,
    defaultMouth: 'closed',
    headPitchOffset: 0.25,
  },
};

export const EXPRESSION_ORDER: ExpressionId[] = [
  'chill',
  'hype',
  'laugh',
  'focused',
  'skeptical',
  'sleepy',
];

export const SHIRT_PALETTES: Record<
  ShirtTheme,
  { label: string; base: string; highlight: string; shadow: string }
> = {
  violet: {
    label: 'Signature Violet',
    base: '#7E35F3',
    highlight: '#9D5CFF',
    shadow: '#521CB0',
  },
  twitch: {
    label: 'Twitch Purple',
    base: '#6441A5',
    highlight: '#8258D1',
    shadow: '#432874',
  },
  youtube: {
    label: 'YouTube Crimson',
    base: '#DC2626',
    highlight: '#F87171',
    shadow: '#991B1B',
  },
  charcoal: {
    label: 'Stealth Slate',
    base: '#334155',
    highlight: '#475569',
    shadow: '#1E293B',
  },
};

export const DEFAULT_RIG_SETTINGS: RigSettings = {
  expression: 'chill',
  background: 'studio',
  platformFrame: 'none',
  channelName: 'LeavarisTV',
  shirtTheme: 'violet',
  whiteOutline: true,
  glassesGlare: true,
  headsetMicVisible: true,
  cursorFollow: true,
  autoBlink: true,
  breathingIntensity: 1.0,
  headMotionRange: 1.25,
  webcamSensitivity: 1.35,
  jawFlexAmount: 1.0,
  micGain: 1.35,
  noiseGateDb: -42,
  mouthSmoothing: 0.42,
  zoom: 1.0,
  offsetY: 0,
  flipHorizontal: false,
};

export interface FaceSample {
  cx: number; // normalized 0..1
  cy: number; // normalized 0..1
  roll: number; // -1..1 estimate
  yaw?: number; // -1..1 horizontal head turn estimate
  pitch?: number; // -1..1 vertical head nod estimate
  confidence: number; // 0..1
}

export interface OneEuroFilterState {
  initialized: boolean;
  xPrev: number;
  dxPrev: number;
}

export function createOneEuroFilter(): OneEuroFilterState {
  return { initialized: false, xPrev: 0, dxPrev: 0 };
}

function smoothingAlpha(cutoffHz: number, dtSec: number): number {
  const tau = 1 / (2 * Math.PI * Math.max(0.05, cutoffHz));
  return 1 / (1 + tau / Math.max(0.001, dtSec));
}

/**
 * One-Euro adaptive low-pass filter: crushes stationary sensor jitter while staying snappy on real movement.
 */
export function stepOneEuroFilter(
  state: OneEuroFilterState,
  rawValue: number,
  dtSec: number,
  minCutoffHz = 0.6,
  beta = 2.4,
  dCutoffHz = 1.0
): number {
  const dt = clamp(dtSec, 0.004, 0.12);
  if (!state.initialized) {
    state.initialized = true;
    state.xPrev = rawValue;
    state.dxPrev = 0;
    return rawValue;
  }

  const dx = (rawValue - state.xPrev) / dt;
  const aD = smoothingAlpha(dCutoffHz, dt);
  const dxHat = aD * dx + (1 - aD) * state.dxPrev;

  const cutoff = minCutoffHz + beta * Math.abs(dxHat);
  const aX = smoothingAlpha(cutoff, dt);
  const xHat = aX * rawValue + (1 - aX) * state.xPrev;

  state.xPrev = xHat;
  state.dxPrev = dxHat;
  return xHat;
}

/**
 * Continuous zero-snap deadband: suppresses sensor tremor inside `deadzone` without jumping at the edge.
 */
export function applySmoothDeadband(delta: number, deadzone: number): number {
  const absD = Math.abs(delta);
  if (absD <= deadzone) return 0;
  const sign = delta < 0 ? -1 : 1;
  const excess = absD - deadzone;
  // Soft quadratic ramp over the first `deadzone` width so crossing out of rest never snaps
  const ramp = Math.min(1, excess / Math.max(0.0001, deadzone * 1.5));
  return sign * excess * ramp;
}

/**
 * Extracts normalized position + 3D orientation (yaw, pitch, roll) from MediaPipe 468/478 face landmarks.
 */
export function extractPoseFromLandmarks(
  landmarks: ReadonlyArray<{ x: number; y: number; z?: number }>
): FaceSample {
  if (landmarks.length < 455) {
    return { cx: 0.5, cy: 0.5, roll: 0, yaw: 0, pitch: 0, confidence: 0 };
  }

  const nose = landmarks[1];
  const forehead = landmarks[10];
  const chin = landmarks[152];
  const leftCheek = landmarks[234];
  const rightCheek = landmarks[454];
  const leftEyeOuter = landmarks[33];
  const rightEyeOuter = landmarks[263];

  const cx =
    nose.x * 0.45 +
    ((leftCheek.x + rightCheek.x) * 0.5) * 0.35 +
    ((forehead.x + chin.x) * 0.5) * 0.2;
  const cy =
    nose.y * 0.45 +
    ((leftEyeOuter.y + rightEyeOuter.y) * 0.5) * 0.3 +
    ((forehead.y + chin.y) * 0.5) * 0.25;

  const faceWidth = Math.max(0.04, Math.hypot(rightCheek.x - leftCheek.x, rightCheek.y - leftCheek.y));
  const faceHeight = Math.max(0.05, Math.hypot(chin.x - forehead.x, chin.y - forehead.y));

  // Nose offset relative to cheek midpoint gives clean yaw even when head doesn't translate across frame
  const cheekMidX = (leftCheek.x + rightCheek.x) * 0.5;
  const yaw = clamp(((nose.x - cheekMidX) / faceWidth) * 2.3, -1, 1);

  // Nose vertical ratio between brow/eye line and chin gives clean pitch
  const eyeMidY = (leftEyeOuter.y + rightEyeOuter.y) * 0.5;
  const neutralNoseRatio = 0.26;
  const pitch = clamp(((nose.y - eyeMidY) / faceHeight - neutralNoseRatio) * 3.2, -1, 1);

  // Eye line angle gives exact head tilt roll
  const rollAngle = Math.atan2(
    rightEyeOuter.y - leftEyeOuter.y,
    Math.max(0.01, rightEyeOuter.x - leftEyeOuter.x)
  );
  const roll = clamp(rollAngle * 2.2, -1, 1);

  return {
    cx,
    cy,
    yaw,
    pitch,
    roll,
    confidence: 1,
  };
}

/**
 * Calibrates raw eye blink blendshape (0..1) against the wearer's resting floor (e.g. behind glasses frames).
 */
export function mapEyeBlinkScore(rawScore: number, restingFloor = 0.14): number {
  const floor = clamp(restingFloor, 0.04, 0.36);
  const threshold = floor + 0.14;
  if (rawScore <= threshold) return 0;
  const span = Math.max(0.18, 0.78 - threshold);
  const norm = clamp((rawScore - threshold) / span, 0, 1);
  // Smooth cubic ease so crisp blinks snap shut and reopen cleanly
  return norm * norm * (3 - 2 * norm);
}

/**
 * Extracts a center-biased warm skin-tone centroid from an RGBA webcam frame (fallback when ML face tracker is unavailable).
 * Uses soft weighting without single-frame pixel noise spikes so stationary faces remain calm.
 */
export function computeSkinMotionCentroid(
  rgba: Uint8ClampedArray | Uint8Array,
  prevLuma: Float32Array | null,
  width: number,
  height: number
): { sample: FaceSample; nextLuma: Float32Array } {
  const nextLuma = new Float32Array(width * height);
  let sumX = 0;
  let sumY = 0;
  let sumW = 0;
  let topX = 0;
  let topW = 0;
  let botX = 0;
  let botW = 0;

  const halfW = width * 0.5;
  const halfH = height * 0.5;

  for (let y = 2; y < height - 2; y++) {
    const ny = (y - halfH) / halfH;
    for (let x = 2; x < width - 2; x++) {
      const idx = y * width + x;
      const p = idx * 4;
      const r = rgba[p];
      const g = rgba[p + 1];
      const b = rgba[p + 2];
      const rawLuma = r * 0.299 + g * 0.587 + b * 0.114;
      // Temporal luma smoothing suppresses sensor compression shimmer
      const luma = prevLuma ? prevLuma[idx] * 0.45 + rawLuma * 0.55 : rawLuma;
      nextLuma[idx] = luma;

      const nx = (x - halfW) / halfW;
      const distSq = nx * nx + ny * ny;
      const centerWeight = Math.max(0.15, 1 - distSq * 0.5);

      // Soft skin score instead of harsh binary edge cutoff
      const rgDiff = clamp((r - g - 4) / 22, 0, 1);
      const rbDiff = clamp((r - b - 10) / 28, 0, 1);
      const brightScore = clamp((r - 55) / 45, 0, 1);
      const satCap = clamp((165 - (r - b)) / 40, 0, 1);
      const skinLikelihood = rgDiff * rbDiff * brightScore * satCap;

      const w = skinLikelihood * centerWeight;
      if (w > 0.08) {
        sumX += x * w;
        sumY += y * w;
        sumW += w;
        if (y < halfH) {
          topX += x * w;
          topW += w;
        } else {
          botX += x * w;
          botW += w;
        }
      }
    }
  }

  if (sumW < 6) {
    return {
      sample: { cx: 0.5, cy: 0.48, roll: 0, confidence: 0 },
      nextLuma,
    };
  }

  const cx = sumX / sumW / width;
  const cy = sumY / sumW / height;
  let roll = 0;
  if (topW > 3 && botW > 3) {
    const dxTopBot = (topX / topW - botX / botW) / width;
    roll = clamp(-dxTopBot * 2.4, -1, 1);
  }

  const confidence = clamp(sumW / (width * height * 0.28), 0.1, 1);
  return {
    sample: { cx, cy, roll, confidence },
    nextLuma,
  };
}

/**
 * Converts a normalized webcam face sample relative to neutral baseline into [-1, 1] rig head targets
 * using a continuous smooth deadband so sitting still produces zero snap jitter.
 */
export function calibrateHeadDelta(
  sample: { cx: number; cy: number; roll: number; yaw?: number; pitch?: number },
  baseline: { cx: number; cy: number; roll: number; yaw?: number; pitch?: number },
  sensitivity: number
): { headX: number; headY: number; headRoll: number } {
  const sens = clamp(sensitivity, 0.4, 3.0);
  // Mirror horizontally for intuitive webcam reflection
  const rawDx = baseline.cx - sample.cx;
  const rawDy = sample.cy - baseline.cy;
  const rawDr = baseline.roll - sample.roll;

  const hasOrientation =
    sample.yaw !== undefined &&
    baseline.yaw !== undefined &&
    sample.pitch !== undefined &&
    baseline.pitch !== undefined;

  const dx = applySmoothDeadband(rawDx, hasOrientation ? 0.008 : 0.012);
  const dy = applySmoothDeadband(rawDy, hasOrientation ? 0.008 : 0.012);
  const dYaw = hasOrientation
    ? applySmoothDeadband((baseline.yaw ?? 0) - (sample.yaw ?? 0), 0.025)
    : 0;
  const dPitch = hasOrientation
    ? applySmoothDeadband((sample.pitch ?? 0) - (baseline.pitch ?? 0), 0.025)
    : 0;
  const dRoll = applySmoothDeadband(rawDr, hasOrientation ? 0.018 : 0.03);

  const headX = hasOrientation
    ? (dx * 4.2 + dYaw * 1.45) * sens
    : dx * 5.6 * sens;
  const headY = hasOrientation
    ? (dy * 4.0 + dPitch * 1.35) * sens
    : dy * 5.2 * sens;
  const headRoll = dRoll * (hasOrientation ? 1.15 : 0.7) * sens;

  return {
    headX: clamp(headX, -1.15, 1.15),
    headY: clamp(headY, -1.15, 1.15),
    headRoll: clamp(headRoll, -1, 1),
  };
}

/**
 * Identifies benign TensorFlow Lite / MediaPipe C++ INFO logs that Emscripten routes to console.error.
 */
export function isBenignMediaPipeInfoLog(args: ReadonlyArray<unknown>): boolean {
  const first = typeof args[0] === 'string' ? args[0].trim() : '';
  if (!first) return false;
  return (
    /^INFO:\s+Created TensorFlow Lite/i.test(first) ||
    (/^INFO:\s+/i.test(first) && first.includes('XNNPACK')) ||
    /^I\d{4}\s+/.test(first)
  );
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Converts linear RMS amplitude (0..1) into decibels (-80..0 dB).
 */
export function rmsToDb(rms: number): number {
  if (rms <= 0.0001) return -80;
  return clamp(20 * Math.log10(rms), -80, 0);
}

/**
 * Evaluates normalized mouth openness (0..1) and active viseme from an audio frame.
 */
export function evaluateAudioMouth(input: AudioFrameInput): {
  db: number;
  isSpeaking: boolean;
  mouthOpen: number;
  viseme: VisemeShape;
} {
  const db = rmsToDb(input.rms);
  const gate = clamp(input.noiseGateDb, -75, -5);

  if (db <= gate) {
    return {
      db,
      isSpeaking: false,
      mouthOpen: 0,
      viseme: 'closed',
    };
  }

  // Normalize amplitude above gate into 0..1
  const dbSpan = Math.max(8, Math.abs(gate));
  const rawAboveGate = clamp((db - gate) / dbSpan, 0, 1);
  const gained = clamp(Math.pow(rawAboveGate, 0.78) * input.micGain, 0, 1);

  let viseme: VisemeShape = 'closed';
  if (gained < 0.14) {
    viseme = 'closed';
  } else if (gained > 0.62) {
    viseme = 'aa';
  } else if (input.highBandEnergy > input.lowBandEnergy * 1.18) {
    viseme = 'ee';
  } else if (input.lowBandEnergy > input.highBandEnergy * 1.15 && gained > 0.3) {
    viseme = 'oh';
  } else {
    viseme = 'aa';
  }

  return {
    db,
    isSpeaking: gained > 0.08,
    mouthOpen: gained,
    viseme,
  };
}

/**
 * Advances a critically damped-style spring one timestep (dt in seconds).
 */
export function stepSpring(
  state: SpringState,
  target: number,
  stiffness: number,
  damping: number,
  dt: number,
  min = -2,
  max = 2
): SpringState {
  const safeDt = clamp(dt, 0.001, 0.05);
  const force = (target - state.value) * stiffness;
  const accel = force - state.velocity * damping;
  const nextVel = state.velocity + accel * safeDt;
  const nextVal = clamp(state.value + nextVel * safeDt, min, max);
  return {
    value: nextVal,
    velocity: nextVel,
  };
}

/**
 * Generates deterministic speech simulation envelope for previewing lip-sync without a mic.
 */
export function sampleSimulatedSpeech(timeSec: number): {
  rms: number;
  lowBandEnergy: number;
  highBandEnergy: number;
} {
  const syllable =
    Math.sin(timeSec * 14.5) * 0.45 +
    Math.sin(timeSec * 23.2 + 0.7) * 0.35 +
    Math.sin(timeSec * 7.1 + 1.4) * 0.2;
  // Natural pause every ~2.2s
  const phraseGate = Math.sin(timeSec * 2.8) > -0.45 ? 1 : 0.05;
  const rms = clamp((0.02 + Math.abs(syllable) * 0.24) * phraseGate, 0, 1);
  const lowBandEnergy = clamp(0.4 + 0.4 * Math.sin(timeSec * 5.2), 0, 1);
  const highBandEnergy = clamp(0.4 + 0.4 * Math.cos(timeSec * 8.4), 0, 1);
  return { rms, lowBandEnergy, highBandEnergy };
}

/**
 * Computes blink closure (0 = open, 1 = closed) given elapsed time within blink cycle.
 */
export function computeBlinkAmount(
  timeInCycleSec: number,
  blinkDurationSec = 0.16
): number {
  if (timeInCycleSec < 0 || timeInCycleSec > blinkDurationSec) return 0;
  const half = blinkDurationSec / 2;
  if (timeInCycleSec <= half) {
    return clamp(timeInCycleSec / half, 0, 1);
  }
  return clamp(1 - (timeInCycleSec - half) / half, 0, 1);
}

/**
 * Computes one-shot reaction kinetic offsets.
 */
export function evaluateReactionOffset(
  reaction: ReactionId,
  elapsedSec: number
): {
  active: boolean;
  headX: number;
  headY: number;
  headRoll: number;
  winkLeft: number;
  bounceY: number;
} {
  if (reaction === 'none' || elapsedSec < 0) {
    return { active: false, headX: 0, headY: 0, headRoll: 0, winkLeft: 0, bounceY: 0 };
  }

  if (reaction === 'wink') {
    const duration = 0.75;
    if (elapsedSec > duration) {
      return { active: false, headX: 0, headY: 0, headRoll: 0, winkLeft: 0, bounceY: 0 };
    }
    const env = Math.sin((elapsedSec / duration) * Math.PI);
    return {
      active: true,
      headX: 0.14 * env,
      headY: -0.08 * env,
      headRoll: 0.08 * env,
      winkLeft: clamp(env * 1.4, 0, 1),
      bounceY: -6 * env,
    };
  }

  if (reaction === 'nod') {
    const duration = 0.85;
    if (elapsedSec > duration) {
      return { active: false, headX: 0, headY: 0, headRoll: 0, winkLeft: 0, bounceY: 0 };
    }
    const env = 1 - elapsedSec / duration;
    const wave = Math.sin((elapsedSec / duration) * Math.PI * 4);
    return {
      active: true,
      headX: 0,
      headY: wave * 0.45 * env,
      headRoll: 0,
      winkLeft: 0,
      bounceY: wave * 8 * env,
    };
  }

  if (reaction === 'shake') {
    const duration = 0.85;
    if (elapsedSec > duration) {
      return { active: false, headX: 0, headY: 0, headRoll: 0, winkLeft: 0, bounceY: 0 };
    }
    const env = 1 - elapsedSec / duration;
    const wave = Math.sin((elapsedSec / duration) * Math.PI * 4);
    return {
      active: true,
      headX: wave * 0.55 * env,
      headY: 0,
      headRoll: wave * 0.09 * env,
      winkLeft: 0,
      bounceY: 0,
    };
  }

  if (reaction === 'hype_bounce') {
    const duration = 0.9;
    if (elapsedSec > duration) {
      return { active: false, headX: 0, headY: 0, headRoll: 0, winkLeft: 0, bounceY: 0 };
    }
    const env = 1 - elapsedSec / duration;
    const bounce = Math.abs(Math.sin((elapsedSec / duration) * Math.PI * 3));
    return {
      active: true,
      headX: 0,
      headY: -0.25 * bounce * env,
      headRoll: Math.sin((elapsedSec / duration) * Math.PI * 3) * 0.06 * env,
      winkLeft: 0,
      bounceY: -22 * bounce * env,
    };
  }

  return { active: false, headX: 0, headY: 0, headRoll: 0, winkLeft: 0, bounceY: 0 };
}

const VALID_BACKGROUNDS: BackgroundMode[] = [
  'studio',
  'transparent',
  'green',
  'blue',
  'dark',
];
const VALID_FRAMES: PlatformFrame[] = ['none', 'twitch', 'youtube'];
const VALID_SHIRTS: ShirtTheme[] = ['violet', 'twitch', 'youtube', 'charcoal'];

/**
 * Serializes current studio settings into an OBS Browser Source query string.
 */
export function buildObsQueryParams(settings: RigSettings): string {
  const params = new URLSearchParams();
  params.set('obs', '1');
  params.set('bg', settings.background);
  params.set('expr', settings.expression);
  params.set('shirt', settings.shirtTheme);
  params.set('outline', settings.whiteOutline ? '1' : '0');
  params.set('glare', settings.glassesGlare ? '1' : '0');
  params.set('mic', settings.headsetMicVisible ? '1' : '0');
  params.set('frame', settings.platformFrame);
  if (settings.channelName && settings.channelName !== DEFAULT_RIG_SETTINGS.channelName) {
    params.set('channel', settings.channelName);
  }
  if (settings.flipHorizontal) {
    params.set('flip', '1');
  }
  if (Math.abs(settings.zoom - 1) > 0.01) {
    params.set('zoom', settings.zoom.toFixed(2));
  }
  return `?${params.toString()}`;
}

/**
 * Parses URL search parameters into partial RigSettings and OBS mode flag.
 */
export function parseStudioSearchParams(search: string): {
  obsMode: boolean;
  autostart: boolean;
  overrides: Partial<RigSettings>;
} {
  const params = new URLSearchParams(search);
  const obsMode = params.get('obs') === '1';
  const autostart = params.get('autostart') === '1';
  const overrides: Partial<RigSettings> = {};

  const bg = params.get('bg') as BackgroundMode | null;
  if (bg && VALID_BACKGROUNDS.includes(bg)) {
    overrides.background = bg;
  }

  const expr = params.get('expr') as ExpressionId | null;
  if (expr && EXPRESSION_ORDER.includes(expr)) {
    overrides.expression = expr;
  }

  const shirt = params.get('shirt') as ShirtTheme | null;
  if (shirt && VALID_SHIRTS.includes(shirt)) {
    overrides.shirtTheme = shirt;
  }

  const frame = params.get('frame') as PlatformFrame | null;
  if (frame && VALID_FRAMES.includes(frame)) {
    overrides.platformFrame = frame;
  }

  const outline = params.get('outline');
  if (outline === '0' || outline === '1') {
    overrides.whiteOutline = outline === '1';
  }

  const glare = params.get('glare');
  if (glare === '0' || glare === '1') {
    overrides.glassesGlare = glare === '1';
  }

  const mic = params.get('mic');
  if (mic === '0' || mic === '1') {
    overrides.headsetMicVisible = mic === '1';
  }

  const flip = params.get('flip');
  if (flip === '1' || flip === '0') {
    overrides.flipHorizontal = flip === '1';
  }

  const zoom = Number(params.get('zoom'));
  if (!Number.isNaN(zoom) && zoom >= 0.7 && zoom <= 1.4) {
    overrides.zoom = zoom;
  }

  const channel = params.get('channel');
  if (channel && channel.trim().length > 0) {
    overrides.channelName = channel.trim().slice(0, 32);
  }

  return { obsMode, autostart, overrides };
}
