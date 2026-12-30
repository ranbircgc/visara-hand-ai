export type Gesture = "pinch" | "open_palm" | "peace" | "fist" | "point" | "none";
export interface Landmark {
  x: number;
  y: number;
  z: number;
}
export interface Point {
  x: number;
  y: number;
}
export const HAND_CONNECTIONS = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [0, 17],
] as const;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export function classifyGesture(lm: Landmark[], previous: Gesture = "none"): Gesture {
  if (lm.length < 21 || lm.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y)))
    return "none";
  const wrist = lm[0],
    scale = Math.max(distance(wrist, lm[9]), distance(lm[5], lm[17]), 0.02);
  const pinch = distance(lm[8], lm[4]) / scale;
  if (pinch < (previous === "pinch" ? 0.34 : 0.23)) return "pinch";
  const extended = [
    [8, 6],
    [12, 10],
    [16, 14],
    [20, 18],
  ].map(([tip, pip]) => distance(lm[tip], wrist) > distance(lm[pip], wrist) * 1.12);
  const count = extended.filter(Boolean).length;
  if (count === 4) return "open_palm";
  if (count === 0) return "fist";
  if (extended[0] && extended[1] && !extended[2] && !extended[3]) return "peace";
  if (extended[0] && !extended[1] && !extended[2] && !extended[3]) return "point";
  return "none";
}
/** Map mirrored video-normalized coordinates to a letterboxed drawing area. */
export function mapVideoPoint(
  p: Point,
  videoWidth: number,
  videoHeight: number,
  canvasWidth = 1600,
  canvasHeight = 900,
): Point {
  const vw = videoWidth || canvasWidth,
    vh = videoHeight || canvasHeight;
  const factor = Math.min(canvasWidth / vw, canvasHeight / vh),
    w = vw * factor,
    h = vh * factor;
  return {
    x: Math.min(1, Math.max(0, ((canvasWidth - w) / 2 + (1 - p.x) * w) / canvasWidth)),
    y: Math.min(1, Math.max(0, ((canvasHeight - h) / 2 + p.y * h) / canvasHeight)),
  };
}
