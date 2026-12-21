import React, {useContext, useMemo} from 'react';
import {PixelRatio, Pressable, StyleSheet, View} from 'react-native';

import TranslateText from '../TranslateText';
import {SWITCH_ACCENT} from '../Buttons/GlassSwitch';
import {ScreenSizeContext} from '../../context/screenSize';

const PRESSED_OPACITY = 0.7;

interface Props {
  title: string;
  onPress: () => void;
  selected: boolean;
  separator: boolean;
}

const OptionListCell: React.FC<Props> = props => {
  const {title, onPress, selected, separator} = props;

  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);
  const styles = useMemo(
    () => getStyles(SCREEN_WIDTH, SCREEN_HEIGHT),
    [SCREEN_WIDTH, SCREEN_HEIGHT],
  );

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{selected}}
      onPress={onPress}
      style={({pressed}) => [
        styles.container,
        selected && styles.containerSelected,
        pressed && styles.pressed,
      ]}>
      <TranslateText
        textValue={title}
        maxSizeInPixels={SCREEN_HEIGHT * 0.018}
        textStyle={[styles.title, selected && styles.titleSelected]}
        numberOfLines={1}
      />
      {separator ? <View style={styles.separator} /> : null}
    </Pressable>
  );
};

const getStyles = (screenWidth: number, screenHeight: number) =>
  StyleSheet.create({
    container: {
      justifyContent: 'center',
      paddingHorizontal: screenWidth * 0.05,
      height: PixelRatio.roundToNearestPixel(screenHeight * 0.055),
    },
    containerSelected: {
      backgroundColor: SWITCH_ACCENT,
    },
    pressed: {
      opacity: PRESSED_OPACITY,
    },
    title: {
      fontFamily: 'Satoshi Variable',
      fontWeight: '700',
      color: '#333',
      fontSize: screenHeight * 0.017,
    },
    titleSelected: {
      color: '#ffffff',
    },
    separator: {
      position: 'absolute',
      left: screenWidth * 0.05,
      right: screenWidth * 0.05,
      bottom: 0,
      height: StyleSheet.hairlineWidth,
      backgroundColor: '#E5E5EA',
    },
  });

export default OptionListCell;
