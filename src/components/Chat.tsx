import { useEffect, useRef, useState } from "react";
import {
  Mic,
  MicOff,
  Send,
  Square,
  Volume2,
  VolumeX,
  MessageSquare,
  RefreshCw,
  Trash2,
  Download,
  ShieldCheck,
  Unplug,
} from "lucide-react";
import { ChatMessage, type Role } from "./ChatMessage";
import { listModels, streamChat, MAX_MESSAGE_CHARS, type ChatMsg } from "@/services/ollama";
import { useSpeechRecognition, useSpeechSynthesis } from "@/hooks/useVoice";
interface Msg {
  id: string;
  role: Role;
  content: string;
  failed?: boolean;
}
const id = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
function saveChat(messages: Msg[]) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(messages, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "visara-chat.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function Chat({ active = true }: { active?: boolean }) {
  const [messages, setMessages] = useState<Msg[]>([]),
    [input, setInput] = useState(""),
    [loading, setLoading] = useState(false),
    [models, setModels] = useState<string[]>([]),
    [model, setModel] = useState(""),
    [connecting, setConnecting] = useState(false),
    [error, setError] = useState<string | null>(null),
    [voiceConsent, setVoiceConsent] = useState(false),
    [voiceLanguage, setVoiceLanguage] = useState("en-IN");
  const abortRef = useRef<AbortController | null>(null),
    connectRef = useRef<AbortController | null>(null),
    scrollRef = useRef<HTMLDivElement>(null),
    alive = useRef(true);
  const tts = useSpeechSynthesis();
  const stt = useSpeechRecognition(
    (finalText) => setInput((prev) => (prev ? prev + " " : "") + finalText),
    voiceLanguage,
  );
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      abortRef.current?.abort();
      connectRef.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (!active) {
      abortRef.current?.abort();
      connectRef.current?.abort();
      stt.stop();
      tts.cancel();
    }
  }, [active]);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "instant" });
  }, [messages]);
  const connect = async () => {
    if (connecting) return;
    const ctrl = new AbortController();
    connectRef.current = ctrl;
    setConnecting(true);
    setError(null);
    const timer = setTimeout(() => ctrl.abort(), 7000);
    try {
      const items = await listModels(ctrl.signal);
      if (alive.current && connectRef.current === ctrl) {
        setModels(items);
        setModel((old) =>
          items.includes(old) ? old : items.find((x) => x.startsWith("qwen3:")) || items[0] || "",
        );
        if (!items.length)
          setError(
            "Ollama is running but no local chat model was found. Pull a local model such as qwen3:1.7b.",
          );
      }
    } catch (e) {
      if (alive.current && connectRef.current === ctrl) {
        setModels([]);
        setModel("");
        setError(
          ctrl.signal.aborted
            ? "Local connection timed out. Confirm Ollama is running."
            : (e as Error).message,
        );
      }
    } finally {
      clearTimeout(timer);
      if (alive.current && connectRef.current === ctrl) {
        connectRef.current = null;
        setConnecting(false);
      }
    }
  };
  const stop = () => {
    abortRef.current?.abort();
    tts.cancel();
  };
  const send = async () => {
    const text = input.trim();
    if (!text || loading || !model) return;
    if (text.length > MAX_MESSAGE_CHARS) {
      setError("Message is too long. Keep it under 12,000 characters.");
      return;
    }
    if (stt.listening) stt.stop();
    tts.cancel();
    setError(null);
    setInput("");
    const user = { id: id(), role: "user" as const, content: text },
      assistantId = id();
    setMessages((prev) => [...prev, user, { id: assistantId, role: "assistant", content: "" }]);
    setLoading(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let collected = "";
    const timeout = setTimeout(() => ctrl.abort(), 180_000);
    const history: ChatMsg[] = [...messages.filter((m) => !m.failed), user].map((m) => ({
      role: m.role,
      content: m.content,
    }));
    try {
      await streamChat(
        history,
        model,
        (chunk) => {
          if (!alive.current || abortRef.current !== ctrl || ctrl.signal.aborted) return;
          collected += chunk;
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: collected } : m)),
          );
        },
        ctrl.signal,
      );
      if (tts.enabled && alive.current && !ctrl.signal.aborted) tts.speak(collected);
    } catch (e) {
      if (alive.current && abortRef.current === ctrl) {
        const cancelled = ctrl.signal.aborted || (e as Error).name === "AbortError";
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content:
                    collected +
                    (collected ? "\n\n" : "") +
                    (cancelled ? "Response stopped." : "Response incomplete."),
                  failed: true,
                }
              : m,
          ),
        );
        if (!cancelled) setError((e as Error).message);
      }
    } finally {
      clearTimeout(timeout);
      if (alive.current && abortRef.current === ctrl) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  };
  const clear = () => {
    if (loading) return;
    tts.cancel();
    setMessages([]);
    setError(null);
    setInput("");
  };
  return (
    <section className="studio-panel chat-panel" aria-labelledby="chat-heading">
      <div className="panel-header">
        <div className="panel-title">
          <span className="panel-icon">
            <MessageSquare size={21} />
          </span>
          <div>
            <p className="overline">01 / Language</p>
            <h2 id="chat-heading">Assistant</h2>
          </div>
        </div>
        <span className={"status-tag " + (model ? "live" : "")}>
          <span className="status-dot" />
          {model ? "Local connected" : "Offline"}
        </span>
      </div>
      <div className="connection-box">
        <div className="connection-top">
          <div>
            <strong>Local Ollama</strong>
            <p>
              No automatic cloud fallback. Your prompts stay with the local server you connect to.
            </p>
          </div>
          <button className="control" onClick={connect} disabled={connecting || loading}>
            <RefreshCw size={16} className={connecting ? "spin" : ""} />
            {connecting ? "Connecting…" : models.length ? "Refresh" : "Connect"}
          </button>
        </div>
        <label className="model-field">
          Chat model{" "}
          <select
            value={model}
            disabled={!models.length || loading}
            onChange={(e) => setModel(e.target.value)}
          >
            <option value="">Connect to select a model</option>
            {models.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        {!models.length && (
          <p className="setup-note">
            <Unplug size={14} />{" "}
            <span>
              Run <code>ollama serve</code> and install a model. Localhost origin permissions may be
              required.
            </span>
          </p>
        )}
      </div>
      <div
        className="chat-history"
        ref={scrollRef}
        role="log"
        aria-label="Conversation"
        aria-live="polite"
        aria-relevant="additions text"
        aria-busy={loading}
      >
        <div className="welcome-message">
          {messages.length === 0 && (
            <>
              <span className="welcome-mark">
                <ShieldCheck size={28} />
              </span>
              <h3>Think locally.</h3>
              <p>
                Connect Ollama and ask Visara a question, or start drawing immediately on the
                gesture canvas.
              </p>
              <span>Nothing is sent to a cloud model.</span>
            </>
          )}
        </div>
        {messages.map((m) => (
          <ChatMessage
            key={m.id}
            role={m.role}
            content={m.content}
            pending={loading && m.role === "assistant" && !m.content}
          />
        ))}
      </div>
      {error && (
        <p className="error-banner" role="alert">
          {error}
        </p>
      )}
      {stt.error && (
        <p className="error-banner" role="alert">
          {stt.error}
        </p>
      )}
      <div className="chat-bottom">
        <div className="chat-actions">
          <button onClick={clear} disabled={!messages.length || loading} className="control">
            <Trash2 size={14} /> Clear
          </button>
          <button
            onClick={() => saveChat(messages)}
            disabled={!messages.length}
            className="control"
          >
            <Download size={14} /> Export
          </button>
          {tts.supported && (
            <button
              className={"control " + (tts.enabled ? "selected" : "")}
              aria-pressed={tts.enabled}
              title="Browser text-to-speech may use a provider voice"
              onClick={() => {
                tts.cancel();
                tts.setEnabled(!tts.enabled);
              }}
            >
              {tts.enabled ? <Volume2 size={15} /> : <VolumeX size={15} />} Voice output
            </button>
          )}
        </div>
        <label className="voice-consent">
          <input
            type="checkbox"
            checked={voiceConsent}
            onChange={(e) => {
              setVoiceConsent(e.target.checked);
              if (!e.target.checked) stt.stop();
            }}
          />{" "}
          Enable browser speech input (audio may be processed by your browser's speech service)
        </label>
        {voiceConsent && (
          <label className="voice-language">
            Speech language{" "}
            <select
              value={voiceLanguage}
              disabled={stt.listening}
              onChange={(e) => setVoiceLanguage(e.target.value)}
            >
              <option value="en-IN">English (India)</option>
              <option value="hi-IN">Hindi</option>
              <option value="en-US">English (US)</option>
            </select>
          </label>
        )}
        {stt.listening && (
          <p role="status" className="listening">
            Listening… {stt.interim}
          </p>
        )}
        <label className="sr-only" htmlFor="chat-input">
          Message Visara
        </label>
        <div className="composer">
          <textarea
            id="chat-input"
            placeholder={model ? "Message Visara…" : "Connect local Ollama to chat"}
            value={input}
            maxLength={MAX_MESSAGE_CHARS}
            rows={2}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
          />
          {stt.supported && voiceConsent && (
            <button
              className="icon-control"
              onClick={() => (stt.listening ? stt.stop() : stt.start())}
              aria-label={stt.listening ? "Stop speech input" : "Start speech input"}
            >
              {stt.listening ? <MicOff size={20} /> : <Mic size={20} />}
            </button>
          )}
          {loading ? (
            <button className="icon-control primary" onClick={stop} aria-label="Stop response">
              <Square size={20} />
            </button>
          ) : (
            <button
              className="icon-control primary"
              onClick={send}
              disabled={!input.trim() || !model}
              aria-label="Send message"
            >
              <Send size={20} />
            </button>
          )}
        </div>
        <p className="composer-note">
          Enter to send · Shift + Enter for a new line. Voice output is optional and may use
          browser-provided voices.
        </p>
      </div>
    </section>
  );
}
