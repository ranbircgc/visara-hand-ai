// Legacy operator-only cloud relay. The VISARA browser app never invokes it.
// Default is fail-closed: explicitly enable, restrict origin and allowlist authorized user IDs.
const LIMIT = 64_000;
const originList = () =>
  new Set(
    (Deno.env.get("VISARA_ALLOWED_ORIGINS") || "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
  );
const userList = () =>
  new Set(
    (Deno.env.get("VISARA_ALLOWED_USER_IDS") || "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
  );
Deno.serve(async (req) => {
  const origin = req.headers.get("origin") || "",
    origins = originList(),
    allow = Boolean(origin && origins.has(origin));
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    Vary: "Origin",
  };
  if (allow) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Headers"] = "authorization, apikey, content-type";
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
  }
  const json = (status: number, message: string) =>
    new Response(JSON.stringify({ error: message }), { status, headers });
  if (Deno.env.get("VISARA_CLOUD_ENABLED") !== "true" || !origins.size || !userList().size)
    return json(503, "Cloud relay disabled. Use local Ollama.");
  if (!allow) return json(403, "Origin is not authorized");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return json(405, "POST required");
  const token = req.headers.get("authorization");
  if (!token?.startsWith("Bearer ") || token.length > 4000)
    return json(401, "User authentication required");
  try {
    const api = Deno.env.get("SUPABASE_URL"),
      key = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY"),
      provider = Deno.env.get("LOVABLE_API_KEY");
    if (!api || !key || !provider) return json(503, "Cloud operator configuration incomplete");
    // Explicitly verify access token with Auth; the public project key is not a user token.
    const auth = await fetch(`${api}/auth/v1/user`, {
      headers: { authorization: token, apikey: key },
      signal: AbortSignal.timeout(5000),
    });
    if (!auth.ok) return json(401, "User authentication required");
    const user = await auth.json();
    if (typeof user?.id !== "string" || !userList().has(user.id))
      return json(403, "User not authorized");
    if (!(req.headers.get("content-type") || "").toLowerCase().startsWith("application/json"))
      return json(415, "JSON required");
    const length = Number(req.headers.get("content-length"));
    if (Number.isFinite(length) && length > LIMIT) return json(413, "Request too large");
    const reader = req.body?.getReader();
    if (!reader) return json(400, "Missing request body");
    const decoder = new TextDecoder();
    let text = "",
      n = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        n += value.byteLength;
        if (n > LIMIT) {
          await reader.cancel();
          return json(413, "Request too large");
        }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } finally {
      reader.releaseLock();
    }
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      return json(400, "Invalid JSON");
    }
    const messages = (data as { messages?: unknown })?.messages;
    if (!Array.isArray(messages) || messages.length < 1 || messages.length > 40)
      return json(400, "Invalid messages");
    let chars = 0;
    for (const m of messages) {
      if (
        !m ||
        !["user", "assistant"].includes(m.role) ||
        typeof m.content !== "string" ||
        !m.content.trim() ||
        m.content.length > 12_000
      )
        return json(400, "Invalid message");
      chars += m.content.length;
    }
    if (chars > 48_000) return json(413, "Conversation too large");
    // Allowlisted operator-only use; fixed provider/model and bounded output. No prompt or upstream body logging.
    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${provider}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [
          { role: "system", content: "You are Visara, a concise and helpful assistant." },
          ...messages.map((m) => ({ role: m.role, content: m.content })),
        ],
        stream: true,
        max_tokens: 1024,
      }),
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(90_000)]),
    });
    if (!response.ok || !response.body)
      return json(
        response.status === 429 ? 429 : response.status === 402 ? 402 : 502,
        "Upstream unavailable",
      );
    return new Response(response.body, {
      headers: { ...headers, "Content-Type": "text/event-stream", "Cache-Control": "no-store" },
    });
  } catch {
    return json(502, "Cloud request unavailable");
  }
});
