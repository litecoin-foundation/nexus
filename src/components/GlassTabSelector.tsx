import React, {useContext, useMemo} from 'react';
import {Platform, StyleSheet} from 'react-native';
import {Gesture} from 'react-native-gesture-handler';
import Animated, {SharedValue, useAnimatedStyle} from 'react-native-reanimated';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import GlassTabButton from './Buttons/GlassTabButton';
import {ScreenSizeContext} from '../context/screenSize';
import {
  getNewMainSheetPoints,
  makeSheetSnapHandlers,
} from '../animations/useNewMainAnims';
import {
  getGlassTabLayouts,
  useGlassTabMotion,
  GLASS_TAB_CLUSTER_HEIGHT_RATIO,
  GLASS_TAB_IDS,
} from './glassTabLayout';

const SPLIT_TOUCH_THRESHOLD = 0.82;

// Per-slot configs keyed by GLASS_TAB_IDS.
const TAB_CONFIGS = [
  {
    textKey: 'buy',
    imageSource: require('../assets/icons/buy-icon.png'),
    foldedTextKey: 'trade',
    foldedImageSource: require('../assets/icons/convert-icon.png'),
    lateSplitContent: true,
  },
  {
    textKey: 'sell',
    imageSource: require('../assets/icons/sell-icon.png'),
    hideFoldedContent: true,
    lateSplitContent: true,
  },
  {textKey: 'send', imageSource: require('../assets/icons/send-icon.png')},
  {
    textKey: 'receive',
    imageSource: require('../assets/icons/receive-icon.png'),
  },
].map((config, i) => ({...config, tab: GLASS_TAB_IDS[i]}));

interface Props {
  mainSheetsTranslationY: SharedValue<number>;
  mainSheetsTranslationYStart: SharedValue<number>;
  folded: boolean;
  foldUnfold: (isFolded: boolean) => void;
  activeTab: number;
  onPressTab: (tab: number) => void;
  isInternetReachable: boolean;
}

const GlassTabSelector: React.FC<Props> = props => {
  const {
    mainSheetsTranslationY,
    mainSheetsTranslationYStart,
    folded,
    foldUnfold,
    activeTab,
    onPressTab,
    isInternetReachable,
  } = props;

  const insets = useSafeAreaInsets();
  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);

  const layouts = useMemo(
    () => getGlassTabLayouts(SCREEN_WIDTH, SCREEN_HEIGHT, insets.top),
    [SCREEN_WIDTH, SCREEN_HEIGHT, insets.top],
  );
  const {UNFOLD_SHEET_POINT, FOLD_SHEET_POINT} = getNewMainSheetPoints(
    SCREEN_HEIGHT,
    insets.top,
  );

  const {expansion, split, top} = useGlassTabMotion(
    mainSheetsTranslationY,
    UNFOLD_SHEET_POINT,
    FOLD_SHEET_POINT,
    layouts[0],
  );
  // Translate all four touch targets and labels together. No per-button
  // layout pass is needed for the vertical slide.
  const rowStyle = useAnimatedStyle(() => ({
    transform: [{translateY: top.value}],
  }));

  // These handlers capture `folded`; rebuilding them for unrelated screen
  // renders needlessly serializes four new gesture configurations.
  const {onDragStart, onDragUpdate, onEndTrigger} = useMemo(
    () =>
      makeSheetSnapHandlers({
        mainSheetsTranslationY,
        mainSheetsTranslationYStart,
        folded,
        foldUnfold,
        screenHeight: SCREEN_HEIGHT,
        topInset: insets.top,
      }),
    [
      mainSheetsTranslationY,
      mainSheetsTranslationYStart,
      folded,
      foldUnfold,
      SCREEN_HEIGHT,
      insets.top,
    ],
  );

  const dragGestures = useMemo(
    () =>
      TAB_CONFIGS.map(() => {
        const baseGesture = Gesture.Pan();
        if (Platform.OS === 'android') {
          baseGesture.activeOffsetY([-15, 15]);
        }
        return baseGesture
          .onStart(onDragStart)
          .onUpdate(e => {
            'worklet';
            onDragUpdate(e.translationY);
          })
          .onEnd(onEndTrigger);
      }),
    [onDragStart, onDragUpdate, onEndTrigger],
  );

  return (
    <Animated.View
      style={[
        styles.overlay,
        {height: SCREEN_HEIGHT * GLASS_TAB_CLUSTER_HEIGHT_RATIO},
        rowStyle,
      ]}
      pointerEvents="box-none">
      {TAB_CONFIGS.map((config, i) => (
        <GlassTabButton
          key={config.tab}
          textKey={config.textKey}
          imageSource={config.imageSource}
          foldedTextKey={config.foldedTextKey}
          foldedImageSource={config.foldedImageSource}
          hideFoldedContent={config.hideFoldedContent}
          lateSplitContent={config.lateSplitContent}
          pointerEvents={config.hideFoldedContent && folded ? 'none' : 'auto'}
          handlePress={() => {
            if (config.hideFoldedContent && split.value < SPLIT_TOUCH_THRESHOLD)
              return;
            onPressTab(config.tab);
          }}
          active={activeTab === config.tab}
          // Receive works offline, everything else needs a connection.
          disabled={config.tab === 5 ? false : !isInternetReachable}
          expansion={expansion}
          split={split}
          folded={folded}
          layout={layouts[i]}
          dragGesture={dragGestures[i]}
        />
      ))}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
  },
});

export default GlassTabSelector;
