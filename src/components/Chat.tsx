import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Send, Sparkles, Square, Volume2, VolumeX } from "lucide-react";
import { ChatMessage, type Role } from "./ChatMessage";
import { streamChat, type ChatMsg } from "@/services/ollama";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useSpeechRecognition, useSpeechSynthesis } from "@/hooks/useVoice";

interface Msg {
  id: string;
  role: Role;
  content: string;
}

export function Chat() {
  const [messages, setMessages] = useState<Msg[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Hi, I'm Visara. Ask me anything — I'll try local Ollama first, then fall back to the cloud.",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [source, setSource] = useState<"local" | "cloud" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastSpokenRef = useRef<string>("");

  const tts = useSpeechSynthesis();
  const stt = useSpeechRecognition((finalText) => {
    setInput((prev) => (prev ? prev + " " + finalText : finalText));
  });

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const stop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
  };

  const send = async () => {
    const text = (input + " " + stt.interim).trim();
    if (!text || loading) return;
    if (stt.listening) stt.stop();
    tts.cancel();
    setError(null);
    setInput("");

    const userMsg: Msg = { id: crypto.randomUUID(), role: "user", content: text };
    const assistantId = crypto.randomUUID();
    setMessages((p) => [...p, userMsg, { id: assistantId, role: "assistant", content: "" }]);
    setLoading(true);

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const history: ChatMsg[] = [...messages, userMsg]
      .filter((m) => m.id !== "welcome")
      .map((m) => ({ role: m.role, content: m.content }));

    try {
      const used = await streamChat(
        history,
        (chunk) => {
          setMessages((p) =>
            p.map((m) => (m.id === assistantId ? { ...m, content: m.content + chunk } : m)),
          );
        },
        ctrl.signal,
      );
      setSource(used);
      // Speak the final assistant message if voice output is enabled
      if (tts.enabled) {
        setMessages((p) => {
          const m = p.find((x) => x.id === assistantId);
          if (m && m.content && m.content !== lastSpokenRef.current) {
            lastSpokenRef.current = m.content;
            tts.speak(m.content);
          }
          return p;
        });
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setError((e as Error).message);
      setMessages((p) =>
        p.map((m) =>
          m.id === assistantId
            ? { ...m, content: "⚠️ Failed to get response." }
            : m,
        ),
      );
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  };

  return (
    <div className="flex h-full flex-col glass rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <h2 className="font-semibold">Chat</h2>
        </div>
        <div className="flex items-center gap-2">
          {source && (
            <span className="text-xs text-muted-foreground">
              via <span className="text-primary">{source}</span>
            </span>
          )}
          {tts.supported && (
            <Button
              size="icon"
              variant={tts.enabled ? "default" : "ghost"}
              className="h-7 w-7"
              onClick={() => {
                if (tts.enabled) tts.cancel();
                tts.setEnabled(!tts.enabled);
              }}
              title={tts.enabled ? "Voice output: on" : "Voice output: off"}
            >
              {tts.enabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </Button>
          )}
        </div>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto py-2">
        {messages.map((m) => (
          <ChatMessage
            key={m.id}
            role={m.role}
            content={m.content}
            pending={loading && m.role === "assistant" && m.content === ""}
          />
        ))}
        {error && (
          <div className="mx-4 my-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </div>
        )}
      </div>

      <div className="border-t border-border/60 p-3">
        {stt.listening && (
          <div className="mb-2 flex items-center gap-2 text-xs text-primary">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
            </span>
            Listening… {stt.interim && <span className="text-muted-foreground italic">"{stt.interim}"</span>}
          </div>
        )}
        <div className="flex items-end gap-2">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            placeholder="Message Visara…"
            rows={1}
            className="min-h-[44px] max-h-40 resize-none"
          />
          {stt.supported && (
            <Button
              onClick={() => (stt.listening ? stt.stop() : stt.start())}
              variant={stt.listening ? "destructive" : "secondary"}
              size="icon"
              className="h-11 w-11"
              title={stt.listening ? "Stop listening" : "Voice input"}
            >
              {stt.listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </Button>
          )}
          {loading ? (
            <Button onClick={stop} variant="secondary" size="icon" className="h-11 w-11">
              <Square className="h-4 w-4" />
            </Button>
          ) : (
            <Button onClick={send} size="icon" className="h-11 w-11">
              <Send className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}