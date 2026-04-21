import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Circle,
  Hand,
  Loader2,
  Minus,
  Palette,
  Pencil,
  Square,
  VideoOff,
} from "lucide-react";
import { useGesture, HAND_CONNECTIONS, type Landmark } from "@/hooks/useGesture";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";

const COLORS = ["#a855f7", "#22d3ee", "#f43f5e", "#facc15", "#10b981", "#ffffff"];

type Tool = "free" | "rect" | "circle" | "line";
const TOOLS: { id: Tool; label: string; icon: any }[] = [
  { id: "free", label: "Free", icon: Pencil },
  { id: "rect", label: "Rect", icon: Square },
  { id: "circle", label: "Circle", icon: Circle },
  { id: "line", label: "Line", icon: Minus },
];

export function ARCanvas() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const lastPoint = useRef<{ x: number; y: number } | null>(null);

  const [camOn, setCamOn] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const [color, setColor] = useState(COLORS[0]);
  const [size, setSize] = useState(5);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [gestureLabel, setGestureLabel] = useState<string>("none");
  const lastGestureRef = useRef<string>("none");
  const lastActionTime = useRef(0);

  const { ready, error: gestureErr, finger } = useGesture(video, camOn);

  // Resize canvas to wrapper size
  useEffect(() => {
    const resize = () => {
      const wrap = wrapRef.current;
      const c = canvasRef.current;
      if (!wrap || !c) return;
      const r = wrap.getBoundingClientRect();
      if (c.width !== r.width || c.height !== r.height) {
        // preserve drawing
        const tmp = document.createElement("canvas");
        tmp.width = c.width;
        tmp.height = c.height;
        tmp.getContext("2d")?.drawImage(c, 0, 0);
        c.width = r.width;
        c.height = r.height;
        c.getContext("2d")?.drawImage(tmp, 0, 0, c.width, c.height);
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
  };

  // Draw based on finger state
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !finger) return;
    if (!finger.isDrawing) {
      lastPoint.current = null;
      return;
    }
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const x = finger.x * c.width;
    const y = finger.y * c.height;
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
  }, [finger, color, size]);

  const clearCanvas = () => {
    const c = canvasRef.current;
    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    lastPoint.current = null;
  };

  // React to gesture changes (debounced by 700ms to avoid rapid retriggers)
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
      // Cycle to next color
      setColor((c) => {
        const i = COLORS.indexOf(c);
        return COLORS[(i + 1) % COLORS.length];
      });
      lastActionTime.current = now;
    } else if (finger.gesture === "fist") {
      // Stop drawing — handled implicitly (not pinching), no action needed
      lastPoint.current = null;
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
          <Button size="sm" variant="outline" onClick={clearCanvas}>
            <Eraser className="mr-1 h-4 w-4" /> Clear
          </Button>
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

        {finger && (
          <div
            className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
            style={{
              left: `${finger.x * 100}%`,
              top: `${finger.y * 100}%`,
              borderColor: color,
              boxShadow: finger.isDrawing ? `0 0 14px ${color}` : "none",
              backgroundColor: finger.isDrawing ? color : "transparent",
            }}
          />
        )}

        {!camOn && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
            <Camera className="h-8 w-8" />
            <p>Start your camera. Use hand gestures to draw and control the canvas.</p>
            <ul className="mt-2 space-y-1 text-xs">
              <li>👌 <b>Pinch</b> index + thumb → Draw</li>
              <li>✌️ <b>Peace sign</b> → Cycle color</li>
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