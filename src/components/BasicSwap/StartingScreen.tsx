import React, {useEffect, useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {belongsToAnotherSeed, clearMbsxData} from '../../services/basicswap';
import {setConsentDue, setError, setFirstStart} from '../../reducers/basicswap';
import {colors} from '../../theme/basicswap';
import BasicSwapMark from './BasicSwapMark';
import ConsentScreen from './ConsentScreen';
import FirstStart from './FirstStart';

const STEP_TEXT: Record<string, string> = {
  key: 'Deriving the swap key',
  config: 'Loading settings',
  database: 'Checking the database',
  swaps: 'Resuming swaps',
  block_index: 'Loading block headers',
  anchors: 'Checking chain anchors',
  servers: 'Connecting to servers',
  bridge: 'Connecting to the swap server',
};

type Props = {onRetry: () => void};

const StartingScreen: React.FC<Props> = ({onRetry}) => {
  const dispatch = useAppDispatch();
  const running = useAppSelector(state => state.mbsx.running);
  const error = useAppSelector(state => state.mbsx.error);
  const step = useAppSelector(state => state.mbsx.startupStep);
  const firstStart = useAppSelector(state => state.mbsx.firstStart);
  const consentDue = useAppSelector(state => state.mbsx.consentDue);
  const [otherSeed, setOtherSeed] = useState(false);

  useEffect(() => {
    let live = true;
    setOtherSeed(false);
    if (error) {
      belongsToAnotherSeed().then(
        other => {
          if (live) {
            setOtherSeed(other);
          }
        },
        () => undefined,
      );
    }
    return () => {
      live = false;
    };
  }, [error]);

  if (consentDue) {
    return (
      <ConsentScreen
        onAccepted={() => {
          dispatch(setConsentDue(false));
          onRetry();
        }}
      />
    );
  }
  if (running && step !== 'bridge') {
    return null;
  }
  if (firstStart && !running) {
    return (
      <FirstStart
        recovered={firstStart.recovered}
        onDone={() => {
          dispatch(setFirstStart(null));
          onRetry();
        }}
      />
    );
  }

  const clear = () =>
    Alert.alert(
      'Clear Swap Data',
      "This swap data was made with another seed phrase, so this wallet can't finish its swaps. Clearing deletes them, including any still in progress. To finish them instead, restore the seed phrase that made them.",
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Clear',
          style: 'destructive',
          onPress: () =>
            clearMbsxData().then(onRetry, (e: Error) =>
              dispatch(setError(e.message)),
            ),
        },
      ],
    );

  return (
    <View style={styles.screen} testID="mbsx-starting">
      <View style={styles.logo}>
        <BasicSwapMark width={168} />
      </View>
      {error ? (
        <>
          <Text style={styles.title}>Swaps Did Not Start</Text>
          <Text style={styles.error}>{error}</Text>
          <TouchableOpacity
            testID="mbsx-starting-retry"
            accessibilityRole="button"
            onPress={onRetry}>
            <Text style={styles.retry}>Retry</Text>
          </TouchableOpacity>
          {otherSeed ? (
            <TouchableOpacity
              testID="mbsx-starting-clear"
              accessibilityRole="button"
              onPress={clear}>
              <Text style={styles.clear}>Clear Swap Data</Text>
            </TouchableOpacity>
          ) : null}
        </>
      ) : (
        <>
          <ActivityIndicator color={colors.primary} size="large" />
          <Text style={styles.title}>Starting BasicSwap</Text>
          {step ? (
            <Text style={styles.step} testID="mbsx-starting-step">
              {STEP_TEXT[step] ?? step}
            </Text>
          ) : null}
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.page,
    paddingHorizontal: 24,
  },
  logo: {
    marginBottom: 28,
  },
  title: {
    marginTop: 16,
    color: colors.text,
    fontFamily: 'Satoshi Variable',
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  step: {
    marginTop: 6,
    color: colors.textSecondary,
    fontFamily: 'Satoshi Variable',
    fontSize: 14,
    textAlign: 'center',
  },
  error: {
    marginTop: 8,
    color: colors.danger,
    fontFamily: 'Satoshi Variable',
    fontSize: 14,
    textAlign: 'center',
  },
  retry: {
    marginTop: 16,
    color: colors.primary,
    fontFamily: 'Satoshi Variable',
    fontSize: 15,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  clear: {
    marginTop: 16,
    color: colors.danger,
    fontFamily: 'Satoshi Variable',
    fontSize: 15,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
});

export default StartingScreen;
