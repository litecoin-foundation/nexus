import React, {useEffect, useContext} from 'react';
import {Platform, StyleSheet, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {
  Gesture,
  GestureDetector,
  PanGesture,
} from 'react-native-gesture-handler';
import Animated, {
  SharedValue,
  useAnimatedStyle,
  withTiming,
} from 'react-native-reanimated';

import {ScreenSizeContext} from '../context/screenSize';
import CustomSafeAreaView from '../components/CustomSafeAreaView';
import {
  getNewMainSheetPoints,
  makeSheetSnapHandlers,
} from '../animations/useNewMainAnims';
import {SHEET_BACKGROUND} from './GlassTxRows';
import NativeCardBackdrop from './NativeCardBackdrop';

export const SHEET_FOLD_ANIM_MS = 200;
export const SHEET_TOP_RADIUS_RATIO = 0.03;
export const CARD_SWAP_SETTLE_MS = 600;

interface Props {
  txViewComponent: React.ReactNode;
  buyViewComponent: React.ReactNode;
  sellViewComponent: React.ReactNode;
  sendViewComponent: React.ReactNode;
  receiveViewComponent: React.ReactNode;
  headerComponent: React.ReactNode;
  mainSheetsTranslationY: SharedValue<number>;
  mainSheetsTranslationYStart: SharedValue<number>;
  // card swap fade, shared with the glass canvas's underlay copy
  cardOpacity: SharedValue<number>;
  folded: boolean;
  foldUnfold: (isFolded: boolean) => void;
  activeTab: number;
  requestedTab: number;
}

interface CardProps {
  txView: React.ReactNode;
  buyView: React.ReactNode;
  sellView: React.ReactNode;
  sendView: React.ReactNode;
  receiveView: React.ReactNode;
  activeTab: number;
  panGesture: PanGesture;
}

const GlassBottomSheet: React.FC<Props> = props => {
  const insets = useSafeAreaInsets();

  const {
    txViewComponent,
    buyViewComponent,
    sellViewComponent,
    sendViewComponent,
    receiveViewComponent,
    headerComponent,
    mainSheetsTranslationY,
    mainSheetsTranslationYStart,
    cardOpacity,
    folded,
    foldUnfold,
    activeTab,
    requestedTab,
  } = props;

  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);
  const styles = getStyles(SCREEN_WIDTH, SCREEN_HEIGHT);

  const {UNFOLD_SHEET_POINT, FOLD_SHEET_POINT} = getNewMainSheetPoints(
    SCREEN_HEIGHT,
    insets.top,
  );

  const {onDragStart, onDragUpdate, onEndTrigger} = makeSheetSnapHandlers({
    mainSheetsTranslationY,
    mainSheetsTranslationYStart,
    folded,
    foldUnfold,
    screenHeight: SCREEN_HEIGHT,
    topInset: insets.top,
  });

  const headerGesture = Gesture.Pan()
    .onStart(onDragStart)
    .onUpdate(e => {
      'worklet';
      onDragUpdate(e.translationY);
    })
    .onEnd(onEndTrigger);

  const basePanGesture = Gesture.Pan();
  if (Platform.OS === 'android') {
    basePanGesture.activeOffsetY([-15, 15]);
  }
  const panGesture = basePanGesture
    .onStart(onDragStart)
    .onUpdate(e => {
      'worklet';
      onDragUpdate(e.translationY);
    })
    .onEnd(onEndTrigger);

  const bottomSheetAnimatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{translateY: mainSheetsTranslationY.value}],
    };
  });

  useEffect(() => {
    const target = folded ? FOLD_SHEET_POINT : UNFOLD_SHEET_POINT;
    mainSheetsTranslationY.value = withTiming(target, {
      duration: SHEET_FOLD_ANIM_MS,
    });
  }, [folded, FOLD_SHEET_POINT, UNFOLD_SHEET_POINT, mainSheetsTranslationY]);

  const animatedCardOpacityStyle = useAnimatedStyle(() => {
    const opacity = cardOpacity.value;
    return {
      opacity,
      // An incoming card can stay mounted and hidden until its first frame.
      pointerEvents: opacity > 0 ? 'auto' : 'none',
    };
  });

  return (
    <Animated.View style={[styles.bottomSheet, bottomSheetAnimatedStyle]}>
      <View style={styles.sheetContent}>
        <GestureDetector gesture={headerGesture}>
          <View collapsable={false} style={styles.headerComponent}>
            {headerComponent}
          </View>
        </GestureDetector>
        <Animated.View style={animatedCardOpacityStyle}>
          <NativeCardBackdrop
            activeTab={activeTab}
            requestedTab={requestedTab}
            sheetY={mainSheetsTranslationY}
            cardOpacity={cardOpacity}
            expandedY={UNFOLD_SHEET_POINT}>
            <RenderCard
              txView={txViewComponent}
              buyView={buyViewComponent}
              sellView={sellViewComponent}
              sendView={sendViewComponent}
              receiveView={receiveViewComponent}
              activeTab={activeTab}
              panGesture={panGesture}
            />
          </NativeCardBackdrop>
        </Animated.View>
      </View>
    </Animated.View>
  );
};

const RenderCard: React.FC<CardProps> = props => {
  const {
    txView,
    buyView,
    sellView,
    sendView,
    receiveView,
    activeTab,
    panGesture,
  } = props;

  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);
  const styles = getStyles(SCREEN_WIDTH, SCREEN_HEIGHT);

  return (
    <Animated.View>
      <CustomSafeAreaView styles={{...styles.safeArea}} edges={['bottom']}>
        {activeTab === 0 ? (
          // The tx card wires its own drags: the list holds on to them while
          // it still has rows to scroll back through, and its title row is
          // the sheet's handle. A pan here would outrank both and fold the
          // sheet from the middle of the list.
          <View>{txView}</View>
        ) : null}
        {activeTab === 1 ? (
          <GestureDetector gesture={panGesture}>
            <View>{buyView}</View>
          </GestureDetector>
        ) : null}
        {activeTab === 2 ? (
          <GestureDetector gesture={panGesture}>
            <View>{sellView}</View>
          </GestureDetector>
        ) : null}
        {activeTab === 4 ? (
          <GestureDetector gesture={panGesture}>
            <View>{sendView}</View>
          </GestureDetector>
        ) : null}
        {activeTab === 5 ? (
          <GestureDetector gesture={panGesture}>
            <View>{receiveView}</View>
          </GestureDetector>
        ) : null}
      </CustomSafeAreaView>
    </Animated.View>
  );
};

const getStyles = (screenWidth: number, screenHeight: number) =>
  StyleSheet.create({
    safeArea: {},
    headerComponent: {
      zIndex: 2,
    },
    bottomSheet: {
      ...StyleSheet.absoluteFill,
      backgroundColor: SHEET_BACKGROUND,
      borderTopLeftRadius: screenHeight * SHEET_TOP_RADIUS_RATIO,
      borderTopRightRadius: screenHeight * SHEET_TOP_RADIUS_RATIO,
      overflow: 'hidden',
      zIndex: 1,
    },
    sheetContent: {
      ...StyleSheet.absoluteFill,
      backgroundColor: SHEET_BACKGROUND,
      borderTopLeftRadius: screenHeight * SHEET_TOP_RADIUS_RATIO,
      borderTopRightRadius: screenHeight * SHEET_TOP_RADIUS_RATIO,
      overflow: 'hidden',
    },
  });

export default GlassBottomSheet;
