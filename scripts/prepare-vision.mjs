import { mkdir, cp, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
const root = new URL("../", import.meta.url),
  dir = new URL("public/vision/", root),
  model = new URL("hand_landmarker.task", dir);
const source =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const sha = "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1";
await mkdir(dir, { recursive: true });
await cp(new URL("node_modules/@mediapipe/tasks-vision/wasm/", root), new URL("wasm/", dir), {
  recursive: true,
});
let bytes = existsSync(model) ? await readFile(model) : null;
if (!bytes || createHash("sha256").update(bytes).digest("hex") !== sha) {
  const response = await fetch(source, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`Hand model asset download failed (${response.status})`);
  bytes = Buffer.from(await response.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== sha)
    throw new Error("Hand model checksum verification failed");
  await writeFile(model, bytes);
}
console.log(
  "Prepared verified local MediaPipe WASM and hand model. No camera data is transferred.",
);
