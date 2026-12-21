import React, {useContext, useEffect, useState} from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';
import {WalletState} from 'react-native-nitro-lndltc';

import TranslateText from '../../components/TranslateText';
import {ScreenSizeContext} from '../../context/screenSize';
import {useAppSelector} from '../../store/hooks';
import {
  useWalletSetupTrace,
  walletSetupStartedAt,
} from '../../utils/walletSetupTrace';

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
const yesNo = (value: boolean) => (value ? 'yes' : 'no');

// Shown under the onboarding spinner once wallet creation has run long, so a
// screenshot says which step it is stuck on
const WalletSetupStalled: React.FC = () => {
  const {width, height} = useContext(ScreenSizeContext);
  const styles = getStyles(width, height);

  const {task, beingRecovered, isOnboarded} = useAppSelector(
    state => state.onboarding,
  );
  const {lndActive, walletState} = useAppSelector(state => state.lightning);
  const {litecoinBackend, torEnabled} = useAppSelector(state => state.settings);
  const steps = useWalletSetupTrace();

  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const lines = [
    `waiting ${seconds(now - walletSetupStartedAt())} · presync ${task}`,
    `lnd active ${yesNo(lndActive)} · wallet state ${
      walletState === null ? 'none' : WalletState[walletState]
    } · onboarded ${yesNo(isOnboarded)}`,
    `backend ${litecoinBackend} · tor ${torEnabled ? 'on' : 'off'} · restoring ${yesNo(
      beingRecovered === true,
    )}`,
    ...steps.map(
      entry =>
        `+${seconds(entry.at)} ${entry.step}${
          entry.error ? ` failed: ${entry.error}` : ''
        }`,
    ),
  ];

  return (
    <View style={styles.container}>
      <TranslateText
        textKey={beingRecovered ? 'wallet_restore_slow' : 'wallet_setup_slow'}
        domain="onboarding"
        textStyle={styles.message}
        maxSizeInPixels={height * 0.02}
      />
      <ScrollView style={styles.debug} contentContainerStyle={styles.debugContent}>
        <Text selectable style={styles.debugText}>
          {lines.join('\n')}
        </Text>
      </ScrollView>
    </View>
  );
};

const getStyles = (screenWidth: number, screenHeight: number) =>
  StyleSheet.create({
    container: {
      width: screenWidth - 40,
      marginTop: screenHeight * 0.03,
      alignItems: 'center',
    },
    message: {
      color: '#fff',
      fontFamily: 'Satoshi Variable',
      fontSize: screenHeight * 0.018,
      fontWeight: '700',
      textAlign: 'center',
    },
    debug: {
      width: '100%',
      maxHeight: screenHeight * 0.3,
      marginTop: screenHeight * 0.02,
      borderRadius: screenHeight * 0.012,
      backgroundColor: 'rgba(0, 0, 0, 0.35)',
    },
    debugContent: {
      padding: screenHeight * 0.012,
    },
    debugText: {
      color: 'rgba(255, 255, 255, 0.85)',
      fontFamily: 'Courier',
      fontSize: screenHeight * 0.013,
    },
  });

export default WalletSetupStalled;
