import React, {useCallback, useEffect, useMemo, useRef} from 'react';
import {PixelRatio, View} from 'react-native';
import type {LayoutChangeEvent} from 'react-native';
import {
  runOnJS,
  SharedValue,
  useAnimatedReaction,
} from 'react-native-reanimated';
import {useGPU} from 'react-native-skia';

import {captureViewImage} from './captureViewImage';
import {useNativeCardBackdrop} from './cardUnderlay';
import {prepareNativeCardBackdrop} from './nativeCardBackdropTexture';
import type {PreparedCardBackdrop} from './nativeCardBackdropTexture';

const CAPTURE_IDLE_MS = 200;
const CACHE_SIZE = 2;

const isCardSettled = (sheetY: number, expandedY: number, opacity: number) => {
  'worklet';
  return Math.abs(sheetY - expandedY) <= 0.5 && opacity >= 0.999;
};

interface Props {
  children: React.ReactNode;
  activeTab: number;
  requestedTab: number;
  sheetY: SharedValue<number>;
  cardOpacity: SharedValue<number>;
  expandedY: number;
}

// View capture runs on the UI thread. Wait for both sheet and card to settle
// and reuse two prepared textures during the Send/Receive transitions.
const NativeCardBackdrop: React.FC<Props> = ({
  children,
  activeTab,
  requestedTab,
  sheetY,
  cardOpacity,
  expandedY,
}) => {
  const backdrop = useNativeCardBackdrop();
  const pixelRatio = PixelRatio.get();
  const view = useRef<View>(null);
  const layout = useRef({width: 0, height: 0});
  // Textures belong to their GPU device. Discard them if it is replaced.
  const gpu = useGPU();
  const cache = useMemo(
    () => (gpu.isAvailable ? new Map<number, PreparedCardBackdrop>() : null),
    [gpu],
  );
  const generation = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ready = useRef(false);

  const cancelCapture = useCallback(() => {
    // Invalidate pending timers and any capture already awaiting completion.
    generation.current += 1;
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const scheduleCapture = useCallback(() => {
    cancelCapture();
    if (
      !cache ||
      !ready.current ||
      activeTab === 0 ||
      requestedTab !== activeTab
    ) {
      return;
    }
    const token = generation.current;
    timer.current = setTimeout(async () => {
      timer.current = null;
      const {width, height} = layout.current;
      if (
        token !== generation.current ||
        !view.current ||
        width <= 0 ||
        height <= 0 ||
        !isCardSettled(sheetY.value, expandedY, cardOpacity.value)
      ) {
        return;
      }
      try {
        const capture = await captureViewImage(view, {width, height});
        try {
          // A drag can start before the UI reaction reaches JS.
          if (
            token !== generation.current ||
            !isCardSettled(sheetY.value, expandedY, cardOpacity.value)
          ) {
            return;
          }
          // Graphite shares textures across threads. Record the blur here
          // and publish the finished texture without a UI worklet round trip.
          const prepared = prepareNativeCardBackdrop(
            capture.image,
            width,
            height,
            pixelRatio,
          );
          cache.delete(activeTab);
          cache.set(activeTab, prepared);
          if (cache.size > CACHE_SIZE) {
            cache.delete(cache.keys().next().value!);
          }
          // Let Skia release evicted textures when existing filters finish.
          backdrop.value = prepared;
        } finally {
          capture.dispose();
        }
      } catch {
        // A failed idle refresh leaves the last prepared frame available.
      }
    }, CAPTURE_IDLE_MS);
  }, [
    activeTab,
    requestedTab,
    cancelCapture,
    sheetY,
    cardOpacity,
    expandedY,
    pixelRatio,
    cache,
    backdrop,
  ]);

  const onReady = useCallback(
    (settled: boolean) => {
      ready.current = settled;
      if (settled) {
        scheduleCapture();
      } else {
        cancelCapture();
      }
    },
    [scheduleCapture, cancelCapture],
  );

  useAnimatedReaction(
    () =>
      activeTab !== 0 &&
      requestedTab === activeTab &&
      isCardSettled(sheetY.value, expandedY, cardOpacity.value),
    (settled, wasSettled) => {
      if (settled !== wasSettled) {
        runOnJS(onReady)(settled);
      }
    },
  );

  useEffect(() => {
    const cached = cache?.get(activeTab);
    backdrop.value = cached?.pixelRatio === pixelRatio ? cached : null;
    return () => {
      backdrop.value = null;
    };
  }, [activeTab, pixelRatio, backdrop, cache]);

  useEffect(() => {
    scheduleCapture();
    return cancelCapture;
  }, [scheduleCapture, cancelCapture]);

  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      layout.current = event.nativeEvent.layout;
      const {width, height} = layout.current;
      const cached = cache?.get(activeTab);
      if (cached && (cached.width !== width || cached.height !== height)) {
        cache?.delete(activeTab);
        backdrop.value = null;
      }
      scheduleCapture();
    },
    [activeTab, backdrop, cache, scheduleCapture],
  );

  return (
    <View ref={view} collapsable={false} onLayout={onLayout}>
      {children}
    </View>
  );
};

export default NativeCardBackdrop;
