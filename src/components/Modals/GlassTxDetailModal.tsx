import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Image,
  Keyboard,
  Platform,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import Animated, {
  Extrapolation,
  interpolate,
  ReduceMotion,
  runOnJS,
  SharedValue,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {
  Canvas,
  ImageShader,
  LinearGradient as SkiaLinearGradient,
  Rect,
  RoundedRect,
  Shader,
  Skia,
  type SkImage,
  type SkRect,
  useCanvasRef,
  vec,
} from 'react-native-skia';

import {onFirstFrame, type CanvasHandle} from '../onFirstFrame';
import {useModalSnapshot} from './useModalSnapshot';
import {prepareTxGlass, txGlassShader} from './glassModalShader';
import {WalletCanvasesContext} from '../glassChromeFeeds';
import GlassTxDetailContent from './GlassTxDetailContent';
import {SHEET_BACKGROUND} from '../GlassTxRows';
import {useGlassTxRowLayer} from '../GlassTxRowLayer';
import {
  BORDER_GRADIENT_COLORS,
  BORDER_GRADIENT_POSITIONS,
} from '../LiquidGlassBackdrop';
import {IDisplayedTx} from '../../reducers/transaction';
import {ScreenSizeContext} from '../../context/screenSize';

const SWIPE_CARDS_ANIM_DURATION =
  Platform.OS === 'android' && Platform.Version <= 31
    ? 350
    : Platform.OS === 'android'
      ? 250
      : 200;

const DIM_COLOR = 'rgba(0, 0, 0, 0.25)';
// Let the native compositor fade the content under the page control without
// stacking live backdrop blurs over a moving scroll view.
const FADE_GRADIENT_COLORS = [
  'rgba(234, 235, 237, 0)',
  'rgba(234, 235, 237, 0.06)',
  'rgba(234, 235, 237, 0.36)',
  'rgba(234, 235, 237, 0.76)',
  'rgba(234, 235, 237, 0.98)',
];
const FADE_GRADIENT_LOCATIONS = [0, 0.35, 0.6, 0.8, 1];
// Time a close takes from the card's resting position — a tap outside, say.
// A close that starts partway down is scaled from this so it travels at the
// same speed rather than for the same time.
const CLOSE_ANIM_MS = 250;
// Clearance between the card's bottom edge and the top of the keyboard once
// the sheet has lifted for the label field. The card is opaque glass right to
// its rim, so it needs more than a hairline here or it reads as sitting on
// the keyboard rather than floating above it.
const KEYBOARD_GAP = 20;
// Android reports scroll offsets as rounded dp floats, so a hair above zero
// still counts as resting at the top for the dismiss hand-off.
const SCROLL_TOP_EPSILON = 0.5;
// Finger travel that hands a drag over to the dismiss. Deliberately short: at
// the content's top there is nothing to scroll down into (bounces are off), so
// the pull belongs to the sheet, and claiming it early is what gets in ahead of
// the scroller's own pan recognizer.
const DISMISS_PULL_SLOP = 6;
// A flick this fast closes the sheet however short it was — a quick short
// throw is a dismiss, and asking for the full travel every time is what makes
// a flick read as "it ignored me". dp per second.
const DISMISS_FLICK_VELOCITY = 900;
// Whether the dismiss can take the touch away from the content scroller, which
// decides whether the card can follow the finger at all.
//
// Android can: RNGH's orchestrator hands the touch over on demand, so the pull
// is tracked and the card is dragged. It also *must* — Android measures scroll
// deltas against the scroller's own moving frame, so a scroller left in the
// touch scrolls itself as the card slides away.
//
// UIKit offers nothing equivalent. Once UIScrollView's pan recognizes, it
// prevents our recognizer and the touch callbacks stop mid-drag; forcing the
// recognizer active is refused and fails it outright. Neither
// simultaneousWithExternalGesture nor Gesture.Native() reaches it — the latter
// only bridges RNGH's stand-in recognizer, never the scroller's real one. So
// iOS gets no stream to follow, and the dismiss commits on the trigger instead
// and lets the close animation carry it, exactly as the wallet's bottom sheet
// folds. That one fires once and needs nothing further, which is why the same
// pairing works there and cannot work here.
const CAN_CLAIM_TOUCH = Platform.OS === 'android';

interface Props {
  isOpened: boolean;
  close: () => void;
  transaction: IDisplayedTx;
  txsNum: number;
  setTransactionIndex: (txIndex: number) => void;
  swipeToPrevTx: () => void;
  swipeToNextTx: () => void;
  // Screen-covering view with collapsable={false} to snapshot as the glass
  // backdrop base.
  contentViewRef: React.RefObject<View | null>;
  // Position the wallet's recorded rows under the glass. Search passes
  // none of these because its native snapshot already includes its list.
  mainSheetsTranslationY?: SharedValue<number>;
  txListScrollY?: SharedValue<number>;
  listHeaderOffset?: SharedValue<number>;
  // Hide the wallet's copy from the first frame through the end of the exit.
  presented?: SharedValue<boolean>;
}

function GlassTxDetailModal(props: Props) {
  const {
    isOpened,
    close,
    transaction,
    txsNum,
    setTransactionIndex,
    swipeToPrevTx,
    swipeToNextTx,
    contentViewRef,
    mainSheetsTranslationY,
    txListScrollY,
    listHeaderOffset,
    presented,
  } = props;

  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);
  const insets = useSafeAreaInsets();
  const styles = useMemo(
    () => getStyles(SCREEN_WIDTH, SCREEN_HEIGHT),
    [SCREEN_WIDTH, SCREEN_HEIGHT],
  );

  // Card geometry (Apple Pay sheet proportions): one equal gap on the left,
  // right and bottom edges, like the iOS sheet. On Android the gap clears the
  // nav/gesture bar as well — iOS keeps the plain margin, since the home
  // indicator floats over the sheet there by design.
  const edgeMargin = Math.max(10, SCREEN_WIDTH * 0.03);
  const sideMargin = edgeMargin;
  const cardTop = SCREEN_HEIGHT * 0.43;
  const bottomMargin =
    edgeMargin + (Platform.OS === 'android' ? insets.bottom : 0);
  const cardWidth = SCREEN_WIDTH - 2 * sideMargin;
  const cardHeight = SCREEN_HEIGHT - cardTop - bottomMargin;
  const cornerRadius = Math.min(SCREEN_HEIGHT * 0.055, 48);
  const offscreenTy = SCREEN_HEIGHT - cardTop;

  const canvases = useContext(WalletCanvasesContext);
  const drawsRows = !!(
    mainSheetsTranslationY &&
    txListScrollY &&
    listHeaderOffset
  );

  const rowCanvas = useCanvasRef();
  const glassCanvas = useCanvasRef();
  const [failed, setFailed] = useState<CanvasHandle[] | null>(null);
  const entered = useRef(false);
  const idleOffset = useSharedValue(0);
  const rowLayer = useGlassTxRowLayer({
    mainSheetsTranslationY: mainSheetsTranslationY ?? idleOffset,
    txListScrollY: txListScrollY ?? idleOffset,
    listHeaderOffset: listHeaderOffset ?? idleOffset,
    enabled: drawsRows,
  });

  const prepareGlass = useCallback(
    (image: SkImage | null, bounds?: SkRect) =>
      prepareTxGlass(
        image,
        bounds,
        SCREEN_WIDTH,
        SCREEN_HEIGHT,
        SHEET_BACKGROUND,
        rowLayer,
      ),
    [SCREEN_WIDTH, SCREEN_HEIGHT, rowLayer],
  );
  // Search is native and must never sample the wallet underneath it.
  const {
    snapshot: glass,
    isMounted,
    release,
  } = useModalSnapshot(
    isOpened,
    contentViewRef,
    drawsRows ? canvases?.backdrop : undefined,
    undefined,
    prepareGlass,
  );
  const swipeTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  // Pagination handover: true between stepping the transaction and revealing
  // the content React rendered for it.
  const swapPending = useRef(false);
  const swapRaf = useRef<number | undefined>(undefined);
  const swapFallback = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  // One native transform moves the clipped glass, bezel and content.
  const ty = useSharedValue(offscreenTy);
  // Lift the entire card, keeping the scroll area intact.
  const kbShift = useSharedValue(0);
  // Content entrance: the glass arrives first, the content settles onto it a
  // beat later (0 = hidden/offset, 1 = resting).
  const contentIntro = useSharedValue(0);
  // Horizontal content slide between transactions; the glass never moves.
  const contentX = useSharedValue(0);
  // Gate held at 0 across a pagination handover: the content is parked
  // offscreen from the moment the transaction is stepped until the new tree
  // has actually been painted, so no half-rendered frame can slide in.
  const contentSwap = useSharedValue(1);
  // Scroll offset of the content ScrollView — the dismiss drag only arms at 0.
  const contentScrollY = useSharedValue(0);
  // Absolute finger position at the moment the dismiss drag armed, so a scroll
  // that runs past its top hands over without a jump. Deliberately NOT the
  // gesture's own translationY: that is measured from where the touch started,
  // which is above the hand-over point whenever the drag began as an upward
  // scroll — and iOS never rebases it, since only the automatic-activation
  // path resets a recognizer's translation.
  const dragOriginY = useSharedValue(0);
  // True once the dismiss pan has taken the touch stream (Android's manual
  // activation). The touch gates below only decide whether to hand a drag
  // over, so they must stop second-guessing a drag already in flight —
  // failing an ACTIVE pan skips onEnd and strands the card mid-pull.
  const dismissArmed = useSharedValue(false);
  // Touch origin for Android's manual activation below.
  const touchStartY = useSharedValue(0);
  const touchStartX = useSharedValue(0);
  // Where the content sat when a horizontal pan began (interrupted swipes).
  const contentXStart = useSharedValue(0);
  // True while a finger is in a horizontal pan — the swipe finalizer must not
  // yank content the user has re-grabbed.
  const horizontalActive = useSharedValue(false);
  // The content ScrollView is wrapped in a GestureDetector with this native
  // gesture: a bare reanimated ref has no RNGH handlerTag, so passing it to
  // simultaneousWithExternalGesture would be a silent no-op and the dismiss
  // drag could never arm over scrollable content.
  const nativeScrollGesture = useMemo(() => Gesture.Native(), []);

  useEffect(() => {
    if (!isMounted) {
      if (presented) presented.value = false;
      return;
    }
    if (isOpened) {
      if (entered.current) return;
      const enter = () => {
        entered.current = true;
        if (presented) presented.value = true;
        contentX.value = 0;
        contentSwap.value = 1;
        // Only show the static card after the missing layers have unmounted.
        if (failed) {
          ty.value = 0;
          contentIntro.value = 1;
          return;
        }
        ty.value = withSpring(0, {
          duration: 520,
          dampingRatio: 0.85,
          mass: 0.5,
          reduceMotion: ReduceMotion.Never,
        });
        contentIntro.value = 0;
        contentIntro.value = withDelay(100, withTiming(1, {duration: 320}));
      };
      if (failed) return enter();
      return onFirstFrame(
        [drawsRows ? rowCanvas : null, glass ? glassCanvas : null],
        enter,
        setFailed,
      );
    } else {
      // A close mid-handover must not leave the gate down for the next open.
      clearTimeout(swipeTimeout.current);
      clearTimeout(swapFallback.current);
      if (swapRaf.current !== undefined) {
        cancelAnimationFrame(swapRaf.current);
        swapRaf.current = undefined;
      }
      swapPending.current = false;
      let cancelled = false;
      const finishClose = () => {
        if (cancelled) return;
        if (presented) presented.value = false;
        ty.value = offscreenTy;
        release();
        setFailed(null);
        contentX.value = 0;
        contentSwap.value = 1;
        contentScrollY.value = 0;
        kbShift.value = 0;
      };
      if (!entered.current) return finishClose();
      entered.current = false;
      const closeMs = Math.round(
        (CLOSE_ANIM_MS * Math.max(0, offscreenTy - ty.value)) / offscreenTy,
      );
      // A gesture can interrupt the timing. Only a reopen (effect cleanup)
      // should prevent release of a sheet that has been dismissed.
      ty.value = withTiming(offscreenTy, {duration: closeMs}, () => {
        runOnJS(finishClose)();
      });
      return () => {
        cancelled = true;
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpened, isMounted, release, presented, drawsRows, glass, failed]);

  useEffect(() => {
    return () => {
      clearTimeout(swipeTimeout.current);
      clearTimeout(swapFallback.current);
      if (swapRaf.current !== undefined) {
        cancelAnimationFrame(swapRaf.current);
      }
    };
  }, []);

  useEffect(() => {
    // Subscribe only while the overlay is up: the component stays mounted
    // with the modal closed, and a keyboard elsewhere on the screen must not
    // animate the card.
    if (!isMounted) {
      return;
    }
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    // Never lift the card's top past the safe area.
    const maxLift = cardTop - insets.top;
    const showSub = Keyboard.addListener(showEvent, e => {
      if (!entered.current) return;
      const overlap = e.endCoordinates.height - bottomMargin + KEYBOARD_GAP;
      kbShift.value = withSpring(-Math.min(Math.max(overlap, 0), maxLift), {
        duration: 420,
        dampingRatio: 0.9,
        reduceMotion: ReduceMotion.Never,
      });
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      if (!entered.current) return;
      kbShift.value = withSpring(0, {
        duration: 420,
        dampingRatio: 0.9,
        reduceMotion: ReduceMotion.Never,
      });
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMounted, bottomMargin, cardTop, insets.top]);

  // Move only the sample window over the prepared backdrop. If a shader
  // frame arrives late, the native card still moves as a single unit.
  const sampleRect = useDerivedValue(() =>
    Skia.XYWHRect(
      -sideMargin,
      -cardTop - ty.value - kbShift.value,
      SCREEN_WIDTH,
      SCREEN_HEIGHT,
    ),
  );
  // Keep the Skia recording installed across transaction changes and exit.
  const glassLayer = useMemo(
    () =>
      glass ? (
        <Canvas
          ref={glassCanvas}
          style={StyleSheet.absoluteFill}
          pointerEvents="none">
          <Rect x={0} y={0} width={cardWidth} height={cardHeight}>
            <Shader
              source={txGlassShader}
              uniforms={{
                box: [0, 0, cardWidth, cardHeight],
                cornerR: cornerRadius,
                darken: 1,
              }}>
              <ImageShader
                image={glass}
                rect={sampleRect}
                fit="fill"
                tx="clamp"
                ty="clamp"
              />
            </Shader>
          </Rect>
          <RoundedRect
            x={0.6}
            y={0.6}
            width={cardWidth - 1.2}
            height={cardHeight - 1.2}
            r={cornerRadius - 0.6}
            style="stroke"
            strokeWidth={1.2}>
            <SkiaLinearGradient
              start={vec(0, 0)}
              end={vec(0, cardHeight)}
              colors={BORDER_GRADIENT_COLORS}
              positions={BORDER_GRADIENT_POSITIONS}
            />
          </RoundedRect>
        </Canvas>
      ) : null,
    [glass, glassCanvas, cardWidth, cardHeight, cornerRadius, sampleRect],
  );
  const dimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      ty.value,
      [0, offscreenTy],
      [1, 0],
      Extrapolation.CLAMP,
    ),
  }));

  const animateClose = useCallback(() => {
    Keyboard.dismiss();
    close();
  }, [close]);

  // Slide the newly committed content in from the entry side. Called only
  // once React has rendered the stepped transaction, and then deferred two
  // more frames so the native views for that tree are mounted and painted —
  // otherwise the spring would carry a half-built tree on screen and the
  // remaining rows would pop in mid-flight.
  const revealSwappedContent = useCallback(() => {
    if (!swapPending.current) {
      return;
    }
    swapPending.current = false;
    clearTimeout(swapFallback.current);
    if (swapRaf.current !== undefined) {
      cancelAnimationFrame(swapRaf.current);
    }
    swapRaf.current = requestAnimationFrame(() => {
      swapRaf.current = requestAnimationFrame(() => {
        swapRaf.current = undefined;
        contentSwap.value = 1;
        if (horizontalActive.value) {
          // The user re-grabbed during the handover; their gesture owns
          // contentX from here, so only lift the gate.
          return;
        }
        contentX.value = withSpring(0, {
          duration: 460,
          dampingRatio: 0.85,
          reduceMotion: ReduceMotion.Never,
        });
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Park the content offscreen on the entry side and gate it hidden BEFORE
  // stepping the transaction, so the swap itself — and every re-render that
  // trails it (scroll reset, per-tx explorer fetch) — happens while the
  // content is clipped by the card, never on screen. `revealSwappedContent`
  // brings it back once React has committed the new tree.
  const handOverTo = useCallback(
    (isPrev: boolean, step: () => void) => {
      // A reveal queued by a previous handover must not lift this one's gate.
      if (swapRaf.current !== undefined) {
        cancelAnimationFrame(swapRaf.current);
        swapRaf.current = undefined;
      }
      contentSwap.value = 0;
      contentX.value = isPrev ? -cardWidth : cardWidth;
      swapPending.current = true;
      // If the step turns out to be a no-op (the same object handed back) no
      // commit follows and the effect below never fires — reveal anyway
      // rather than leaving the content parked offscreen forever.
      clearTimeout(swapFallback.current);
      swapFallback.current = setTimeout(revealSwappedContent, 120);
      step();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cardWidth, revealSwappedContent],
  );

  // Once the old content has slid out, hand over to the stepped transaction.
  // Stepping only now keeps the outgoing transaction on screen for the whole
  // slide-out instead of hard-cutting it.
  const finishSwipe = useCallback(
    (isPrev: boolean) => {
      clearTimeout(swipeTimeout.current);
      swipeTimeout.current = setTimeout(() => {
        if (horizontalActive.value) {
          // The user re-grabbed the content mid-transition; their gesture's
          // own onEnd owns what happens next.
          return;
        }
        handOverTo(isPrev, isPrev ? swipeToPrevTx : swipeToNextTx);
      }, SWIPE_CARDS_ANIM_DURATION);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [swipeToPrevTx, swipeToNextTx, handOverTo],
  );

  // Pagination dots run the same slide-out/hand-over/slide-in as a swipe,
  // in the direction of the jump, so tapping one never hard-cuts.
  const goToTransaction = useCallback(
    (index: number) => {
      const current = transaction?.renderIndex ?? 0;
      if (index === current) {
        return;
      }
      const isPrev = index < current;
      clearTimeout(swipeTimeout.current);
      contentX.value = withTiming(isPrev ? cardWidth : -cardWidth, {
        duration: SWIPE_CARDS_ANIM_DURATION,
      });
      swipeTimeout.current = setTimeout(() => {
        handOverTo(isPrev, () => setTransactionIndex(index));
      }, SWIPE_CARDS_ANIM_DURATION);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transaction, setTransactionIndex, handOverTo, cardWidth],
  );

  // The commit that carries the stepped transaction is the signal that the
  // new content exists; effects run after it, child-first, so the content's
  // own scroll reset has already landed by the time this runs.
  useEffect(() => {
    revealSwappedContent();
  }, [transaction, revealSwappedContent]);

  const swipeTriggerHeightRange = SCREEN_HEIGHT * 0.15;
  const swipeTriggerWidthRange = SCREEN_WIDTH * 0.15;
  const isSwiperActive = txsNum > 1;

  const dismissKeyboard = useCallback(() => {
    Keyboard.dismiss();
  }, []);

  const panYGesture = useMemo(() => {
    const settle = (velocityY: number) => {
      'worklet';
      if (!dismissArmed.value) {
        return;
      }
      dismissArmed.value = false;
      if (
        ty.value > swipeTriggerHeightRange ||
        (ty.value > 0 && velocityY > DISMISS_FLICK_VELOCITY)
      ) {
        runOnJS(animateClose)();
      } else if (ty.value > 0) {
        ty.value = withSpring(0, {
          duration: 420,
          dampingRatio: 0.75,
          reduceMotion: ReduceMotion.Never,
        });
      }
    };

    const pan = Gesture.Pan()
      .simultaneousWithExternalGesture(nativeScrollGesture)
      .manualActivation(true)
      .onTouchesDown(e => {
        'worklet';
        touchStartY.value = e.allTouches[0].absoluteY;
        touchStartX.value = e.allTouches[0].absoluteX;
      })
      .onTouchesMove((e, manager) => {
        'worklet';
        const y = e.allTouches[0].absoluteY;
        const x = e.allTouches[0].absoluteX;
        if (dismissArmed.value) {
          ty.value = Math.max(0, y - dragOriginY.value);
          return;
        }
        if (contentScrollY.value > SCROLL_TOP_EPSILON) {
          touchStartY.value = y;
          touchStartX.value = x;
          return;
        }
        const dy = y - touchStartY.value;
        const dx = x - touchStartX.value;
        if (isSwiperActive && Math.abs(dx) > 15) {
          manager.fail();
        } else if (dy < -DISMISS_PULL_SLOP) {
          touchStartY.value = y;
          touchStartX.value = x;
        } else if (dy > DISMISS_PULL_SLOP && Math.abs(contentX.value) < 1) {
          if (!CAN_CLAIM_TOUCH) {
            manager.fail();
            runOnJS(dismissKeyboard)();
            runOnJS(animateClose)();
            return;
          }
          dragOriginY.value = y;
          dismissArmed.value = true;
          manager.activate();
          runOnJS(dismissKeyboard)();
        }
      });

    pan
      .onBegin(() => {
        'worklet';
        dismissArmed.value = false;
      })
      .onUpdate(e => {
        'worklet';
        if (!dismissArmed.value) {
          return;
        }
        ty.value = Math.max(0, e.absoluteY - dragOriginY.value);
      })
      .onEnd(e => {
        'worklet';
        settle(e.velocityY);
      })
      .onFinalize(() => {
        'worklet';
        settle(0);
      });
    return pan;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSwiperActive, swipeTriggerHeightRange, animateClose, dismissKeyboard]);

  const panXGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(isSwiperActive)
        .activeOffsetX([-15, 15])
        .failOffsetY([-15, 15])
        .onStart(() => {
          'worklet';
          horizontalActive.value = true;
          contentXStart.value = contentSwap.value === 0 ? 0 : contentX.value;
          contentX.value = contentXStart.value;
        })
        .onUpdate(e => {
          'worklet';
          if (ty.value === 0) {
            contentX.value = contentXStart.value + e.translationX;
          }
        })
        .onEnd(e => {
          'worklet';
          if (ty.value !== 0) {
            contentX.value = withSpring(0, {
              duration: 420,
              dampingRatio: 0.8,
              reduceMotion: ReduceMotion.Never,
            });
            return;
          }
          if (e.translationX > swipeTriggerWidthRange) {
            contentX.value = withTiming(cardWidth, {
              duration: SWIPE_CARDS_ANIM_DURATION,
            });
            runOnJS(finishSwipe)(true);
          } else if (e.translationX < -swipeTriggerWidthRange) {
            contentX.value = withTiming(-cardWidth, {
              duration: SWIPE_CARDS_ANIM_DURATION,
            });
            runOnJS(finishSwipe)(false);
          } else {
            contentX.value = withSpring(0, {
              duration: 420,
              dampingRatio: 0.8,
              reduceMotion: ReduceMotion.Never,
            });
          }
        })
        .onFinalize((_, success) => {
          'worklet';
          horizontalActive.value = false;
          if (!success && contentSwap.value !== 0 && contentX.value !== 0) {
            contentX.value = withSpring(0, {
              duration: 420,
              dampingRatio: 0.8,
              reduceMotion: ReduceMotion.Never,
            });
          }
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isSwiperActive, swipeTriggerWidthRange, cardWidth, finishSwipe],
  );

  const cardGestures = useMemo(
    () => Gesture.Simultaneous(panXGesture, panYGesture),
    [panXGesture, panYGesture],
  );

  const cardAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{translateY: ty.value + kbShift.value}],
    pointerEvents: isOpened && ty.value < offscreenTy ? 'auto' : 'none',
  }));

  const contentAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      {translateX: contentX.value},
      {translateY: (1 - contentIntro.value) * 14},
    ],
    opacity:
      contentIntro.value *
      contentSwap.value *
      interpolate(
        Math.abs(contentX.value),
        [0, cardWidth],
        [1, 0.3],
        Extrapolation.CLAMP,
      ),
  }));

  const activeBulletNum = (transaction?.renderIndex ?? 0) + 1;

  // iOS page-control pill: fixed at the card's bottom, does not slide with
  // the content. Max five dots with a sliding window over larger lists.
  const renderPagination = () => {
    if (txsNum <= 1) {
      return null;
    }
    const maxBulletsNum = 5;
    const bulletsNum = txsNum > maxBulletsNum ? maxBulletsNum : txsNum;

    const middleRightOffset =
      txsNum > maxBulletsNum ? Math.ceil(maxBulletsNum / 2) - 1 : 0;
    let leftOffset =
      activeBulletNum > maxBulletsNum - middleRightOffset
        ? activeBulletNum - maxBulletsNum + middleRightOffset
        : 0;
    if (activeBulletNum > txsNum - middleRightOffset) {
      leftOffset = txsNum - maxBulletsNum;
    }

    const dots = [];
    for (let i = 1 + leftOffset; i <= bulletsNum + leftOffset; i++) {
      dots.push(
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => goToTransaction(i - 1)}
          style={styles.dotTouch}
          key={`bullet-${i}`}>
          <View
            style={[
              styles.dot,
              i === activeBulletNum ? styles.dotActive : null,
            ]}
          />
        </TouchableOpacity>,
      );
    }

    return (
      <View style={styles.paginationWrap} pointerEvents="box-none">
        <View style={styles.paginationPill}>{dots}</View>
      </View>
    );
  };

  // Keep the area outside the card dismissible even during capture.
  const dismiss = (
    <TouchableOpacity
      style={StyleSheet.absoluteFill}
      activeOpacity={1}
      onPress={animateClose}
    />
  );
  if (!isMounted) {
    return isOpened ? <View style={styles.overlay}>{dismiss}</View> : null;
  }

  return (
    <View style={styles.overlay}>
      {rowLayer && !failed?.includes(rowCanvas) ? (
        <Canvas
          ref={rowCanvas}
          style={StyleSheet.absoluteFill}
          pointerEvents="none">
          {rowLayer}
        </Canvas>
      ) : null}
      <Animated.View style={[styles.dim, dimStyle]} pointerEvents="none" />

      {dismiss}

      <GestureDetector gesture={cardGestures}>
        <Animated.View
          style={[
            styles.card,
            {
              top: cardTop,
              left: sideMargin,
              width: cardWidth,
              height: cardHeight,
              borderRadius: cornerRadius,
            },
            cardAnimatedStyle,
          ]}>
          {failed?.includes(glassCanvas) ? null : glassLayer}
          <Animated.View style={[styles.cardContent, contentAnimatedStyle]}>
            <GlassTxDetailContent
              transaction={transaction}
              contentScrollY={contentScrollY}
              nativeScrollGesture={nativeScrollGesture}
            />
          </Animated.View>
          <LinearGradient
            pointerEvents="none"
            colors={FADE_GRADIENT_COLORS}
            locations={FADE_GRADIENT_LOCATIONS}
            style={styles.bottomFade}
          />
          {/* Chrome pinned to the card, outside the sliding content: the
              close button and the page control never move with pagination
              gestures. */}
          <TouchableOpacity style={styles.closeButton} onPress={animateClose}>
            <Image
              style={styles.closeIcon}
              source={require('../../assets/images/close.png')}
            />
          </TouchableOpacity>
          {renderPagination()}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const getStyles = (screenWidth: number, screenHeight: number) =>
  StyleSheet.create({
    overlay: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 10,
    },
    dim: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: DIM_COLOR,
    },
    card: {
      position: 'absolute',
      // Match the frost until Metal presents, or if capture was unavailable.
      backgroundColor: '#f4f5f6',
      overflow: 'hidden',
    },
    cardContent: {
      flex: 1,
    },
    closeButton: {
      position: 'absolute',
      top: screenHeight * 0.02,
      right: screenWidth * 0.05,
      height: screenHeight * 0.042,
      width: screenHeight * 0.042,
      borderRadius: screenHeight * 0.021,
      backgroundColor: 'rgba(120, 120, 128, 0.16)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    closeIcon: {
      opacity: 0.75,
    },
    bottomFade: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      width: '100%',
      height: screenHeight * 0.1,
    },
    paginationWrap: {
      position: 'absolute',
      bottom: screenHeight * 0.016,
      left: 0,
      width: '100%',
      flexDirection: 'row',
      justifyContent: 'center',
    },
    paginationPill: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: 'rgba(120, 120, 128, 0.16)',
      borderRadius: screenHeight * 0.014,
      height: screenHeight * 0.028,
      paddingHorizontal: screenHeight * 0.008,
    },
    dotTouch: {
      height: '100%',
      paddingHorizontal: screenHeight * 0.005,
      justifyContent: 'center',
      alignItems: 'center',
    },
    dot: {
      height: screenHeight * 0.0095,
      width: screenHeight * 0.0095,
      borderRadius: screenHeight * 0.00475,
      backgroundColor: 'rgba(60, 60, 67, 0.24)',
    },
    dotActive: {
      backgroundColor: '#ffffff',
    },
  });

// Memoized: NewMain re-renders on every store tick and the modal is always
// mounted; with stable props the closed modal skips reconciliation entirely.
export default React.memo(GlassTxDetailModal);
