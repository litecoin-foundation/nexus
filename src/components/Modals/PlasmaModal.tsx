import React, {ReactNode, useContext, useEffect, useState} from 'react';
import {Platform, StyleSheet, TouchableOpacity, ViewStyle} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Animated, {
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import {BlurView} from 'expo-blur';

import {useAppSelector} from '../../store/hooks';
import {ScreenSizeContext} from '../../context/screenSize';

interface Props {
  isOpened: boolean;
  close: () => void;
  animDuration: number;
  gapInPixels: number;
  backSpecifiedStyle?: ViewStyle;
  gapSpecifiedStyle?: ViewStyle;
  disableBlur?: boolean;
  renderBody: (cardTranslateAnim: ViewStyle) => ReactNode;
}

const SPRING_BACK_ANIM_DURATION =
  Platform.OS === 'android' && Platform.Version <= 31 ? 200 : 100;

export default function PlasmaModal({
  isOpened,
  close,
  animDuration,
  gapInPixels,
  backSpecifiedStyle,
  gapSpecifiedStyle,
  disableBlur,
  renderBody,
}: Props) {
  const insets = useSafeAreaInsets();
  const bottomInsetPadding = Platform.OS === 'ios' ? 0 : insets.bottom;
  const {width, height} = useContext(ScreenSizeContext);
  const styles = getStyles(width, height, bottomInsetPadding);
  const bodyHeight = height - gapInPixels - bottomInsetPadding;
  const isInternetReachable = useAppSelector(
    state => state.info.isInternetReachable,
  );
  const [isVisible, setVisible] = useState(false);
  const bodyTranslateY = useSharedValue(0);
  const backOpacity = useSharedValue(0);

  const panGesture = Gesture.Pan()
    .activeOffsetX(Platform.OS === 'android' ? [-10, 10] : [0, 0])
    .onUpdate(e => {
      if (e.translationY > 0) {
        bodyTranslateY.value = e.translationY;
      }
    })
    .onEnd(e => {
      if (e.translationY > height * 0.15) {
        bodyTranslateY.value = withSpring(e.translationY + e.velocityY * 0.05, {
          mass: 0.1,
        });
        runOnJS(close)();
      } else {
        bodyTranslateY.value = withTiming(0, {
          duration: SPRING_BACK_ANIM_DURATION,
        });
      }
    });

  const bodyStyle = useAnimatedStyle(() => ({
    transform: [{translateY: bodyTranslateY.value}],
  }));
  const backStyle = useAnimatedStyle(() => ({opacity: backOpacity.value}));

  useEffect(() => {
    if (isOpened) {
      setVisible(true);
      bodyTranslateY.value = withSpring(0, {
        duration: animDuration + 200,
        dampingRatio: 1,
        mass: 0.5,
        reduceMotion: ReduceMotion.Never,
      });
      backOpacity.value = withTiming(1, {duration: animDuration});
      return;
    }

    bodyTranslateY.value = withTiming(bodyHeight, {duration: animDuration});
    backOpacity.value = withTiming(0, {duration: animDuration - 50});
    const timeout = setTimeout(() => setVisible(false), animDuration);
    return () => clearTimeout(timeout);
  }, [animDuration, backOpacity, bodyHeight, bodyTranslateY, isOpened]);

  if (!isVisible) return null;

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View style={styles.container}>
        <Animated.View style={[styles.back, backSpecifiedStyle, backStyle]}>
          <BlurView
            intensity={disableBlur ? 0 : 14}
            style={StyleSheet.absoluteFillObject}
          />
        </Animated.View>
        <Animated.View
          style={[
            styles.gap,
            {
              flexBasis: gapInPixels,
              backgroundColor: isInternetReachable ? '#1162e6' : '#f36f56',
            },
            gapSpecifiedStyle,
          ]}>
          <TouchableOpacity
            activeOpacity={1}
            style={styles.closeArea}
            onPress={close}
          />
        </Animated.View>
        <Animated.View style={styles.safeArea}>
          <Animated.View style={[styles.contentBody, {height: bodyHeight}]}>
            {renderBody(bodyStyle)}
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

const getStyles = (
  screenWidth: number,
  screenHeight: number,
  bottomInset: number,
) =>
  StyleSheet.create({
    container: {
      position: 'absolute',
      top: 0,
      width: screenWidth,
      height: screenHeight,
      margin: 0,
      zIndex: 10,
      justifyContent: 'flex-end',
    },
    back: {
      position: 'absolute',
      top: 0,
      height: '100%',
      width: '100%',
      backgroundColor: '#1162e6',
      zIndex: 0,
    },
    gap: {
      backgroundColor: '#1162e6',
      zIndex: 2,
    },
    closeArea: {
      height: '100%',
      width: '100%',
    },
    contentBody: {
      flex: 1,
      width: '100%',
      backgroundColor: 'transparent',
      zIndex: 1,
    },
    safeArea: {
      flex: 1,
      paddingBottom: bottomInset,
    },
  });
