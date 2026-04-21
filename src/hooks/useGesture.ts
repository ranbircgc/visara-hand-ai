import { useEffect, useRef, useState } from "react";
import {
  HandLandmarker,
  FilesetResolver,
  type HandLandmarkerResult,
} from "@mediapipe/tasks-vision";

export interface FingerState {
  x: number; // normalized 0..1 (mirrored)
  y: number;
  isDrawing: boolean;
  gesture: Gesture;
  landmarks: Landmark[]; // 21 hand landmarks (mirrored x)
}

export type Gesture = "pinch" | "open_palm" | "peace" | "fist" | "point" | "none";

export interface Landmark {
  x: number;
  y: number;
  z: number;
}

/** MediaPipe hand landmark connection pairs for skeleton drawing. */
export const HAND_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  // Thumb
  [0, 1], [1, 2], [2, 3], [3, 4],
  // Index
  [0, 5], [5, 6], [6, 7], [7, 8],
  // Middle
  [5, 9], [9, 10], [10, 11], [11, 12],
  // Ring
  [9, 13], [13, 14], [14, 15], [15, 16],
  // Pinky
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

/**
 * Classify the hand gesture from 21 MediaPipe landmarks.
 * Finger "extended" check: tip is farther from wrist than the PIP joint.
 */
function classifyGesture(lm: { x: number; y: number; z: number }[]): Gesture {
  const wrist = lm[0];
  const dist = (a: typeof wrist, b: typeof wrist) =>
    Math.hypot(a.x - b.x, a.y - b.y);

  // Finger landmark indices: [tip, pip]
  const fingers = {
    index: [8, 6],
    middle: [12, 10],
    ring: [16, 14],
    pinky: [20, 18],
  } as const;

  const extended: Record<keyof typeof fingers, boolean> = {
    index: false,
    middle: false,
    ring: false,
    pinky: false,
  };
  (Object.keys(fingers) as (keyof typeof fingers)[]).forEach((k) => {
    const [tip, pip] = fingers[k];
    extended[k] = dist(lm[tip], wrist) > dist(lm[pip], wrist) * 1.05;
  });

  // Pinch: index tip close to thumb tip (highest priority for drawing)
  const pinchDist = dist(lm[8], lm[4]);
  if (pinchDist < 0.06) return "pinch";

  const count = Object.values(extended).filter(Boolean).length;

  if (count === 0) return "fist";
  if (count >= 4) return "open_palm";
  if (extended.index && extended.middle && !extended.ring && !extended.pinky)
    return "peace";
  if (extended.index && !extended.middle) return "point";
  return "none";
}

/**
 * Hand-tracking hook using MediaPipe Tasks Vision.
 * - Loads model lazily.
 * - Detects index-tip (landmark 8); compares pinch distance to thumb (4)
 *   to decide draw vs not-draw (open-pinch = draw).
 */
export function useGesture(video: HTMLVideoElement | null, enabled: boolean) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [finger, setFinger] = useState<FingerState | null>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastVideoTime = useRef(-1);

  // Load model once
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const fileset = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm",
        );
        const lm = await HandLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath:
              "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
            delegate: "GPU",
          },
          numHands: 1,
          runningMode: "VIDEO",
        });
        if (cancelled) {
          lm.close();
          return;
        }
        landmarkerRef.current = lm;
        setReady(true);
      } catch (e) {
        setError((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
    };
  }, []);

  // Detection loop
  useEffect(() => {
    if (!enabled || !ready || !video) return;

    const tick = () => {
      const lm = landmarkerRef.current;
      if (!lm || video.readyState < 2) {
        rafRef.current = requestAnimationFrame(tick);
        return;
      }
      if (video.currentTime !== lastVideoTime.current) {
        lastVideoTime.current = video.currentTime;
        const result: HandLandmarkerResult = lm.detectForVideo(video, performance.now());
        const hand = result.landmarks?.[0];
        if (hand && hand.length >= 21) {
          const gesture = classifyGesture(hand);
          const tip = hand[8]; // index tip
          setFinger({
            x: 1 - tip.x, // mirror to match mirrored video
            y: tip.y,
            isDrawing: gesture === "pinch",
            gesture,
            landmarks: hand.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z })),
          });
        } else {
          setFinger(null);
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [enabled, ready, video]);

  return { ready, error, finger };
}