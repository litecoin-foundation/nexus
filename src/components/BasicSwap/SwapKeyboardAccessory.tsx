import React from 'react';
import {
  InputAccessoryView,
  Keyboard,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, {Path} from 'react-native-svg';

import Glass from '../Wrappers/Glass';
import {colors} from '../../theme/basicswap';

const SwapKeyboardAccessory = ({nativeID}: {nativeID: string}) => {
  if (Platform.OS !== 'ios') return null;
  return (
    <InputAccessoryView nativeID={nativeID} backgroundColor="transparent">
      <View style={styles.row}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Hide keyboard"
          activeOpacity={0.7}
          style={styles.touch}
          onPress={Keyboard.dismiss}>
          <Glass radius={18} intensity={22} scheme="light" style={styles.pill}>
            <Text style={styles.label}>Hide keyboard</Text>
            <Svg width={18} height={18} viewBox="0 0 24 24">
              <Path
                d="M6 9l6 6 6-6"
                fill="none"
                stroke={colors.primary}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </Glass>
        </TouchableOpacity>
      </View>
    </InputAccessoryView>
  );
};

const styles = StyleSheet.create({
  row: {
    alignItems: 'flex-end',
    paddingHorizontal: 16,
  },
  touch: {
    height: 44,
    justifyContent: 'center',
  },
  pill: {
    height: 36,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  label: {
    fontFamily: 'Satoshi Variable',
    fontSize: 14,
    fontWeight: '700',
    color: colors.primary,
  },
});

export default SwapKeyboardAccessory;
