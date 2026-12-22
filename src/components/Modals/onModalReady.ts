import type {RefObject} from 'react';
import type {CanvasRef} from 'react-native-skia';

// Layout alone doesn't mean Metal has presented the first frame. Both
// canvases mount with the modal. A null ref means that layer isn't needed
// (native list or fallback). A lost surface must never block the controls.
const MAX_FIRST_FRAME_WAIT_MS = 250;

export const onModalReady = (
  canvases: RefObject<CanvasRef | null>[],
  enter: () => void,
) => {
  const started = performance.now();
  const check = () => {
    if (
      performance.now() - started < MAX_FIRST_FRAME_WAIT_MS &&
      canvases.some(ref => ref.current?.getStats().frames.presented === 0)
    ) {
      frame = requestAnimationFrame(check);
      return;
    }
    enter();
  };
  let frame = requestAnimationFrame(check);
  return () => cancelAnimationFrame(frame);
};
