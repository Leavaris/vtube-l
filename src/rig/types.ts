export type ExpressionId =
  | 'chill'
  | 'hype'
  | 'laugh'
  | 'focused'
  | 'skeptical'
  | 'sleepy';

export type ReactionId = 'none' | 'wink' | 'nod' | 'shake' | 'hype_bounce';

export type BackgroundMode =
  | 'studio'
  | 'transparent'
  | 'green'
  | 'blue'
  | 'dark';

export type PlatformFrame = 'none' | 'twitch' | 'youtube';

export type ShirtTheme = 'violet' | 'twitch' | 'youtube' | 'charcoal';

export type VisemeShape = 'closed' | 'smile' | 'ee' | 'aa' | 'oh';

export interface ExpressionPreset {
  id: ExpressionId;
  label: string;
  hotkey: string;
  description: string;
  leftBrowLift: number; // -1 (furrow) to +1 (high)
  rightBrowLift: number;
  leftBrowTilt: number; // radians tilt
  rightBrowTilt: number;
  eyeOpenness: number; // 0 (closed) to 1.25 (wide)
  happySquint: number; // 0 to 1 (upward cheek squint)
  defaultMouth: VisemeShape;
  headPitchOffset: number; // -1 to +1
}

export interface RigSettings {
  expression: ExpressionId;
  background: BackgroundMode;
  platformFrame: PlatformFrame;
  channelName: string;
  shirtTheme: ShirtTheme;
  whiteOutline: boolean;
  glassesGlare: boolean;
  headsetMicVisible: boolean;
  cursorFollow: boolean;
  autoBlink: boolean;
  breathingIntensity: number; // 0 to 1.5
  headMotionRange: number; // 0 to 2.0
  webcamSensitivity: number; // 0.5 to 2.5
  jawFlexAmount: number; // 0 to 1.5
  micGain: number; // 0.5 to 3.0
  noiseGateDb: number; // -60 to -10
  mouthSmoothing: number; // 0.1 to 0.9
  zoom: number; // 0.7 to 1.4
  offsetY: number; // -80 to 80
  flipHorizontal: boolean;
}

export interface SpringState {
  value: number;
  velocity: number;
}

export interface RigPose {
  headX: number; // -1 to 1
  headY: number; // -1 to 1
  headRoll: number; // radians
  gazeX: number; // -1 to 1
  gazeY: number; // -1 to 1
  breathY: number; // px offset
  bodySway: number; // radians
  blinkAmount: number; // 0 (open) to 1 (closed)
  mouthOpen: number; // 0 to 1
  viseme: VisemeShape;
  bounceY: number; // speech/reaction bounce px
  winkLeft: number; // 0 to 1
  winkRight: number; // 0 to 1
}

export interface AudioFrameInput {
  rms: number; // 0..1 linear amplitude
  lowBandEnergy: number; // 0..1
  highBandEnergy: number; // 0..1
  noiseGateDb: number;
  micGain: number;
}
