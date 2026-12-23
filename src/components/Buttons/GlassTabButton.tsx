import React, {useContext} from 'react';
import {
  Image,
  ImageSourcePropType,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  type DerivedValue,
  useAnimatedStyle,
} from 'react-native-reanimated';
import {GestureDetector, PanGesture} from 'react-native-gesture-handler';

import TranslateText from '../TranslateText';
import {ScreenSizeContext} from '../../context/screenSize';
import {
  glassTabSlotAt,
  GlassTabLayout,
  GLASS_TAB_BUTTON_HEIGHT_RATIO,
  GLASS_TAB_CLUSTER_HEIGHT_RATIO,
} from '../glassTabLayout';

// Overlay for touch targets and labels; the canvas draws the glass. The
// unfolded target covers the pill and the label under it, which is also the
// height the top-half rhythm spaces the unfolded cluster by.
const UNFOLDED_TOUCH_HEIGHT_RATIO = GLASS_TAB_CLUSTER_HEIGHT_RATIO;
const BELOW_LABEL_TOP_RATIO = GLASS_TAB_BUTTON_HEIGHT_RATIO + 0.014;

interface Props {
  textKey: string;
  imageSource: ImageSourcePropType;
  foldedTextKey?: string;
  FoldedIcon?: React.ComponentType<{size: number}>;
  hideFoldedContent?: boolean;
  lateSplitContent?: boolean;
  pointerEvents?: 'auto' | 'none';
  handlePress: () => void;
  active: boolean;
  disabled: boolean;
  expansion: DerivedValue<number>;
  split: DerivedValue<number>;
  folded: boolean;
  layout: GlassTabLayout;
  // Dragging a button folds/unfolds the sheet.
  dragGesture: PanGesture;
}

const GlassTabButton: React.FC<Props> = props => {
  const {
    textKey,
    imageSource,
    foldedTextKey,
    FoldedIcon,
    hideFoldedContent,
    lateSplitContent,
    pointerEvents,
    handlePress,
    active,
    disabled,
    expansion,
    split,
    folded,
    layout,
    dragGesture,
  } = props;

  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);
  const styles = getStyles(SCREEN_WIDTH, SCREEN_HEIGHT);
  const unfoldedLabelWidth = layout.unfolded.width;

  const animatedRect = useAnimatedStyle(() => {
    const slot = glassTabSlotAt(layout, split.value);
    return {left: slot.x, width: slot.width};
  });

  // Folded and unfolded content cross-fade while the rect morphs.
  const animatedFoldedContent = useAnimatedStyle(() => {
    // All three compact controls must enter and leave together. The late SDF
    // split only governs the expanded Buy/Sell content and geometry.
    const progress = expansion.value;
    return {
      opacity: interpolate(progress, [0, 0.45], [1, 0], Extrapolation.CLAMP),
    };
  });

  const animatedUnfoldedContent = useAnimatedStyle(() => {
    const progress = lateSplitContent ? split.value : expansion.value;
    return {
      opacity: interpolate(
        progress,
        hideFoldedContent
          ? [0.62, 1]
          : lateSplitContent
            ? [0.28, 1]
            : [0.55, 1],
        [0, 1],
        Extrapolation.CLAMP,
      ),
      transform: [
        {
          scale: lateSplitContent
            ? interpolate(
                progress,
                hideFoldedContent ? [0.62, 1] : [0.28, 1],
                [0.72, 1],
                Extrapolation.CLAMP,
              )
            : 1,
        },
      ],
    };
  });

  // Only the expanded control includes the label in its hit area.
  const touchHeight =
    SCREEN_HEIGHT *
    (folded ? GLASS_TAB_BUTTON_HEIGHT_RATIO : UNFOLDED_TOUCH_HEIGHT_RATIO);

  return (
    <GestureDetector gesture={dragGesture}>
      <Animated.View
        pointerEvents={pointerEvents}
        style={[
          styles.buttonRoot,
          disabled ? styles.disabled : null,
          animatedRect,
        ]}>
        <View style={[styles.pressableWrap, {height: touchHeight}]}>
          <Pressable
            onPress={handlePress}
            disabled={disabled}
            style={({pressed}) => [
              styles.pressable,
              pressed ? styles.pressed : null,
            ]}>
            <Animated.View
              style={[
                styles.foldedContent,
                animatedFoldedContent,
                hideFoldedContent ? styles.hidden : null,
              ]}>
              {FoldedIcon ? (
                <FoldedIcon size={styles.icon.width} />
              ) : (
                <Image source={imageSource} style={styles.icon} />
              )}
              <TranslateText
                textKey={foldedTextKey ?? textKey}
                domain="main"
                maxSizeInPixels={SCREEN_HEIGHT * 0.013}
                textStyle={styles.labelText}
                numberOfLines={1}
              />
            </Animated.View>
            <Animated.View
              style={[styles.unfoldedContent, animatedUnfoldedContent]}>
              <Image source={imageSource} style={styles.icon} />
            </Animated.View>
          </Pressable>
        </View>
        <Animated.View
          style={[styles.belowLabelContainer, animatedUnfoldedContent]}
          pointerEvents="none">
          <TranslateText
            textKey={textKey}
            domain="main"
            maxSizeInPixels={SCREEN_HEIGHT * 0.015}
            maxLengthInPixels={unfoldedLabelWidth}
            textStyle={[
              active ? styles.labelTextActive : styles.labelText,
              styles.centeredLabel,
              {width: unfoldedLabelWidth},
            ]}
            adjustsFontSizeToFit
            minimumFontScale={0.65}
            numberOfLines={1}
          />
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
};

const getStyles = (screenWidth: number, screenHeight: number) =>
  StyleSheet.create({
    buttonRoot: {
      position: 'absolute',
      height: screenHeight * UNFOLDED_TOUCH_HEIGHT_RATIO,
    },
    pressableWrap: {
      width: '100%',
      // A newly born zero-width Sell control must not leak its fixed-size
      // icon into the neighbouring Trade control.
      overflow: 'hidden',
    },
    pressable: {
      width: '100%',
      height: '100%',
    },
    pressed: {
      opacity: 0.7,
    },
    // Content stays pinned to the glass square while the pressable grows.
    foldedContent: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: screenHeight * GLASS_TAB_BUTTON_HEIGHT_RATIO,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: screenWidth * 0.03,
      gap: screenWidth * 0.012,
    },
    unfoldedContent: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: screenHeight * GLASS_TAB_BUTTON_HEIGHT_RATIO,
      justifyContent: 'center',
      alignItems: 'center',
    },
    icon: {
      width: screenHeight * 0.022,
      height: screenHeight * 0.022,
      resizeMode: 'contain',
      tintColor: '#ffffff',
    },
    labelText: {
      fontFamily: 'Satoshi Variable',
      fontStyle: 'normal',
      fontWeight: '500',
      color: '#ffffff',
      fontSize: screenHeight * 0.013,
    },
    centeredLabel: {
      textAlign: 'center',
    },
    labelTextActive: {
      fontFamily: 'Satoshi Variable',
      fontStyle: 'normal',
      fontWeight: '700',
      color: '#ffffff',
      fontSize: screenHeight * 0.015,
    },
    belowLabelContainer: {
      position: 'absolute',
      top: screenHeight * BELOW_LABEL_TOP_RATIO,
      left: -screenWidth * 0.03,
      right: -screenWidth * 0.03,
      alignItems: 'center',
    },
    disabled: {
      opacity: 0.2,
    },
    hidden: {
      opacity: 0,
    },
  });

export default GlassTabButton;
