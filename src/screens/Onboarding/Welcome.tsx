import React, {useEffect, useState} from 'react';
import {StyleSheet} from 'react-native';
import {
  StackNavigationOptions,
  StackNavigationProp,
} from '@react-navigation/stack';

import GradientBackground from '../../components/GradientBackground';
import LoadingIndicator from '../../components/LoadingIndicator';
import {initWallet, startLnd} from '../../reducers/lightning';
import {setSeed} from '../../reducers/onboarding';
import {setLitecoinBackend} from '../../reducers/settings';
import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {resetWalletSetupTrace} from '../../utils/walletSetupTrace';
import WalletSetupStalled from './WalletSetupStalled';

type RootStackParamList = {
  Welcome: undefined;
  NewWalletStack: undefined;
};

interface Props {
  navigation: StackNavigationProp<RootStackParamList, 'Welcome'>;
}

// Wallet creation normally finishes well inside this
const SLOW_SETUP_MS = 10_000;

const Welcome: React.FC<Props> = ({navigation}) => {
  const dispatch = useAppDispatch();
  const isOnboarded = useAppSelector(state => state.onboarding.isOnboarded);
  const lndActive = useAppSelector(state => state.lightning.lndActive);
  const [slowSetup, setSlowSetup] = useState(false);

  useEffect(() => {
    if (isOnboarded) return;

    resetWalletSetupTrace();
    // An interrupted setup can resume here with an older backend setting.
    dispatch(setLitecoinBackend('electrum'));
    let cancelled = false;
    const startWallet = async () => {
      try {
        await dispatch(setSeed());
      } catch {
        // setSeed recorded the failure for WalletSetupStalled.
        return;
      }
      if (!cancelled) dispatch(startLnd());
    };
    startWallet();

    const timer = setTimeout(() => setSlowSetup(true), SLOW_SETUP_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [dispatch, isOnboarded]);

  useEffect(() => {
    if (!lndActive || isOnboarded) return;

    // Give LND's state subscription time to settle before wallet initialization.
    const timer = setTimeout(() => dispatch(initWallet()), 1500);
    return () => clearTimeout(timer);
  }, [dispatch, lndActive, isOnboarded]);

  useEffect(() => {
    if (isOnboarded) {
      navigation.reset({
        index: 0,
        routes: [{name: 'NewWalletStack'}],
      });
    }
  }, [isOnboarded, navigation]);

  return (
    <GradientBackground style={styles.container}>
      <LoadingIndicator visible={!isOnboarded}>
        {slowSetup ? <WalletSetupStalled /> : null}
      </LoadingIndicator>
    </GradientBackground>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1},
});

export const WelcomeNavigationOptions = (): StackNavigationOptions => {
  return {
    headerTitle: () => null,
    headerTitleAlign: 'left',
    headerTransparent: true,
    headerTintColor: 'white',
    headerLeft: () => null,
    gestureEnabled: false,
  };
};

export default Welcome;
