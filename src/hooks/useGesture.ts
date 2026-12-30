import { useEffect, useState } from "react";
import type { HandLandmarker } from "@mediapipe/tasks-vision";
import { classifyGesture, mapVideoPoint, type Gesture, type Landmark } from "@/lib/gesture";
export { HAND_CONNECTIONS, type Landmark } from "@/lib/gesture";
export interface FingerState {
  x: number;
  y: number;
  isDrawing: boolean;
  gesture: Gesture;
  landmarks: Landmark[];
}
export function useGesture(video: HTMLVideoElement | null, enabled: boolean) {
  const [ready, setReady] = useState(false),
    [error, setError] = useState<string | null>(null),
    [finger, setFinger] = useState<FingerState | null>(null),
    [backend, setBackend] = useState<"GPU" | "CPU" | null>(null);
  useEffect(() => {
    let dead = false,
      model: HandLandmarker | null = null,
      frame = 0,
      lastTime = -1,
      lastRun = 0,
      previous: Gesture = "none";
    setReady(false);
    setError(null);
    setFinger(null);
    setBackend(null);
    if (!enabled || !video) return;
    (async () => {
      try {
        const { HandLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
        if (dead) return;
        const files = await FilesetResolver.forVisionTasks("/vision/wasm");
        if (dead) return;
        for (const delegate of ["GPU", "CPU"] as const) {
          try {
            model = await HandLandmarker.createFromOptions(files, {
              baseOptions: { modelAssetPath: "/vision/hand_landmarker.task", delegate },
              numHands: 1,
              runningMode: "VIDEO",
              minHandDetectionConfidence: 0.55,
              minHandPresenceConfidence: 0.55,
              minTrackingConfidence: 0.55,
            });
            if (dead) {
              model.close();
              model = null;
              return;
            }
            setBackend(delegate);
            break;
          } catch (e) {
            if (delegate === "CPU") throw e;
          }
        }
        if (!model || dead) return;
        setReady(true);
        const tick = (time: number) => {
          if (dead || !model) return;
          if (video.readyState >= 2 && time - lastRun >= 40 && video.currentTime !== lastTime) {
            lastRun = time;
            lastTime = video.currentTime;
            try {
              const result = model.detectForVideo(video, time),
                hand = result.landmarks?.[0];
              if (hand && hand.length >= 21) {
                const gesture = classifyGesture(hand, previous);
                previous = gesture;
                const tip = mapVideoPoint(hand[8], video.videoWidth, video.videoHeight);
                setFinger({
                  ...tip,
                  isDrawing: gesture === "pinch",
                  gesture,
                  landmarks: hand.map((p) => ({
                    ...mapVideoPoint(p, video.videoWidth, video.videoHeight),
                    z: p.z,
                  })),
                });
              } else {
                previous = "none";
                setFinger(null);
              }
            } catch {
              setError(
                "Hand tracking paused because the model could not process the camera. Stop and restart, or draw with pointer input.",
              );
              setReady(false);
              setFinger(null);
              model?.close();
              model = null;
              return;
            }
          }
          frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      } catch {
        if (!dead) {
          setError(
            "Hand tracking could not load. Check that the local vision assets were prepared; pointer drawing still works.",
          );
          setReady(false);
          setFinger(null);
        }
      }
    })();
    return () => {
      dead = true;
      cancelAnimationFrame(frame);
      model?.close();
      model = null;
    };
  }, [video, enabled]);
  return { ready, error, finger, backend };
}
