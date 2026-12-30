import test from "node:test";
import assert from "node:assert/strict";
// Isolated synthetic Edge Function harness. No live Supabase, Lovable or model request.
test("legacy relay denies disabled, unknown origin, unauthorized and malformed calls before provider", async () => {
  const env = new Map<string, string>();
  let handler: (r: Request) => Promise<Response>;
  const calls: string[] = [];
  const original = globalThis.fetch;
  // @ts-expect-error local Deno test adapter
  globalThis.Deno = {
    env: { get: (k: string) => env.get(k) },
    serve: (fn: typeof handler) => (handler = fn),
  };
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).endsWith("/auth/v1/user")) return new Response(JSON.stringify({ id: "owner" }));
    throw new Error("prevent provider test call");
  };
  try {
    await import("../supabase/functions/chat/index.ts");
    const req = (
      origin = "https://allowed.example",
      auth = "Bearer mock",
      body = JSON.stringify({ messages: [{ role: "user", content: "synthetic" }] }),
    ) =>
      new Request("https://local.example/chat", {
        method: "POST",
        headers: { Origin: origin, Authorization: auth, "Content-Type": "application/json" },
        body,
      });
    assert.equal((await handler!(req())).status, 503);
    assert.equal(calls.length, 0);
    env.set("VISARA_CLOUD_ENABLED", "true");
    env.set("VISARA_ALLOWED_ORIGINS", "https://allowed.example");
    env.set("VISARA_ALLOWED_USER_IDS", "owner");
    env.set("SUPABASE_URL", "https://fixture.example");
    env.set("SUPABASE_ANON_KEY", "fixture");
    env.set("LOVABLE_API_KEY", "fixture");
    assert.equal((await handler!(req("https://unknown.example"))).status, 403);
    assert.equal((await handler!(req("https://allowed.example", ""))).status, 401);
    assert.equal(calls.length, 0);
    assert.equal(
      (await handler!(req("https://allowed.example", "Bearer mock", "{bad"))).status,
      400,
    );
    assert.deepEqual(calls, ["https://fixture.example/auth/v1/user"]);
    assert.equal(
      (
        await handler!(
          req(
            "https://allowed.example",
            "Bearer mock",
            JSON.stringify({ messages: [{ role: "system", content: "test" }] }),
          ),
        )
      ).status,
      400,
    );
    assert.equal(calls.length, 2);
    assert(calls.every((x) => x.endsWith("/auth/v1/user")));
    env.set("VISARA_ALLOWED_USER_IDS", "another");
    assert.equal((await handler!(req())).status, 403);
    assert.equal(calls.length, 3);
  } finally {
    globalThis.fetch = original;
    delete (globalThis as Record<string, unknown>).Deno;
  }
});
