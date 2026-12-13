# Leavaris VTuber Studio

Open-source 2D rigged VTuber studio with live webcam 3D face + blink tracking, microphone lip-sync, and OBS broadcast output for Twitch and YouTube.

Licensed under the [MIT License](./LICENSE).

---

## Run Standalone Alongside OBS

### Option A: 1-Click Standalone Desktop App (PWA — Zero Setup)
1. Click **Install App** in the top bar (or open your browser menu -> **Install page as app...**).
2. Launch **Leavaris VTuber Studio** directly from your Windows Start Menu, macOS Dock, or desktop shortcut—it runs offline in its own clean window with full webcam & microphone access.
3. Set stage background to **Chroma Green** (or **OBS Stage Mode**), then capture the window in OBS with **Window Capture** + a **Chroma Key** filter.

### Option B: Local Desktop App via Electron (Open-Source Build)
Download/clone this repository and run it locally with Node.js 20+:

```bash
npm install
npm run build
npm install -D electron
npx electron electron/main.cjs
```

Launch directly into a frameless 800x800 transparent overlay window:

```bash
npx electron electron/main.cjs --obs --transparent
```

### Option C: OBS Browser Source
1. Open the **Twitch / YT OBS** tab, pick **Transparent** (or **Chroma Green**), and copy the **OBS Browser Source URL**.
2. Add an **800 x 800 Browser Source** in OBS. *(To grant webcam/mic inside OBS Browser Source, add `--enable-media-stream` to your OBS shortcut Target.)*

---

## Editing & Customizing the VTuber Rig

All rig drawing, expressions, and tracking logic live in small, editable TypeScript modules:

- `src/rig/drawAvatar.ts` — Character artwork, headset, glasses, beard, shirt palettes, and 2.5D head/torso articulation.
- `src/rig/kinematics.ts` — Expression presets (`EXPRESSION_PRESETS`), One-Euro jitter filter, smooth deadband, eye blink scoring, and lip-sync viseme mapping.
- `src/hooks/useInputTracking.ts` — MediaPipe 3D FaceLandmarker webcam pose/blink capture + Web Audio API microphone gate.
- `src/components/VtuberCanvas.tsx` — 60fps canvas animation loop and spring physics.
- `src/components/StudioControlDeck.tsx` — Expression hotkeys, audio/tracking sliders, and OBS URL generator.

### Local Development & Tests

```bash
npm run dev        # Start local dev server on http://localhost:3000
npm run lint       # Type-check TypeScript
npm run build      # Build production bundle into dist/
npm test           # Run rig kinematics unit tests
```
