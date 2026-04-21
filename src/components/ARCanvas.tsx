import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Circle as CircleIcon,
  Hand,
  Loader2,
  Minus,
  Palette,
  Pencil,
  Square as SquareIcon,
  VideoOff,
} from "lucide-react";
import { useGesture, HAND_CONNECTIONS, type Landmark } from "@/hooks/useGesture";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";

const COLORS = ["#a855f7", "#22d3ee", "#f43f5e", "#facc15", "#10b981", "#ffffff"];

type Tool = "free" | "rect" | "circle" | "line";
const TOOLS: { id: Tool; label: string; Icon: typeof Pencil }[] = [
  { id: "free", label: "Free", Icon: Pencil },
  { id: "rect", label: "Rect", Icon: SquareIcon },
  { id: "circle", label: "Circle", Icon: CircleIcon },
  { id: "line", label: "Line", Icon: Minus },
];

export function ARCanvas() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null); // committed strokes/shapes
  const overlayRef = useRef<HTMLCanvasElement>(null); // skeleton + shape preview
  const wrapRef = useRef<HTMLDivElement>(null);
  const lastPoint = useRef<{ x: number; y: number } | null>(null);
  const shapeAnchor = useRef<{ x: number; y: number } | null>(null);

  const [camOn, setCamOn] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const [color, setColor] = useState(COLORS[0]);
  const [size, setSize] = useState(5);
  const [tool, setTool] = useState<Tool>("free");
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [gestureLabel, setGestureLabel] = useState<string>("none");
  const lastGestureRef = useRef<string>("none");
  const lastActionTime = useRef(0);

  const { ready, error: gestureErr, finger } = useGesture(video, camOn);

  // Resize both canvases to wrapper, preserve drawing on main
  useEffect(() => {
    const resize = () => {
      const wrap = wrapRef.current;
      const c = canvasRef.current;
      const o = overlayRef.current;
      if (!wrap || !c || !o) return;
      const r = wrap.getBoundingClientRect();
      if (c.width !== r.width || c.height !== r.height) {
        const tmp = document.createElement("canvas");
        tmp.width = c.width;
        tmp.height = c.height;
        tmp.getContext("2d")?.drawImage(c, 0, 0);
        c.width = r.width;
        c.height = r.height;
        c.getContext("2d")?.drawImage(tmp, 0, 0, c.width, c.height);
      }
      if (o.width !== r.width || o.height !== r.height) {
        o.width = r.width;
        o.height = r.height;
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    if (wrapRef.current) ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, []);

  const startCamera = async () => {
    setCamError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      const v = videoRef.current!;
      v.srcObject = stream;
      await v.play();
      setVideo(v);
      setCamOn(true);
    } catch (e) {
      setCamError((e as Error).message);
    }
  };

  const stopCamera = () => {
    const v = videoRef.current;
    const s = v?.srcObject as MediaStream | null;
    s?.getTracks().forEach((t) => t.stop());
    if (v) v.srcObject = null;
    setCamOn(false);
    setVideo(null);
    lastPoint.current = null;
    shapeAnchor.current = null;
  };

  const clearCanvas = () => {
    const c = canvasRef.current;
    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    lastPoint.current = null;
    shapeAnchor.current = null;
  };

  const drawShape = (
    ctx: CanvasRenderingContext2D,
    a: { x: number; y: number },
    b: { x: number; y: number },
    t: Tool,
  ) => {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    ctx.beginPath();
    if (t === "rect") {
      ctx.rect(a.x, a.y, b.x - a.x, b.y - a.y);
    } else if (t === "circle") {
      const r = Math.hypot(b.x - a.x, b.y - a.y);
      ctx.arc(a.x, a.y, r, 0, Math.PI * 2);
    } else if (t === "line") {
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
  };

  // Main draw / erase / shape handling driven by finger state
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !finger) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const x = finger.x * c.width;
    const y = finger.y * c.height;

    // Eraser: point gesture (index only) — pixel erase along path
    if (finger.gesture === "point") {
      const r = Math.max(size * 2.5, 14);
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      if (lastPoint.current) {
        ctx.lineCap = "round";
        ctx.lineWidth = r * 2;
        ctx.beginPath();
        ctx.moveTo(lastPoint.current.x, lastPoint.current.y);
        ctx.lineTo(x, y);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      lastPoint.current = { x, y };
      shapeAnchor.current = null;
      return;
    }

    // Pinch handles drawing or shape commit depending on tool
    if (finger.isDrawing) {
      if (tool === "free") {
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = color;
        ctx.lineWidth = size;
        if (lastPoint.current) {
          ctx.beginPath();
          ctx.moveTo(lastPoint.current.x, lastPoint.current.y);
          ctx.lineTo(x, y);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(x, y, size / 2, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();
        }
        lastPoint.current = { x, y };
      } else {
        // Shape mode: anchor on first pinch frame
        if (!shapeAnchor.current) shapeAnchor.current = { x, y };
      }
    } else {
      // Pinch released — commit shape if we had an anchor
      if (shapeAnchor.current && tool !== "free" && lastPoint.current) {
        drawShape(ctx, shapeAnchor.current, lastPoint.current, tool);
      }
      shapeAnchor.current = null;
      lastPoint.current = finger.isDrawing ? lastPoint.current : null;
      if (!finger.isDrawing) lastPoint.current = null;
      // Track current finger pos for shape preview
      if (tool !== "free") lastPoint.current = { x, y };
    }
  }, [finger, color, size, tool]);

  // Overlay: hand skeleton + shape preview
  useEffect(() => {
    const o = overlayRef.current;
    if (!o) return;
    const ctx = o.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, o.width, o.height);
    if (!finger) return;

    // Skeleton
    const lm = finger.landmarks;
    if (lm && lm.length >= 21) {
      ctx.strokeStyle = "rgba(168, 85, 247, 0.85)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const [a, b] of HAND_CONNECTIONS) {
        const pa = lm[a];
        const pb = lm[b];
        ctx.moveTo(pa.x * o.width, pa.y * o.height);
        ctx.lineTo(pb.x * o.width, pb.y * o.height);
      }
      ctx.stroke();
      ctx.fillStyle = "rgba(34, 211, 238, 0.95)";
      for (let i = 0; i < lm.length; i++) {
        const p: Landmark = lm[i];
        ctx.beginPath();
        ctx.arc(p.x * o.width, p.y * o.height, i === 8 || i === 4 ? 5 : 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Shape preview while pinching
    if (finger.isDrawing && tool !== "free" && shapeAnchor.current) {
      const x = finger.x * o.width;
      const y = finger.y * o.height;
      ctx.save();
      ctx.setLineDash([6, 4]);
      drawShape(ctx, shapeAnchor.current, { x, y }, tool);
      ctx.restore();
    }
  }, [finger, tool, color, size]);

  // React to gesture changes (debounced 700ms)
  useEffect(() => {
    if (!finger) return;
    setGestureLabel(finger.gesture);
    const now = performance.now();
    if (finger.gesture === lastGestureRef.current) return;
    lastGestureRef.current = finger.gesture;
    if (now - lastActionTime.current < 700) return;

    if (finger.gesture === "open_palm") {
      clearCanvas();
      lastActionTime.current = now;
    } else if (finger.gesture === "peace") {
      setColor((c) => {
        const i = COLORS.indexOf(c);
        return COLORS[(i + 1) % COLORS.length];
      });
      lastActionTime.current = now;
    } else if (finger.gesture === "fist") {
      lastPoint.current = null;
      shapeAnchor.current = null;
    }
  }, [finger]);

  return (
    <div className="flex h-full flex-col glass rounded-2xl overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-4 py-3">
        <div className="flex items-center gap-2">
          <Palette className="h-4 w-4 text-primary" />
          <h2 className="font-semibold">AR Doodle</h2>
          {camOn && !ready && (
            <span className="ml-2 inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" /> loading model…
            </span>
          )}
          {camOn && ready && (
            <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-xs text-primary">
              <Hand className="h-3 w-3" /> {gestureLabel}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {camOn ? (
            <Button size="sm" variant="secondary" onClick={stopCamera}>
              <VideoOff className="mr-1 h-4 w-4" /> Stop
            </Button>
          ) : (
            <Button size="sm" onClick={startCamera}>
              <Camera className="mr-1 h-4 w-4" /> Start
            </Button>
          )}
        </div>
      </div>

      <div ref={wrapRef} className="relative flex-1 bg-black/40">
        <video
          ref={videoRef}
          playsInline
          muted
          className="absolute inset-0 h-full w-full object-cover scale-x-[-1]"
        />
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
        <canvas ref={overlayRef} className="pointer-events-none absolute inset-0 h-full w-full" />

        {finger && (
          <div
            className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
            style={{
              left: `${finger.x * 100}%`,
              top: `${finger.y * 100}%`,
              borderColor: finger.gesture === "point" ? "#f43f5e" : color,
              boxShadow: finger.isDrawing ? `0 0 14px ${color}` : "none",
              backgroundColor: finger.isDrawing ? color : "transparent",
            }}
          />
        )}

        {!camOn && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
            <Camera className="h-8 w-8" />
            <p>Start your camera. Use hand gestures to draw, erase and add shapes.</p>
            <ul className="mt-2 space-y-1 text-xs">
              <li>👌 <b>Pinch</b> → Draw / commit shape</li>
              <li>☝️ <b>Point</b> (index only) → Pixel eraser</li>
              <li>✌️ <b>Peace</b> → Cycle color</li>
              <li>🖐️ <b>Open palm</b> → Clear canvas</li>
              <li>✊ <b>Fist</b> → Stop drawing</li>
            </ul>
          </div>
        )}

        {(camError || gestureErr) && (
          <div className="absolute bottom-3 left-3 right-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {camError || gestureErr}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-4 border-t border-border/60 px-4 py-3">
        <div className="flex items-center gap-1">
          {TOOLS.map(({ id, label, Icon }) => (
            <Button
              key={id}
              size="sm"
              variant={tool === id ? "default" : "ghost"}
              className="h-8 px-2"
              onClick={() => setTool(id)}
              title={label}
            >
              <Icon className="h-4 w-4" />
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          {COLORS.map((c) => (
            <button
              key={c}
              onClick={() => setColor(c)}
              className="h-6 w-6 rounded-full border-2 transition"
              style={{
                backgroundColor: c,
                borderColor: color === c ? "var(--foreground)" : "transparent",
              }}
              aria-label={`color ${c}`}
            />
          ))}
        </div>
        <div className="flex flex-1 min-w-[140px] items-center gap-3">
          <span className="text-xs text-muted-foreground">Brush</span>
          <Slider
            value={[size]}
            min={1}
            max={30}
            step={1}
            onValueChange={(v) => setSize(v[0])}
          />
          <span className="w-6 text-right text-xs tabular-nums">{size}</span>
        </div>
      </div>
    </div>
  );
}