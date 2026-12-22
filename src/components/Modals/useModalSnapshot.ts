import {useCallback, useEffect, useState, type RefObject} from 'react';
import type {View} from 'react-native';
import {
  Skia,
  useGPU,
  type CanvasRef,
  type SkImage,
  type SkRect,
} from 'react-native-skia';

import {captureViewImage, type ViewCapture} from '../captureViewImage';

type ModalCapture = ViewCapture & {bounds?: SkRect};

// A canvas snapshot stays on the Skia device and includes its Metal content.
// Bounds are in screen points, even though the texture is in device pixels.
const captureBackdrop = (canvas: CanvasRef, crop?: SkRect): ModalCapture => {
  const {width, height} = canvas.size;
  if (!(width > 0 && height > 0)) throw new Error('Backdrop has no layout');
  const bounds = crop ?? Skia.XYWHRect(0, 0, width, height);
  const image = canvas.makeImageSnapshot(crop);
  return {image, bounds, dispose: () => image.dispose()};
};

// Capture before mounting the overlay, otherwise its dim layer is in the
// snapshot. Keep it through the exit animation so a reopen can reuse it.
export const useModalSnapshot = (
  open: boolean,
  viewRef?: RefObject<View | null>,
  backdropRef?: RefObject<CanvasRef | null>,
  crop?: SkRect,
  prepare?: (image: SkImage | null, bounds?: SkRect) => Promise<SkImage>,
) => {
  const gpu = useGPU();
  const [capture, setCapture] = useState<{
    gpu: typeof gpu;
    result: ModalCapture | null;
  }>();
  const isMounted = capture !== undefined;
  // The original view is covered now. If the device is replaced, draw the
  // fallback until the next presentation instead of capturing the modal.
  const current = capture?.gpu === gpu ? capture.result : null;
  const release = useCallback(() => setCapture(undefined), []);

  useEffect(() => {
    if (!open || isMounted) {
      return;
    }
    let cancelled = false;
    const frame = requestAnimationFrame(async () => {
      let result: ModalCapture | null = null;
      if (gpu.isAvailable && backdropRef?.current) {
        try {
          result = captureBackdrop(backdropRef.current, crop);
        } catch (error) {
          if (__DEV__) console.warn('Wallet canvas capture failed', error);
        }
      }
      // Search and Shop have native backdrops. Also use the view if the
      // wallet canvas was not ready or could not allocate its snapshot.
      if (!result && gpu.isAvailable && viewRef?.current) {
        try {
          result = await captureViewImage(viewRef);
        } catch (error) {
          if (__DEV__) console.warn('Modal view capture failed', error);
        }
      }
      // A prepared texture replaces the source. Keep the capture alive
      // through the offscreen flush, even if the presentation is cancelled.
      if (!cancelled && prepare && gpu.isAvailable) {
        const source = result;
        try {
          const image = await prepare(source?.image ?? null, source?.bounds);
          result = {image, dispose: () => image.dispose()};
        } catch (error) {
          if (__DEV__) console.warn('Modal texture preparation failed', error);
          result = null;
        } finally {
          source?.dispose();
        }
      }
      if (cancelled) {
        result?.dispose();
        return;
      }
      setCapture({gpu, result});
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [open, isMounted, viewRef, backdropRef, crop, gpu, prepare]);

  // Release after the canvas has left the tree, never in a state updater.
  useEffect(() => {
    return () => current?.dispose();
  }, [current]);

  return {
    isMounted,
    snapshot: current?.image ?? null,
    snapshotBounds: current?.bounds,
    release,
  };
};
