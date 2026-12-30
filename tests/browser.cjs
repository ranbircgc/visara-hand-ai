const { chromium } = require("playwright"),
  fs = require("fs"),
  path = require("path"),
  assert = require("assert/strict");
const base = process.env.VISARA_BASE || "http://127.0.0.1:4179",
  out = path.resolve("test-results/browser");
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.VISARA_CHROMIUM_PATH
      ? { executablePath: process.env.VISARA_CHROMIUM_PATH }
      : {}),
  });
  try {
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      reducedMotion: "reduce",
      acceptDownloads: true,
    });
    await ctx.addInitScript(() => {
      window.__cameraCalls = 0;
      window.__stream = null;
      const md = navigator.mediaDevices;
      if (md) {
        Object.defineProperty(md, "getUserMedia", {
          configurable: true,
          value: async (opts) => {
            window.__cameraCalls++;
            if (opts.audio !== false || !opts.video) throw new Error("Camera test expectations");
            const c = document.createElement("canvas");
            c.width = 640;
            c.height = 480;
            const g = c.getContext("2d");
            let tick = 0;
            const draw = () => {
              g.fillStyle = "#193b36";
              g.fillRect(0, 0, 640, 480);
              g.fillStyle = "#50b59b";
              g.fillRect((tick++ % 90) * 5, 180, 100, 100);
            };
            draw();
            setInterval(draw, 80);
            const stream = c.captureStream(12);
            window.__stream = stream;
            return stream;
          },
        });
      }
    });
    const p = await ctx.newPage(),
      errs = [],
      foreign = [],
      network = [];
    p.on("pageerror", (e) => errs.push(e.message));
    p.on("request", (r) => {
      network.push(r.url());
      if (
        !r.url().startsWith(base) &&
        !r.url().startsWith("http://127.0.0.1:11434") &&
        !r.url().startsWith("data:") &&
        !r.url().startsWith("blob:")
      )
        foreign.push(r.url());
    });
    await ctx.route("http://127.0.0.1:11434/**", async (r) => {
      const req = r.request();
      const headers = {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "content-type",
        "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      };
      if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers });
      if (req.url().endsWith("/api/tags"))
        return r.fulfill({
          status: 200,
          contentType: "application/json",
          headers,
          body: JSON.stringify({
            models: [{ name: "qwen3:1.7b" }, { name: "qwen:cloud" }, { name: "nomic-embed-text" }],
          }),
        });
      if (req.url().endsWith("/api/chat")) {
        const payload = req.postDataJSON();
        assert.equal(payload.model, "qwen3:1.7b");
        assert.equal(payload.stream, true);
        assert(payload.messages.every((m) => ["user", "assistant"].includes(m.role)));
        return r.fulfill({
          status: 200,
          contentType: "application/x-ndjson",
          headers,
          body: '{"message":{"content":"Synthetic fixture answer."},"done":false}\n{"done":true}\n',
        });
      }
      await r.abort();
    });
    await p.goto(base, { waitUntil: "networkidle" });
    await p.getByRole("heading", { name: "Gesture canvas" }).waitFor();
    await p.waitForFunction(() => document.documentElement.dataset.visaraReady === "true");
    assert.equal(await p.evaluate(() => window.__cameraCalls), 0);
    assert(
      !network.some((x) => x.includes("/vision/") || x.includes("11434")),
      "unexpected startup camera/model/network",
    );
    assert.deepEqual(foreign, []);
    await p.screenshot({ path: path.join(out, "desktop-dark.png"), fullPage: true });
    console.log("STARTUP: no camera, model asset, local chat or external requests");
    await p.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
    const darkAX = await p.evaluate(async () => {
      const a = await axe.run({
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
      });
      return a.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }));
    });
    assert.deepEqual(darkAX, []);
    console.log("AXE desktop dark PASS");
    const c = p.locator("canvas").first();
    const alpha = () =>
      c.evaluate((e) => {
        const cx = e.getContext("2d"),
          d = cx.getImageData(0, 0, e.width, e.height).data;
        let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i] >= 128) n++;
        return n;
      });
    let b = await c.boundingBox();
    assert(b);
    await p.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.3);
    await p.mouse.down();
    await p.mouse.move(b.x + b.width * 0.7, b.y + b.height * 0.65, { steps: 14 });
    await p.mouse.up();
    await p.waitForFunction(
      () => document.querySelector(".canvas-panel .action-row button")?.disabled === false,
    );
    await p.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    assert((await alpha()) > 500);
    const count = await alpha();
    await p.getByRole("button", { name: "Undo", exact: true }).click();
    await p.waitForTimeout(100);
    assert.equal(await alpha(), 0);
    await p.getByRole("button", { name: "Redo", exact: true }).click();
    await p.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    const restored = await alpha();
    assert(Math.abs(restored - count) / count < 0.08, `Restore coverage ${restored} vs ${count}`);
    assert(
      await c.evaluate(
        (e) =>
          e
            .getContext("2d")
            .getImageData(Math.floor(e.width * 0.45), Math.floor(e.height * 0.475), 1, 1).data[3] >
          128,
      ),
    );
    await p.getByRole("button", { name: "Rectangle", exact: true }).click();
    await p.mouse.move(b.x + b.width * 0.22, b.y + b.height * 0.2);
    await p.mouse.down();
    await p.mouse.move(b.x + b.width * 0.44, b.y + b.height * 0.54, { steps: 8 });
    await p.mouse.up();
    await p.waitForTimeout(100);
    assert((await alpha()) > count);
    const [png] = await Promise.all([
      p.waitForEvent("download"),
      p.getByRole("button", { name: "PNG", exact: true }).click(),
    ]);
    assert.equal(png.suggestedFilename(), "visara-doodle.png");
    const bytes = fs.readFileSync(await png.path());
    assert.equal(bytes.subarray(1, 4).toString(), "PNG");
    await p.getByRole("button", { name: "Clear", exact: true }).last().click();
    await p.waitForTimeout(100);
    assert.equal(await alpha(), 0);
    await p.getByRole("button", { name: "Pen", exact: true }).click();
    await c.focus();
    await p.keyboard.press("Space");
    for (let i = 0; i < 6; i++) await p.keyboard.press("ArrowRight");
    await p.keyboard.press("Space");
    await p.waitForTimeout(100);
    assert((await alpha()) > 100);
    console.log(
      "CANVAS: pointer strokes, shapes, undo/redo, transparent PNG, clear, keyboard drawing PASS",
    );
    await p.getByRole("button", { name: "Connect", exact: true }).click();
    await p.getByText("Local connected").waitFor();
    const models = await p.locator(".model-field select option").allTextContents();
    assert.deepEqual(models, ["Connect to select a model", "qwen3:1.7b"]);
    await p.getByRole("textbox", { name: "Message Visara" }).fill("Synthetic question");
    await p.getByRole("button", { name: "Send message" }).click();
    await p.getByText("Synthetic fixture answer.", { exact: true }).waitFor();
    const [json] = await Promise.all([
      p.waitForEvent("download"),
      p.getByRole("button", { name: "Export", exact: true }).click(),
    ]);
    assert.equal(json.suggestedFilename(), "visara-chat.json");
    assert(
      JSON.parse(fs.readFileSync(await json.path(), "utf8")).some(
        (x) => x.content === "Synthetic fixture answer.",
      ),
    );
    console.log(
      "CHAT: explicit local-only connect, cloud/embedding filtered, mock stream, JSON export PASS",
    );
    await p.getByRole("button", { name: "Start camera", exact: true }).click();
    await p.getByRole("button", { name: "Stop camera", exact: true }).waitFor({ timeout: 30000 });
    await p.waitForFunction(
      () => /Tracking/.test(document.querySelector(".canvas-panel .status-tag")?.textContent || ""),
      null,
      { timeout: 120000 },
    );
    assert.equal(await p.evaluate(() => window.__cameraCalls), 1);
    assert(network.some((x) => x.includes("/vision/hand_landmarker.task")));
    assert(network.some((x) => x.includes("/vision/wasm/")));
    await p.getByRole("button", { name: "Assistant", exact: true }).click();
    await p.waitForFunction(() =>
      window.__stream.getTracks().every((t) => t.readyState === "ended"),
    );
    await p.getByRole("button", { name: "Workspace", exact: true }).click();
    assert.equal(await p.locator(".camera-feed").evaluate((e) => e.srcObject), null);
    console.log(
      "CAMERA: synthetic capture stream, actual local model runtime, no private frames used, view switch stops tracks PASS",
    );
    await p.getByRole("button", { name: "Switch to light theme" }).click();
    await p.waitForFunction(() => !document.documentElement.classList.contains("dark"));
    await p.screenshot({ path: path.join(out, "desktop-light.png"), fullPage: true });
    await p.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
    const ax = await p.evaluate(async () => {
      const a = await axe.run({
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
      });
      return a.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }));
    });
    console.log("AXE light", JSON.stringify(ax));
    assert.deepEqual(ax, []);
    assert.deepEqual(errs, []);
    assert.deepEqual(foreign, []);
    await ctx.close();
    for (const [width, height] of [
      [390, 844],
      [320, 800],
    ]) {
      const mobile = await browser.newPage({
        viewport: { width, height },
        isMobile: true,
        hasTouch: true,
        reducedMotion: "reduce",
      });
      await mobile.goto(base);
      await mobile.waitForFunction(() => document.documentElement.dataset.visaraReady === "true");
      assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), width);
      await mobile.getByRole("button", { name: "Canvas", exact: true }).tap();
      assert.equal(await mobile.locator(".canvas-panel").isVisible(), true);
      const box = await mobile.locator("canvas").first().boundingBox();
      assert(box.width > 250);
      await mobile.screenshot({ path: path.join(out, `mobile-${width}.png`), fullPage: true });
      await mobile.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
      const ax = await mobile.evaluate(async () => {
        const a = await axe.run({
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
        });
        return a.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }));
      });
      console.log("AXE mobile", width, JSON.stringify(ax));
      assert.deepEqual(ax, []);
      await mobile.close();
    }
    const denied = await browser.newPage({ viewport: { width: 1000, height: 800 } });
    await denied.addInitScript(() =>
      Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
        configurable: true,
        value: () =>
          Promise.reject(new DOMException("Synthetic permission denial", "NotAllowedError")),
      }),
    );
    await denied.goto(base);
    await denied.waitForFunction(() => document.documentElement.dataset.visaraReady === "true");
    await denied.getByRole("button", { name: "Start camera", exact: true }).click();
    await denied.getByRole("alert").filter({ hasText: "Camera permission was denied" }).waitFor();
    assert.equal(
      await denied.getByRole("button", { name: "Start camera", exact: true }).isEnabled(),
      true,
    );
    await denied.close();
    console.log("RESPONSIVE mobile, light, keyboard/focus and denied camera fallback PASS");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
