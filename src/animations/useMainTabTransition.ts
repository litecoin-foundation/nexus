import {useCallback, useContext, useEffect, useRef, useState} from 'react';
import {useFocusEffect} from '@react-navigation/native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {
  cancelAnimation,
  runOnJS,
  useAnimatedReaction,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import {ScreenSizeContext} from '../context/screenSize';
import {
  MainTabHeaderOriginContext,
  MainTabSlideContext,
} from '../navigation/mainTabs';
import {useGlassWalletFeed} from '../components/glassChromeFeeds';
import {
  getFoldedTopHalfHeight,
  getNewMainSheetPoints,
  getNewMainTopHalfHeight,
} from './useNewMainAnims';
import {
  TAB_OPEN,
  TAB_CLOSE,
  TAB_SWITCH,
  tabGradientHeight,
  tabSurfaceOpacity,
} from './tabScreenTransitions';

export const useMainTabTransition = (
  targetHeight: SharedValue<number>,
  onClosed: () => void,
  ready = true,
) => {
  const origin = useContext(MainTabHeaderOriginContext);
  const slide = useContext(MainTabSlideContext);
  const sliding = !!slide;
  const waitingForFeed = sliding && (!slide.progress || !ready);
  const entryOrigin = useRef(origin).current;
  const fromTab = entryOrigin !== null;
  const {height} = useContext(ScreenSizeContext);
  const insets = useSafeAreaInsets();
  const wallet = useGlassWalletFeed();
  const walletRef = useRef(wallet);
  walletRef.current = wallet;
  const onClosedRef = useRef(onClosed);
  onClosedRef.current = onClosed;
  const focused = useRef(false);
  const entered = useRef(false);
  const closing = useRef(false);
  const backRequested = useRef(false);
  const closeFrame = useRef<number | null>(null);
  const transition = useSharedValue(0);
  const morphFrom = useSharedValue(
    entryOrigin ?? getFoldedTopHalfHeight(height, insets.top),
  );
  const directEntry = useSharedValue(fromTab);
  const returning = useSharedValue(false);
  const closeProgress = useSharedValue(0);
  const closeStart = useSharedValue(0);
  const closeEnd = useSharedValue(0);
  const [presented, setPresented] = useState(true);
  const [ownsHeader, setOwnsHeader] = useState(fromTab);

  const headerHeight = useDerivedValue(() =>
    returning.value
      ? tabGradientHeight(
          1 - closeProgress.value,
          closeEnd.value,
          closeStart.value,
        )
      : tabGradientHeight(
          transition.value,
          morphFrom.value,
          targetHeight.value,
          directEntry.value,
        ),
  );
  // Reveal the live wallet before popping, including on a scrubbed Back.
  const surfaceOpacity = useDerivedValue(() =>
    directEntry.value && !returning.value
      ? 1
      : tabSurfaceOpacity(transition.value),
  );

  useAnimatedReaction(
    () => transition.value >= 0.4,
    (owns, previous) => {
      // Tab-to-tab entry already covers the wallet. Its initial zero progress
      // is not a swipe back and must not hand the header to the wallet briefly.
      if (previous === null && !owns) return;
      if (owns !== previous) runOnJS(setOwnsHeader)(owns);
    },
    [transition],
  );

  const walletHeight = useCallback(() => {
    const {UNFOLD_SHEET_POINT, FOLD_SHEET_POINT} = getNewMainSheetPoints(
      height,
      insets.top,
    );
    return walletRef.current
      ? getNewMainTopHalfHeight(
          walletRef.current.mainSheetsTranslationY.value,
          height,
          UNFOLD_SHEET_POINT,
          FOLD_SHEET_POINT,
        )
      : getFoldedTopHalfHeight(height, insets.top);
  }, [height, insets.top]);

  const prepareWalletReturn = useCallback(() => {
    if (focused.current && !closing.current && transition.value === 1) {
      morphFrom.value = walletHeight();
      directEntry.value = false;
    }
  }, [directEntry, morphFrom, transition, walletHeight]);

  const cancel = useCallback(() => {
    cancelAnimation(transition);
    cancelAnimation(closeProgress);
    if (closeFrame.current !== null) {
      cancelAnimationFrame(closeFrame.current);
      closeFrame.current = null;
    }
  }, [transition, closeProgress]);

  useFocusEffect(
    useCallback(() => {
      // Start when the page, the outgoing controls and the glass have
      // all received the same clock, even on a cold mount.
      if (waitingForFeed) return;
      focused.current = true;
      closing.current = false;
      const arrival = directEntry.value ? TAB_SWITCH : TAB_OPEN;
      if (returning.value) {
        morphFrom.value = headerHeight.value;
        transition.value = 0;
      } else if (!entered.current) {
        morphFrom.value = entryOrigin ?? walletHeight();
      }
      entered.current = true;
      returning.value = false;
      setPresented(true);
      transition.value = withTiming(1, arrival, finished => {
        if (finished) runOnJS(prepareWalletReturn)();
      });
      return () => {
        focused.current = false;
        backRequested.current = false;
        cancel();
      };
    }, [
      returning,
      directEntry,
      waitingForFeed,
      cancel,
      entryOrigin,
      headerHeight,
      morphFrom,
      transition,
      walletHeight,
      prepareWalletReturn,
    ]),
  );

  useEffect(() => cancel, [cancel]);

  const finishClose = useCallback(() => {
    if (!focused.current || !closing.current) return;
    closeFrame.current = requestAnimationFrame(() => {
      closeFrame.current = null;
      if (focused.current && closing.current) onClosedRef.current();
    });
  }, []);

  const close = useCallback(() => {
    if (!focused.current || closing.current) return;
    if (sliding) {
      backRequested.current = true;
      return;
    }
    closing.current = true;
    closeStart.value = headerHeight.value;
    closeEnd.value = walletHeight();
    closeProgress.value = 0;
    returning.value = true;
    setPresented(false);
    transition.value = withTiming(0, TAB_CLOSE);
    closeProgress.value = withTiming(1, TAB_CLOSE, finished => {
      if (finished) runOnJS(finishClose)();
    });
  }, [
    returning,
    sliding,
    closeStart,
    closeEnd,
    closeProgress,
    headerHeight,
    walletHeight,
    transition,
    finishClose,
  ]);

  useEffect(() => {
    if (!sliding && backRequested.current) {
      backRequested.current = false;
      close();
    }
  }, [sliding, close]);

  return {
    transition,
    headerHeight,
    surfaceOpacity,
    presented,
    ownsHeader,
    close,
    fromTab,
  };
};
