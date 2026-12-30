export type ChatMsg = { role: "user" | "assistant"; content: string };
export const OLLAMA_ORIGIN = "http://127.0.0.1:11434";
export const MAX_MESSAGES = 40,
  MAX_MESSAGE_CHARS = 12_000,
  MAX_CONTEXT_CHARS = 48_000;
export function localModelNames(payload: unknown): string[] {
  if (
    !payload ||
    typeof payload !== "object" ||
    !("models" in payload) ||
    !Array.isArray(payload.models)
  )
    return [];
  return [
    ...new Set(
      payload.models
        .map((m: unknown) => (m && typeof m === "object" && "name" in m ? m.name : null))
        .filter(
          (m): m is string =>
            typeof m === "string" && m.length <= 150 && !/(?:cloud|embed|bge|nomic)/i.test(m),
        ),
    ),
  ];
}
export function validateHistory(messages: ChatMsg[]): ChatMsg[] {
  const result: ChatMsg[] = [];
  let n = 0;
  for (const m of [...messages].reverse()) {
    if (m.role !== "user" && m.role !== "assistant") continue;
    const content = m.content.trim();
    if (!content) continue;
    if (content.length > MAX_MESSAGE_CHARS)
      throw new Error(
        "A message exceeds the supported length. Start a new chat or shorten the input.",
      );
    if (result.length >= MAX_MESSAGES || n + content.length > MAX_CONTEXT_CHARS) break;
    result.unshift({ role: m.role, content });
    n += content.length;
  }
  return result;
}
export async function listModels(signal: AbortSignal, fetcher = fetch): Promise<string[]> {
  try {
    const resp = await fetcher(`${OLLAMA_ORIGIN}/api/tags`, {
      signal,
      credentials: "omit",
      cache: "no-store",
    });
    if (!resp.ok) throw new Error(`Ollama returned ${resp.status}. Check its local server.`);
    return localModelNames(await resp.json());
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new Error(
      "Cannot reach local Ollama. Start Ollama and allow this exact site origin; see setup in README. No cloud request was made.",
    );
  }
}
export async function readOllamaStream(
  body: ReadableStream<Uint8Array>,
  onDelta: (s: string) => void,
  signal: AbortSignal,
) {
  const reader = body.getReader(),
    decoder = new TextDecoder();
  let buf = "",
    doneTag = false,
    seen = false,
    total = 0;
  const abort = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", abort, { once: true });
  const consume = (line: string) => {
    if (!line.trim()) return;
    let obj: unknown;
    try {
      obj = JSON.parse(line);
    } catch {
      throw new Error("Ollama returned malformed streaming data.");
    }
    if (!obj || typeof obj !== "object") throw new Error("Invalid Ollama response.");
    if ("error" in obj)
      throw new Error(
        typeof obj.error === "string" ? obj.error.slice(0, 300) : "Ollama reported an error.",
      );
    if ("done" in obj && obj.done === true) doneTag = true;
    if (
      "message" in obj &&
      obj.message &&
      typeof obj.message === "object" &&
      "content" in obj.message &&
      typeof obj.message.content === "string"
    ) {
      const piece = obj.message.content;
      if (piece) {
        seen = true;
        total += piece.length;
        if (total > 80_000) throw new Error("Response reached the local safety limit.");
        onDelta(piece);
      }
    }
  };
  try {
    while (true) {
      if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      if (buf.length > 1_000_000) throw new Error("Ollama stream record exceeded limits.");
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        consume(buf.slice(0, i));
        buf = buf.slice(i + 1);
      }
    }
    buf += decoder.decode();
    if (buf.trim()) consume(buf);
    if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
    if (!doneTag) throw new Error("Local model response ended before completion.");
    if (!seen)
      throw new Error(
        "The local model did not return answer text. Try another installed chat model.",
      );
  } finally {
    signal.removeEventListener("abort", abort);
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
export async function streamChat(
  messages: ChatMsg[],
  model: string,
  onDelta: (s: string) => void,
  signal: AbortSignal,
  fetcher = fetch,
) {
  if (!model || /(?:cloud|embed|nomic|bge)/i.test(model))
    throw new Error("Select an installed local chat model.");
  const history = validateHistory(messages);
  if (!history.length) throw new Error("Enter a message.");
  let resp: Response;
  try {
    resp = await fetcher(`${OLLAMA_ORIGIN}/api/chat`, {
      method: "POST",
      signal,
      credentials: "omit",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: history,
        stream: true,
        ...(model.startsWith("qwen3") ? { think: false } : {}),
        options: { num_ctx: 4096, num_predict: 1024 },
      }),
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new Error(
      "Local Ollama is unavailable. Start Ollama and check origin permissions. No cloud request was made.",
    );
  }
  if (!resp.ok || !resp.body)
    throw new Error(`Ollama returned ${resp.status}. Verify the selected model is installed.`);
  await readOllamaStream(resp.body, onDelta, signal);
  return "local" as const;
}
