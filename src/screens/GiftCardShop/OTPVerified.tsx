import React, {useContext, useEffect} from 'react';
import {View, StyleSheet} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import {StackNavigationProp} from '@react-navigation/stack';

import WhiteButtonV2 from '../../components/ButtonsV2/WhiteButtonV2';
import GradientBackground from '../../components/GradientBackground';
import {useFixedBottomStyle} from '../../components/ButtonsV2/fixedBottomStyle';
import {NewWalletStackParamList} from '../../navigation/types';
import {
  getFontSize,
  getCommonStyles,
} from '../../components/GiftCardShop/theme';

import TranslateText from '../../components/TranslateText';
import {ScreenSizeContext} from '../../context/screenSize';

const OTPVerified: React.FC = () => {
  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);
  const styles = getStyles(SCREEN_HEIGHT);
  const fixedBottomStyle = useFixedBottomStyle();
  const commonStyles = getCommonStyles(SCREEN_WIDTH, SCREEN_HEIGHT);

  const navigation =
    useNavigation<StackNavigationProp<NewWalletStackParamList>>();

  // TODO: gestureEnabled: false is currently not working, check on it later
  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', e => {
      // Allow reset actions (from handleGoBack), block back gestures
      if (e.data.action.type !== 'RESET') {
        e.preventDefault();
      }
    });
    return unsubscribe;
  }, [navigation]);

  const handleGoBack = () => {
    // navigation.reset({
    //   index: 0,
    //   routes: [{name: 'GiftCardShop'}],
    // });
    navigation.navigate({name: 'Main', params: {}});
  };

  return (
    <GradientBackground style={[commonStyles.container, commonStyles.centered]}>
      <TranslateText
        textKey="verified"
        domain="nexusShop"
        maxSizeInPixels={SCREEN_HEIGHT * 0.036}
        textStyle={styles.verifiedText}
        numberOfLines={1}
      />
      <View style={fixedBottomStyle}>
        <WhiteButtonV2
          textKey="to_the_shop"
          textDomain="nexusShop"
          onPress={handleGoBack}
        />
      </View>
    </GradientBackground>
  );
};

const getStyles = (screenHeight: number) =>
  StyleSheet.create({
    verifiedText: {
      width: '100%',
      fontSize: getFontSize(screenHeight).xxxl,
      fontWeight: '600',
      fontFamily: 'Satoshi Variable',
      color: '#fff',
      textAlign: 'center',
    },
  });

export default OTPVerified;
