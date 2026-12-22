import React, {useEffect} from 'react';
import {Dimensions, StyleSheet, View} from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

const {height: screenHeight, width: screenWidth} = Dimensions.get('screen');
const width = screenWidth * 0.106;
const DOT_RADIUS = 6;

interface Props {
  buttonState: 'active' | 'inactive' | 'used' | 'disabled';
}

// These two shapes move with the native wave. A separate Metal surface per
// digit would present each fill independently of the keypad's transforms.
const Box: React.FC<Props> = ({buttonState}) => {
  const fill = useSharedValue(0);
  const raised = useSharedValue(1);
  const dotScale = useSharedValue(0);

  useEffect(() => {
    const used = buttonState === 'used';
    fill.value = withTiming(used ? 1 : buttonState === 'inactive' ? 0 : 0.5);
    if (buttonState !== 'disabled') {
      raised.value = withSpring(buttonState === 'active' ? 1 : 0);
      dotScale.value = withSpring(used ? 1 : 0);
    }
  }, [buttonState, fill, raised, dotScale]);

  const boxStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      fill.value,
      [0, 0.5, 1],
      ['rgba(61,107,229,0.5)', '#3D6BE5', '#fefefe'],
      'RGB',
      {gamma: 1},
    ),
    borderColor: interpolateColor(
      fill.value,
      [0.5, 1],
      ['#ffffff', 'rgba(216,210,210,0.75)'],
    ),
    transform: [{translateY: -15 * raised.value}],
  }));
  const dotStyle = useAnimatedStyle(() => ({
    transform: [
      {translateY: -7 * raised.value},
      {scale: Math.max(0, dotScale.value)},
    ],
  }));

  return (
    <View
      style={[styles.container, buttonState === 'disabled' && styles.disabled]}>
      <Animated.View
        style={[
          styles.box,
          buttonState === 'active' && styles.active,
          buttonState === 'inactive' && styles.inactive,
          boxStyle,
        ]}
      />
      <Animated.View style={[styles.dot, dotStyle]} />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    height: 470 / screenHeight > 0.51 ? 70 : 90,
    width: width + 12,
  },
  disabled: {
    opacity: 0.2,
  },
  box: {
    position: 'absolute',
    left: 7,
    top: 22,
    width,
    height: width,
    borderRadius: 10,
    borderWidth: 1,
  },
  active: {
    borderWidth: 2,
  },
  inactive: {
    borderWidth: 0,
  },
  dot: {
    position: 'absolute',
    left: width / 2 + 7 - DOT_RADIUS,
    top: width - DOT_RADIUS,
    width: 2 * DOT_RADIUS,
    height: 2 * DOT_RADIUS,
    borderRadius: DOT_RADIUS,
    backgroundColor: '#1564E7',
  },
});

export default React.memo(Box);
