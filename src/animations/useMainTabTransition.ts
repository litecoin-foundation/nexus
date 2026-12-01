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
import {MainTabHeaderOriginContext} from '../navigation/mainTabs';
import {useGlassWalletFeed} from '../components/glassChromeFeeds';
import {
  getFoldedTopHalfHeight,
  getNewMainSheetPoints,
  getNewMainTopHalfHeight,
} from './useNewMainAnims';
import {
  TAB_OPEN,
  TAB_CLOSE,
  tabGradientHeight,
  tabSurfaceOpacity,
} from './tabScreenTransitions';

export const useMainTabTransition = (
  targetHeight: SharedValue<number>,
  onClosed: () => void,
) => {
  const origin = useContext(MainTabHeaderOriginContext);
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
  const closeFrame = useRef<number | null>(null);
  const transition = useSharedValue(0);
  const morphFrom = useSharedValue(
    entryOrigin ?? getFoldedTopHalfHeight(height, insets.top),
  );
  const beneathCut = useSharedValue(0);
  const closeProgress = useSharedValue(0);
  const closeStart = useSharedValue(0);
  const closeEnd = useSharedValue(0);
  const [presented, setPresented] = useState(fromTab);
  const [canvasActive, setCanvasActive] = useState(fromTab);
  const [ownsHeader, setOwnsHeader] = useState(fromTab);

  const headerHeight = useDerivedValue(() =>
    beneathCut.value
      ? closeStart.value +
        (closeEnd.value - closeStart.value) * closeProgress.value
      : tabGradientHeight(
          transition.value,
          morphFrom.value,
          targetHeight.value,
          fromTab,
        ),
  );
  // The outgoing page covers the live wallet until expansion has completed.
  const surfaceOpacity = useDerivedValue(() =>
    fromTab || beneathCut.value ? 1 : tabSurfaceOpacity(transition.value),
  );

  useAnimatedReaction(
    () => transition.value >= 0.4,
    (owns, previous) => {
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
    }
  }, [morphFrom, transition, walletHeight]);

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
      focused.current = true;
      closing.current = false;
      if (beneathCut.value) {
        morphFrom.value = headerHeight.value;
        transition.value = 0;
      } else if (!entered.current) {
        morphFrom.value = entryOrigin ?? walletHeight();
      }
      entered.current = true;
      beneathCut.value = 0;
      setPresented(true);
      setCanvasActive(true);
      transition.value = withTiming(1, TAB_OPEN, finished => {
        if (finished) runOnJS(prepareWalletReturn)();
      });
      return () => {
        focused.current = false;
        cancel();
      };
    }, [
      beneathCut,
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
    closing.current = true;
    closeStart.value = headerHeight.value;
    closeEnd.value = walletHeight();
    closeProgress.value = 0;
    beneathCut.value = 1;
    setCanvasActive(false);
    setPresented(false);
    transition.value = withTiming(0, TAB_CLOSE);
    closeProgress.value = withTiming(1, TAB_CLOSE, finished => {
      if (finished) runOnJS(finishClose)();
    });
  }, [
    beneathCut,
    closeStart,
    closeEnd,
    closeProgress,
    headerHeight,
    walletHeight,
    transition,
    finishClose,
  ]);

  return {
    transition,
    headerHeight,
    surfaceOpacity,
    beneathCut,
    presented,
    canvasActive,
    ownsHeader,
    close,
    fromTab,
  };
};
