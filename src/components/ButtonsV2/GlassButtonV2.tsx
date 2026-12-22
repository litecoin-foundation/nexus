import React, {useContext, useMemo} from 'react';
import {
  ActivityIndicator,
  PixelRatio,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import TranslateText from '../TranslateText';
import {ScreenSizeContext} from '../../context/screenSize';

export const BUTTON_HEIGHT_RATIO = 0.06;
const OUTLINE_WIDTH = PixelRatio.roundToNearestPixel(0.65);
const RIM_WIDTH = 1;

interface ButtonColors {
  face: string;
  edge: string;
  reflection: string;
  shadow: string;
  text: string;
}

export interface ButtonProps {
  textKey?: string;
  textDomain?: string;
  textValue?: string;
  testID?: string;
  onPress: () => void;
  disabled?: boolean;
}

interface Props extends ButtonProps {
  colors: ButtonColors;
  loading?: boolean;
  textInterpolation?: Record<string, unknown>;
  compact?: boolean;
}

const GlassButtonV2: React.FC<Props> = ({
  colors,
  textKey,
  textDomain,
  textValue,
  textInterpolation,
  testID,
  onPress,
  disabled,
  loading,
  compact,
}) => {
  const {height: SCREEN_HEIGHT} = useContext(ScreenSizeContext);
  const styles = useMemo(
    () => getStyles(SCREEN_HEIGHT, colors),
    [SCREEN_HEIGHT, colors],
  );

  const scaler = useSharedValue(1);

  const motionStyle = useAnimatedStyle(() => {
    return {
      transform: [{scale: scaler.value}],
    };
  });

  const onPressIn = () => {
    scaler.value = withSpring(0.96, {mass: 1});
  };

  const onPressOut = () => {
    scaler.value = withSpring(1, {mass: 0.7});
  };

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{disabled: !!disabled || !!loading, busy: !!loading}}
      onPress={onPress}
      disabled={disabled || loading}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={styles.size}>
      <Animated.View
        style={[
          styles.size,
          styles.capsule,
          compact ? styles.compact : null,
          disabled ? styles.disabled : null,
          motionStyle,
        ]}>
        <View pointerEvents="none" style={styles.rim}>
          <LinearGradient
            colors={['#FFFFFF', colors.reflection, colors.edge]}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.face} />
        </View>
        {loading ? (
          <ActivityIndicator color={colors.text} />
        ) : (
          <TranslateText
            textValue={textValue}
            textKey={textKey}
            domain={textDomain}
            interpolationObj={textInterpolation}
            maxSizeInPixels={SCREEN_HEIGHT * 0.022}
            textStyle={styles.text}
            numberOfLines={1}
            adjustsFontSizeToFit={compact}
            minimumFontScale={0.7}
          />
        )}
      </Animated.View>
    </Pressable>
  );
};

const getStyles = (screenHeight: number, colors: ButtonColors) => {
  // At half height, iOS continuous corners pinch where they meet. Use
  // concentric circular ends for the outline, the reflection and the face.
  const height = PixelRatio.roundToNearestPixel(
    screenHeight * BUTTON_HEIGHT_RATIO,
  );
  const radius = height / 2;

  return StyleSheet.create({
    size: {
      width: '100%',
      height,
    },
    capsule: {
      borderRadius: radius,
      backgroundColor: colors.edge,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: screenHeight * 0.025,
      boxShadow: [
        {
          offsetX: 0,
          offsetY: 3,
          blurRadius: 5.5,
          color: colors.shadow,
        },
      ],
    },
    // A narrow outer edge keeps the reflection visible on light sheets.
    rim: {
      position: 'absolute',
      inset: OUTLINE_WIDTH,
      borderRadius: radius - OUTLINE_WIDTH,
      overflow: 'hidden',
    },
    face: {
      position: 'absolute',
      inset: RIM_WIDTH,
      borderRadius: radius - OUTLINE_WIDTH - RIM_WIDTH,
      backgroundColor: colors.face,
    },
    text: {
      fontFamily: 'Satoshi Variable',
      fontStyle: 'normal',
      fontWeight: '500',
      color: colors.text,
      fontSize: Math.min(17, Math.max(14, height * 0.3)),
      letterSpacing: -0.2,
    },
    compact: {
      paddingHorizontal: screenHeight * 0.008,
    },
    disabled: {
      opacity: 0.5,
    },
  });
};

export default GlassButtonV2;
