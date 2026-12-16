import React, {useEffect, useState, useContext, useCallback} from 'react';
import {
  Platform,
  View,
  TextInput,
  StyleSheet,
  Pressable,
  Image,
  LayoutChangeEvent,
} from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {useTranslation} from 'react-i18next';

import AddressActions from './AddressActions';
import {ScreenSizeContext} from '../context/screenSize';

interface Props {
  address: string;
  onScanPress: () => void;
  onPastePress: () => void;
  onChangeText: (text: string) => void;
  validateAddress: (text: string) => void;
  onFocus: () => void;
  onBlur: () => void;
  clearInput: () => void;
}

const AddressField: React.FC<Props> = props => {
  const {
    address,
    onScanPress,
    onPastePress,
    onChangeText,
    validateAddress,
    onFocus,
    onBlur,
    clearInput,
  } = props;

  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);

  const {t} = useTranslation('sendTab');

  const MULTILINE_HEIGHT = SCREEN_HEIGHT * 0.063;
  const LINE_HEIGHT = SCREEN_HEIGHT * 0.025;
  const PADDING = SCREEN_HEIGHT * 0.01;
  const PADDING_TOP = Platform.OS === 'ios' ? SCREEN_HEIGHT * 0.012 : 0;
  const PADDING_ERROR = SCREEN_HEIGHT * 0.004;

  const styles = getStyles(
    SCREEN_WIDTH,
    SCREEN_HEIGHT,
    PADDING_TOP,
    PADDING_ERROR,
  );

  const [isActive, setActive] = useState(false);
  const [addressForMeasurement, setAddressForMeasurement] = useState(address);

  // updates AddressField height if address prop updated
  // via Scan or Paste
  useEffect(() => {
    setAddressForMeasurement(address);
  }, [address]);

  // updates AddressField height via user input
  const handleTextChange = (text: string) => {
    onChangeText(text);
    setAddressForMeasurement(text);
  };

  // animation
  const closeX = useSharedValue(70);
  const activeOpacity = useSharedValue(1);
  const animatedHeight = useSharedValue(MULTILINE_HEIGHT);

  const animatedContainerStyle = useAnimatedStyle(() => {
    return {
      height: animatedHeight.value,
    };
  });

  const actionsMotion = useAnimatedStyle(() => ({
    opacity: activeOpacity.value,
  }));
  const closeContainerMotionStyle = useAnimatedStyle(() => {
    return {
      transform: [{translateX: withSpring(closeX.value, {stiffness: 200})}],
    };
  });

  const updateHeightFromMeasurement = useCallback(
    (measuredHeight: number) => {
      const hiddenLines = Math.floor(
        (Number(parseFloat(String(measuredHeight)).toFixed(2)) +
          PADDING_ERROR) /
          Number(parseFloat(String(LINE_HEIGHT)).toFixed(2)),
      );
      const lines = Math.max(1, hiddenLines);

      const newHeight =
        MULTILINE_HEIGHT +
        (lines - 1) * LINE_HEIGHT +
        (lines > 1 ? PADDING : 0);

      animatedHeight.value = withTiming(newHeight, {
        duration: 200,
      });
    },
    [MULTILINE_HEIGHT, LINE_HEIGHT, PADDING, PADDING_ERROR, animatedHeight],
  );

  const onMeasuredTextLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const {height} = event.nativeEvent.layout;
      updateHeightFromMeasurement(height);
    },
    [updateHeightFromMeasurement],
  );

  useEffect(() => {
    if (address !== '') {
      // AddressField is active
      closeX.value = 0;
      activeOpacity.value = withTiming(0, {duration: 230}, finished => {
        if (finished) runOnJS(setActive)(true);
      });
    } else {
      // AddressField is inactive (empty)
      closeX.value = 80;
      activeOpacity.value = withTiming(1, {duration: 500});
      runOnJS(setActive)(false);

      // Reset height when address is cleared
      animatedHeight.value = withTiming(MULTILINE_HEIGHT, {
        duration: 200,
      });
    }
  }, [address, MULTILINE_HEIGHT, activeOpacity, animatedHeight, closeX]);

  return (
    <Animated.View style={[styles.container, animatedContainerStyle]}>
      <View style={styles.hiddenContainer} onLayout={onMeasuredTextLayout}>
        <TextInput
          style={styles.hiddenText}
          value={addressForMeasurement}
          autoCorrect={false}
          autoComplete="off"
          multiline={true}
          scrollEnabled={false}
          maxLength={121}
          allowFontScaling={false}
        />
      </View>

      <TextInput
        placeholderTextColor="#dbdbdb"
        placeholder={t('enter_address')}
        style={styles.text}
        value={address}
        autoCorrect={false}
        autoComplete="off"
        onChangeText={handleTextChange}
        blurOnSubmit={true}
        enterKeyHint={'done'}
        multiline={true}
        scrollEnabled={false}
        maxLength={121}
        onEndEditing={e => validateAddress(e.nativeEvent.text)}
        onFocus={onFocus}
        onBlur={onBlur}
        allowFontScaling={false}
      />

      {isActive ? null : (
        <Animated.View style={[styles.actions, actionsMotion]}>
          <AddressActions
            hidden={!!address}
            onPastePress={onPastePress}
            onScanPress={onScanPress}
          />
        </Animated.View>
      )}

      {!isActive ? null : (
        <Pressable
          style={styles.closeContainer}
          disabled={!isActive}
          onPress={() => {
            clearInput();
            validateAddress('');
          }}>
          <Animated.View
            style={[styles.closeSubContainer, closeContainerMotionStyle]}>
            <Image
              style={styles.closeIcon}
              source={require('../assets/images/close.png')}
            />
          </Animated.View>
        </Pressable>
      )}
    </Animated.View>
  );
};

const getStyles = (
  screenWidth: number,
  screenHeight: number,
  paddingTop: number,
  paddingError: number,
) =>
  StyleSheet.create({
    container: {
      minHeight: screenHeight * 0.063,
      borderRadius: screenHeight * 0.01,
      borderColor: '#E8E8E8',
      borderWidth: 1,
      backgroundColor: '#FFFFFF',
      justifyContent: 'center',
      paddingHorizontal: screenHeight * 0.02,
      paddingTop: paddingTop,
    },
    text: {
      flex: 1,
      width: screenWidth * 0.7,
      maxWidth: screenWidth * 0.7,
      fontFamily: 'Satoshi Variable',
      fontSize: screenHeight * 0.02,
      fontStyle: 'normal',
      fontWeight: '700',
      color: '#20BB74',
      lineHeight: screenHeight * 0.025,
    },
    actions: {
      position: 'absolute',
      flexDirection: 'row',
      right: 12,
    },
    closeContainer: {
      right: 0,
      position: 'absolute',
      marginRight: 12,
      height: 36,
      width: 36,
      justifyContent: 'center',
      alignItems: 'center',
    },
    closeSubContainer: {
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: '#f0f0f0',
      alignItems: 'center',
      justifyContent: 'center',
    },
    closeIcon: {
      width: 8,
      height: 8,
    },
    hiddenContainer: {
      width: screenWidth * 0.7 + screenHeight * 0.02,
      maxWidth: screenWidth * 0.7 + screenHeight * 0.02,
      position: 'absolute',
      top: 0,
      paddingHorizontal: screenHeight * 0.02,
      opacity: 0,
    },
    hiddenText: {
      flex: 1,
      width: screenWidth * 0.7,
      maxWidth: screenWidth * 0.7,
      fontFamily: 'Satoshi Variable',
      fontStyle: 'normal',
      fontWeight: '700',
      fontSize: screenHeight * 0.02,
      lineHeight: screenHeight * 0.025,
      opacity: 0,
      paddingTop: paddingError / 2,
      paddingBottom: paddingError / 2,
    },
  });

export default AddressField;
