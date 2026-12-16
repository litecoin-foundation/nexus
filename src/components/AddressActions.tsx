import React from 'react';
import {Image, StyleSheet, TouchableOpacity} from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

export const ADDRESS_ICONS = {
  paste: require('../assets/images/paste.png'),
  scan: require('../assets/images/qrcode-btn.png'),
};

type Props = {
  onPastePress: () => void;
  onScanPress: () => void;
  target?: string;
  testIDPrefix?: string;
  disabled?: boolean;
  hidden?: boolean;
  tintColor?: string;
  // Measured screens can supply their own touch and image primitives.
  Touch?: React.ComponentType<React.ComponentProps<typeof TouchableOpacity>>;
  Icon?: React.ComponentType<React.ComponentProps<typeof Image>>;
};

const AddressAction = ({
  action,
  onPress,
  target = 'address',
  testIDPrefix,
  disabled,
  hidden,
  tintColor,
  Touch = TouchableOpacity,
  Icon = Image,
}: Omit<Props, 'onPastePress' | 'onScanPress'> & {
  action: keyof typeof ADDRESS_ICONS;
  onPress: () => void;
}) => {
  const scale = useSharedValue(1);
  const background = useSharedValue(1);
  const motion = useAnimatedStyle(() => ({
    transform: [
      {scale: scale.value},
      {
        translateX: withSpring(hidden ? (action === 'paste' ? 92 : 50) : 0, {
          stiffness: 200,
        }),
      },
    ],
    backgroundColor: tintColor
      ? 'transparent'
      : interpolateColor(background.value, [0, 1], ['#C5C5C5', '#F7F7F7']),
  }));
  return (
    <Touch
      testID={testIDPrefix && testIDPrefix + action}
      accessibilityRole="button"
      accessibilityLabel={`${action === 'paste' ? 'Paste' : 'Scan'} ${target}`}
      disabled={disabled || hidden}
      style={[
        tintColor ? styles.plain : styles.filled,
        disabled && styles.disabled,
      ]}
      activeOpacity={1}
      onPressIn={() => {
        scale.value = withSpring(0.9);
        background.value = withTiming(0);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, {mass: 0.7});
        background.value = withTiming(1);
      }}
      onPress={onPress}>
      <Animated.View style={[styles.content, motion]}>
        <Icon
          source={ADDRESS_ICONS[action]}
          style={[styles.icon, tintColor ? {tintColor} : null]}
        />
      </Animated.View>
    </Touch>
  );
};

const AddressActions = ({onPastePress, onScanPress, ...props}: Props) => (
  <>
    <AddressAction {...props} action="paste" onPress={onPastePress} />
    <AddressAction {...props} action="scan" onPress={onScanPress} />
  </>
);

const styles = StyleSheet.create({
  plain: {width: 44, height: 44},
  filled: {width: 36, height: 36, marginLeft: 6},
  content: {
    flex: 1,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {opacity: 0.35},
  icon: {width: 21, height: 21, resizeMode: 'contain'},
});

export default AddressActions;
