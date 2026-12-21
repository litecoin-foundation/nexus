import React, {useEffect, useContext, useMemo} from 'react';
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
import {useTranslation} from 'react-i18next';
import {BlurView} from 'expo-blur';
import {Canvas, Group, Picture, Rect, Skia} from 'react-native-skia';

import {useModalSnapshot} from './useModalSnapshot';
import {LiquidGlassModalSurface} from './LiquidGlassModalSurface';
import WalletTab from '../Tabs/WalletTab';
import {WalletCanvasesContext} from '../glassChromeFeeds';
import {SHEET_BACKGROUND} from '../GlassTxRows';
import {useGlassTxTitleElements} from '../GlassTxTitleRow';
import {useGlassTxRowOverlay} from '../glassTxRowOverlay';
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
}

const HORIZONTAL_MARGIN = 16;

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
}: Props) {
  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);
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

  const modalWidth = SCREEN_WIDTH - HORIZONTAL_MARGIN * 2;
  const modalHeight = SCREEN_HEIGHT * 0.195;
  const modalTop = gapInPixels + 4;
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

  const translateY = useSharedValue(0);
  const scale = useSharedValue(0.95);
  const modalOpacity = useSharedValue(0);
  const contentOpacity = useSharedValue(0);
  const backdropOpacity = useSharedValue(0);

  useEffect(() => {
    if (!isMounted) {
      return;
    }
    if (isOpened) {
      translateY.value = 0;
      scale.value = withSpring(1, {
        duration: 500,
        dampingRatio: 0.75,
        reduceMotion: ReduceMotion.Never,
      });
      modalOpacity.value = withTiming(1, {duration: 200});
      contentOpacity.value = withTiming(1, {duration: 300});
      backdropOpacity.value = withTiming(1, {duration: 250});
    } else {
      scale.value = withTiming(0.95, {duration: 200});
      modalOpacity.value = withTiming(0, {duration: 200});
      contentOpacity.value = withTiming(0, {duration: 150});
      backdropOpacity.value = withTiming(0, {duration: 200});
      const timer = setTimeout(() => {
        release();
        translateY.value = 0;
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [
    isOpened,
    isMounted,
    release,
    translateY,
    scale,
    modalOpacity,
    contentOpacity,
    backdropOpacity,
  ]);

  const animatedModalStyle = useAnimatedStyle(() => ({
    transform: [{translateY: translateY.value}, {scale: scale.value}],
    opacity: modalOpacity.value,
  }));
  const animatedContentStyle = useAnimatedStyle(() => ({
    opacity: contentOpacity.value,
  }));
  const animatedBackdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const panGesture = Gesture.Pan()
    .onUpdate(e => {
      if (e.translationY < 0) {
        translateY.value = e.translationY;
      }
    })
    .onEnd(e => {
      if (e.translationY < -(modalHeight * 0.25) || e.velocityY < -500) {
        translateY.value = withTiming(-modalHeight, {duration: 200});
        modalOpacity.value = withTiming(0, {duration: 200});
        contentOpacity.value = withTiming(0, {duration: 150});
        backdropOpacity.value = withTiming(0, {duration: 200});
        if (rotateWalletButtonArrow) {
          runOnJS(rotateWalletButtonArrow)();
        }
        runOnJS(close)();
      } else {
        translateY.value = withSpring(0, {duration: 400, dampingRatio: 0.8});
      }
    });

  const handleBackdropPress = () => {
    if (rotateWalletButtonArrow) {
      rotateWalletButtonArrow();
    }
    close();
  };

  const titleElements = useGlassTxTitleElements();

  // The chrome starts fading on the tap. Keep drawing its rows while
  // capture is pending, but leave the dim layer and modal out of the image.
  const rows = useGlassTxRowOverlay({
    mainSheetsTranslationY,
    txListScrollY,
    listHeaderOffset,
    enabled: (isOpened || isMounted) && showTxRows,
  });

  const rowLayer = rows.picture ? (
    <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
      <Group clip={rows.clip}>
        <Group transform={rows.transform}>
          <Picture picture={rows.picture} />
          <Rect rect={rows.tailRect} color={SHEET_BACKGROUND} />
        </Group>
      </Group>
      {titleElements ? (
        <Group clip={rows.sheetClip}>
          <Rect rect={rows.titleBandRect} color={SHEET_BACKGROUND} />
          <Group transform={rows.titleTransform}>{titleElements}</Group>
        </Group>
      ) : null}
    </Canvas>
  ) : null;

  if (!isMounted) {
    return rowLayer ? (
      <View style={styles.overlay} pointerEvents="none">
        {rowLayer}
      </View>
    ) : null;
  }

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      {rowLayer}

      {/* Backdrop */}
      <Animated.View
        style={[StyleSheet.absoluteFill, animatedBackdropStyle]}
        pointerEvents="box-none">
        <TouchableOpacity
          activeOpacity={1}
          style={[StyleSheet.absoluteFill, styles.backdrop]}
          onPress={handleBackdropPress}
        />
      </Animated.View>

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
          {snapshot ? (
            <LiquidGlassModalSurface
              snapshot={snapshot}
              snapshotBounds={snapshotBounds}
              left={HORIZONTAL_MARGIN}
              top={modalTop}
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
              <WalletTab
                colorStyle="White"
                walletName={t('main_wallet')}
                balance={balanceAmount}
                fiatBalance={fiatAmount}
                chartPercentage={chartPercentage}
                chartPercentageChange={String(chartPercentageChange)}
              />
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
