import { useCallback, useEffect, useRef, useState } from 'react';
import {
  calibrateHeadDelta,
  clamp,
  computeSkinMotionCentroid,
  createOneEuroFilter,
  evaluateAudioMouth,
  extractPoseFromLandmarks,
  isBenignMediaPipeInfoLog,
  mapEyeBlinkScore,
  OneEuroFilterState,
  sampleSimulatedSpeech,
  stepOneEuroFilter,
} from '../rig/kinematics';
import { VisemeShape } from '../rig/types';

let wasmLogFilterInstalled = false;

function ensureBenignWasmLogFilter(): void {
  if (wasmLogFilterInstalled || typeof console === 'undefined') return;
  wasmLogFilterInstalled = true;
  const origError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    if (isBenignMediaPipeInfoLog(args)) {
      console.info(...args);
      return;
    }
    origError(...args);
  };
}

export interface LiveAudioTelemetry {
  micActive: boolean;
  micError: string | null;
  simSpeechActive: boolean;
  cameraActive: boolean;
  cameraError: string | null;
  camFaceDetected: boolean;
  db: number;
  isSpeaking: boolean;
  mouthOpen: number;
  viseme: VisemeShape;
  camHeadX: number;
  camHeadY: number;
  camHeadRoll: number;
  camGazeX: number;
  camGazeY: number;
  camBlinkLeft: number;
  camBlinkRight: number;
}

interface BaselinePose {
  cx: number;
  cy: number;
  roll: number;
  yaw?: number;
  pitch?: number;
}

interface MediaPipeFaceLandmarker {
  detectForVideo(
    videoFrame: HTMLVideoElement,
    timestamp: number
  ): {
    faceLandmarks: Array<Array<{ x: number; y: number; z?: number }>>;
    faceBlendshapes: Array<{
      categories: Array<{ categoryName: string; score: number }>;
    }>;
  };
  close(): void;
}

export function useInputTracking(params: {
  noiseGateDb: number;
  micGain: number;
  mouthSmoothing: number;
  webcamSensitivity: number;
}) {
  const [micActive, setMicActive] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [simSpeechActive, setSimSpeechActive] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Real-time refs read by 60fps canvas loop without triggering React re-renders
  const liveTelemetryRef = useRef<LiveAudioTelemetry>({
    micActive: false,
    micError: null,
    simSpeechActive: false,
    cameraActive: false,
    cameraError: null,
    camFaceDetected: false,
    db: -80,
    isSpeaking: false,
    mouthOpen: 0,
    viseme: 'closed',
    camHeadX: 0,
    camHeadY: 0,
    camHeadRoll: 0,
    camGazeX: 0,
    camGazeY: 0,
    camBlinkLeft: 0,
    camBlinkRight: 0,
  });

  // Throttled UI state for dB meter bar
  const [meterState, setMeterState] = useState<{
    db: number;
    isSpeaking: boolean;
    viseme: VisemeShape;
  }>({ db: -80, isSpeaking: false, viseme: 'closed' });

  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const freqDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const timeDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);

  const camStreamRef = useRef<MediaStream | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const camSampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevLumaRef = useRef<Float32Array | null>(null);
  const camBaselineRef = useRef<BaselinePose | null>(null);
  const lastVideoTimeRef = useRef<number>(-1);
  const lastTrackMsRef = useRef<number>(0);

  const faceLandmarkerRef = useRef<MediaPipeFaceLandmarker | null>(null);
  const faceLandmarkerLoadingRef = useRef(false);

  // One-Euro adaptive filters for jitter-free stationary tracking + crisp live movement
  const filterXRef = useRef<OneEuroFilterState>(createOneEuroFilter());
  const filterYRef = useRef<OneEuroFilterState>(createOneEuroFilter());
  const filterRollRef = useRef<OneEuroFilterState>(createOneEuroFilter());
  const filterGazeXRef = useRef<OneEuroFilterState>(createOneEuroFilter());
  const filterGazeYRef = useRef<OneEuroFilterState>(createOneEuroFilter());

  // Adaptive resting blink floor so glasses frames don't trigger false squint/blinks
  const blinkFloorLeftRef = useRef<number>(0.14);
  const blinkFloorRightRef = useRef<number>(0.14);

  const paramsRef = useRef(params);
  paramsRef.current = params;

  const resetCamFilters = useCallback(() => {
    filterXRef.current = createOneEuroFilter();
    filterYRef.current = createOneEuroFilter();
    filterRollRef.current = createOneEuroFilter();
    filterGazeXRef.current = createOneEuroFilter();
    filterGazeYRef.current = createOneEuroFilter();
    blinkFloorLeftRef.current = 0.14;
    blinkFloorRightRef.current = 0.14;
  }, []);

  const stopMic = useCallback(() => {
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    setMicActive(false);
    liveTelemetryRef.current.micActive = false;
  }, []);

  const toggleMic = useCallback(async () => {
    if (micActive) {
      stopMic();
      return;
    }
    setMicError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicError('Microphone API unavailable in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false,
        },
      });
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const audioCtx = new AudioContextClass();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.45;
      source.connect(analyser);

      micStreamRef.current = stream;
      audioCtxRef.current = audioCtx;
      analyserRef.current = analyser;
      freqDataRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      timeDataRef.current = new Uint8Array(new ArrayBuffer(analyser.fftSize));

      setMicActive(true);
      setSimSpeechActive(false);
      liveTelemetryRef.current.micActive = true;
      liveTelemetryRef.current.simSpeechActive = false;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Microphone permission denied.';
      setMicError(msg);
      liveTelemetryRef.current.micError = msg;
    }
  }, [micActive, stopMic]);

  const stopCamera = useCallback(() => {
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
    }
    if (videoElRef.current) {
      videoElRef.current.srcObject = null;
    }
    setCameraActive(false);
    liveTelemetryRef.current.cameraActive = false;
    liveTelemetryRef.current.camFaceDetected = false;
    liveTelemetryRef.current.camHeadX = 0;
    liveTelemetryRef.current.camHeadY = 0;
    liveTelemetryRef.current.camHeadRoll = 0;
    liveTelemetryRef.current.camGazeX = 0;
    liveTelemetryRef.current.camGazeY = 0;
    liveTelemetryRef.current.camBlinkLeft = 0;
    liveTelemetryRef.current.camBlinkRight = 0;
    camBaselineRef.current = null;
    prevLumaRef.current = null;
    lastVideoTimeRef.current = -1;
    resetCamFilters();
  }, [resetCamFilters]);

  const recenterCamera = useCallback(() => {
    camBaselineRef.current = null;
    liveTelemetryRef.current.camHeadX = 0;
    liveTelemetryRef.current.camHeadY = 0;
    liveTelemetryRef.current.camHeadRoll = 0;
    liveTelemetryRef.current.camGazeX = 0;
    liveTelemetryRef.current.camGazeY = 0;
    resetCamFilters();
  }, [resetCamFilters]);

  const initFaceLandmarker = useCallback(async () => {
    if (faceLandmarkerRef.current || faceLandmarkerLoadingRef.current) return;
    faceLandmarkerLoadingRef.current = true;
    try {
      ensureBenignWasmLogFilter();
      const vision = await import('@mediapipe/tasks-vision');
      const fileset = await vision.FilesetResolver.forVisionTasks('/mediapipe/wasm');
      let landmarker: MediaPipeFaceLandmarker;
      try {
        landmarker = (await vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: '/mediapipe/face_landmarker.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
          minFaceDetectionConfidence: 0.55,
          minFacePresenceConfidence: 0.55,
          minTrackingConfidence: 0.55,
        })) as unknown as MediaPipeFaceLandmarker;
      } catch {
        landmarker = (await vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: '/mediapipe/face_landmarker.task',
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
          minFaceDetectionConfidence: 0.55,
          minFacePresenceConfidence: 0.55,
          minTrackingConfidence: 0.55,
        })) as unknown as MediaPipeFaceLandmarker;
      }
      faceLandmarkerRef.current = landmarker;
      // Re-capture clean 3D landmark baseline once ML tracker comes online
      camBaselineRef.current = null;
      resetCamFilters();
    } catch {
      // Fallback skin-centroid tracker remains active seamlessly
    } finally {
      faceLandmarkerLoadingRef.current = false;
    }
  }, [resetCamFilters]);

  const toggleCamera = useCallback(async () => {
    if (cameraActive) {
      stopCamera();
      return;
    }
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera API unavailable in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 480, height: 360, facingMode: 'user' },
      });
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play();

      const sampleCanvas = document.createElement('canvas');
      sampleCanvas.width = 64;
      sampleCanvas.height = 48;

      camStreamRef.current = stream;
      videoElRef.current = video;
      camSampleCanvasRef.current = sampleCanvas;
      camBaselineRef.current = null;
      prevLumaRef.current = null;
      lastVideoTimeRef.current = -1;
      lastTrackMsRef.current = performance.now();
      resetCamFilters();

      setCameraActive(true);
      liveTelemetryRef.current.cameraActive = true;
      void initFaceLandmarker();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Camera unavailable or denied.';
      setCameraError(msg);
      liveTelemetryRef.current.cameraError = msg;
    }
  }, [cameraActive, initFaceLandmarker, resetCamFilters, stopCamera]);

  const toggleSimSpeech = useCallback(() => {
    setSimSpeechActive((prev) => {
      const next = !prev;
      liveTelemetryRef.current.simSpeechActive = next;
      return next;
    });
  }, []);

  // High-frequency sampling loop only runs while mic, simSpeech, or camera is active
  useEffect(() => {
    if (!micActive && !simSpeechActive && !cameraActive) {
      liveTelemetryRef.current.db = -80;
      liveTelemetryRef.current.isSpeaking = false;
      liveTelemetryRef.current.mouthOpen = 0;
      liveTelemetryRef.current.viseme = 'closed';
      setMeterState({ db: -80, isSpeaking: false, viseme: 'closed' });
      return;
    }

    let lastUiUpdate = 0;
    let smoothedOpen = 0;

    const tick = () => {
      const nowMs = performance.now();
      const { noiseGateDb, micGain, mouthSmoothing } = paramsRef.current;
      let rms = 0;
      let lowBand = 0;
      let highBand = 0;

      if (analyserRef.current && timeDataRef.current && freqDataRef.current) {
        analyserRef.current.getByteTimeDomainData(timeDataRef.current);
        let sumSq = 0;
        for (let i = 0; i < timeDataRef.current.length; i++) {
          const norm = (timeDataRef.current[i] - 128) / 128;
          sumSq += norm * norm;
        }
        rms = Math.sqrt(sumSq / timeDataRef.current.length);

        analyserRef.current.getByteFrequencyData(freqDataRef.current);
        const len = freqDataRef.current.length;
        let lowSum = 0;
        let highSum = 0;
        for (let i = 2; i < Math.min(20, len); i++) lowSum += freqDataRef.current[i];
        for (let i = 20; i < Math.min(72, len); i++) highSum += freqDataRef.current[i];
        lowBand = lowSum / (18 * 255);
        highBand = highSum / (52 * 255);
      } else if (liveTelemetryRef.current.simSpeechActive) {
        const sim = sampleSimulatedSpeech(nowMs / 1000);
        rms = sim.rms;
        lowBand = sim.lowBandEnergy;
        highBand = sim.highBandEnergy;
      }

      const evaluated = evaluateAudioMouth({
        rms,
        lowBandEnergy: lowBand,
        highBandEnergy: highBand,
        noiseGateDb,
        micGain,
      });

      const alpha = clamp(1 - mouthSmoothing, 0.12, 0.88);
      smoothedOpen = smoothedOpen + (evaluated.mouthOpen - smoothedOpen) * alpha;

      liveTelemetryRef.current.db = evaluated.db;
      liveTelemetryRef.current.isSpeaking = evaluated.isSpeaking;
      liveTelemetryRef.current.mouthOpen = smoothedOpen;
      liveTelemetryRef.current.viseme =
        smoothedOpen > 0.12 ? evaluated.viseme : 'closed';

      if (
        liveTelemetryRef.current.cameraActive &&
        videoElRef.current &&
        camSampleCanvasRef.current &&
        videoElRef.current.readyState >= 2
      ) {
        const video = videoElRef.current;
        if (video.currentTime !== lastVideoTimeRef.current) {
          lastVideoTimeRef.current = video.currentTime;
          const dtSec = Math.max(0.008, (nowMs - lastTrackMsRef.current) / 1000);
          lastTrackMsRef.current = nowMs;
          const { webcamSensitivity } = paramsRef.current;

          const applyPoseSample = (sample: BaselinePose) => {
            if (
              !camBaselineRef.current ||
              (sample.yaw !== undefined && camBaselineRef.current.yaw === undefined)
            ) {
              camBaselineRef.current = { ...sample };
            } else if (
              Math.abs(sample.cx - camBaselineRef.current.cx) < 0.015 &&
              Math.abs(sample.cy - camBaselineRef.current.cy) < 0.015 &&
              Math.abs((sample.yaw ?? 0) - (camBaselineRef.current.yaw ?? 0)) < 0.035
            ) {
              // Ultra-gentle baseline tracking strictly near neutral posture
              camBaselineRef.current = {
                cx: camBaselineRef.current.cx * 0.999 + sample.cx * 0.001,
                cy: camBaselineRef.current.cy * 0.999 + sample.cy * 0.001,
                roll: camBaselineRef.current.roll * 0.999 + sample.roll * 0.001,
                yaw:
                  sample.yaw !== undefined && camBaselineRef.current.yaw !== undefined
                    ? camBaselineRef.current.yaw * 0.999 + sample.yaw * 0.001
                    : sample.yaw,
                pitch:
                  sample.pitch !== undefined && camBaselineRef.current.pitch !== undefined
                    ? camBaselineRef.current.pitch * 0.999 + sample.pitch * 0.001
                    : sample.pitch,
              };
            }

            const delta = calibrateHeadDelta(
              sample,
              camBaselineRef.current,
              webcamSensitivity
            );

            // One-Euro adaptive filtering removes stationary jitter completely while moving inline at full speed
            liveTelemetryRef.current.camHeadX = stepOneEuroFilter(
              filterXRef.current,
              delta.headX,
              dtSec,
              0.55,
              2.8
            );
            liveTelemetryRef.current.camHeadY = stepOneEuroFilter(
              filterYRef.current,
              delta.headY,
              dtSec,
              0.55,
              2.8
            );
            liveTelemetryRef.current.camHeadRoll = stepOneEuroFilter(
              filterRollRef.current,
              delta.headRoll,
              dtSec,
              0.45,
              2.2
            );
          };

          if (faceLandmarkerRef.current) {
            try {
              const res = faceLandmarkerRef.current.detectForVideo(video, nowMs);
              if (res.faceLandmarks && res.faceLandmarks.length > 0) {
                const poseSample = extractPoseFromLandmarks(res.faceLandmarks[0]);
                if (poseSample.confidence > 0) {
                  liveTelemetryRef.current.camFaceDetected = true;
                  applyPoseSample(poseSample);
                }

                const cats = res.faceBlendshapes?.[0]?.categories;
                if (cats && cats.length > 0) {
                  const scoreMap = new Map<string, number>();
                  for (const cat of cats) {
                    scoreMap.set(cat.categoryName, cat.score);
                  }
                  // Subject's right eye is viewer's left eye in mirror mode
                  const rawViewerLeftBlink = scoreMap.get('eyeBlinkRight') ?? 0;
                  const rawViewerRightBlink = scoreMap.get('eyeBlinkLeft') ?? 0;

                  if (rawViewerLeftBlink < 0.34) {
                    blinkFloorLeftRef.current =
                      blinkFloorLeftRef.current * 0.97 + rawViewerLeftBlink * 0.03;
                  }
                  if (rawViewerRightBlink < 0.34) {
                    blinkFloorRightRef.current =
                      blinkFloorRightRef.current * 0.97 + rawViewerRightBlink * 0.03;
                  }

                  const blinkL = mapEyeBlinkScore(
                    rawViewerLeftBlink,
                    blinkFloorLeftRef.current
                  );
                  const blinkR = mapEyeBlinkScore(
                    rawViewerRightBlink,
                    blinkFloorRightRef.current
                  );

                  liveTelemetryRef.current.camBlinkLeft +=
                    (blinkL - liveTelemetryRef.current.camBlinkLeft) * 0.65;
                  liveTelemetryRef.current.camBlinkRight +=
                    (blinkR - liveTelemetryRef.current.camBlinkRight) * 0.65;

                  const lookOutL = scoreMap.get('eyeLookOutLeft') ?? 0;
                  const lookInL = scoreMap.get('eyeLookInLeft') ?? 0;
                  const lookOutR = scoreMap.get('eyeLookOutRight') ?? 0;
                  const lookInR = scoreMap.get('eyeLookInRight') ?? 0;
                  const lookUp =
                    ((scoreMap.get('eyeLookUpLeft') ?? 0) +
                      (scoreMap.get('eyeLookUpRight') ?? 0)) *
                    0.5;
                  const lookDown =
                    ((scoreMap.get('eyeLookDownLeft') ?? 0) +
                      (scoreMap.get('eyeLookDownRight') ?? 0)) *
                    0.5;

                  const rawGazeX = clamp((lookOutL - lookInL + (lookInR - lookOutR)) * 0.85, -1, 1);
                  const rawGazeY = clamp((lookDown - lookUp) * 1.4, -1, 1);

                  liveTelemetryRef.current.camGazeX = stepOneEuroFilter(
                    filterGazeXRef.current,
                    rawGazeX,
                    dtSec,
                    0.8,
                    2.0
                  );
                  liveTelemetryRef.current.camGazeY = stepOneEuroFilter(
                    filterGazeYRef.current,
                    rawGazeY,
                    dtSec,
                    0.8,
                    2.0
                  );
                }
              } else {
                liveTelemetryRef.current.camFaceDetected = false;
              }
            } catch {
              faceLandmarkerRef.current = null;
            }
          } else {
            const c = camSampleCanvasRef.current;
            const cctx = c.getContext('2d', { willReadFrequently: true });
            if (cctx) {
              cctx.drawImage(video, 0, 0, c.width, c.height);
              const frame = cctx.getImageData(0, 0, c.width, c.height).data;
              const { sample, nextLuma } = computeSkinMotionCentroid(
                frame,
                prevLumaRef.current,
                c.width,
                c.height
              );
              prevLumaRef.current = nextLuma;
              if (sample.confidence > 0) {
                liveTelemetryRef.current.camFaceDetected = false;
                applyPoseSample(sample);
              }
            }
          }
        }
      }

      if (nowMs - lastUiUpdate > 90) {
        lastUiUpdate = nowMs;
        setMeterState({
          db: Math.round(evaluated.db),
          isSpeaking: evaluated.isSpeaking,
          viseme: liveTelemetryRef.current.viseme,
        });
      }
    };

    const intervalId = window.setInterval(tick, 33);
    tick();
    return () => {
      window.clearInterval(intervalId);
    };
  }, [micActive, simSpeechActive, cameraActive]);

  useEffect(() => {
    return () => {
      stopMic();
      stopCamera();
      faceLandmarkerRef.current?.close();
      faceLandmarkerRef.current = null;
    };
  }, [stopMic, stopCamera]);

  return {
    micActive,
    micError,
    simSpeechActive,
    cameraActive,
    cameraError,
    meterState,
    liveTelemetryRef,
    toggleMic,
    toggleCamera,
    recenterCamera,
    toggleSimSpeech,
  };
}
