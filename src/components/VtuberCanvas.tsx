import React, { useEffect, useRef } from 'react';
import { LiveAudioTelemetry } from '../hooks/useInputTracking';
import { renderVtuberFrame } from '../rig/drawAvatar';
import {
  clamp,
  computeBlinkAmount,
  evaluateReactionOffset,
  EXPRESSION_PRESETS,
  stepSpring,
} from '../rig/kinematics';
import { ReactionId, RigPose, RigSettings, SpringState } from '../rig/types';

interface VtuberCanvasProps {
  settings: RigSettings;
  telemetryRef: React.RefObject<LiveAudioTelemetry>;
  activeReaction: { id: ReactionId; startedAtMs: number };
  obsMode?: boolean;
  onExportRef?: React.MutableRefObject<(() => void) | null>;
}

const LOGICAL_SIZE = 800;

export const VtuberCanvas: React.FC<VtuberCanvasProps> = ({
  settings,
  telemetryRef,
  activeReaction,
  obsMode = false,
  onExportRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const reactionRef = useRef(activeReaction);
  reactionRef.current = activeReaction;

  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  // Expose high-res transparent/current PNG export
  useEffect(() => {
    if (!onExportRef) return;
    onExportRef.current = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const link = document.createElement('a');
      link.download = `leavaris-vtuber-${settingsRef.current.expression}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    };
    return () => {
      if (onExportRef) onExportRef.current = null;
    };
  }, [onExportRef]);

  // Global pointer tracking for natural eye/head follow when cursorFollow is enabled
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const nx = clamp((e.clientX / Math.max(1, window.innerWidth)) * 2 - 1, -1, 1);
      const ny = clamp((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1, -1, 1);
      pointerRef.current = { x: nx, y: ny, active: true };
    };
    const handlePointerLeave = () => {
      pointerRef.current.active = false;
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', handlePointerLeave);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, []);

  // Main 60fps Canvas rig animation loop (mounted once, reads live refs)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let timerId = 0;
    let cancelled = false;
    let lastTimeMs = performance.now();
    let nextBlinkAtMs = lastTimeMs + 2400;
    let blinkStartMs = -1;

    let headXSpring: SpringState = { value: 0, velocity: 0 };
    let headYSpring: SpringState = { value: 0, velocity: 0 };
    let headRollSpring: SpringState = { value: 0, velocity: 0 };
    let gazeXSpring: SpringState = { value: 0, velocity: 0 };
    let gazeYSpring: SpringState = { value: 0, velocity: 0 };
    let bounceSpring: SpringState = { value: 0, velocity: 0 };
    let camBlinkL = 0;
    let camBlinkR = 0;

    let pointerLastMovedMs = 0;
    const onPointerActivity = () => {
      pointerLastMovedMs = performance.now();
    };
    window.addEventListener('pointermove', onPointerActivity, { passive: true });

    const loop = (nowMs: number) => {
      if (cancelled) return;
      const frameStart = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastTimeMs) / 1000));
      lastTimeMs = nowMs;
      const tSec = nowMs / 1000;

      const curSettings = settingsRef.current;
      const preset = EXPRESSION_PRESETS[curSettings.expression];
      const telemetry = telemetryRef.current;
      const reaction = reactionRef.current;

      const breathAmt = curSettings.breathingIntensity;
      const liveCamFace = Boolean(telemetry?.cameraActive && telemetry?.camFaceDetected);

      // Blink calculation: real webcam eye-sync when face detected, smooth timed auto-blink otherwise
      let blinkAmount = 0;
      let camWinkLeft = 0;
      let camWinkRight = 0;

      if (curSettings.autoBlink && liveCamFace) {
        const targetL = telemetry.camBlinkLeft;
        const targetR = telemetry.camBlinkRight;
        const blinkLerp = Math.min(1, dt * 24);
        camBlinkL += (targetL - camBlinkL) * blinkLerp;
        camBlinkR += (targetR - camBlinkR) * blinkLerp;

        // If both eyes blink together (or close within threshold), close symmetrically
        if (Math.abs(camBlinkL - camBlinkR) < 0.28) {
          blinkAmount = clamp((camBlinkL + camBlinkR) * 0.5, 0, 1);
        } else {
          blinkAmount = clamp(Math.min(camBlinkL, camBlinkR), 0, 1);
          camWinkLeft = clamp(camBlinkL - blinkAmount, 0, 1);
          camWinkRight = clamp(camBlinkR - blinkAmount, 0, 1);
        }
      } else if (curSettings.autoBlink) {
        camBlinkL = 0;
        camBlinkR = 0;
        if (blinkStartMs < 0 && nowMs >= nextBlinkAtMs) {
          blinkStartMs = nowMs;
        }
        if (blinkStartMs >= 0) {
          const blinkElapsedSec = (nowMs - blinkStartMs) / 1000;
          blinkAmount = computeBlinkAmount(blinkElapsedSec, 0.16);
          if (blinkElapsedSec > 0.17) {
            blinkStartMs = -1;
            const jitter = ((Math.sin(tSec * 7.3) + 1) * 0.5) * 2600;
            nextBlinkAtMs = nowMs + 2200 + jitter;
          }
        }
      }

      // Compute head & gaze targets (Webcam 1:1 -> Cursor -> Scaled Idle Breathing)
      const idleX =
        (Math.sin(tSec * 0.55) * 0.1 + Math.cos(tSec * 0.27) * 0.05) * breathAmt;
      const idleY =
        Math.sin(tSec * 0.72) * 0.08 * breathAmt + preset.headPitchOffset;

      let targetHeadX = idleX;
      let targetHeadY = idleY;
      let targetHeadRoll = idleX * 0.1;
      let targetGazeX = Math.sin(tSec * 0.8) * 0.14 * breathAmt;
      let targetGazeY = Math.cos(tSec * 0.5) * 0.08 * breathAmt;

      if (telemetry?.cameraActive) {
        // Pure real head follow without synthetic sine-wave wandering
        targetHeadX = clamp(telemetry.camHeadX, -1.15, 1.15);
        targetHeadY = clamp(telemetry.camHeadY + preset.headPitchOffset, -1.15, 1.15);
        targetHeadRoll = clamp(
          telemetry.camHeadRoll * 0.92 + telemetry.camHeadX * 0.04,
          -0.36,
          0.36
        );
        targetGazeX = clamp(
          telemetry.camFaceDetected
            ? telemetry.camGazeX * 0.75 + telemetry.camHeadX * 0.35
            : telemetry.camHeadX * 0.75,
          -1,
          1
        );
        targetGazeY = clamp(
          telemetry.camFaceDetected
            ? telemetry.camGazeY * 0.75 + telemetry.camHeadY * 0.3
            : telemetry.camHeadY * 0.65,
          -1,
          1
        );
      } else if (curSettings.cursorFollow && pointerRef.current.active) {
        targetHeadX = clamp(pointerRef.current.x * 1.0 + idleX * 0.08, -1.1, 1.1);
        targetHeadY = clamp(
          pointerRef.current.y * 0.9 + preset.headPitchOffset,
          -1.1,
          1.1
        );
        targetHeadRoll = clamp(pointerRef.current.x * 0.14, -0.28, 0.28);
        targetGazeX = clamp(pointerRef.current.x * 1.0, -1, 1);
        targetGazeY = clamp(pointerRef.current.y * 0.85, -1, 1);
      }

      // Reaction offsets
      const rxElapsed =
        reaction.id !== 'none' ? (nowMs - reaction.startedAtMs) / 1000 : -1;
      const rx = evaluateReactionOffset(reaction.id, rxElapsed);
      if (rx.active) {
        targetHeadX = clamp(targetHeadX + rx.headX, -1.25, 1.25);
        targetHeadY = clamp(targetHeadY + rx.headY, -1.25, 1.25);
        targetHeadRoll = clamp(targetHeadRoll + rx.headRoll, -0.38, 0.38);
      }

      // Smooth speech emphasis (no artificial 16Hz robotic sine bobbing)
      const speechOpen = telemetry?.mouthOpen ?? 0;
      const targetBounce =
        (rx.active ? rx.bounceY : 0) - (speechOpen > 0.15 ? speechOpen * 3.5 : 0);

      headXSpring = stepSpring(headXSpring, targetHeadX, 120, 20, dt);
      headYSpring = stepSpring(headYSpring, targetHeadY, 120, 20, dt);
      headRollSpring = stepSpring(headRollSpring, targetHeadRoll, 110, 19, dt, -0.45, 0.45);
      gazeXSpring = stepSpring(gazeXSpring, targetGazeX, 190, 24, dt);
      gazeYSpring = stepSpring(gazeYSpring, targetGazeY, 190, 24, dt);
      bounceSpring = stepSpring(bounceSpring, targetBounce, 150, 21, dt, -38, 38);

      const pose: RigPose = {
        headX: headXSpring.value,
        headY: headYSpring.value,
        headRoll: clamp(
          headRollSpring.value * curSettings.headMotionRange,
          -0.36,
          0.36
        ),
        gazeX: gazeXSpring.value,
        gazeY: gazeYSpring.value,
        breathY: Math.sin(tSec * 1.8) * 4.5 * breathAmt,
        bodySway: Math.sin(tSec * 0.9) * 0.012 * breathAmt,
        blinkAmount,
        mouthOpen: speechOpen,
        viseme: telemetry?.viseme ?? 'closed',
        bounceY: bounceSpring.value,
        winkLeft: Math.max(rx.active ? rx.winkLeft : 0, camWinkLeft),
        winkRight: camWinkRight,
      };

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pixelSize = LOGICAL_SIZE * dpr;
      if (canvas.width !== pixelSize || canvas.height !== pixelSize) {
        canvas.width = pixelSize;
        canvas.height = pixelSize;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      renderVtuberFrame(ctx, curSettings, pose, LOGICAL_SIZE);
      ctx.restore();

      const drawCostMs = performance.now() - frameStart;
      const isActivelyAnimating =
        speechOpen > 0.04 ||
        rx.active ||
        blinkAmount > 0 ||
        nowMs - pointerLastMovedMs < 350 ||
        telemetry?.micActive ||
        telemetry?.simSpeechActive ||
        telemetry?.cameraActive;

      if (drawCostMs > 3) {
        timerId = window.setTimeout(() => {
          if (!cancelled) rafId = requestAnimationFrame(loop);
        }, isActivelyAnimating ? 34 : 50);
      } else if (!isActivelyAnimating) {
        timerId = window.setTimeout(() => {
          if (!cancelled) rafId = requestAnimationFrame(loop);
        }, 42);
      } else {
        rafId = requestAnimationFrame(loop);
      }
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelled = true;
      window.removeEventListener('pointermove', onPointerActivity);
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
    };
  }, [telemetryRef]);

  const bgContainerClass =
    settings.background === 'transparent' && !obsMode
      ? 'transparency-grid'
      : settings.background === 'transparent' && obsMode
        ? 'bg-transparent'
        : '';

  return (
    <div
      className={`relative flex items-center justify-center w-full h-full overflow-hidden ${bgContainerClass}`}
    >
      <canvas
        ref={canvasRef}
        data-testid="vtuber-canvas"
        aria-label="Interactive animated VTuber character stage"
        className={`w-full h-full aspect-square object-contain select-none ${
          obsMode
            ? 'max-w-[min(100vw,100vh)] max-h-[min(100vw,100vh)]'
            : 'max-w-[680px] max-h-[680px]'
        }`}
      />
    </div>
  );
};
