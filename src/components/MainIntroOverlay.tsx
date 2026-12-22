import React, {useContext, useEffect, useMemo} from 'react';
import {StyleSheet, View} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import FoldedSkinView from './FoldedSkinView';
import {SHEET_BACKGROUND} from './GlassTxRows';
import {SHEET_TOP_RADIUS_RATIO} from './GlassBottomSheet';
import {getNewMainSheetPoints} from '../animations/useNewMainAnims';
import {ScreenSizeContext} from '../context/screenSize';
import {WalletCanvasesContext} from './glassChromeFeeds';

// Empty skin of the folded Main screen, matching the lock screen's
// final frame. Mounts opaque under the nav cross-fade, then fades out
// (top half first) so the content appears to materialize in.
const REVEAL_TOP_DELAY_MS = 200;
const REVEAL_SHEET_STAGGER_MS = 120;
// Never leave the intro blocking touches if a surface cannot present.
const MAX_FIRST_FRAME_WAIT_MS = 600;
const REVEAL_FADE_MS = 380;

// Module flag rather than a route param: the Main stack doesn't forward
// route params to MainScreen, and the overlay must be known at the Main
// screen's very first render. The Auth screen requests the intro right
// before navigating; NewMain consumes it in its state initializer.
let introRequested = false;
export const requestMainIntro = () => {
  introRequested = true;
};
export const consumeMainIntro = () => {
  const requested = introRequested;
  introRequested = false;
  return requested;
};

interface Props {
  online: boolean;
  // The wallet rows are above the navigator. They fade in with this sheet.
  sheetOpacity: SharedValue<number>;
  onDone: () => void;
}

const MainIntroOverlay: React.FC<Props> = props => {
  const {online, sheetOpacity, onDone} = props;
  const canvases = useContext(WalletCanvasesContext);

  const insets = useSafeAreaInsets();
  const {height: SCREEN_HEIGHT} = useContext(ScreenSizeContext);

  const {FOLD_SHEET_POINT} = getNewMainSheetPoints(SCREEN_HEIGHT, insets.top);
  const styles = getStyles(SCREEN_HEIGHT, FOLD_SHEET_POINT);

  const topOpacity = useSharedValue(1);

  useEffect(() => {
    // Layout precedes Metal presentation. Let the actual wallet draw under
    // the skin, counting that work towards the normal intro delay.
    const started = performance.now();
    let frame: number;
    const reveal = () => {
      const elapsed = performance.now() - started;
      if (
        canvases &&
        elapsed < MAX_FIRST_FRAME_WAIT_MS &&
        (!canvases.backdrop.current?.getStats().frames.presented ||
          !canvases.rows.current?.getStats().frames.presented)
      ) {
        frame = requestAnimationFrame(reveal);
        return;
      }
      const delay = Math.max(0, REVEAL_TOP_DELAY_MS - elapsed);
      const fade = {duration: REVEAL_FADE_MS, easing: Easing.out(Easing.quad)};
      topOpacity.value = withDelay(delay, withTiming(0, fade));
      sheetOpacity.value = withDelay(
        delay + REVEAL_SHEET_STAGGER_MS,
        withTiming(0, fade, finished => {
          if (finished) runOnJS(onDone)();
        }),
      );
    };
    frame = requestAnimationFrame(reveal);
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimation(topOpacity);
      cancelAnimation(sheetOpacity);
    };
  }, [canvases, onDone, sheetOpacity, topOpacity]);

  const topStyle = useAnimatedStyle(() => ({opacity: topOpacity.value}));
  const sheetStyle = useAnimatedStyle(() => ({opacity: sheetOpacity.value}));

  // Block taps on the invisible content beneath: the responder claim
  // covers RN touchables, and the no-op gesture makes this view RNGH's
  // touch target on Android.
  const blockGesture = useMemo(() => Gesture.Tap(), []);

  return (
    <GestureDetector gesture={blockGesture}>
      <View style={styles.overlay} onStartShouldSetResponder={() => true}>
        <Animated.View style={[StyleSheet.absoluteFill, topStyle]}>
          <FoldedSkinView online={online} />
        </Animated.View>
        <Animated.View style={[styles.sheet, sheetStyle]} />
      </View>
    </GestureDetector>
  );
};

const getStyles = (screenHeight: number, foldSheetPoint: number) => {
  const sheetRadius = screenHeight * SHEET_TOP_RADIUS_RATIO;
  return StyleSheet.create({
    overlay: {
      ...StyleSheet.absoluteFillObject,
      // Covers the wallet content below the glass modals.
      zIndex: 5,
    },
    sheet: {
      position: 'absolute',
      top: foldSheetPoint,
      left: 0,
      right: 0,
      // Extends past the screen bottom so only the top corners round.
      height: screenHeight - foldSheetPoint + sheetRadius * 2,
      borderTopLeftRadius: sheetRadius,
      borderTopRightRadius: sheetRadius,
      backgroundColor: SHEET_BACKGROUND,
    },
  });
};

export default React.memo(MainIntroOverlay);
