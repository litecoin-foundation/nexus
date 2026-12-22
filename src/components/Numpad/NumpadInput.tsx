import React, {useContext} from 'react';
import {View, StyleSheet, TouchableOpacity, Platform} from 'react-native';
import CodeInput from '../CodeInput';

import BuyButton from './BuyButton';
import PadGrid from './PadGrid';

import TranslateText from '../../components/TranslateText';
import CustomSafeAreaView from '../../components/CustomSafeAreaView';
import {GAP_RATIO} from '../ButtonsV2/fixedBottomStyle';
import {ScreenSizeContext} from '../../context/screenSize';

const BUTTONS_GAP_RATIO = 0.015;
export const NUMPAD_SHEET_HEIGHT_RATIO = 0.68;

interface Props {
  currentCode: string;
  submitButton: React.ReactNode;
  onChange: (value: string) => void;
  titleKey: string;
  titleDomain: string;
  dotDisabled?: boolean;
  small?: boolean;
  extraSmall?: boolean;
  secondaryButton?: React.ReactNode;
  onPaste?: () => void;
}

const NumpadInput: React.FC<Props> = props => {
  const {
    currentCode,
    submitButton,
    onChange,
    titleKey,
    titleDomain,
    dotDisabled,
    small,
    extraSmall,
    secondaryButton,
    onPaste,
  } = props;

  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);
  const styles = getStyles(
    SCREEN_WIDTH,
    SCREEN_HEIGHT,
    small || false,
    extraSmall || false,
  );

  const handlePress = (input: string) => {
    switch (input) {
      case '⌫':
        if (currentCode.length > 0) {
          onChange(currentCode.substring(0, currentCode.length - 1));
        }
        break;
      default:
        onChange(currentCode + input);
        break;
    }
  };

  const values = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'];
  const buttons = values.map(value => {
    if (value === '.') {
      return (
        <BuyButton
          key="dot-button-key"
          value={value}
          disabled={dotDisabled}
          onPress={() => handlePress(value)}
          small={small}
          extraSmall={extraSmall}
        />
      );
    }
    if (value === '⌫') {
      return (
        <BuyButton
          key="back-arrow-button-key"
          value={value}
          onPress={() => handlePress(value)}
          imageSource={require('../../assets/icons/back-arrow.png')}
          small={small}
          extraSmall={extraSmall}
        />
      );
    }
    return (
      <BuyButton
        key={value}
        value={value}
        onPress={() => handlePress(value)}
        small={small}
        extraSmall={extraSmall}
      />
    );
  });

  return (
    <CustomSafeAreaView
      styles={[styles.bottomSheet, styles.safeArea]}
      edges={Platform.OS === 'android' ? ['bottom'] : []}>
      <TranslateText
        textKey={titleKey}
        domain={titleDomain}
        maxSizeInPixels={SCREEN_HEIGHT * 0.03}
        maxLengthInPixels={SCREEN_WIDTH}
        textStyle={styles.bottomSheetTitle}
        numberOfLines={1}
      />

      <TouchableOpacity
        style={styles.pinContainer}
        onPress={onPaste}
        activeOpacity={onPaste ? 0.7 : 1}
        disabled={!onPaste}>
        <CodeInput codeInactive={false} codeLength={6} value={currentCode} />
      </TouchableOpacity>

      <PadGrid small={small} extraSmall={extraSmall} />
      <View style={styles.pinButtonContainer}>{buttons}</View>

      <View style={styles.buttonContainer}>
        <View style={styles.secondaryButtonContainer}>{secondaryButton}</View>
        <View style={styles.confirmButtonContainer}>{submitButton}</View>
      </View>
    </CustomSafeAreaView>
  );
};

const getStyles = (
  screenWidth: number,
  screenHeight: number,
  small: boolean,
  extraSmall: boolean,
) =>
  StyleSheet.create({
    bottomSheet: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      width: screenWidth,
      height: screenHeight * NUMPAD_SHEET_HEIGHT_RATIO,
      backgroundColor: '#ffffff',
      borderTopLeftRadius: screenHeight * 0.03,
      borderTopRightRadius: screenHeight * 0.03,
      borderCurve: 'continuous',
    },
    safeArea: {
      flex: 1,
    },
    bottomSheetTitle: {
      fontFamily: 'Satoshi Variable',
      fontStyle: 'normal',
      fontWeight: 'bold',
      color: '#2e2e2e',
      fontSize: screenHeight * 0.026,
      textAlign: 'center',
      paddingTop: screenHeight * 0.02,
    },
    pinContainer: {
      marginBottom: screenHeight * 0.01 * -1,
    },
    pinButtonContainer: {
      height: extraSmall
        ? screenHeight * 0.32
        : small
          ? screenHeight * 0.36
          : screenHeight * 0.4,
      flexDirection: 'row',
      justifyContent: 'space-evenly',
      flexWrap: 'wrap',
    },
    buttonContainer: {
      flex: 1,
      justifyContent: 'flex-end',
      paddingHorizontal: screenWidth * GAP_RATIO,
      paddingBottom: screenWidth * GAP_RATIO,
    },
    secondaryButtonContainer: {
      width: '100%',
    },
    confirmButtonContainer: {
      width: '100%',
      paddingTop: screenHeight * BUTTONS_GAP_RATIO,
    },
  });

export default NumpadInput;
