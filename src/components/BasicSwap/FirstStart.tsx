import React, {useContext, useEffect, useState} from 'react';
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import {ScreenSizeContext} from '../../context/screenSize';
import {firstStartCoins, saveFirstStart} from '../../services/basicswap';
import type {FirstStartCoin} from '../../services/basicswap';
import {swapCards} from '../../theme/basicswap/swapCards';
import {colors, getMbsxStyles} from '../../theme/basicswap';

type Props = {recovered: boolean; onDone: () => void};

const FirstStart: React.FC<Props> = ({recovered, onDone}) => {
  const {height: SCREEN_HEIGHT} = useContext(ScreenSizeContext);
  const styles = getMbsxStyles(SCREEN_HEIGHT);
  const [coins, setCoins] = useState<FirstStartCoin[] | null>(null);
  const [recover, setRecover] = useState(recovered);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    firstStartCoins().then(setCoins, (e: Error) => setError(e.message));
  }, []);

  const toggle = (coin: string, enabled: boolean) =>
    setCoins(prev =>
      prev ? prev.map(c => (c.coin === coin ? {...c, enabled} : c)) : prev,
    );

  const done = () => {
    if (!coins) {
      return;
    }
    setSaving(true);
    setError('');
    saveFirstStart(
      Object.fromEntries(coins.map(c => [c.coin, c.enabled])),
      recover,
    ).then(onDone, (e: Error) => {
      setSaving(false);
      setError(e.message);
    });
  };

  return (
    <ScrollView
      style={look.screen}
      contentContainerStyle={look.content}
      testID="mbsx-first-start">
      <Text style={look.title}>Set Up Swaps</Text>
      <View style={swapCards.card}>
        <Text style={swapCards.section}>Coins</Text>
        {(coins ?? []).map(c => (
          <View key={c.coin} style={look.row}>
            <Text style={styles.label}>{c.coin.toUpperCase()}</Text>
            {c.host ? (
              <Text style={styles.value}>Always on</Text>
            ) : (
              <Switch
                testID={`mbsx-first-start-coin-${c.coin}`}
                value={c.enabled}
                onValueChange={value => toggle(c.coin, value)}
              />
            )}
          </View>
        ))}
      </View>
      <View style={swapCards.card}>
        <Text style={swapCards.section}>Recovery</Text>
        <View style={look.row}>
          <Text style={[styles.label, look.rowLabel]}>
            Recover Swaps and Pay-Ins
          </Text>
          <Switch
            testID="mbsx-first-start-recover"
            value={recover}
            onValueChange={setRecover}
          />
        </View>
        <Text style={look.note}>
          Looks for the pay-ins and open swaps this seed phrase made before, on
          each coin's chain and on the swap server. Without it, open swaps can
          lose their coins; Recover Swaps in Settings finds them later.
        </Text>
      </View>
      {error !== '' ? (
        <Text testID="mbsx-first-start-error" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <TouchableOpacity
        testID="mbsx-first-start-continue"
        style={[styles.button, !coins || saving ? styles.buttonDisabled : null]}
        disabled={!coins || saving}
        onPress={done}>
        <Text style={styles.buttonText}>Start Swaps</Text>
      </TouchableOpacity>
    </ScrollView>
  );
};

const look = StyleSheet.create({
  screen: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.page,
  },
  content: {
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  title: {
    marginBottom: 16,
    color: colors.text,
    fontFamily: 'Satoshi Variable',
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  rowLabel: {
    flex: 1,
    marginRight: 12,
  },
  note: {
    marginTop: 8,
    color: colors.textSecondary,
    fontFamily: 'Satoshi Variable',
    fontSize: 14,
  },
});

export default FirstStart;
