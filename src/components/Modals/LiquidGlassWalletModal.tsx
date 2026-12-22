import React, {useEffect, useContext, useMemo, useRef, useState} from 'react';
import {View, StyleSheet, TouchableOpacity} from 'react-native';
import Animated, {
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  ReduceMotion,
  runOnJS,
} from 'react-native-reanimated';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import {useHeaderHeight} from '@react-navigation/elements';
import {useTranslation} from 'react-i18next';
import {BlurView} from 'expo-blur';
import {Canvas, Skia, useCanvasRef} from 'react-native-skia';

import {onFirstFrame, type CanvasHandle} from '../onFirstFrame';
import {useModalSnapshot} from './useModalSnapshot';
import {LiquidGlassModalSurface} from './LiquidGlassModalSurface';
import WalletTab from '../Tabs/WalletTab';
import {WalletCanvasesContext} from '../glassChromeFeeds';
import {useGlassTxRowLayer} from '../GlassTxRowLayer';
import {useAppSelector} from '../../store/hooks';
import {satsToSubunitSelector} from '../../reducers/settings';
import {fiatValueSelector} from '../../reducers/ticker';
import {chartPercentageChangeSelector} from '../../reducers/chart';
import {ScreenSizeContext} from '../../context/screenSize';

interface Props {
  isOpened: boolean;
  close: () => void;
  gapInPixels: number;
  rotateWalletButtonArrow?: () => void;
  contentViewRef?: React.RefObject<View | null>;
  // Place the chrome's recorded row picture, as its own canvas does.
  mainSheetsTranslationY: SharedValue<number>;
  txListScrollY: SharedValue<number>;
  listHeaderOffset: SharedValue<number>;
  // Mirrors the chrome's showTxList: the tx list only exists on the wallet
  // tab, so on any other tab there is nothing behind us to redraw.
  showTxRows: boolean;
  presented?: SharedValue<boolean>;
}

const HORIZONTAL_MARGIN = 16;

// Subscribe to wallet data only while visible. Balance and price updates
// need not rebuild the gesture or touch the Skia scene.
const WalletSummary = React.memo(function WalletSummary() {
  const {t} = useTranslation('main');

  const totalBalance = useAppSelector(state => state.balance.totalBalance);
  const convertToSubunit = useAppSelector(state =>
    satsToSubunitSelector(state),
  );
  const balanceAmount = convertToSubunit(totalBalance);
  const calculateFiatAmount = useAppSelector(state => fiatValueSelector(state));
  const fiatAmount = calculateFiatAmount(totalBalance);
  const chartPercentageChange = useAppSelector(state =>
    chartPercentageChangeSelector(state),
  );
  const chartPercentage = chartPercentageChange
    ? Number(
        chartPercentageChange.substring(0, chartPercentageChange.length - 1),
      )
    : 0;

  return (
    <WalletTab
      colorStyle="White"
      walletName={t('main_wallet')}
      balance={balanceAmount}
      fiatBalance={fiatAmount}
      chartPercentage={chartPercentage}
      chartPercentageChange={String(chartPercentageChange)}
    />
  );
});

export default function LiquidGlassWalletModal({
  isOpened,
  close,
  gapInPixels,
  rotateWalletButtonArrow,
  contentViewRef,
  mainSheetsTranslationY,
  txListScrollY,
  listHeaderOffset,
  showTxRows,
  presented,
}: Props) {
  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);
  const modalWidth = SCREEN_WIDTH - HORIZONTAL_MARGIN * 2;
  const modalHeight = SCREEN_HEIGHT * 0.195;
  // An immediate tap can arrive before MainHeader measures its pill.
  const headerHeight = useHeaderHeight();
  const modalTop = (gapInPixels || headerHeight) + 4;
  const cornerRadius = SCREEN_HEIGHT * 0.025;

  const canvases = useContext(WalletCanvasesContext);
  const crop = useMemo(
    () => Skia.XYWHRect(HORIZONTAL_MARGIN, modalTop, modalWidth, modalHeight),
    [modalTop, modalWidth, modalHeight],
  );
  const {snapshot, snapshotBounds, isMounted, release} = useModalSnapshot(
    isOpened,
    contentViewRef,
    canvases?.backdrop,
    crop,
  );

  const rowCanvas = useCanvasRef();
  const glassCanvas = useCanvasRef();
  const [failed, setFailed] = useState<CanvasHandle[] | null>(null);
  const entered = useRef(false);
  const translateY = useSharedValue(0);
  const dragOrigin = useSharedValue(0);
  const scale = useSharedValue(0.95);
  const modalOpacity = useSharedValue(0);
  const contentOpacity = useSharedValue(0);
  const backdropOpacity = useSharedValue(0);

  useEffect(() => {
    if (!isMounted) {
      return;
    }
    if (isOpened) {
      if (entered.current) return;
      const enter = () => {
        entered.current = true;
        // The original rows sit above the navigator and would cover the
        // modal if kept visible after a failed handoff.
        if (presented) presented.value = true;
        if (failed) {
          translateY.value = 0;
          scale.value = 1;
          modalOpacity.value = 1;
          contentOpacity.value = 1;
          backdropOpacity.value = 1;
          return;
        }
        translateY.value = withSpring(0, {duration: 400, dampingRatio: 0.8});
        scale.value = withSpring(1, {
          duration: 500,
          dampingRatio: 0.75,
          reduceMotion: ReduceMotion.Never,
        });
        modalOpacity.value = withTiming(1, {duration: 200});
        contentOpacity.value = withTiming(1, {duration: 300});
        backdropOpacity.value = withTiming(1, {duration: 250});
      };
      if (failed) return enter();
      return onFirstFrame(
        [showTxRows ? rowCanvas : null, snapshot ? glassCanvas : null],
        enter,
        setFailed,
      );
    }

    // Retain the snapshot until the fade finishes. A reopen can overtake
    // the UI thread's completion callback while it waits in the JS queue.
    let cancelled = false;
    const finishClose = () => {
      if (cancelled) return;
      if (presented) presented.value = false;
      release();
      setFailed(null);
      translateY.value = 0;
    };
    if (!entered.current) return finishClose();
    entered.current = false;
    scale.value = withTiming(0.95, {duration: 200});
    contentOpacity.value = withTiming(0, {duration: 150});
    backdropOpacity.value = withTiming(0, {duration: 200});
    modalOpacity.value = withTiming(0, {duration: 200}, finished => {
      if (finished) runOnJS(finishClose)();
    });
    return () => {
      cancelled = true;
    };
  }, [
    isOpened,
    isMounted,
    release,
    presented,
    showTxRows,
    snapshot,
    failed,
    rowCanvas,
    glassCanvas,
    translateY,
    scale,
    modalOpacity,
    contentOpacity,
    backdropOpacity,
  ]);

  const animatedModalStyle = useAnimatedStyle(() => ({
    transform: [{translateY: translateY.value}, {scale: scale.value}],
    opacity: modalOpacity.value,
    pointerEvents: isOpened && modalOpacity.value > 0 ? 'auto' : 'none',
  }));
  const animatedContentStyle = useAnimatedStyle(() => ({
    opacity: contentOpacity.value,
  }));
  const animatedBackdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const panGesture = Gesture.Pan()
    .onStart(() => {
      // A re-grab during the return spring starts at the visible position.
      dragOrigin.value = translateY.value;
      translateY.value = dragOrigin.value;
    })
    .onUpdate(e => {
      translateY.value = Math.min(0, dragOrigin.value + e.translationY);
    })
    .onEnd(e => {
      if (translateY.value < -(modalHeight * 0.25) || e.velocityY < -500) {
        translateY.value = withTiming(-modalHeight, {duration: 200});
        if (rotateWalletButtonArrow) {
          runOnJS(rotateWalletButtonArrow)();
        }
        runOnJS(close)();
      } else {
        translateY.value = withSpring(0, {duration: 400, dampingRatio: 0.8});
      }
    })
    .onFinalize((_, success) => {
      if (!success && translateY.value !== 0) {
        translateY.value = withSpring(0, {duration: 400, dampingRatio: 0.8});
      }
    });

  const handleBackdropPress = () => {
    if (rotateWalletButtonArrow) {
      rotateWalletButtonArrow();
    }
    close();
  };

  // Warm the replacement rows during capture. The chrome stays visible
  // until both surfaces can take over, including a cold Metal launch.
  const rows = useGlassTxRowLayer({
    mainSheetsTranslationY,
    txListScrollY,
    listHeaderOffset,
    enabled: (isOpened || isMounted) && showTxRows,
  });
  const rowLayer =
    rows && !failed?.includes(rowCanvas) ? (
      <Canvas
        ref={rowCanvas}
        style={StyleSheet.absoluteFill}
        pointerEvents="none">
        {rows}
      </Canvas>
    ) : null;

  // Keep dismissal outside the fading layer. Even before capture finishes,
  // a tap must cancel the opening rather than reach the wallet underneath.
  const dismiss = (
    <TouchableOpacity
      activeOpacity={1}
      style={StyleSheet.absoluteFill}
      onPress={handleBackdropPress}
    />
  );
  if (!isMounted) {
    return isOpened ? (
      <View style={styles.overlay} pointerEvents="box-none">
        {rowLayer}
        {dismiss}
      </View>
    ) : null;
  }

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      {rowLayer}

      {/* Backdrop */}
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          styles.backdrop,
          animatedBackdropStyle,
        ]}
        pointerEvents="none"
      />
      {dismiss}

      {/* Liquid-glass modal */}
      <GestureDetector gesture={panGesture}>
        <Animated.View
          style={[
            styles.modalContainer,
            {
              top: modalTop,
              left: HORIZONTAL_MARGIN,
              width: modalWidth,
              height: modalHeight,
              borderRadius: cornerRadius,
            },
            animatedModalStyle,
          ]}>
          {snapshot && !failed?.includes(glassCanvas) ? (
            <LiquidGlassModalSurface
              canvasRef={glassCanvas}
              snapshot={snapshot}
              snapshotBounds={snapshotBounds}
              left={HORIZONTAL_MARGIN}
              top={snapshotBounds?.y ?? modalTop}
              width={modalWidth}
              height={modalHeight}
              cornerRadius={cornerRadius}
            />
          ) : (
            <BlurView
              pointerEvents="none"
              tint="light"
              intensity={24}
              style={StyleSheet.absoluteFill}
            />
          )}

          {/* Content on the glass surface */}
          <Animated.View
            style={[
              styles.content,
              {padding: SCREEN_HEIGHT * 0.025},
              animatedContentStyle,
            ]}>
            <View style={styles.walletTabContainer}>
              <WalletSummary />
            </View>
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
  },
  backdrop: {
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
  },
  modalContainer: {
    position: 'absolute',
    overflow: 'hidden',
  },
  content: {
    flex: 1,
    justifyContent: 'space-between',
  },
  walletTabContainer: {
    width: '100%',
  },
  buttonContainer: {
    width: '100%',
  },
});
