import test from "node:test";
import assert from "node:assert/strict";
import { classifyGesture, mapVideoPoint, type Landmark } from "../src/lib/gesture.ts";
import {
  pushOperation,
  undo,
  redo,
  clampPoint,
  MAX_OPERATIONS,
  type History,
  type Stroke,
} from "../src/lib/drawing.ts";
import {
  localModelNames,
  validateHistory,
  readOllamaStream,
  listModels,
  streamChat,
  MAX_MESSAGES,
} from "../src/services/ollama.ts";
const hand = (extended = [true, true, true, true]): Landmark[] => {
  const p = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.7, z: 0 }));
  p[0] = { x: 0.5, y: 0.8, z: 0 };
  p[4] = { x: 0.24, y: 0.65, z: 0 };
  for (const [i, f] of [
    [0, 5],
    [1, 9],
    [2, 13],
    [3, 17],
  ]) {
    const x = 0.35 + i * 0.1;
    p[f] = { x, y: 0.65, z: 0 };
    p[f + 1] = { x, y: 0.55, z: 0 };
    p[f + 2] = { x, y: 0.49, z: 0 };
    p[f + 3] = { x, y: extended[i] ? 0.36 : 0.61, z: 0 };
  }
  return p;
};
test("hand classification: open, fist, point, peace", () => {
  assert.equal(classifyGesture(hand()), "open_palm");
  assert.equal(classifyGesture(hand([false, false, false, false])), "fist");
  assert.equal(classifyGesture(hand([true, false, false, false])), "point");
  assert.equal(classifyGesture(hand([true, true, false, false])), "peace");
});
test("pinch priority, hand-scale normalization and hysteresis", () => {
  const lm = hand();
  lm[4] = { ...lm[8], x: lm[8].x + 0.03 };
  assert.equal(classifyGesture(lm), "pinch");
  lm[4] = { ...lm[8], x: lm[8].x + 0.073 };
  assert.notEqual(classifyGesture(lm), "pinch");
  assert.equal(classifyGesture(lm, "pinch"), "pinch");
  const compact = lm.map((p) => ({ x: p.x * 0.5, y: p.y * 0.5, z: p.z }));
  assert.equal(classifyGesture(compact, "pinch"), "pinch");
});
test("invalid hand and landscape/portrait video mapping", () => {
  assert.equal(classifyGesture([]), "none");
  const bad = hand();
  bad[0].x = NaN;
  assert.equal(classifyGesture(bad), "none");
  assert.deepEqual(mapVideoPoint({ x: 0.2, y: 0.5 }, 1600, 900), { x: 0.8, y: 0.5 });
  assert.deepEqual(mapVideoPoint({ x: 0, y: 0.5 }, 900, 1600), { x: 0.658203125, y: 0.5 });
  assert.deepEqual(clampPoint(-1, 2), { x: 0, y: 1 });
});
const stroke: Stroke = { tool: "free", points: [{ x: 0.2, y: 0.3 }], color: "#53e5cd", size: 10 };
test("undo and redo preserve complete strokes, new operation invalidates redo", () => {
  let h: History = { past: [], future: [] };
  h = pushOperation(h, stroke);
  h = pushOperation(h, { tool: "clear" });
  assert.equal(h.past.length, 2);
  h = undo(h);
  assert.deepEqual(h.past, [stroke]);
  h = redo(h);
  assert.equal(h.past[1].tool, "clear");
  h = undo(h);
  h = pushOperation(h, stroke);
  assert.equal(h.future.length, 0);
  assert.equal(h.past.length, 2);
});
test("bounded canvas history does not silently discard previous artwork", () => {
  let h: History = { past: [], future: [] };
  for (let i = 0; i < MAX_OPERATIONS + 1; i++) h = pushOperation(h, stroke);
  assert.equal(h.past.length, MAX_OPERATIONS);
  assert.equal(h.past[0], stroke);
});
test("local model list excludes cloud and embedding names", () => {
  assert.deepEqual(
    localModelNames({
      models: [
        { name: "qwen3:8b" },
        { name: "qwen3:8b" },
        { name: "qwen:cloud" },
        { name: "all-minilm-embed" },
        { name: "nomic-embed-text" },
        { name: "llama3.2" },
      ],
    }),
    ["qwen3:8b", "llama3.2"],
  );
  assert.deepEqual(localModelNames({}), []);
});
test("bounded conversation history keeps most recent messages only", () => {
  const ms = Array.from({ length: MAX_MESSAGES + 8 }, (_, i) => ({
    role: "user" as const,
    content: `message ${i}`,
  }));
  assert.equal(validateHistory(ms).length, MAX_MESSAGES);
  assert.equal(validateHistory(ms).at(-1)?.content, `message ${MAX_MESSAGES + 7}`);
  assert.throws(() => validateHistory([{ role: "user", content: "x".repeat(12_001) }]));
});
const stream = (chunks: string[]) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      for (const s of chunks) c.enqueue(new TextEncoder().encode(s));
      c.close();
    },
  });
test("stream accepts chunk boundaries, unicode and final record without newline", async () => {
  let text = "";
  await readOllamaStream(
    stream([
      '{"message":{"content":"Hel',
      'lo"}}\n{"message":{"content":" 🌱"}}\n',
      '{"done":true}',
    ]),
    (s) => (text += s),
    new AbortController().signal,
  );
  assert.equal(text, "Hello 🌱");
});
test("stream rejects truncation, empty result, malformed record and model error", async () => {
  for (const chunks of [
    ['{"message":{"content":"partial"}}'],
    ['{"done":true}'],
    ["{broken}\n"],
    ['{"error":"model failed"}\n'],
  ])
    await assert.rejects(readOllamaStream(stream(chunks), () => {}, new AbortController().signal));
});
test("aborted stream terminates with AbortError", async () => {
  const c = new AbortController();
  c.abort();
  await assert.rejects(
    readOllamaStream(stream(['{"done":true}']), () => {}, c.signal),
    { name: "AbortError" },
  );
});
test("local transport requests only fixed loopback, no cloud fallback on failure", async () => {
  const requests: string[] = [];
  const fake = (async (url: RequestInfo | URL) => {
    requests.push(String(url));
    return new Response("no", { status: 503 });
  }) as typeof fetch;
  await assert.rejects(listModels(new AbortController().signal, fake));
  await assert.rejects(
    streamChat(
      [{ role: "user", content: "test" }],
      "qwen3:8b",
      () => {},
      new AbortController().signal,
      fake,
    ),
  );
  assert.deepEqual(requests, [
    "http://127.0.0.1:11434/api/tags",
    "http://127.0.0.1:11434/api/chat",
  ]);
  await assert.rejects(
    streamChat(
      [{ role: "user", content: "test" }],
      "qwen:cloud",
      () => {},
      new AbortController().signal,
      fake,
    ),
  );
  assert.equal(requests.length, 2);
});
