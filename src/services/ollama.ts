// Streaming chat service. Tries local Ollama first, falls back to Lovable AI cloud.

export type ChatMsg = { role: "user" | "assistant"; content: string };

const OLLAMA_URL = "http://localhost:11434/api/chat";
const OLLAMA_MODEL = "qwen2.5"; // any installed qwen tag works

function cloudUrl() {
  // Edge function URL (works in production + dev)
  return `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/chat`;
}

async function streamOllama(
  messages: ChatMsg[],
  onDelta: (s: string) => void,
  signal: AbortSignal,
) {
  const resp = await fetch(OLLAMA_URL, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: OLLAMA_MODEL, messages, stream: true }),
  });
  if (!resp.ok || !resp.body) throw new Error(`Ollama ${resp.status}`);

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try {
        const obj = JSON.parse(line);
        const piece = obj?.message?.content;
        if (piece) onDelta(piece);
      } catch {
        /* ignore */
      }
    }
  }
}

async function streamCloud(
  messages: ChatMsg[],
  onDelta: (s: string) => void,
  signal: AbortSignal,
) {
  const resp = await fetch(cloudUrl(), {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
    },
    body: JSON.stringify({ messages }),
  });

  if (resp.status === 429) throw new Error("Rate limit. Try again soon.");
  if (resp.status === 402) throw new Error("Add credits in Lovable AI workspace.");
  if (!resp.ok || !resp.body) throw new Error(`Cloud ${resp.status}`);

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let textBuffer = "";
  let streamDone = false;

  while (!streamDone) {
    const { done, value } = await reader.read();
    if (done) break;
    textBuffer += decoder.decode(value, { stream: true });
    let newlineIndex: number;
    while ((newlineIndex = textBuffer.indexOf("\n")) !== -1) {
      let line = textBuffer.slice(0, newlineIndex);
      textBuffer = textBuffer.slice(newlineIndex + 1);
      if (line.endsWith("\r")) line = line.slice(0, -1);
      if (line.startsWith(":") || line.trim() === "") continue;
      if (!line.startsWith("data: ")) continue;
      const jsonStr = line.slice(6).trim();
      if (jsonStr === "[DONE]") {
        streamDone = true;
        break;
      }
      try {
        const parsed = JSON.parse(jsonStr);
        const content = parsed.choices?.[0]?.delta?.content as string | undefined;
        if (content) onDelta(content);
      } catch {
        textBuffer = line + "\n" + textBuffer;
        break;
      }
    }
  }
}

export async function streamChat(
  messages: ChatMsg[],
  onDelta: (s: string) => void,
  signal: AbortSignal,
): Promise<"local" | "cloud"> {
  try {
    await streamOllama(messages, onDelta, signal);
    return "local";
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    await streamCloud(messages, onDelta, signal);
    return "cloud";
  }
}