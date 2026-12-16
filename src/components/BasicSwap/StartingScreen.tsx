import React, {useEffect, useState} from 'react';
import {Alert, StyleSheet, Text, TouchableOpacity, View} from 'react-native';

import {SvgXml} from 'react-native-svg';
import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {
  clearMbsxData,
  confirmLegacyOwner,
  swapDataOwnershipIssue,
  type OwnershipIssue,
} from '../../services/basicswap';
import {setConsentDue, setError} from '../../reducers/basicswap';
import {colors} from '../../theme/basicswap';
import {basicswapLogoXml} from '../../assets/icons/basicswapLogo';
import ConsentScreen from './ConsentScreen';

type Props = {onRetry: () => void};

const StartingScreen: React.FC<Props> = ({onRetry}) => {
  const dispatch = useAppDispatch();
  const error = useAppSelector(state => state.mbsx.error);
  const consentDue = useAppSelector(state => state.mbsx.consentDue);
  const [ownershipIssue, setOwnershipIssue] = useState<OwnershipIssue | null>(
    null,
  );

  useEffect(() => {
    let live = true;
    setOwnershipIssue(null);
    if (error) {
      swapDataOwnershipIssue().then(
        other => {
          if (live) {
            setOwnershipIssue(other);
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
  if (!error) return null;

  const clear = () =>
    Alert.alert(
      'Clear Swap Data',
      'Clearing deletes this database, including swaps still in progress. To keep existing swaps, restore the seed phrase that made them.',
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

  const confirmOwner = () =>
    Alert.alert(
      'Confirm Original Wallet',
      'Continue only if this wallet uses the same seed phrase that created these swaps. A different seed cannot sign for them.',
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Use Original Wallet',
          onPress: () =>
            confirmLegacyOwner().then(onRetry, (e: Error) =>
              dispatch(setError(e.message)),
            ),
        },
      ],
    );

  return (
    <View style={styles.screen} testID="mbsx-starting">
      <SvgXml xml={basicswapLogoXml} width={168} height={44} />
      <Text style={styles.title}>Swaps Did Not Start</Text>
      <Text style={styles.error}>{error}</Text>
      <TouchableOpacity
        testID="mbsx-starting-retry"
        accessibilityRole="button"
        onPress={onRetry}>
        <Text style={styles.retry}>Retry</Text>
      </TouchableOpacity>
      {ownershipIssue === 'unverified' ? (
        <TouchableOpacity accessibilityRole="button" onPress={confirmOwner}>
          <Text style={styles.retry}>I Restored the Original Wallet</Text>
        </TouchableOpacity>
      ) : null}
      {ownershipIssue ? (
        <TouchableOpacity
          testID="mbsx-starting-clear"
          accessibilityRole="button"
          onPress={clear}>
          <Text style={styles.clear}>Clear Swap Data</Text>
        </TouchableOpacity>
      ) : null}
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
  title: {
    marginTop: 16,
    color: colors.text,
    fontFamily: 'Satoshi Variable',
    fontSize: 17,
    fontWeight: '700',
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
