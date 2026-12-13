import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySmoothDeadband,
  buildObsQueryParams,
  calibrateHeadDelta,
  computeBlinkAmount,
  computeSkinMotionCentroid,
  createOneEuroFilter,
  DEFAULT_RIG_SETTINGS,
  evaluateAudioMouth,
  evaluateReactionOffset,
  EXPRESSION_PRESETS,
  extractPoseFromLandmarks,
  isBenignMediaPipeInfoLog,
  mapEyeBlinkScore,
  parseStudioSearchParams,
  rmsToDb,
  sampleSimulatedSpeech,
  stepOneEuroFilter,
  stepSpring,
} from './kinematics';

test('rmsToDb clamps silence and computes expected dB', () => {
  assert.equal(rmsToDb(0), -80);
  assert.ok(Math.abs(rmsToDb(0.1) - -20) < 0.01);
  assert.equal(rmsToDb(1), 0);
});

test('evaluateAudioMouth respects noise gate and maps visemes across energy bands', () => {
  const silent = evaluateAudioMouth({
    rms: 0.002,
    lowBandEnergy: 0.5,
    highBandEnergy: 0.5,
    noiseGateDb: -40,
    micGain: 1.2,
  });
  assert.equal(silent.isSpeaking, false);
  assert.equal(silent.mouthOpen, 0);
  assert.equal(silent.viseme, 'closed');

  const highVowel = evaluateAudioMouth({
    rms: 0.08,
    lowBandEnergy: 0.2,
    highBandEnergy: 0.85,
    noiseGateDb: -42,
    micGain: 1.0,
  });
  assert.equal(highVowel.isSpeaking, true);
  assert.equal(highVowel.viseme, 'ee');
  assert.ok(highVowel.mouthOpen > 0.14);

  const loudPeak = evaluateAudioMouth({
    rms: 0.6,
    lowBandEnergy: 0.7,
    highBandEnergy: 0.4,
    noiseGateDb: -42,
    micGain: 1.5,
  });
  assert.equal(loudPeak.isSpeaking, true);
  assert.equal(loudPeak.viseme, 'aa');
  assert.ok(loudPeak.mouthOpen > 0.7);
});

test('stepSpring moves smoothly toward target within bounds', () => {
  let state = { value: 0, velocity: 0 };
  for (let i = 0; i < 60; i++) {
    state = stepSpring(state, 1, 140, 18, 1 / 60);
  }
  assert.ok(Math.abs(state.value - 1) < 0.05);
});

test('computeBlinkAmount peaks at midpoint and returns 0 outside duration', () => {
  assert.equal(computeBlinkAmount(-0.1), 0);
  assert.equal(computeBlinkAmount(0.08, 0.16), 1);
  assert.equal(computeBlinkAmount(0.2, 0.16), 0);
});

test('evaluateReactionOffset activates during window and stops afterward', () => {
  const activeWink = evaluateReactionOffset('wink', 0.35);
  assert.equal(activeWink.active, true);
  assert.ok(activeWink.winkLeft > 0.8);

  const expiredWink = evaluateReactionOffset('wink', 1.2);
  assert.equal(expiredWink.active, false);
  assert.equal(expiredWink.winkLeft, 0);
});

test('sampleSimulatedSpeech produces bounded audio levels', () => {
  for (let t = 0; t < 4; t += 0.15) {
    const sample = sampleSimulatedSpeech(t);
    assert.ok(sample.rms >= 0 && sample.rms <= 1);
    assert.ok(sample.lowBandEnergy >= 0 && sample.lowBandEnergy <= 1);
    assert.ok(sample.highBandEnergy >= 0 && sample.highBandEnergy <= 1);
  }
});

test('OBS query params round-trip preserves settings cleanly', () => {
  const custom = {
    ...DEFAULT_RIG_SETTINGS,
    background: 'transparent' as const,
    expression: 'hype' as const,
    shirtTheme: 'youtube' as const,
    whiteOutline: false,
    platformFrame: 'twitch' as const,
    channelName: 'LeavarisLive',
    flipHorizontal: true,
    zoom: 1.15,
  };
  const query = buildObsQueryParams(custom);
  const parsed = parseStudioSearchParams(query);
  assert.equal(parsed.obsMode, true);
  assert.equal(parsed.overrides.background, 'transparent');
  assert.equal(parsed.overrides.expression, 'hype');
  assert.equal(parsed.overrides.shirtTheme, 'youtube');
  assert.equal(parsed.overrides.whiteOutline, false);
  assert.equal(parsed.overrides.platformFrame, 'twitch');
  assert.equal(parsed.overrides.channelName, 'LeavarisLive');
  assert.equal(parsed.overrides.flipHorizontal, true);
  assert.equal(parsed.overrides.zoom, 1.15);
});

test('all expression presets define valid eye and brow parameters', () => {
  for (const preset of Object.values(EXPRESSION_PRESETS)) {
    assert.ok(preset.eyeOpenness >= 0 && preset.eyeOpenness <= 1.5);
    assert.ok(preset.hotkey.length === 1);
  }
});

test('computeSkinMotionCentroid tracks warm skin patch and ignores neutral background', () => {
  const w = 24;
  const h = 18;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = 180;
    rgba[i * 4 + 1] = 180;
    rgba[i * 4 + 2] = 180;
    rgba[i * 4 + 3] = 255;
  }
  for (let y = 5; y <= 12; y++) {
    for (let x = 15; x <= 20; x++) {
      const p = (y * w + x) * 4;
      rgba[p] = 215;
      rgba[p + 1] = 155;
      rgba[p + 2] = 125;
    }
  }
  const { sample } = computeSkinMotionCentroid(rgba, null, w, h);
  assert.ok(sample.confidence > 0);
  assert.ok(sample.cx > 0.65, `expected cx > 0.65, got ${sample.cx}`);
});

test('applySmoothDeadband suppresses tremor and ramps smoothly without a jump', () => {
  assert.equal(applySmoothDeadband(0.006, 0.008), 0);
  assert.equal(applySmoothDeadband(-0.007, 0.008), 0);
  const justPastEdge = applySmoothDeadband(0.009, 0.008);
  assert.ok(justPastEdge > 0 && justPastEdge < 0.002, `expected tiny smooth start, got ${justPastEdge}`);
  const largeMove = applySmoothDeadband(0.12, 0.008);
  assert.ok(largeMove > 0.1);
});

test('calibrateHeadDelta maps head shifts & orientation smoothly around baseline', () => {
  const baseline = { cx: 0.5, cy: 0.5, roll: 0, yaw: 0, pitch: 0 };
  const microNoise = calibrateHeadDelta({ cx: 0.504, cy: 0.503, roll: 0.01, yaw: 0.01, pitch: -0.01 }, baseline, 2.5);
  assert.equal(microNoise.headX, 0);
  assert.equal(microNoise.headY, 0);
  assert.equal(microNoise.headRoll, 0);

  const shiftedRight = calibrateHeadDelta({ cx: 0.62, cy: 0.44, roll: -0.15, yaw: 0.2, pitch: -0.12 }, baseline, 1.35);
  assert.ok(shiftedRight.headX < -0.7, `expected mirrored left turn < -0.7, got ${shiftedRight.headX}`);
  assert.ok(shiftedRight.headY < -0.35, `expected upward look < -0.35, got ${shiftedRight.headY}`);
  assert.ok(shiftedRight.headRoll > 0.15);
});

test('stepOneEuroFilter suppresses stationary jitter while tracking large steps quickly', () => {
  const filter = createOneEuroFilter();
  stepOneEuroFilter(filter, 0, 1 / 30, 0.55, 2.6);
  let maxResidual = 0;
  for (let i = 0; i < 30; i++) {
    const noisy = (i % 2 === 0 ? 1 : -1) * 0.04;
    const out = stepOneEuroFilter(filter, noisy, 1 / 30, 0.55, 2.6);
    maxResidual = Math.max(maxResidual, Math.abs(out));
  }
  assert.ok(maxResidual < 0.008, `expected jitter suppressed < 0.008, got ${maxResidual}`);

  // Deliberate movement reaches near target rapidly
  let val = 0;
  for (let i = 0; i < 12; i++) {
    val = stepOneEuroFilter(filter, 0.8, 1 / 30, 0.55, 2.6);
  }
  assert.ok(val > 0.72, `expected responsive step tracking > 0.72, got ${val}`);
});

test('extractPoseFromLandmarks computes yaw, pitch, and roll from key face landmarks', () => {
  const pts = Array.from({ length: 470 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  pts[10] = { x: 0.5, y: 0.3, z: 0 }; // forehead
  pts[152] = { x: 0.5, y: 0.72, z: 0 }; // chin
  pts[234] = { x: 0.35, y: 0.5, z: 0 }; // left cheek
  pts[454] = { x: 0.65, y: 0.5, z: 0 }; // right cheek
  pts[33] = { x: 0.42, y: 0.45, z: 0 }; // left eye outer
  pts[263] = { x: 0.58, y: 0.45, z: 0 }; // right eye outer
  pts[1] = { x: 0.54, y: 0.54, z: -0.05 }; // nose turned slightly toward right cheek

  const sample = extractPoseFromLandmarks(pts);
  assert.equal(sample.confidence, 1);
  assert.ok((sample.yaw ?? 0) > 0.2);
  assert.ok(Math.abs(sample.roll) < 0.02);
});

test('mapEyeBlinkScore ignores resting noise behind glasses and snaps on real blink', () => {
  assert.equal(mapEyeBlinkScore(0.18, 0.14), 0);
  assert.equal(mapEyeBlinkScore(0.24, 0.14), 0);
  const fullBlink = mapEyeBlinkScore(0.75, 0.14);
  assert.ok(fullBlink > 0.9, `expected full blink > 0.9, got ${fullBlink}`);
});

test('isBenignMediaPipeInfoLog flags TFLite XNNPACK INFO logs without hiding real errors', () => {
  assert.equal(
    isBenignMediaPipeInfoLog(['INFO: Created TensorFlow Lite XNNPACK delegate for CPU.']),
    true
  );
  assert.equal(
    isBenignMediaPipeInfoLog(['I0000 00:00:1710000000.123456 1 task.cc:123] Initialized']),
    true
  );
  assert.equal(isBenignMediaPipeInfoLog(['ERROR: Failed to initialize WebGL context']), false);
  assert.equal(isBenignMediaPipeInfoLog([new Error('Camera permission denied')]), false);
});
