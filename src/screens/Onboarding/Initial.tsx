import React, {useEffect, useContext} from 'react';
import {Image, StyleSheet, View} from 'react-native';
import {StackNavigationProp} from '@react-navigation/stack';
import {getLocales} from 'react-native-localize';

import WhiteButtonV2 from '../../components/ButtonsV2/WhiteButtonV2';
import WhiteClearButtonV2 from '../../components/ButtonsV2/WhiteClearButtonV2';
import {useFixedBottomStyle} from '../../components/ButtonsV2/fixedBottomStyle';
import TranslateText from '../../components/TranslateText';
import {useAppDispatch} from '../../store/hooks';
import {
  detectCurrencyCode,
  setExplorer,
  setLanguage,
} from '../../reducers/settings';
import {genSeed, getNeutrinoCache} from '../../reducers/onboarding';

import {ScreenSizeContext} from '../../context/screenSize';
import GradientBackground from '../../components/GradientBackground';

// Where the logo's top sits, from the onboarding artboard.
const LOGO_TOP_RATIO = 0.1993;

type RootStackParamList = {
  Initial: undefined;
  Pin: undefined;
  Recover: undefined;
};

interface Props {
  navigation: StackNavigationProp<RootStackParamList, 'Initial'>;
}

const Initial = (props: Props) => {
  const {navigation} = props;
  const dispatch = useAppDispatch();

  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);
  const styles = getStyles(SCREEN_WIDTH, SCREEN_HEIGHT);
  const fixedBottomStyle = useFixedBottomStyle();

  useEffect(() => {
    dispatch(detectCurrencyCode());
    dispatch(setExplorer('Litecoin Space'));
    dispatch(
      setLanguage(getLocales()[0].languageCode, getLocales()[0].languageTag),
    );
  }, [dispatch]);

  // fetch neutrino cache!
  useEffect(() => {
    dispatch(getNeutrinoCache());
  }, [dispatch]);

  return (
    <GradientBackground style={styles.container} logoGlow>
      <View style={styles.logoContainer}>
        <Image
          style={styles.logo}
          source={require('../../assets/images/big-nexus-logo.png')}
        />
        <Image
          style={styles.wordmark}
          source={require('../../assets/images/nexus-text-logo.png')}
        />
        <TranslateText
          textKey="for_litecoin"
          domain="onboarding"
          textStyle={styles.logoText}
        />
      </View>
      <View style={[fixedBottomStyle, styles.btnsContainer]}>
        <WhiteButtonV2
          textKey="create_wallet"
          textDomain="onboarding"
          onPress={() => {
            dispatch(genSeed());
            navigation.navigate('Pin');
          }}
        />
        <WhiteClearButtonV2
          textKey="already_wallet"
          textDomain="onboarding"
          onPress={() => {
            navigation.navigate('Recover');
          }}
        />
      </View>
    </GradientBackground>
  );
};

const getStyles = (screenWidth: number, screenHeight: number) =>
  StyleSheet.create({
    container: {
      flex: 1,
    },
    logoContainer: {
      position: 'absolute',
      top: screenHeight * LOGO_TOP_RATIO,
      left: 0,
      right: 0,
      alignItems: 'center',
    },
    // the splash logo's size
    logo: {
      width: 100,
      height: 126,
    },
    wordmark: {
      marginTop: 29,
    },
    logoText: {
      // tucks into the wordmark image's empty bottom, as on the artboard
      marginTop: -13,
      opacity: 0.6,
      color: 'white',
      fontFamily: 'Satoshi Variable',
      fontSize: screenHeight * 0.0149,
      lineHeight: screenHeight * 0.0272,
      fontWeight: '700',
      letterSpacing: -0.28,
    },
    btnsContainer: {
      gap: screenHeight * 0.015,
    },
  });

Initial.navigationOptions = {
  headerTransparent: true,
  headerBackTitleVisible: false,
  headerShown: false,
};

export default Initial;
