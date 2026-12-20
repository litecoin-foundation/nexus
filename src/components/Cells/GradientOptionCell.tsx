import React, {useContext, useMemo} from 'react';
import {PixelRatio, Pressable, StyleSheet, View} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';

import TranslateText from '../TranslateText';
import {BACKDROP_COLORS} from '../GradientBackground';
import {ScreenSizeContext} from '../../context/screenSize';

const SELECTED_COLORS = BACKDROP_COLORS.slice(1, 4);

const PRESSED_OPACITY = 0.7;

interface Props {
  title: string;
  onPress: () => void;
  selected: boolean;
  separator: boolean;
}

const GradientOptionCell: React.FC<Props> = props => {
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
      style={({pressed}) => [styles.container, pressed && styles.pressed]}>
      {selected ? (
        <LinearGradient
          style={StyleSheet.absoluteFill}
          colors={SELECTED_COLORS}
          start={{x: 0.5, y: 0}}
          end={{x: 0.5, y: 1}}
        />
      ) : null}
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

export default GradientOptionCell;
