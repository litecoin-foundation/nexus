import {createContext, useCallback, useEffect, useRef, useState} from 'react';
import {runOnJS, useSharedValue, withTiming} from 'react-native-reanimated';
import type {CanvasRef} from 'react-native-skia';

import {onFirstFrame, type CanvasHandle} from '../components/onFirstFrame';

export const WalletCardCanvasContext =
  createContext<React.RefCallback<CanvasRef> | null>(null);

// The native sheet and the Skia transaction list must agree on which card
// owns the pixels. Keep the old one mounted until the UI has faded it out.
export const useWalletCardSwap = (requestedTab: number) => {
  const [displayedTab, setDisplayedTab] = useState(requestedTab);
  const cardSwapOpacity = useSharedValue(1);

  // Only wait for canvases mounted by this card. Receive and unavailable
  // trade cards are native, and a keypad may unmount while we're waiting.
  const canvases = useRef<CanvasHandle[]>([]);
  const cardCanvas = useCallback((canvas: CanvasRef | null) => {
    if (!canvas) return;
    const mounted = canvases.current;
    const ref = {current: canvas};
    mounted.push(ref);
    return () => {
      mounted.splice(mounted.indexOf(ref), 1);
    };
  }, []);

  useEffect(() => {
    if (displayedTab === requestedTab) {
      const reveal = () => {
        cardSwapOpacity.value = withTiming(1, {duration: 300});
      };
      if (!canvases.current.length) return reveal();
      return onFirstFrame(canvases.current, reveal, () => {
        // Keep the native controls usable even if a canvas cannot present.
        cardSwapOpacity.value = 1;
      });
    }

    // A newer tap may have arrived while the completion was queued on JS.
    let current = true;
    const swap = () => {
      if (current) setDisplayedTab(requestedTab);
    };
    cardSwapOpacity.value = withTiming(0, {duration: 150}, finished => {
      if (finished) runOnJS(swap)();
    });
    return () => {
      current = false;
    };
  }, [cardSwapOpacity, displayedTab, requestedTab]);

  return {displayedTab, cardSwapOpacity, cardCanvas};
};
