import type {RefObject} from 'react';
import {Skia, type CanvasRef} from 'react-native-skia';

export type CanvasHandle = RefObject<CanvasRef | null>;

// Give cold pipelines time to compile. A broken surface must not trap the
// user, but a timeout must never count as a successful presentation.
const FIRST_FRAME_TIMEOUT_MS = 3000;

export const onFirstFrame = (
  canvases: (CanvasHandle | null)[],
  onReady: () => void,
  onFallback: (missing: CanvasHandle[]) => void,
) => {
  let started = performance.now();
  let frame: number | undefined;
  const pending: CanvasHandle[] = [];
  const fallback = () =>
    onFallback(canvases.filter((ref): ref is CanvasHandle => ref !== null));
  const check = () => {
    const gpu = Skia.gpu;
    if (!gpu.isAvailable) {
      fallback();
      return;
    }
    if (gpu.foreground === false) {
      // iOS holds all submissions while the app is inactive.
      started = performance.now();
      frame = requestAnimationFrame(check);
      return;
    }
    // A null entry omits a layer. A required ref may still be attaching.
    // Re-read the list in case a sheet adds or removes a layer during mount.
    pending.length = 0;
    try {
      for (const ref of canvases) {
        if (ref && !ref.current?.getStats().frames.presented) pending.push(ref);
      }
    } catch {
      fallback();
      return;
    }
    if (pending.length === 0) {
      onReady();
    } else if (performance.now() - started >= FIRST_FRAME_TIMEOUT_MS) {
      onFallback(pending);
    } else {
      frame = requestAnimationFrame(check);
    }
  };
  check();
  return () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
  };
};
