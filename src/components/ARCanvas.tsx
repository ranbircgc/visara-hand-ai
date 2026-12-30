import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type KeyboardEvent,
} from "react";
import {
  Camera,
  VideoOff,
  Pencil,
  Square,
  Circle,
  Minus,
  Eraser,
  Undo2,
  Redo2,
  Download,
  Trash2,
  Hand,
  ScanLine,
  MousePointer2,
} from "lucide-react";
import { useGesture, HAND_CONNECTIONS } from "@/hooks/useGesture";
import {
  clampPoint,
  renderStroke,
  pushOperation,
  undo,
  redo,
  MAX_OPERATIONS,
  type History,
  type Stroke,
  type Tool,
} from "@/lib/drawing";
import type { Point, Gesture } from "@/lib/gesture";
const W = 1600,
  H = 900,
  COLORS = ["#f7ad57", "#53e5cd", "#f97591", "#e6f1f0", "#8bb7ff", "#d5d971"];
const LABELS: Record<Gesture, string> = {
  pinch: "Pinch / draw",
  point: "Point / erase",
  peace: "Peace / next color",
  fist: "Fist / pause",
  open_palm: "Open palm / hover",
  none: "Hand detected",
};
const TOOLS = [
  ["free", "Pen", Pencil],
  ["rect", "Rectangle", Square],
  ["circle", "Circle", Circle],
  ["line", "Line", Minus],
  ["erase", "Eraser", Eraser],
] as const;
function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function ARCanvas({ active = true }: { active?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null),
    canvasRef = useRef<HTMLCanvasElement>(null),
    overlayRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null),
    cameraRequest = useRef(0),
    alive = useRef(true),
    frame = useRef(0),
    activeStroke = useRef<Stroke | null>(null),
    sourceRef = useRef<"pointer" | "gesture" | "keyboard" | null>(null),
    gestureRef = useRef<Gesture>("none"),
    lastColor = useRef(0),
    keyboardPoint = useRef<Point>({ x: 0.5, y: 0.5 }),
    keyDraw = useRef(false),
    pointerId = useRef<number | null>(null);
  const [camOn, setCamOn] = useState(false),
    [starting, setStarting] = useState(false),
    [camError, setCamError] = useState<string | null>(null),
    [video, setVideo] = useState<HTMLVideoElement | null>(null),
    [tool, setTool] = useState<Tool>("free"),
    [color, setColor] = useState(COLORS[0]),
    [size, setSize] = useState(10),
    [skeleton, setSkeleton] = useState(true),
    [history, setHistory] = useState<History>({ past: [], future: [] }),
    [notice, setNotice] = useState(""),
    [keyboardFocus, setKeyboardFocus] = useState(false),
    [drawing, setDrawing] = useState(false);
  const historyRef = useRef(history);
  const { ready, error, finger, backend } = useGesture(video, camOn && active);
  const render = useCallback(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    for (const op of historyRef.current.past) renderStroke(ctx, op, W, H);
    if (activeStroke.current) renderStroke(ctx, activeStroke.current, W, H);
  }, []);
  const paint = useCallback(() => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      render();
    });
  }, [render]);
  const flush = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    render();
  }, [render]);
  function updateHistory(next: History) {
    historyRef.current = next;
    setHistory(next);
    flush();
  }
  const finish = useCallback(
    (commit = true) => {
      const stroke = activeStroke.current;
      activeStroke.current = null;
      setDrawing(false);
      sourceRef.current = null;
      keyDraw.current = false;
      pointerId.current = null;
      if (stroke && commit && stroke.points.length) {
        const h = pushOperation(historyRef.current, stroke);
        historyRef.current = h;
        setHistory(h);
      }
      flush();
    },
    [flush],
  );
  const begin = (p: Point, source: "pointer" | "gesture" | "keyboard", selected = tool) => {
    if (historyRef.current.past.length >= MAX_OPERATIONS) {
      setNotice("Board history is full. Export your drawing, then clear to start a new board.");
      return false;
    }
    if (activeStroke.current) finish();
    activeStroke.current = { tool: selected, color, size, points: [p] };
    sourceRef.current = source;
    setDrawing(true);
    paint();
    return true;
  };
  const extend = (p: Point) => {
    const s = activeStroke.current;
    if (!s) return;
    const last = s.points[s.points.length - 1];
    if (Math.hypot(p.x - last.x, p.y - last.y) < 0.0005) return;
    if (s.tool === "free" || s.tool === "erase") {
      if (s.points.length < 2500) s.points.push(p);
      else s.points[s.points.length - 1] = p;
    } else {
      s.points = [s.points[0], p];
    }
    paint();
  };
  const stopCamera = useCallback(() => {
    cameraRequest.current++;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamOn(false);
    setStarting(false);
    setVideo(null);
    if (sourceRef.current === "gesture") finish();
    gestureRef.current = "none";
  }, [finish]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      cameraRequest.current++;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, []);
  useEffect(() => {
    if (!active) stopCamera();
  }, [active, stopCamera]);
  useEffect(() => {
    if (camOn && error) {
      setCamError(error);
      stopCamera();
    }
  }, [camOn, error, stopCamera]);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stopCamera();
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [stopCamera]);
  const start = async () => {
    if (starting || camOn) return;
    setCamError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError(
        "Camera access requires HTTPS or localhost and a supported browser. Pointer drawing is available.",
      );
      return;
    }
    const id = ++cameraRequest.current;
    setStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (!alive.current || id !== cameraRequest.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const v = videoRef.current;
      if (!v) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      v.srcObject = stream;
      await v.play();
      if (!alive.current || id !== cameraRequest.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.getVideoTracks().forEach((t) =>
        t.addEventListener(
          "ended",
          () => {
            if (id === cameraRequest.current) {
              stopCamera();
              setCamError(
                "Camera disconnected. Start again or continue drawing with pointer input.",
              );
            }
          },
          { once: true },
        ),
      );
      setVideo(v);
      setCamOn(true);
    } catch (e) {
      if (id === cameraRequest.current && alive.current) {
        stopCamera();
        const name = (e as Error).name;
        setCamError(
          name === "NotAllowedError"
            ? "Camera permission was denied. Allow camera access in your browser or draw without it."
            : name === "NotFoundError"
              ? "No camera was found. Pointer drawing still works."
              : "Camera could not start. Check device access and try again.",
        );
      }
    } finally {
      if (id === cameraRequest.current && alive.current) setStarting(false);
    }
  };
  useEffect(() => {
    paint();
  }, [paint]);
  // Gesture strokes share the same engine as pointer and keyboard controls.
  useEffect(() => {
    if (!camOn || !finger) {
      if (sourceRef.current === "gesture") finish();
      gestureRef.current = "none";
      return;
    }
    if (sourceRef.current === "pointer" || sourceRef.current === "keyboard") return;
    const g = finger.gesture,
      p = { x: finger.x, y: finger.y };
    const old = gestureRef.current;
    gestureRef.current = g;
    if (g === "pinch" || g === "point") {
      const mode = g === "point" ? "erase" : tool;
      if (sourceRef.current === "gesture" && activeStroke.current?.tool !== mode) finish();
      if (sourceRef.current !== "gesture") begin(p, "gesture", mode);
      else extend(p);
    } else {
      if (sourceRef.current === "gesture") finish();
      if (g === "peace" && old !== "peace" && performance.now() - lastColor.current > 650) {
        lastColor.current = performance.now();
        setColor((c) => COLORS[(COLORS.indexOf(c) + 1) % COLORS.length]);
      }
    }
    // Input settings are captured when a stroke begins, not retroactively applied.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finger, camOn, tool]);
  useEffect(() => {
    const ctx = overlayRef.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    if (camOn && finger) {
      if (skeleton) {
        ctx.strokeStyle = "#53e5cd";
        ctx.lineWidth = 2.3;
        ctx.beginPath();
        for (const [a, b] of HAND_CONNECTIONS) {
          const pa = finger.landmarks[a],
            pb = finger.landmarks[b];
          if (pa && pb) {
            ctx.moveTo(pa.x * W, pa.y * H);
            ctx.lineTo(pb.x * W, pb.y * H);
          }
        }
        ctx.stroke();
        ctx.fillStyle = "#f7ad57";
        for (const p of finger.landmarks) {
          ctx.beginPath();
          ctx.arc(p.x * W, p.y * H, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.strokeStyle = finger.gesture === "point" ? "#f97591" : color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(finger.x * W, finger.y * H, 13, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (keyboardFocus) {
      const p = keyboardPoint.current;
      ctx.strokeStyle = "#f7ad57";
      ctx.lineWidth = 4;
      ctx.strokeRect(p.x * W - 12, p.y * H - 12, 24, 24);
    }
  }, [finger, camOn, skeleton, color, keyboardFocus]);
  const keyboardRender = () => {
    const ctx = overlayRef.current?.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, W, H);
      const p = keyboardPoint.current;
      ctx.strokeStyle = "#f7ad57";
      ctx.lineWidth = 4;
      ctx.strokeRect(p.x * W - 12, p.y * H - 12, 24, 24);
    }
  };
  const pointerPosition = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return clampPoint((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  };
  const pointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || pointerId.current !== null) return;
    e.preventDefault();
    if (begin(pointerPosition(e), "pointer")) {
      pointerId.current = e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.focus({ preventScroll: true });
    }
  };
  const pointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (pointerId.current === e.pointerId) extend(pointerPosition(e));
  };
  const pointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    if (pointerId.current === e.pointerId) {
      extend(pointerPosition(e));
      finish();
      if (e.currentTarget.hasPointerCapture(e.pointerId))
        e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };
  const keyDown = (e: KeyboardEvent<HTMLCanvasElement>) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " ", "Escape"].includes(e.key)) {
      e.preventDefault();
      setKeyboardFocus(true);
      if (e.key === "Escape") {
        if (sourceRef.current === "keyboard") finish(false);
        return;
      }
      if (e.key === " ") {
        if (e.repeat) return;
        if (keyDraw.current) finish();
        else if (begin(keyboardPoint.current, "keyboard")) keyDraw.current = true;
        keyboardRender();
        return;
      }
      const p = keyboardPoint.current,
        step = e.shiftKey ? 0.04 : 0.01;
      keyboardPoint.current = clampPoint(
        p.x + (e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0),
        p.y + (e.key === "ArrowDown" ? step : e.key === "ArrowUp" ? -step : 0),
      );
      if (keyDraw.current) extend(keyboardPoint.current);
      keyboardRender();
    }
  };
  const changeTool = (t: Tool) => {
    finish();
    setTool(t);
    setNotice("");
  };
  const exportArt = () => {
    finish();
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    for (const op of historyRef.current.past) renderStroke(ctx, op, W, H);
    c.toBlob((b) => {
      if (b) {
        saveBlob(b, "visara-doodle.png");
        setNotice("Drawing exported as a transparent PNG. Camera frames are never included.");
      }
    }, "image/png");
  };
  return (
    <section className="studio-panel canvas-panel" aria-labelledby="canvas-heading">
      <div className="panel-header">
        <div className="panel-title">
          <span className="panel-icon">
            <ScanLine size={21} />
          </span>
          <div>
            <p className="overline">02 / Vision</p>
            <h2 id="canvas-heading">Gesture canvas</h2>
          </div>
        </div>
        <div className="panel-actions">
          <span className={"status-tag " + (camOn ? "live" : "")}>
            <span className="status-dot" />
            {starting
              ? "Requesting camera"
              : camOn
                ? ready
                  ? `Tracking · ${backend}`
                  : "Loading local model"
                : "Pointer ready"}
          </span>
          {camOn || starting ? (
            <button className="control danger" onClick={stopCamera}>
              <VideoOff size={16} /> {starting ? "Cancel" : "Stop camera"}
            </button>
          ) : (
            <button className="control primary" onClick={start}>
              <Camera size={16} /> Start camera
            </button>
          )}
        </div>
      </div>
      <div className="canvas-stage" role="group" aria-label="Drawing area">
        <video
          ref={videoRef}
          playsInline
          muted
          className={"camera-feed " + (camOn ? "visible" : "")}
          aria-hidden="true"
        />
        <div className="canvas-grid" aria-hidden="true" />
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          tabIndex={0}
          aria-label="Drawing canvas. Use mouse or touch, or arrow keys to move the keyboard cursor and Space to start or finish drawing."
          aria-describedby="keyboard-help"
          onPointerDown={pointerDown}
          onPointerMove={pointerMove}
          onPointerUp={pointerUp}
          onPointerCancel={() => finish(false)}
          onLostPointerCapture={() => {
            if (sourceRef.current === "pointer") finish();
          }}
          onKeyDown={keyDown}
          onFocus={(e) => setKeyboardFocus(e.currentTarget.matches(":focus-visible"))}
          onBlur={() => {
            setKeyboardFocus(false);
            if (sourceRef.current === "keyboard") finish();
          }}
        />
        <canvas
          ref={overlayRef}
          width={W}
          height={H}
          className="skeleton-overlay"
          aria-hidden="true"
        />
        <span className="stage-label">
          <span className="stage-indicator" />
          {camOn
            ? finger
              ? LABELS[finger.gesture]
              : ready
                ? "Show your hand"
                : "Initializing"
            : history.past.length
              ? "Local artwork"
              : "Blank canvas"}
        </span>
        {!camOn && !history.past.length && !drawing && (
          <div className="canvas-placeholder" aria-hidden="true">
            <div className="optical-mark">
              <Hand size={36} strokeWidth={1.5} />
            </div>
            <h3>Draw in your own space.</h3>
            <p>Mouse, touch, keyboard or your hand.</p>
            <span>Camera is optional</span>
          </div>
        )}
      </div>
      <div className="tool-deck">
        <div className="tool-row">
          <div className="toolbar-group" role="group" aria-label="Drawing tools">
            {TOOLS.map(([id, label, Icon]) => (
              <button
                className={"icon-control " + (tool === id ? "selected" : "")}
                key={id}
                title={label}
                aria-label={label}
                aria-pressed={tool === id}
                onClick={() => changeTool(id)}
              >
                <Icon size={19} />
              </button>
            ))}
          </div>
          <div className="toolbar-group" role="group" aria-label="Brush colors">
            {COLORS.map((c) => (
              <button
                key={c}
                className={"color-swatch " + (color === c ? "selected" : "")}
                style={{ "--swatch": c } as React.CSSProperties}
                aria-label={`Color ${c}`}
                aria-pressed={color === c}
                onClick={() => {
                  finish();
                  setColor(c);
                }}
              />
            ))}
          </div>
          <label className="brush-control">
            Brush{" "}
            <input
              type="range"
              min="3"
              max="48"
              value={size}
              onChange={(e) => {
                finish();
                setSize(Number(e.target.value));
              }}
            />
            <output>{size}</output>
          </label>
        </div>
        <div className="tool-row action-row">
          <button
            className="control"
            disabled={!history.past.length}
            onClick={() => {
              finish();
              updateHistory(undo(historyRef.current));
            }}
          >
            <Undo2 size={16} /> Undo
          </button>
          <button
            className="control"
            disabled={!history.future.length}
            onClick={() => {
              finish();
              updateHistory(redo(historyRef.current));
            }}
          >
            <Redo2 size={16} /> Redo
          </button>
          <button
            className="control"
            disabled={!history.past.length}
            onClick={() => {
              finish(false);
              updateHistory(
                historyRef.current.past.length >= MAX_OPERATIONS
                  ? { past: [], future: [] }
                  : pushOperation(historyRef.current, { tool: "clear" }),
              );
              setNotice("Canvas cleared.");
            }}
          >
            <Trash2 size={16} /> Clear
          </button>
          <button className="control" onClick={exportArt} disabled={!history.past.length}>
            <Download size={16} /> PNG
          </button>
          <label className="check-control">
            <input
              type="checkbox"
              checked={skeleton}
              onChange={(e) => setSkeleton(e.target.checked)}
            />{" "}
            Hand skeleton
          </label>
        </div>
      </div>
      {(camError || error) && (
        <p role="alert" className="error-banner">
          {camError || error}
        </p>
      )}
      {notice && (
        <p role="status" className="info-banner">
          {notice}
        </p>
      )}
      <div className="gesture-guide">
        <MousePointer2 size={16} />
        <p id="keyboard-help">
          <strong>Pointer:</strong> draw directly. <strong>Keyboard:</strong> arrow keys, Space to
          draw.
        </p>
        <Hand size={16} />
        <p>
          <strong>Hand:</strong> pinch to draw, point to erase, peace to cycle color, palm or fist
          to pause. Camera processed in this browser.
        </p>
      </div>
    </section>
  );
}
