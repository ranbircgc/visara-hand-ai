import type { Point } from "./gesture";
export type Tool = "free" | "rect" | "circle" | "line" | "erase";
export interface Stroke {
  tool: Tool;
  points: Point[];
  color: string;
  size: number;
}
export type Operation = Stroke | { tool: "clear" };
export interface History {
  past: Operation[];
  future: Operation[];
}
export const MAX_OPERATIONS = 200;
export function pushOperation(history: History, op: Operation): History {
  return {
    past: history.past.length >= MAX_OPERATIONS ? history.past : [...history.past, op],
    future: [],
  };
}
export function undo(history: History): History {
  if (!history.past.length) return history;
  return {
    past: history.past.slice(0, -1),
    future: [history.past[history.past.length - 1], ...history.future],
  };
}
export function redo(history: History): History {
  if (!history.future.length) return history;
  return { past: [...history.past, history.future[0]], future: history.future.slice(1) };
}
export function clampPoint(x: number, y: number): Point {
  return { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) };
}
export function renderStroke(ctx: CanvasRenderingContext2D, op: Operation, w: number, h: number) {
  if (op.tool === "clear") {
    ctx.clearRect(0, 0, w, h);
    return;
  }
  const pts = op.points;
  if (!pts.length) return;
  const a = pts[0],
    b = pts[pts.length - 1];
  const x = a.x * w,
    y = a.y * h,
    ex = b.x * w,
    ey = b.y * h;
  ctx.save();
  ctx.globalCompositeOperation = op.tool === "erase" ? "destination-out" : "source-over";
  ctx.strokeStyle = op.color;
  ctx.fillStyle = op.color;
  ctx.lineWidth = op.tool === "erase" ? Math.max(30, op.size * 3) : op.size;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  if (op.tool === "rect") ctx.rect(x, y, ex - x, ey - y);
  else if (op.tool === "circle") ctx.arc(x, y, Math.hypot(ex - x, ey - y), 0, 2 * Math.PI);
  else if (op.tool === "line") {
    ctx.moveTo(x, y);
    ctx.lineTo(ex, ey);
  } else if (pts.length === 1) {
    ctx.arc(x, y, ctx.lineWidth / 2, 0, 2 * Math.PI);
    ctx.fill();
  } else {
    ctx.moveTo(x, y);
    for (const p of pts.slice(1)) ctx.lineTo(p.x * w, p.y * h);
  }
  ctx.stroke();
  ctx.restore();
}
