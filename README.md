# VISARA Studio

A local-first AI conversation and hand-gesture drawing workspace by Ranbir Kalia. This repository is the web-based VISARA companion, not the separate desktop Python voice-assistant project.

## Quick start

Requirements: [Node.js 24 LTS](https://nodejs.org/) (Node 22.12+ supported), npm, a current desktop or mobile browser, and internet access on the first dependency/model setup. No paid API, database, account or camera is required to draw.

[Download ZIP](https://github.com/ranbircgc/visara-hand-ai/archive/refs/heads/main.zip), extract it, and open a terminal in the extracted `visara-hand-ai-main` folder. Alternatively, with Git installed:

```sh
git clone https://github.com/ranbircgc/visara-hand-ai.git
cd visara-hand-ai
```

```bash
npm ci
npm run dev -- --host 127.0.0.1 --port 5173
```

Open `http://127.0.0.1:5173` in your browser (use the exact address printed by Vite if that port is occupied). Press Ctrl+C in the terminal to stop the server. `predev`/`prebuild` prepare the version-matched MediaPipe WASM files and the official hand model locally in `public/vision` (ignored by Git). The model is downloaded from Google's fixed version-1 path and verified by SHA-256; no frames are sent to obtain it. Subsequent runs reuse the local model. If the first download fails, retry setup on a network which can reach the official asset.

```bash
npm run prepare:vision
npm test
npm run typecheck
npm run build
```

The TanStack Start/Lovable Vite project and current deployment configuration are retained. `package-lock.json` is the reproducible npm installation source; use npm; the obsolete Lovable-generated Bun lock snapshot was removed from the current Git tree (original history remains). Build output contains server and client bundles; do not serve source files or assume static-only hosting. To preview a successful local production build, run `npm run preview -- --host 127.0.0.1 --port 4173` and open the address printed by Vite. See the [TanStack Start deployment documentation](https://tanstack.com/start/latest/docs/framework/react/guide/hosting).

## Assistant

Install [Ollama](https://ollama.com/), then start your local server and install a model:

```bash
ollama pull qwen3:1.7b
ollama serve
```

If Ollama runs as a desktop application already, leave it running rather than launching a duplicate server. Click **Connect** to discover installed local chat models; select one, type and send. Stop cancels a response; clear and JSON export are explicit. Chat history is session memory, not a database. Local-first means the browser requests only `http://127.0.0.1:11434/api/tags` and `/api/chat` after your interaction. There is no automatic paid/cloud fallback. Cloud and embedding model names are excluded from the chat selection as a conservative guard; choose installed local text models and set Ollama local-only if desired.

For browser-origin restrictions, configure the exact origin needed in `OLLAMA_ORIGINS`, for example `http://127.0.0.1:5173`, following the [Ollama FAQ](https://docs.ollama.com/faq). Do not use a wildcard or expose Ollama on a public interface. Some hosted HTTPS pages may be blocked from local HTTP/loopback by browser security policies; run the local URL instead. The app reports connection failures rather than silently sending prompts elsewhere. Web Speech input is separately opt-in; a browser's speech provider may receive audio, and recognition support varies. Voice output is also opt-in and may use browser-supplied voices. Nothing uses the microphone on page load.

## Drawing and gesture canvas

- Draw with mouse, touch or pen without turning the camera on. Five tools, color palette, brush width, undo/redo, clear, transparent PNG export. On the keyboard, focus the drawing canvas, use arrows (Shift for larger steps), Space to start/finish and Escape to cancel.
- Click **Start camera** to request video only. The browser runs MediaPipe Hand Landmarker using the local version-matched WASM/model. The camera is mirrored; the model landmarks are mapped to the actual letterboxed video geometry. Video frames are never included in PNG exports or passed into chat.
- Pinch thumb + index to draw/commit a shape, index-point to erase, peace to cycle color, open palm or fist to pause. Losing the hand ends the current stroke so a returning hand does not create a connecting line. The model attempts GPU then CPU; inference is throttled to roughly 25 frames/sec, and actual speed varies by hardware. Camera stops if the canvas view is hidden, the tab is hidden, the device disconnects, or the component is unmounted.
- Stroke operations are in memory and capped at 200 to avoid uncontrolled history growth. Export important artwork before clearing or closing the workspace. At the cap, clear starts a fresh board. Pointer and keyboard modes remain available if camera permission, device or model fails.

## Security and migration note

The old Lovable/Supabase relay automatically forwarded failed local prompts to a paid cloud backend and was configured for anonymous requests. The new web frontend never invokes that route. The retained `supabase/functions/chat` operator source fails closed by default, requires a specifically enabled `VISARA_CLOUD_ENABLED=true`, exact `VISARA_ALLOWED_ORIGINS`, explicit `VISARA_ALLOWED_USER_IDS`, a verified Supabase user JWT, fixed provider URL, bounded body/messages and output, and no provider payload logging. Keep upstream provider secrets exclusively in Edge Function secrets. A GitHub source update alone does not change a previously deployed Supabase function or Lovable app. The older Lovable demo is not a validated deployment of this version; use the local quick start above. Operators must disable old cloud functions or redeploy this protected source and audit/rotate the upstream credential if abuse is suspected. No cloud deployment or credential was accessed during this source upgrade. `.env.example` replaces public tracked client configuration in Git; local environment files remain ignored and private. Public publishable keys are not privileged credentials, but should still not be confused with user authentication.

## Validation

For the browser suite, run `npx playwright install chromium` (on Linux, install browser system dependencies too with `npx playwright install --with-deps chromium` if needed; if the browser download is blocked, the test accepts an existing compatible Chromium executable through `VISARA_CHROMIUM_PATH`), start the app on `http://127.0.0.1:4179` (`npm run dev -- --host 127.0.0.1 --port 4179`), then run `npm run test:browser` in a second terminal. The suite tests actual canvas strokes, undo/redo, shapes, PNG and JSON exports, mocked local model streaming, camera denial and stopping a synthetic stream, real on-device hand-model initialization, dark/light/mobile layout, and accessibility. Test artifacts are local and ignored.

`npm test` covers synthetic hand landmarks, normalized coordinates, pinch hysteresis, drawing history/limits, local model filtering, bounded chat history, streamed chunk/abort/error cases, and mocked fail-closed relay behavior. Browser fixture checks use an explicitly synthetic test pattern and mocked local model transport, never actual private cameras, microphone audio or credit-backed inference. A successful fixture does not guarantee identical performance across every physical camera, lighting condition, GPU, OS or local model. The web app does not claim desktop app launch, system wake word or screen-control features of the original desktop VISARA project.

Design and implementation references: [MediaPipe Hand Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker?tab=Web), [MediaDevices camera permissions](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia), [MediaStreamTrack lifecycle](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/stop), [browser speech privacy](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition), [Ollama streaming](https://docs.ollama.com/capabilities/streaming), [Supabase secure functions](https://supabase.com/docs/guides/functions/auth), [accessible pointer and keyboard interaction](https://web.dev/learn/design/interaction/).
