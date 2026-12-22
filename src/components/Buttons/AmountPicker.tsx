import React, {useState, useEffect, useContext, useMemo} from 'react';
import {View, Platform, Pressable, StyleSheet} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  interpolateColor,
} from 'react-native-reanimated';
import {useAppSelector} from '../../store/hooks';
import {subunitSymbolSelector} from '../../reducers/settings';
import {Canvas, matchFont, Text as SkiaText, useFont} from 'react-native-skia';

import TranslateText from '../../components/TranslateText';
import {ScreenSizeContext} from '../../context/screenSize';
import {WalletCardCanvasContext} from '../../animations/useWalletCardSwap';

interface Props {
  amount: string;
  fiatAmount: string;
  active: boolean;
  handlePress: () => void;
  handleToggle: () => void;
  setMax: () => void;
}

const AmountPicker: React.FC<Props> = props => {
  const {amount, active, handlePress, fiatAmount, handleToggle, setMax} = props;
  const cardCanvas = useContext(WalletCardCanvasContext);

  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);
  const styles = useMemo(
    () => getStyles(SCREEN_WIDTH, SCREEN_HEIGHT),
    [SCREEN_WIDTH, SCREEN_HEIGHT],
  );

  const [toggleLTC, setToggleLTC] = useState(true);
  const [sendAllEnabled, setSendAllEnabled] = useState(false);

  const ltcFontY = useSharedValue(SCREEN_HEIGHT * 0.027);
  const fiatFontY = useSharedValue(SCREEN_HEIGHT * 0.06);

  // Only load the bundled typeface on platforms that use it.
  const bundledFont = useFont(
    Platform.OS === 'ios' ? null : require('../../fonts/Satoshi-Variable.ttf'),
    12,
  );
  const font = useMemo(
    () =>
      Platform.OS === 'ios'
        ? matchFont({
            fontFamily: 'Satoshi Variable',
            fontSize: SCREEN_HEIGHT * 0.018,
            fontStyle: 'normal',
            fontWeight: '700',
          })
        : bundledFont,
    [SCREEN_HEIGHT, bundledFont],
  );

  const toggleScaler = useSharedValue(1);
  const maxButtonScaler = useSharedValue(1);
  const toggleBg = useSharedValue(1);
  const maxButtonBg = useSharedValue(1);
  const toggleX = useSharedValue(50);
  const maxButtonX = useSharedValue(100);
  const activeOpacity = useSharedValue(0);

  const amountSymbol = useAppSelector(state => subunitSymbolSelector(state));
  const currencySymbol = useAppSelector(
    state => state.settings!.currencySymbol,
  );

  const handleSetAll = () => {
    ltcFontY.value = withTiming(SCREEN_HEIGHT * 0.027);
    fiatFontY.value = withTiming(SCREEN_HEIGHT * 0.06);

    setSendAllEnabled(true);
    setMax();
  };

  useEffect(() => {
    setSendAllEnabled(false);
  }, [amount, fiatAmount]);

  // animation
  const toggleContainerMotionStyle = useAnimatedStyle(() => {
    return {
      transform: [
        {scale: toggleScaler.value},
        {translateX: withSpring(toggleX.value, {stiffness: 200})},
      ],
      backgroundColor: interpolateColor(
        toggleBg.value,
        [0, 1],
        ['#C5C5C5', '#f7f7f7'],
      ),
      opacity: activeOpacity.value,
    };
  });

  const maxButtonContainerMotionStyle = useAnimatedStyle(() => {
    return {
      transform: [
        {scale: maxButtonScaler.value},
        {translateX: withSpring(maxButtonX.value, {stiffness: 200})},
      ],
      backgroundColor: interpolateColor(
        maxButtonBg.value,
        [0, 1],
        ['#C5C5C5', '#f7f7f7'],
      ),
      opacity: activeOpacity.value,
    };
  });

  useEffect(() => {
    if (active) {
      fiatFontY.value = withTiming(SCREEN_HEIGHT * 0.04);
      ltcFontY.value = withTiming(SCREEN_HEIGHT * 0.018);

      toggleX.value = 0;
      maxButtonX.value = 0;
      activeOpacity.value = withTiming(1, {duration: 500});
    } else {
      toggleX.value = 50;
      maxButtonX.value = 100;
      activeOpacity.value = withTiming(0, {duration: 230});
    }
  }, [
    active,
    fiatFontY,
    ltcFontY,
    SCREEN_HEIGHT,
    activeOpacity,
    toggleX,
    maxButtonX,
  ]);

  const onPressIn = (button: string) => {
    switch (button) {
      case 'toggle':
        toggleScaler.value = withSpring(0.9, {mass: 1});
        toggleBg.value = withTiming(0);
        break;
      case 'maxButton':
        maxButtonScaler.value = withSpring(0.9, {mass: 1});
        maxButtonBg.value = withTiming(0);
        break;
    }
  };

  const onPressOut = (button: string) => {
    switch (button) {
      case 'toggle':
        toggleScaler.value = withSpring(1, {mass: 0.7});
        toggleBg.value = withTiming(1);
        break;
      case 'maxButton':
        maxButtonScaler.value = withSpring(1, {mass: 0.7});
        maxButtonBg.value = withTiming(1);
        break;
    }
  };

  const ltcText = sendAllEnabled ? 'ALL' : `${amount || '0.00'}${amountSymbol}`;
  const fiatText = `${currencySymbol}${fiatAmount || '0.00'}`;
  // Keep the recording when unrelated inputs in Send change. Skia tracks
  // the two animated baselines directly on the UI thread.
  const amounts = useMemo(
    () => (
      <Canvas
        ref={cardCanvas}
        style={styles.amountsContainer}
        pointerEvents="none">
        <SkiaText
          font={font}
          color={toggleLTC ? '#2C72FF' : '#747E87'}
          x={4}
          y={ltcFontY}
          text={ltcText}
        />
        <SkiaText
          font={font}
          color={toggleLTC ? '#747E87' : '#2C72FF'}
          x={4}
          y={fiatFontY}
          text={fiatText}
        />
      </Canvas>
    ),
    [
      cardCanvas,
      styles,
      font,
      toggleLTC,
      ltcFontY,
      fiatFontY,
      ltcText,
      fiatText,
    ],
  );

  return (
    <Pressable style={styles.container} onPress={handlePress}>
      {amounts}

      <View style={styles.pressables}>
        <Pressable
          style={styles.maxButton}
          disabled={!active}
          onPressIn={() => onPressIn('maxButton')}
          onPressOut={() => onPressOut('maxButton')}
          onPress={() => handleSetAll()}>
          <Animated.View
            style={[styles.maxButtonContainer, maxButtonContainerMotionStyle]}>
            <TranslateText
              textValue="ALL"
              maxSizeInPixels={SCREEN_HEIGHT * 0.015}
              textStyle={styles.maxButtonText}
              numberOfLines={1}
            />
          </Animated.View>
        </Pressable>

        <Pressable
          style={[styles.toggle]}
          disabled={!active}
          onPressIn={() => onPressIn('toggle')}
          onPressOut={() => onPressOut('toggle')}
          onPress={() => {
            setToggleLTC(!toggleLTC);
            handleToggle();
          }}>
          <Animated.View
            style={[styles.toggleContainer, toggleContainerMotionStyle]}>
            <Animated.Image
              style={styles.toggleIcon}
              source={require('../../assets/icons/switch-arrow.png')}
            />
          </Animated.View>
        </Pressable>
      </View>
    </Pressable>
  );
};

const getStyles = (screenWidth: number, screenHeight: number) =>
  StyleSheet.create({
    container: {
      width: screenWidth * 0.48,
      minWidth: 200,
      height: screenHeight * 0.044 + 20,
      backgroundColor: 'white',
      borderRadius: 12,
      borderWidth: 1,
      borderColor: '#e5e5e5',
      flexDirection: 'row',
      padding: 10,
      justifyContent: 'space-between',
    },
    amountsContainer: {
      flex: 1,
    },
    pressables: {
      height: '100%',
      justifyContent: 'center',
    },
    toggle: {
      position: 'absolute',
      right: 0,
      height: 36,
      width: 36,
    },
    toggleContainer: {
      borderRadius: screenHeight * 0.007,
      height: '100%',
      width: 36,
      justifyContent: 'center',
      alignItems: 'center',
    },
    toggleIcon: {
      width: 20,
      height: 18,
    },
    maxButton: {
      position: 'absolute',
      right: 42,
      height: 36,
      width: 36,
      justifyContent: 'center',
      alignItems: 'center',
    },
    maxButtonContainer: {
      height: '100%',
      width: 36,
      justifyContent: 'center',
      alignItems: 'center',
      borderRadius: screenHeight * 0.007,
    },
    maxButtonText: {
      color: '#2E2E2E',
      fontFamily: 'Satoshi Variable',
      fontStyle: 'normal',
      fontWeight: '700',
      fontSize: screenHeight * 0.012,
    },
  });

export default AmountPicker;
