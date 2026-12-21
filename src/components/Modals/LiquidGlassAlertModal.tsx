import React, {
  useEffect,
  useState,
  useRef,
  useContext,
  useCallback,
  useMemo,
} from 'react';
import {View, StyleSheet, LayoutChangeEvent} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  ReduceMotion,
} from 'react-native-reanimated';

import {useModalSnapshot} from './useModalSnapshot';
import {LiquidGlassModalSurface} from './LiquidGlassModalSurface';
import TranslateText from '../../components/TranslateText';
import SecondaryRoundButton from '../Buttons/SecondaryRoundButton';
import {ScreenSizeContext} from '../../context/screenSize';

interface Props {
  isVisible: boolean;
  close: () => void;
  titleTextKey: string;
  textKey: string;
  // Shared i18n domain for the title and body copy.
  domain?: string;
  buttonTextKey?: string;
  buttonTextDomain?: string;
  onButtonPress?: () => void;
  contentViewRef?: React.RefObject<View | null>;
}

// 1.0 = clear glass, <1.0 = darker/smoked glass. Slightly darkened so the
// alert reads as distinct from the content behind it.
const GLASS_DARKEN = 0.3;

export default function LiquidGlassAlertModal({
  isVisible,
  close,
  titleTextKey,
  textKey,
  domain = 'modals',
  buttonTextKey = 'dismiss',
  buttonTextDomain = 'settingsTab',
  onButtonPress,
  contentViewRef,
}: Props) {
  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);

  const styles = useMemo(
    () => getStyles(SCREEN_WIDTH, SCREEN_HEIGHT),
    [SCREEN_WIDTH, SCREEN_HEIGHT],
  );

  const modalWidth = SCREEN_WIDTH * 0.82;
  const cornerRadius = SCREEN_HEIGHT * 0.028;
  // The modal height follows its content (measured below) so the container
  // hugs the title/body/button rather than using a fixed oversized box.
  const [modalHeight, setModalHeight] = useState(0);
  const modalLeft = (SCREEN_WIDTH - modalWidth) / 2;
  const modalTop = (SCREEN_HEIGHT - modalHeight) / 2;

  const {snapshot, isMounted, release} = useModalSnapshot(
    isVisible,
    contentViewRef,
  );

  const scale = useSharedValue(0.95);
  const modalOpacity = useSharedValue(0);
  const contentOpacity = useSharedValue(0);
  const backdropOpacity = useSharedValue(0);

  const revealed = useRef(false);
  useEffect(() => {
    if (isVisible || !isMounted) {
      return;
    }
    revealed.current = false;
    scale.value = withTiming(0.95, {duration: 200});
    modalOpacity.value = withTiming(0, {duration: 200});
    contentOpacity.value = withTiming(0, {duration: 150});
    backdropOpacity.value = withTiming(0, {duration: 200});
    const timer = setTimeout(() => {
      release();
      setModalHeight(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [
    isVisible,
    isMounted,
    release,
    scale,
    modalOpacity,
    contentOpacity,
    backdropOpacity,
  ]);

  // Reveal once the content has been mounted and measured, so the glass
  // surface animates in at its final size.
  useEffect(() => {
    if (isVisible && isMounted && modalHeight > 0 && !revealed.current) {
      revealed.current = true;
      scale.value = withSpring(1, {
        duration: 500,
        dampingRatio: 0.75,
        reduceMotion: ReduceMotion.Never,
      });
      modalOpacity.value = withTiming(1, {duration: 200});
      contentOpacity.value = withTiming(1, {duration: 300});
      backdropOpacity.value = withTiming(1, {duration: 250});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisible, isMounted, modalHeight]);

  const onContentLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const h = Math.round(e.nativeEvent.layout.height);
      if (h > 0 && h !== modalHeight) {
        setModalHeight(h);
      }
    },
    [modalHeight],
  );

  const handleButtonPress = useCallback(() => {
    onButtonPress?.();
    close();
  }, [onButtonPress, close]);

  const animatedModalStyle = useAnimatedStyle(() => ({
    transform: [{scale: scale.value}],
    opacity: modalOpacity.value,
  }));
  const animatedContentStyle = useAnimatedStyle(() => ({
    opacity: contentOpacity.value,
  }));
  const animatedBackdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  if (!isMounted) {
    return null;
  }

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      {/* Dimmed backdrop — blocks taps behind the alert until acknowledged */}
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          styles.backdrop,
          animatedBackdropStyle,
        ]}
        pointerEvents="auto"
      />

      {/* Liquid-glass modal — auto-height, hugs its content */}
      <Animated.View
        style={[
          styles.modalContainer,
          {
            top: modalTop,
            left: modalLeft,
            width: modalWidth,
            borderRadius: cornerRadius,
          },
          animatedModalStyle,
        ]}>
        {modalHeight > 0 ? (
          <LiquidGlassModalSurface
            snapshot={snapshot}
            left={modalLeft}
            top={modalTop}
            width={modalWidth}
            height={modalHeight}
            cornerRadius={cornerRadius}
            darken={GLASS_DARKEN}
          />
        ) : null}

        {/* Content on the glass surface — drives the modal height */}
        <Animated.View
          style={[styles.content, animatedContentStyle]}
          onLayout={onContentLayout}>
          <TranslateText
            textKey={titleTextKey}
            domain={domain}
            maxSizeInPixels={SCREEN_HEIGHT * 0.026}
            textStyle={styles.title}
            numberOfLines={2}
          />
          <TranslateText
            textKey={textKey}
            domain={domain}
            maxSizeInPixels={SCREEN_HEIGHT * 0.0165}
            textStyle={styles.text}
            numberOfLines={8}
          />
          <View style={styles.button}>
            <SecondaryRoundButton
              textKey={buttonTextKey}
              textDomain={buttonTextDomain}
              onPress={handleButtonPress}
            />
          </View>
        </Animated.View>
      </Animated.View>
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
      zIndex: 100,
    },
    backdrop: {
      backgroundColor: 'rgba(0, 0, 0, 0.4)',
    },
    modalContainer: {
      position: 'absolute',
      overflow: 'hidden',
    },
    content: {
      paddingHorizontal: screenWidth * 0.06,
      paddingVertical: screenHeight * 0.03,
      gap: screenHeight * 0.018,
    },
    title: {
      color: '#fff',
      fontSize: screenHeight * 0.026,
      fontWeight: '700',
      letterSpacing: -0.18,
      textAlign: 'center',
    },
    text: {
      color: 'rgba(255, 255, 255, 0.85)',
      fontSize: screenHeight * 0.0165,
      lineHeight: screenHeight * 0.024,
      letterSpacing: -0.18,
      textAlign: 'center',
    },
    button: {
      width: '100%',
      alignSelf: 'center',
      marginTop: screenHeight * 0.008,
    },
  });
