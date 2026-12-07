import React from 'react';
import {StyleSheet, Alert} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import {StackNavigationProp} from '@react-navigation/stack';
import {useTranslation} from 'react-i18next';

import RecoveryField from '../../components/RecoveryField';
import ScreenHeader, {
  useScreenHeaderArrival,
  useScreenHeaderLayout,
} from '../../components/ScreenHeader';

import {useAppSelector} from '../../store/hooks';

import CustomSafeAreaView from '../../components/CustomSafeAreaView';

type RootStackParamList = {
  Forgot: undefined;
  ChangePincode: {
    type: string;
  };
};

interface Props {
  navigation: StackNavigationProp<RootStackParamList, 'Forgot'>;
}

const Forgot: React.FC<Props> = ({navigation}) => {
  const {seed} = useAppSelector(state => state.onboarding);
  const {t} = useTranslation('onboarding');

  const {rects, paddingHorizontal, titleLeft} = useScreenHeaderLayout();
  const headerFadeStyle = useScreenHeaderArrival();

  const attemptLogin = async (seedAttempt: string[]) => {
    // validate user seed
    if (seedAttempt.toString() !== seed.toString()) {
      await Alert.alert(
        'Incorrect Paper-Key',
        undefined,
        [
          {
            text: 'Retry',
            onPress: undefined,
          },
          {
            text: 'Cancel',
            onPress: () => navigation.goBack(),
            style: 'cancel',
          },
        ],
        {cancelable: false},
      );
      return;
    }

    // if valid navigate to ChangePincode
    // route param 'type' will disable check for old pincode
    // and pop navigation to AuthScreen on success
    navigation.navigate('ChangePincode', {type: 'RESET'});
  };

  return (
    <LinearGradient style={styles.gradient} colors={['#1162E6', '#0F55C7']}>
      <CustomSafeAreaView
        styles={{...styles.safeArea}}
        edges={['top', 'bottom']}>
        <RecoveryField
          handleLogin={seedAttempt => attemptLogin(seedAttempt)}
          headerText={t('forgot_pin_description')}
          headerTextPaddingHorizontal={titleLeft}
          isLitewalletRecovery={false}
          isScreenFocused={() => navigation.isFocused()}
        />
      </CustomSafeAreaView>
      <ScreenHeader
        rects={rects}
        paddingHorizontal={paddingHorizontal}
        titleKey="recover_with_seed"
        titleDomain="onboarding"
        fadeStyle={headerFadeStyle}
      />
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  gradient: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
});

export default Forgot;
