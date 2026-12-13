import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Volume2,
} from 'lucide-react';
import {
  OfflineIndicator,
  PWAInstallButton,
} from './components/PWAInstallButton';
import { StudioControlDeck, StudioTab } from './components/StudioControlDeck';
import { VtuberCanvas } from './components/VtuberCanvas';
import { useInputTracking } from './hooks/useInputTracking';
import {
  clamp,
  DEFAULT_RIG_SETTINGS,
  EXPRESSION_ORDER,
  EXPRESSION_PRESETS,
  parseStudioSearchParams,
} from './rig/kinematics';
import { BackgroundMode, ReactionId, RigSettings } from './rig/types';

const BACKGROUND_OPTIONS: Array<{ id: BackgroundMode; label: string }> = [
  { id: 'studio', label: 'Studio' },
  { id: 'transparent', label: 'Transparent' },
  { id: 'green', label: 'Chroma Green' },
  { id: 'blue', label: 'Chroma Blue' },
  { id: 'dark', label: 'Matte Dark' },
];

export default function App() {
  const initialQuery = useMemo(
    () =>
      typeof window !== 'undefined'
        ? parseStudioSearchParams(window.location.search)
        : { obsMode: false, autostart: false, overrides: {} },
    []
  );

  const [obsMode, setObsMode] = useState<boolean>(initialQuery.obsMode);
  const [activeTab, setActiveTab] = useState<StudioTab>('expressions');
  const [settings, setSettings] = useState<RigSettings>(() => ({
    ...DEFAULT_RIG_SETTINGS,
    ...initialQuery.overrides,
  }));

  const [activeReaction, setActiveReaction] = useState<{
    id: ReactionId;
    startedAtMs: number;
  }>({ id: 'none', startedAtMs: 0 });

  const exportPngRef = useRef<(() => void) | null>(null);

  const {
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
  } = useInputTracking({
    noiseGateDb: settings.noiseGateDb,
    micGain: settings.micGain,
    mouthSmoothing: settings.mouthSmoothing,
    webcamSensitivity: settings.webcamSensitivity,
  });

  const updateSettings = useCallback((patch: Partial<RigSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_RIG_SETTINGS);
  }, []);

  const triggerReaction = useCallback((id: ReactionId) => {
    setActiveReaction({ id, startedAtMs: performance.now() });
  }, []);

  // Keyboard hotkeys for streamers (1-6 expressions, W/N/S/H reactions, Esc exit OBS view)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'Escape' && obsMode) {
        setObsMode(false);
        return;
      }

      const numIdx = Number(e.key) - 1;
      if (numIdx >= 0 && numIdx < EXPRESSION_ORDER.length) {
        updateSettings({ expression: EXPRESSION_ORDER[numIdx] });
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === 'w') triggerReaction('wink');
      else if (lower === 'n') triggerReaction('nod');
      else if (lower === 's') triggerReaction('shake');
      else if (lower === 'h') triggerReaction('hype_bounce');
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [obsMode, triggerReaction, updateSettings]);

  // Sync key state attributes on body for deterministic inspection
  useEffect(() => {
    document.body.dataset.expression = settings.expression;
    document.body.dataset.bg = settings.background;
    document.body.dataset.obsMode = obsMode ? '1' : '0';
    document.body.dataset.speaking = meterState.isSpeaking ? '1' : '0';
  }, [settings.expression, settings.background, obsMode, meterState.isSpeaking]);

  // Chromeless OBS Capture Mode
  if (obsMode) {
    const obsBgStyle =
      settings.background === 'green'
        ? { backgroundColor: '#00FF00' }
        : settings.background === 'blue'
          ? { backgroundColor: '#0000FF' }
          : settings.background === 'transparent'
            ? { backgroundColor: 'transparent' }
            : settings.background === 'studio'
              ? { backgroundColor: '#1D1833' }
              : { backgroundColor: '#0E111A' };

    return (
      <main
        style={obsBgStyle}
        className="relative w-screen h-screen overflow-hidden flex items-center justify-center"
      >
        <VtuberCanvas
          settings={settings}
          telemetryRef={liveTelemetryRef}
          activeReaction={activeReaction}
          obsMode
          onExportRef={exportPngRef}
        />

        {/* Unobtrusive exit button in top-right on hover/focus */}
        <button
          type="button"
          onClick={() => setObsMode(false)}
          aria-label="Exit OBS View"
          className="fixed top-4 right-4 z-30 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-black/70 border border-white/15 text-xs font-medium text-white opacity-75 hover:opacity-100 transition-opacity cursor-pointer"
        >
          <Minimize2 className="w-3.5 h-3.5" />
          <span>Exit OBS View (Esc)</span>
        </button>
      </main>
    );
  }

  // Meter bar width (0..100%)
  const dbPercent = Math.round(clamp(((meterState.db + 70) / 70) * 100, 0, 100));

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0D13] text-slate-100">
      {/* 3-Zone Top Bar Contract */}
      <header className="flex items-center justify-between gap-8 px-6 py-3.5 border-b border-white/10 bg-[#0D1018]">
        {/* Zone 1: Single-element brand wordmark */}
        <a
          href="#stage"
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          Leavaris VTuber
        </a>

        {/* Zone 2: 4 concise single-line nav links */}
        <nav
          aria-label="Studio sections"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400"
        >
          <button
            type="button"
            onClick={() => setActiveTab('expressions')}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
              activeTab === 'expressions'
                ? 'text-white border-b border-violet-500'
                : 'hover:text-white'
            }`}
          >
            Expressions
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('physics')}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
              activeTab === 'physics'
                ? 'text-white border-b border-violet-500'
                : 'hover:text-white'
            }`}
          >
            Audio &amp; Rig
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('obs')}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
              activeTab === 'obs'
                ? 'text-white border-b border-violet-500'
                : 'hover:text-white'
            }`}
          >
            OBS Export
          </button>
          <button
            type="button"
            onClick={() => exportPngRef.current?.()}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5"
          >
            Save PNG
          </button>
        </nav>

        {/* Zone 3: Standalone install + 1 primary CTA */}
        <div className="flex items-center gap-2.5 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => setObsMode(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-violet-400"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>OBS Stage Mode</span>
          </button>
        </div>
      </header>

      {/* Main Broadcast Workspace */}
      <main
        id="stage"
        className="flex-1 w-full max-w-[1440px] mx-auto p-4 lg:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
      >
        {/* Left/Center Dominant Anchor: Live VTuber Stage */}
        <section
          aria-label="Live VTuber stage"
          className="lg:col-span-8 flex flex-col bg-[#131620] border border-white/10 rounded-xl overflow-hidden"
        >
          {/* Stage Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-white/10 bg-[#0F121B]">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className="font-semibold text-slate-200">
                {EXPRESSION_PRESETS[settings.expression].label}
              </span>
              <span aria-hidden="true">·</span>
              <span>800 × 800 Rig</span>
              <span aria-hidden="true">·</span>
              <span>{meterState.isSpeaking ? 'Speaking' : 'Idle'}</span>
            </div>

            {/* Segmented Backdrop Switcher */}
            <div
              role="group"
              aria-label="Stage background mode"
              className="flex items-center gap-1 p-1 bg-[#090B11] rounded-lg border border-white/8 overflow-x-auto max-w-full"
            >
              {BACKGROUND_OPTIONS.map((bg) => {
                const active = settings.background === bg.id;
                return (
                  <button
                    key={bg.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateSettings({ background: bg.id })}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#1D2232] text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {bg.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dominant Canvas Viewport */}
          <div className="relative flex-1 min-h-[380px] lg:min-h-[520px] flex items-center justify-center">
            <VtuberCanvas
              settings={settings}
              telemetryRef={liveTelemetryRef}
              activeReaction={activeReaction}
              onExportRef={exportPngRef}
            />
          </div>

          {/* Live Voice & Tracking Action Bar */}
          <div className="px-4 py-3.5 border-t border-white/10 bg-[#0F121B] flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                aria-pressed={micActive}
                onClick={toggleMic}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  micActive
                    ? 'bg-red-600 text-white hover:bg-red-500'
                    : 'bg-[#1D2232] text-slate-100 border border-white/10 hover:border-white/25'
                }`}
              >
                {micActive ? (
                  <>
                    <Mic className="w-3.5 h-3.5" />
                    <span>Mic Live</span>
                  </>
                ) : (
                  <>
                    <MicOff className="w-3.5 h-3.5" />
                    <span>Enable Mic Lip-Sync</span>
                  </>
                )}
              </button>

              <button
                type="button"
                aria-pressed={simSpeechActive}
                onClick={toggleSimSpeech}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  simSpeechActive
                    ? 'bg-violet-600 text-white hover:bg-violet-500'
                    : 'bg-[#1D2232] text-slate-200 border border-white/10 hover:border-white/25'
                }`}
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>
                  {simSpeechActive ? 'Stop Voice Preview' : 'Simulate Speech'}
                </span>
              </button>

              <button
                type="button"
                aria-pressed={cameraActive}
                onClick={toggleCamera}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  cameraActive
                    ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                    : 'bg-[#1D2232] text-slate-300 border border-white/10 hover:border-white/25'
                }`}
              >
                {cameraActive ? (
                  <>
                    <Camera className="w-3.5 h-3.5" />
                    <span>Cam Tracking On</span>
                  </>
                ) : (
                  <>
                    <CameraOff className="w-3.5 h-3.5" />
                    <span>Webcam Follow</span>
                  </>
                )}
              </button>

              {cameraActive && (
                <button
                  type="button"
                  onClick={recenterCamera}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#1D2232] text-slate-200 border border-white/15 hover:border-white/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Recenter Face</span>
                </button>
              )}
            </div>

            {/* Real-time Audio Level Meter */}
            <div className="flex items-center gap-3 min-w-[180px] flex-1 max-w-[260px]">
              <div
                aria-label="Microphone audio level"
                className="flex-1 h-2 rounded-full bg-[#1C2130] overflow-hidden border border-white/8"
              >
                <div
                  className={`h-full transition-all duration-75 ${
                    meterState.isSpeaking ? 'bg-violet-500' : 'bg-slate-500'
                  }`}
                  style={{ width: `${dbPercent}%` }}
                />
              </div>
              <span className="font-mono text-xs text-slate-400 tabular-nums w-14 text-right">
                {meterState.db} dB
              </span>
            </div>
          </div>

          {(micError || cameraError) && (
            <div
              role="alert"
              className="px-4 py-2 text-xs text-amber-300 bg-amber-950/40 border-t border-amber-500/20"
            >
              {micError || cameraError}
            </div>
          )}
        </section>

        {/* Right Control Deck */}
        <div className="lg:col-span-4 flex flex-col">
          <StudioControlDeck
            activeTab={activeTab}
            onTabChange={setActiveTab}
            settings={settings}
            onUpdateSettings={updateSettings}
            onResetSettings={resetSettings}
            onTriggerReaction={triggerReaction}
            onEnterObsMode={() => setObsMode(true)}
            onExportPng={() => exportPngRef.current?.()}
            meterState={meterState}
          />
        </div>
      </main>
      <OfflineIndicator />
    </div>
  );
}
