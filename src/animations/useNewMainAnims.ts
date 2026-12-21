import {useEffect, useContext, useRef, useState} from 'react';
import {
  Extrapolation,
  interpolate,
  runOnJS,
  SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  withDelay,
} from 'react-native-reanimated';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {SHEET_TOP_RADIUS_RATIO} from '../components/GlassBottomSheet.tsx';
import {FADE_EASING, OPEN_MS} from './screenTransitions';

import {ScreenSizeContext} from '../context/screenSize';

const SPRING_BACK_ANIM_DURATION = 100;

// Bottom-corner radius of the folded top-half card, as a ratio of
// screen height.
export const CARD_FOLD_RADIUS_RATIO = 0.037;
// The same card's radius once it has shrunk down to a header.
export const CARD_HEADER_RADIUS_RATIO = 0.028;
const UNFOLD_SHEET_RATIO = 0.28;
const FOLD_SHEET_RATIO = 0.5;

export const getNewMainSheetPoints = (
  screenHeight: number,
  topInset: number,
) => {
  'worklet';
  const UNFOLD_SHEET_POINT = topInset + screenHeight * UNFOLD_SHEET_RATIO;
  const FOLD_SHEET_POINT = topInset + screenHeight * FOLD_SHEET_RATIO;
  return {
    // Fold/unfold commits at ~35% of the travel.
    SWIPE_TRIGGER_Y_RANGE:
      (FOLD_SHEET_POINT - UNFOLD_SHEET_POINT) * (0.15 / 0.23),
    UNFOLD_SHEET_POINT,
    FOLD_SHEET_POINT,
  };
};

interface SheetSnapConfig {
  mainSheetsTranslationY: SharedValue<number>;
  mainSheetsTranslationYStart: SharedValue<number>;
  folded: boolean;
  foldUnfold: (isFolded: boolean) => void;
  screenHeight: number;
  topInset: number;
}

// Shared drag/snap worklets for every surface that moves the sheet.
// `folded` is captured per render, so consumers rebuild gestures when it
// changes.
export const makeSheetSnapHandlers = (config: SheetSnapConfig) => {
  const {
    mainSheetsTranslationY,
    mainSheetsTranslationYStart,
    folded,
    foldUnfold,
    screenHeight,
    topInset,
  } = config;

  const {SWIPE_TRIGGER_Y_RANGE, UNFOLD_SHEET_POINT, FOLD_SHEET_POINT} =
    getNewMainSheetPoints(screenHeight, topInset);
  const UNFOLD_SNAP_POINT = UNFOLD_SHEET_POINT + SWIPE_TRIGGER_Y_RANGE;
  const FOLD_SNAP_POINT = FOLD_SHEET_POINT - SWIPE_TRIGGER_Y_RANGE;

  const settle = (isFolded: boolean) => {
    foldUnfold(isFolded);
  };

  // A finger can take over mid-animation. The last completed snap point
  // is then stale, so anchor every new drag to the visible sheet.
  const onDragStart = () => {
    'worklet';
    mainSheetsTranslationYStart.value = mainSheetsTranslationY.value;
  };

  const onDragUpdate = (translationY: number) => {
    'worklet';
    const y = translationY + mainSheetsTranslationYStart.value;
    if (y > UNFOLD_SHEET_POINT && y < FOLD_SHEET_POINT) {
      mainSheetsTranslationY.value = y;
    }
  };

  const onHandlerEnd = (e: {translationY: number; velocityY: number}) => {
    'worklet';
    const dragToss = 0.03;
    const y = e.translationY + mainSheetsTranslationYStart.value;
    let destSnapPoint = 0;
    if (y > UNFOLD_SHEET_POINT && y < FOLD_SHEET_POINT) {
      // A hard flick's toss can aim well past a snap point. Clamping keeps the
      // sheet inside its travel, which the Skia row canvas relies on to know
      // how far up rows can ever be drawn.
      destSnapPoint = Math.min(
        Math.max(y + e.velocityY * dragToss, UNFOLD_SHEET_POINT),
        FOLD_SHEET_POINT,
      );
    } else {
      destSnapPoint = folded ? UNFOLD_SHEET_POINT : FOLD_SHEET_POINT;
    }

    mainSheetsTranslationY.value = withSpring(destSnapPoint, {mass: 0.1});
    runOnJS(settle)(folded);
  };

  const onEndTrigger = (e: {translationY: number; velocityY: number}) => {
    'worklet';
    const y = e.translationY + mainSheetsTranslationYStart.value;
    if (folded) {
      if (y < UNFOLD_SNAP_POINT) {
        onHandlerEnd(e);
      } else {
        mainSheetsTranslationY.value = withTiming(FOLD_SHEET_POINT, {
          duration: SPRING_BACK_ANIM_DURATION,
        });
      }
    } else {
      if (y > FOLD_SNAP_POINT) {
        onHandlerEnd(e);
      } else {
        mainSheetsTranslationY.value = withTiming(UNFOLD_SHEET_POINT, {
          duration: SPRING_BACK_ANIM_DURATION,
        });
      }
    }
  };

  return {onDragStart, onDragUpdate, onEndTrigger};
};

// Height of the top half: folded it floats above the sheet; unfolded it
// extends underneath so the sheet corners reveal the gradient.
// NOTE: outputRange param of the interpolate creates gaps between top and
// bottom sections of the main screen
export const getNewMainTopHalfHeight = (
  sheetY: number,
  screenHeight: number,
  unfoldPoint: number,
  foldPoint: number,
) => {
  'worklet';
  return (
    sheetY -
    interpolate(
      sheetY,
      [unfoldPoint, foldPoint],
      [-screenHeight * SHEET_TOP_RADIUS_RATIO, 0],
      Extrapolation.CLAMP,
    )
  );
};

// The top-half card as the backdrop draws it at a sheet position.
export const getTopHalfCard = (
  sheetY: number,
  screenHeight: number,
  topInset: number,
) => {
  'worklet';
  const {UNFOLD_SHEET_POINT, FOLD_SHEET_POINT} = getNewMainSheetPoints(
    screenHeight,
    topInset,
  );
  return {
    height: getNewMainTopHalfHeight(
      sheetY,
      screenHeight,
      UNFOLD_SHEET_POINT,
      FOLD_SHEET_POINT,
    ),
    radius: interpolate(
      sheetY,
      [UNFOLD_SHEET_POINT, FOLD_SHEET_POINT],
      [0, screenHeight * CARD_FOLD_RADIUS_RATIO],
      Extrapolation.CLAMP,
    ),
  };
};

// Top-half card height when the sheet rests folded.
export const getFoldedTopHalfHeight = (
  screenHeight: number,
  topInset: number,
) => {
  const {UNFOLD_SHEET_POINT, FOLD_SHEET_POINT} = getNewMainSheetPoints(
    screenHeight,
    topInset,
  );
  return getNewMainTopHalfHeight(
    FOLD_SHEET_POINT,
    screenHeight,
    UNFOLD_SHEET_POINT,
    FOLD_SHEET_POINT,
  );
};

interface Props {
  isWalletsModalOpened: boolean;
  isTxDetailModalOpened: boolean;
  navigation: any;
}

export function useNewMainAnims(props: Props) {
  const {isWalletsModalOpened, isTxDetailModalOpened, navigation} = props;
  const insets = useSafeAreaInsets();

  const {height: SCREEN_HEIGHT} = useContext(ScreenSizeContext);

  const {UNFOLD_SHEET_POINT, FOLD_SHEET_POINT} = getNewMainSheetPoints(
    SCREEN_HEIGHT,
    insets.top,
  );

  const mainSheetsTranslationY = useSharedValue(FOLD_SHEET_POINT);
  const mainSheetsTranslationYStart = useSharedValue(FOLD_SHEET_POINT);
  const buttonOpacity = useSharedValue(0);
  const walletButtonOpacity = useSharedValue(0);
  const walletButtonAnimDuration = 200;
  const rotateArrowAnim = useSharedValue(0);

  const rotateArrow = () => {
    rotateArrowAnim.value = withTiming(isWalletsModalOpened ? 0 : 1, {
      duration: walletButtonAnimDuration,
    });
  };

  const animatedChartOpacity = useAnimatedStyle(() => {
    return {
      opacity: interpolate(
        mainSheetsTranslationY.value,
        [UNFOLD_SHEET_POINT, FOLD_SHEET_POINT],
        [0, 1],
      ),
    };
  });

  const animatedHeaderButtonOpacity = useAnimatedStyle(() => {
    return {
      opacity: buttonOpacity.value,
    };
  });

  const animatedWalletButtonOpacity = useAnimatedStyle(() => {
    return {
      opacity: walletButtonOpacity.value,
    };
  });

  const animatedWalletButtonArrowRotation = useAnimatedProps(() => {
    const spinIterpolation = interpolate(
      rotateArrowAnim.value,
      [0, 1],
      [270, 90],
    );
    return {
      transform: [{rotate: `${spinIterpolation}deg`}],
    };
  });

  const [preRendered, setPreRendered] = useState(false);
  const wasPreRendered = useRef(false);

  useEffect(() => {
    if (preRendered) {
      // Arriving on the screen: the same fade the other screens' headers use.
      // Coming back from a modal: the quicker fade timed against its close.
      const arriving = !wasPreRendered.current;
      wasPreRendered.current = true;
      const fadeIn = () =>
        arriving
          ? withTiming(1, {duration: OPEN_MS, easing: FADE_EASING})
          : withDelay(150, withTiming(1, {duration: 250}));

      if (isWalletsModalOpened || isTxDetailModalOpened) {
        buttonOpacity.value = withTiming(0, {duration: 150});
      } else {
        buttonOpacity.value = fadeIn();
      }

      if (isTxDetailModalOpened) {
        walletButtonOpacity.value = withTiming(0, {duration: 150});
      } else {
        walletButtonOpacity.value = fadeIn();
      }
    } else {
      wasPreRendered.current = false;
      buttonOpacity.value = 0;
      walletButtonOpacity.value = 0;
    }
  }, [
    isWalletsModalOpened,
    isTxDetailModalOpened,
    buttonOpacity,
    walletButtonOpacity,
    preRendered,
  ]);

  // Hide the header buttons when the OUTER Main route blurs (Settings, the
  // confirm flows...) so they can fade in on return. The shop presents
  // inside the Main stack and must NOT trigger this — the transition-driven
  // crossfade owns the header there. Keep synced with useMainLayout's delay.
  useEffect(() => {
    const parentNavigation = navigation.getParent();
    if (!parentNavigation) {
      return;
    }
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const show = () => {
      timeoutId = setTimeout(() => setPreRendered(true), 60);
    };
    const hide = () => {
      clearTimeout(timeoutId);
      setPreRendered(false);
      buttonOpacity.value = 0;
      walletButtonOpacity.value = 0;
    };
    if (parentNavigation.isFocused()) {
      show();
    }
    const unsubscribeFocus = parentNavigation.addListener('focus', show);
    const unsubscribeBlur = parentNavigation.addListener('blur', hide);
    return () => {
      unsubscribeFocus();
      unsubscribeBlur();
      clearTimeout(timeoutId);
    };
  }, [navigation, buttonOpacity, walletButtonOpacity]);

  return {
    mainSheetsTranslationY,
    mainSheetsTranslationYStart,
    walletButtonAnimDuration,
    rotateArrow,
    animatedChartOpacity,
    animatedHeaderButtonOpacity,
    animatedWalletButtonOpacity,
    animatedWalletButtonArrowRotation,
  };
}
