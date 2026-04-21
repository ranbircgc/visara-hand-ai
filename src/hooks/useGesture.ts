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
}

export type Gesture = "pinch" | "open_palm" | "peace" | "fist" | "point" | "none";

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
        if (hand && hand.length >= 9) {
          const tip = hand[8]; // index tip
          const thumb = hand[4];
          const dx = tip.x - thumb.x;
          const dy = tip.y - thumb.y;
          const dist = Math.hypot(dx, dy);
          // Draw when pinched (thumb tip near index tip)
          const isDrawing = dist < 0.06;
          setFinger({
            x: 1 - tip.x, // mirror to match mirrored video
            y: tip.y,
            isDrawing,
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