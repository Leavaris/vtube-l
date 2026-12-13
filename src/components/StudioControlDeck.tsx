import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FlipHorizontal2,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import referenceAvatarUrl from '../assets/reference-avatar.jpg';
import {
  buildObsQueryParams,
  DEFAULT_RIG_SETTINGS,
  EXPRESSION_ORDER,
  EXPRESSION_PRESETS,
  SHIRT_PALETTES,
} from '../rig/kinematics';
import {
  ExpressionId,
  PlatformFrame,
  ReactionId,
  RigSettings,
  ShirtTheme,
} from '../rig/types';

export type StudioTab = 'expressions' | 'physics' | 'obs';

interface StudioControlDeckProps {
  activeTab: StudioTab;
  onTabChange: (tab: StudioTab) => void;
  settings: RigSettings;
  onUpdateSettings: (patch: Partial<RigSettings>) => void;
  onResetSettings: () => void;
  onTriggerReaction: (reaction: ReactionId) => void;
  onEnterObsMode: () => void;
  onExportPng: () => void;
  meterState: { db: number; isSpeaking: boolean; viseme: string };
}

const REACTIONS: Array<{ id: ReactionId; label: string; hotkey: string }> = [
  { id: 'wink', label: 'Wink', hotkey: 'W' },
  { id: 'nod', label: 'Nod Yes', hotkey: 'N' },
  { id: 'shake', label: 'Shake No', hotkey: 'S' },
  { id: 'hype_bounce', label: 'Hype Jump', hotkey: 'H' },
];

export const StudioControlDeck: React.FC<StudioControlDeckProps> = ({
  activeTab,
  onTabChange,
  settings,
  onUpdateSettings,
  onResetSettings,
  onTriggerReaction,
  onEnterObsMode,
  onExportPng,
  meterState,
}) => {
  const [copiedUrl, setCopiedUrl] = useState(false);

  const obsQuery = buildObsQueryParams(settings);
  const fullObsUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}${obsQuery}`
      : obsQuery;

  const handleCopyObsUrl = async () => {
    try {
      await navigator.clipboard.writeText(fullObsUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      setCopiedUrl(false);
    }
  };

  return (
    <aside
      aria-label="VTuber studio controls"
      className="flex flex-col bg-[#131620] border border-white/10 rounded-xl overflow-hidden"
    >
      {/* Segmented Tab Strip */}
      <div
        role="tablist"
        aria-label="Studio control panels"
        className="grid grid-cols-3 gap-1 p-1.5 bg-[#0D1018] border-b border-white/10"
      >
        {(
          [
            { id: 'expressions', label: 'Expressions' },
            { id: 'physics', label: 'Audio & Rig' },
            { id: 'obs', label: 'Twitch / YT OBS' },
          ] as Array<{ id: StudioTab; label: string }>
        ).map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              onClick={() => onTabChange(tab.id)}
              className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-violet-500 ${
                isActive
                  ? 'bg-[#1D2232] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        {activeTab === 'expressions' && (
          <>
            {/* Expression Presets */}
            <section aria-labelledby="heading-expressions">
              <div className="flex items-baseline justify-between mb-3">
                <h2
                  id="heading-expressions"
                  className="text-sm font-semibold text-white"
                >
                  Expression Presets
                </h2>
                <span className="text-xs text-slate-400">Keys 1 – 6</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {EXPRESSION_ORDER.map((exprId: ExpressionId) => {
                  const preset = EXPRESSION_PRESETS[exprId];
                  const active = settings.expression === exprId;
                  return (
                    <button
                      key={exprId}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onUpdateSettings({ expression: exprId })}
                      className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-violet-500 ${
                        active
                          ? 'bg-violet-600/20 border-violet-500 text-white'
                          : 'bg-[#181C28] border-white/8 text-slate-300 hover:border-white/20 hover:text-white'
                      }`}
                    >
                      <span className="text-sm font-medium truncate">
                        {preset.label}
                      </span>
                      <kbd className="font-mono text-[11px] text-slate-400 bg-black/30 px-1.5 py-0.5 rounded shrink-0">
                        {preset.hotkey}
                      </kbd>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Kinetic Stream Reactions */}
            <section
              aria-labelledby="heading-reactions"
              className="pt-5 border-t border-white/8"
            >
              <div className="flex items-baseline justify-between mb-3">
                <h2
                  id="heading-reactions"
                  className="text-sm font-semibold text-white"
                >
                  Stream Reactions
                </h2>
                <span className="text-xs text-slate-400">One-shot motion</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {REACTIONS.map((rx) => (
                  <button
                    key={rx.id}
                    type="button"
                    onClick={() => onTriggerReaction(rx.id)}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#181C28] border border-white/8 text-slate-200 hover:border-violet-500/50 hover:text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-violet-500"
                  >
                    <span className="text-xs font-medium whitespace-nowrap">
                      {rx.label}
                    </span>
                    <kbd className="font-mono text-[11px] text-slate-400 bg-black/30 px-1.5 py-0.5 rounded shrink-0">
                      {rx.hotkey}
                    </kbd>
                  </button>
                ))}
              </div>
            </section>

            {/* Appearance Customization */}
            <section
              aria-labelledby="heading-look"
              className="pt-5 border-t border-white/8 space-y-4"
            >
              <h2 id="heading-look" className="text-sm font-semibold text-white">
                Character Styling
              </h2>

              <div>
                <span className="block text-xs text-slate-400 mb-2">
                  Shirt Palette
                </span>
                <div className="grid grid-cols-4 gap-2">
                  {(Object.keys(SHIRT_PALETTES) as ShirtTheme[]).map((key) => {
                    const pal = SHIRT_PALETTES[key];
                    const active = settings.shirtTheme === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-label={`Select ${pal.label} shirt`}
                        aria-pressed={active}
                        onClick={() => onUpdateSettings({ shirtTheme: key })}
                        className={`flex flex-col items-center gap-1.5 p-2 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'border-violet-400 bg-violet-500/15 text-white'
                            : 'border-white/8 bg-[#181C28] text-slate-400 hover:border-white/20'
                        }`}
                      >
                        <span
                          className="w-5 h-5 rounded-full border border-white/25"
                          style={{ backgroundColor: pal.base }}
                        />
                        <span className="text-[11px] font-medium truncate max-w-full">
                          {key === 'youtube'
                            ? 'YouTube'
                            : key.charAt(0).toUpperCase() + key.slice(1)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5">
                <ToggleRow
                  id="toggle-outline"
                  label="White Sticker Outline"
                  checked={settings.whiteOutline}
                  onChange={(val) => onUpdateSettings({ whiteOutline: val })}
                />
                <ToggleRow
                  id="toggle-glare"
                  label="Glasses Lens Reflection"
                  checked={settings.glassesGlare}
                  onChange={(val) => onUpdateSettings({ glassesGlare: val })}
                />
                <ToggleRow
                  id="toggle-mic"
                  label="Headset Boom Mic"
                  checked={settings.headsetMicVisible}
                  onChange={(val) => onUpdateSettings({ headsetMicVisible: val })}
                />
              </div>
            </section>
          </>
        )}

        {activeTab === 'physics' && (
          <>
            {/* Audio Lip-Sync Tuning */}
            <section aria-labelledby="heading-audio" className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 id="heading-audio" className="text-sm font-semibold text-white">
                  Lip-Sync & Mic Gate
                </h2>
                <span className="font-mono text-xs text-slate-300 tabular-nums">
                  {meterState.db} dB · {meterState.viseme.toUpperCase()}
                </span>
              </div>

              <SliderRow
                id="slider-noise-gate"
                label="Noise Gate Threshold"
                valueDisplay={`${settings.noiseGateDb} dB`}
                min={-60}
                max={-10}
                step={1}
                value={settings.noiseGateDb}
                onChange={(val) => onUpdateSettings({ noiseGateDb: val })}
              />

              <SliderRow
                id="slider-mic-gain"
                label="Voice Sensitivity"
                valueDisplay={`${settings.micGain.toFixed(2)}x`}
                min={0.5}
                max={3.0}
                step={0.05}
                value={settings.micGain}
                onChange={(val) => onUpdateSettings({ micGain: val })}
              />

              <SliderRow
                id="slider-jaw-flex"
                label="Jaw & Beard Drop"
                valueDisplay={`${Math.round(settings.jawFlexAmount * 100)}%`}
                min={0.2}
                max={1.5}
                step={0.05}
                value={settings.jawFlexAmount}
                onChange={(val) => onUpdateSettings({ jawFlexAmount: val })}
              />
            </section>

            {/* Head & Body Kinematics */}
            <section
              aria-labelledby="heading-kinematics"
              className="pt-5 border-t border-white/8 space-y-4"
            >
              <h2
                id="heading-kinematics"
                className="text-sm font-semibold text-white"
              >
                Motion & Tracking
              </h2>

              <ToggleRow
                id="toggle-cursor-follow"
                label="Follow Mouse Pointer"
                checked={settings.cursorFollow}
                onChange={(val) => onUpdateSettings({ cursorFollow: val })}
              />

              <ToggleRow
                id="toggle-auto-blink"
                label="Eye Blinking (Cam / Auto)"
                checked={settings.autoBlink}
                onChange={(val) => onUpdateSettings({ autoBlink: val })}
              />

              <SliderRow
                id="slider-head-range"
                label="Head Tilt & Turn Range"
                valueDisplay={`${Math.round(settings.headMotionRange * 100)}%`}
                min={0}
                max={2.0}
                step={0.05}
                value={settings.headMotionRange}
                onChange={(val) => onUpdateSettings({ headMotionRange: val })}
              />

              <SliderRow
                id="slider-webcam-sens"
                label="Webcam Tracking Sensitivity"
                valueDisplay={`${Math.round(settings.webcamSensitivity * 100)}%`}
                min={0.5}
                max={2.5}
                step={0.05}
                value={settings.webcamSensitivity}
                onChange={(val) => onUpdateSettings({ webcamSensitivity: val })}
              />

              <SliderRow
                id="slider-breath"
                label="Idle Breathing"
                valueDisplay={`${Math.round(settings.breathingIntensity * 100)}%`}
                min={0}
                max={1.5}
                step={0.05}
                value={settings.breathingIntensity}
                onChange={(val) => onUpdateSettings({ breathingIntensity: val })}
              />
            </section>

            {/* Framing & Mirror */}
            <section
              aria-labelledby="heading-framing"
              className="pt-5 border-t border-white/8 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2
                  id="heading-framing"
                  className="text-sm font-semibold text-white"
                >
                  Camera Framing
                </h2>
                <button
                  type="button"
                  onClick={onResetSettings}
                  className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Defaults</span>
                </button>
              </div>

              <SliderRow
                id="slider-zoom"
                label="Stage Zoom"
                valueDisplay={`${Math.round(settings.zoom * 100)}%`}
                min={0.7}
                max={1.4}
                step={0.02}
                value={settings.zoom}
                onChange={(val) => onUpdateSettings({ zoom: val })}
              />

              <SliderRow
                id="slider-offset-y"
                label="Vertical Position"
                valueDisplay={`${settings.offsetY} px`}
                min={-80}
                max={80}
                step={2}
                value={settings.offsetY}
                onChange={(val) => onUpdateSettings({ offsetY: val })}
              />

              <button
                type="button"
                aria-pressed={settings.flipHorizontal}
                onClick={() =>
                  onUpdateSettings({ flipHorizontal: !settings.flipHorizontal })
                }
                className={`w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                  settings.flipHorizontal
                    ? 'bg-violet-600/20 border-violet-500 text-white'
                    : 'bg-[#181C28] border-white/10 text-slate-200 hover:border-white/25'
                }`}
              >
                <FlipHorizontal2 className="w-4 h-4" />
                <span>
                  {settings.flipHorizontal
                    ? 'Mirrored Facing Left'
                    : 'Mirror Character Horizontal'}
                </span>
              </button>
            </section>
          </>
        )}

        {activeTab === 'obs' && (
          <>
            {/* Stream Overlay Lower-Third */}
            <section aria-labelledby="heading-overlay" className="space-y-3">
              <h2 id="heading-overlay" className="text-sm font-semibold text-white">
                Stream Platform Lower-Third
              </h2>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'none', label: 'None' },
                    { id: 'twitch', label: 'Twitch' },
                    { id: 'youtube', label: 'YouTube' },
                  ] as Array<{ id: PlatformFrame; label: string }>
                ).map((opt) => {
                  const active = settings.platformFrame === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onUpdateSettings({ platformFrame: opt.id })}
                      className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-violet-600/20 border-violet-500 text-white'
                          : 'bg-[#181C28] border-white/8 text-slate-300 hover:border-white/20'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {settings.platformFrame !== 'none' && (
                <div>
                  <label
                    htmlFor="channel-handle-input"
                    className="block text-xs text-slate-400 mb-1.5"
                  >
                    Stream Handle
                  </label>
                  <input
                    id="channel-handle-input"
                    type="text"
                    maxLength={28}
                    value={settings.channelName}
                    onChange={(e) =>
                      onUpdateSettings({ channelName: e.target.value })
                    }
                    placeholder="LeavarisTV"
                    className="w-full px-3 py-2 text-sm bg-[#0D1018] border border-white/12 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
                  />
                </div>
              )}
            </section>

            {/* OBS Browser Source URL */}
            <section
              aria-labelledby="heading-obs-source"
              className="pt-5 border-t border-white/8 space-y-3"
            >
              <h2
                id="heading-obs-source"
                className="text-sm font-semibold text-white"
              >
                OBS Studio & Streamlabs Setup
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Add a Browser Source in OBS (800 × 800) or switch Background to{' '}
                <strong className="text-slate-200">Transparent</strong> or{' '}
                <strong className="text-slate-200">Chroma Green</strong> and launch
                OBS Stage Mode for clean capture.
              </p>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  aria-label="OBS Browser Source URL"
                  value={fullObsUrl}
                  className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-[#0D1018] border border-white/10 rounded-lg text-slate-300 truncate"
                />
                <button
                  type="button"
                  onClick={handleCopyObsUrl}
                  aria-label="Copy OBS URL"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1D2232] border border-white/10 text-xs font-medium text-white hover:bg-[#262C40] transition-colors shrink-0 cursor-pointer"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={onEnterObsMode}
                  className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Preview OBS View</span>
                </button>

                <button
                  type="button"
                  onClick={onExportPng}
                  className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#181C28] border border-white/12 hover:border-white/25 text-xs font-medium text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export PNG</span>
                </button>
              </div>
            </section>

            {/* Reference Portrait Comparison */}
            <section
              aria-labelledby="heading-ref-match"
              className="pt-5 border-t border-white/8"
            >
              <div className="flex items-center justify-between mb-2.5">
                <h2
                  id="heading-ref-match"
                  className="text-sm font-semibold text-white"
                >
                  Source Portrait Reference
                </h2>
                <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                  <Sparkles className="w-3 h-3 text-violet-400" />
                  <span>Rigged 1:1</span>
                </span>
              </div>
              <div className="flex items-center gap-3 p-3 rounded-lg bg-[#0D1018] border border-white/8">
                <img
                  src={referenceAvatarUrl}
                  alt="Original reference streamer portrait"
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-lg object-cover border border-white/10 shrink-0"
                />
                <div className="min-w-0 text-xs text-slate-400 leading-relaxed">
                  <p className="text-slate-200 font-medium mb-0.5">
                    Matched Rig Anatomy
                  </p>
                  <p>
                    Articulated jaw &amp; beard, HyperX-style headset with boom mic,
                    rectangular glasses, and signature violet tee.
                  </p>
                </div>
              </div>
            </section>

            {/* Standalone Desktop & Open-Source Info */}
            <section
              aria-labelledby="heading-standalone-oss"
              className="pt-5 border-t border-white/8 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h2
                  id="heading-standalone-oss"
                  className="text-sm font-semibold text-white"
                >
                  Standalone App &amp; Open Source
                </h2>
                <span className="font-mono text-[11px] text-slate-400">MIT</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Open in its own browser tab to install as a standalone desktop window, or download the complete MIT source code to edit and run locally with Electron.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <a
                  href="/leavaris-vtuber-source.zip"
                  download="leavaris-vtuber-opensource.zip"
                  className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Source (.zip)</span>
                </a>
                <a
                  href="/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#181C28] border border-white/12 hover:border-white/25 text-xs font-medium text-white transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open App Tab</span>
                </a>
              </div>
              <pre className="px-3 py-2 rounded-lg bg-[#0D1018] border border-white/8 font-mono text-[11px] text-slate-300 overflow-x-auto">
                npm install &amp;&amp; npm run build &amp;&amp; npx electron electron/main.cjs
              </pre>
            </section>
          </>
        )}
      </div>

      {/* Subtle footer reset when defaults modified */}
      {JSON.stringify(settings) !== JSON.stringify(DEFAULT_RIG_SETTINGS) &&
        activeTab !== 'physics' && (
          <div className="px-5 py-2.5 border-t border-white/8 bg-[#0D1018] flex items-center justify-between">
            <span className="text-xs text-slate-400">Custom rig state active</span>
            <button
              type="button"
              onClick={onResetSettings}
              className="text-xs font-medium text-violet-400 hover:text-violet-300 cursor-pointer"
            >
              Reset All
            </button>
          </div>
        )}
    </aside>
  );
};

interface ToggleRowProps {
  id: string;
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ id, label, checked, onChange }) => (
  <div className="flex items-center justify-between gap-3 py-1">
    <label htmlFor={id} className="text-xs font-medium text-slate-300 cursor-pointer">
      {label}
    </label>
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-violet-500 ${
        checked ? 'bg-violet-600' : 'bg-[#262B3D]'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-1'
        }`}
      />
    </button>
  </div>
);

interface SliderRowProps {
  id: string;
  label: string;
  valueDisplay: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  id,
  label,
  valueDisplay,
  min,
  max,
  step,
  value,
  onChange,
}) => (
  <div>
    <div className="flex items-center justify-between mb-1.5">
      <label htmlFor={id} className="text-xs font-medium text-slate-300">
        {label}
      </label>
      <span className="font-mono text-xs text-slate-400 tabular-nums">
        {valueDisplay}
      </span>
    </div>
    <input
      id={id}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full studio-slider"
    />
  </div>
);
