import {useEffect, useState} from 'react';
import {runOnJS, useSharedValue, withTiming} from 'react-native-reanimated';

// The native sheet and the Skia transaction list must agree on which card
// owns the pixels. Keep the old one mounted until the UI has faded it out.
export const useWalletCardSwap = (requestedTab: number) => {
  const [displayedTab, setDisplayedTab] = useState(requestedTab);
  const cardSwapOpacity = useSharedValue(1);

  useEffect(() => {
    if (displayedTab === requestedTab) {
      cardSwapOpacity.value = withTiming(1, {duration: 300});
      return;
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

  return {displayedTab, cardSwapOpacity};
};
