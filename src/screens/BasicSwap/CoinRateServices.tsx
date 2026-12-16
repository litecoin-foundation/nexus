import React, {useContext, useEffect, useState} from 'react';
import {
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {useKeyboardHeight} from '../../components/BasicSwap/useKeyboardHeight';
import type {StackScreenProps} from '@react-navigation/stack';

import {ScreenSizeContext} from '../../context/screenSize';
import {useAppSelector} from '../../store/hooks';
import SwapFields from '../../components/BasicSwap/SwapFields';
import SwapFooter from '../../components/BasicSwap/SwapFooter';
import {getNetwork} from '../../services/basicswap/network';
import {
  RATE_SOURCES,
  SOURCE_NAMES,
  readRateServices,
  refreshRates,
  writeRateServices,
} from '../../services/basicswap/rates';
import type {
  RateServices,
  RateSource,
  SourceResult,
} from '../../services/basicswap/rates';
import {useUnsavedDraftGuard} from './settingsDraft';
import {swapCards} from '../../theme/basicswap/swapCards';
import {getMbsxStyles} from '../../theme/basicswap';
import type {NexusSwapStackParamList} from '../../navigation/types';
import {useShowUtcTimes} from '../../utils/basicswap/stateText';

type Props = StackScreenProps<NexusSwapStackParamList, 'CoinRateServices'>;

const PLANS: RateServices['coingecko']['plan'][] = ['demo', 'pro'];
const PLAN_LABELS: Record<(typeof PLANS)[number], string> = {
  demo: 'Demo',
  pro: 'Pro',
};

// Outlives the page, as the settings draft outlives the section
let unsaved: RateServices | null = null;

const time = (at: number, utc: boolean) =>
  utc
    ? `${new Date(at * 1000).toISOString().slice(11, 19)} UTC`
    : new Date(at * 1000).toLocaleTimeString();

const resultText = (result: SourceResult | undefined, utc: boolean): string => {
  if (!result) {
    return 'Not Asked Yet';
  }
  switch (result.kind) {
    case 'ok':
      return result.coins.length > 0
        ? `${result.coins.join(', ')} at ${time(result.at, utc)}`
        : `No rates at ${time(result.at, utc)}`;
    case 'limited':
      return `Rate limited until ${time(result.until, utc)}`;
    case 'failed':
      return `Failed at ${time(result.at, utc)}: ${result.message}`;
  }
};

const CoinRateServices: React.FC<Props> = () => {
  const utc = useShowUtcTimes();
  const {height: SCREEN_HEIGHT} = useContext(ScreenSizeContext);
  const styles = getMbsxStyles(SCREEN_HEIGHT);
  const keyboardHeight = useKeyboardHeight();
  const results = useAppSelector(state => state.mbsx.rateResults);
  const [saved, setSaved] = useState<RateServices | null>(null);
  const [draft, setDraftState] = useState<RateServices | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    readRateServices().then(
      stored => {
        if (live) {
          setSaved(stored);
          setDraftState(unsaved ?? stored);
        }
      },
      () => {
        if (live) {
          setError(
            'Could not read your saved coin rate settings. Reopen this screen to retry.',
          );
        }
      },
    );
    return () => {
      live = false;
    };
  }, []);

  const dirty =
    saved !== null &&
    draft !== null &&
    JSON.stringify(draft) !== JSON.stringify(saved);

  useUnsavedDraftGuard(dirty, () => {
    unsaved = null;
    setDraftState(saved);
  });

  const edit = (update: (prev: RateServices) => RateServices) => {
    setStatus('');
    setDraftState(prev => {
      if (!prev) {
        return prev;
      }
      unsaved = update(prev);
      return unsaved;
    });
  };

  const save = async () => {
    if (!draft) {
      return;
    }
    setError('');
    setSaving(true);
    try {
      await writeRateServices(draft);
      setSaved(draft);
      unsaved = null;
      setStatus('Saved');
      refreshRates();
    } catch (e) {
      setError(`Could not save: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  if (!draft || !saved) {
    return (
      <View style={styles.container}>
        <Text style={styles.empty}>{error || 'Loading…'}</Text>
      </View>
    );
  }

  const sourceStatus = (source: RateSource) => (
    <Text testID={`mbsx-rates-status-${source}`} style={styles.value}>
      {saved.enabled ? resultText(results[source], utc) : 'Off'}
    </Text>
  );

  const keyField = (
    source: 'coingecko' | 'coinpaprika',
    key: string,
    setKey: (value: string) => void,
  ) => (
    <>
      <TextInput
        testID={`mbsx-rates-${source}-key`}
        style={styles.input}
        value={key}
        placeholder="API Key (Optional)"
        onChangeText={setKey}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
      />
      {key !== '' ? (
        <TouchableOpacity
          testID={`mbsx-rates-${source}-remove`}
          style={styles.buttonSecondary}
          onPress={() => setKey('')}>
          <Text style={styles.buttonSecondaryText}>Remove Key</Text>
        </TouchableOpacity>
      ) : null}
    </>
  );

  return (
    <View style={styles.container}>
      <SwapFields>
        {getNetwork() === 'regtest' ? (
          <Text testID="mbsx-rates-regtest" style={look.note}>
            Regtest uses the swap server's prices; nothing is fetched.
          </Text>
        ) : null}
        <View style={swapCards.card}>
          <View style={look.switchRow}>
            <Text style={styles.label}>Fetch Coin Rates</Text>
            <Switch
              testID="mbsx-rates-enabled"
              value={draft.enabled}
              onValueChange={enabled => edit(prev => ({...prev, enabled}))}
            />
          </View>
          <Text style={look.note}>
            {draft.enabled
              ? `Offers and amounts are checked against ${RATE_SOURCES.map(
                  source => SOURCE_NAMES[source],
                ).join(', ')}, in that order.`
              : "Off, the swap server's prices are used without a check."}
          </Text>
        </View>

        <Text style={[swapCards.section, look.blockTitle]}>
          {SOURCE_NAMES.coinbase}
        </Text>
        <View style={swapCards.card}>
          {sourceStatus('coinbase')}
          <Text style={look.note}>No key needed.</Text>
        </View>

        <Text style={[swapCards.section, look.blockTitle]}>
          {SOURCE_NAMES.coingecko}
        </Text>
        <View style={swapCards.card}>
          {sourceStatus('coingecko')}
          <Text style={[styles.inputLabel, look.fieldLabel]}>Plan</Text>
          <View style={styles.modeRow}>
            {PLANS.map(plan => {
              const active = draft.coingecko.plan === plan;
              return (
                <TouchableOpacity
                  key={plan}
                  testID={`mbsx-rates-coingecko-${plan}`}
                  style={[
                    styles.modeOption,
                    active ? styles.modeOptionActive : null,
                  ]}
                  onPress={() =>
                    edit(prev => ({
                      ...prev,
                      coingecko: {...prev.coingecko, plan},
                    }))
                  }>
                  <Text
                    style={[
                      styles.modeText,
                      active ? styles.modeTextActive : null,
                    ]}>
                    {PLAN_LABELS[plan]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {keyField('coingecko', draft.coingecko.key, key =>
            edit(prev => ({...prev, coingecko: {...prev.coingecko, key}})),
          )}
        </View>

        <Text style={[swapCards.section, look.blockTitle]}>
          {SOURCE_NAMES.coinpaprika}
        </Text>
        <View style={swapCards.card}>
          {sourceStatus('coinpaprika')}
          {keyField('coinpaprika', draft.coinpaprika.key, key =>
            edit(prev => ({...prev, coinpaprika: {key}})),
          )}
        </View>

        <Text style={[swapCards.section, look.blockTitle]}>
          {SOURCE_NAMES.mexc}
        </Text>
        <View style={swapCards.card}>
          {sourceStatus('mexc')}
          <Text style={look.note}>No key needed.</Text>
        </View>

        <Text style={[swapCards.section, look.blockTitle]}>
          {SOURCE_NAMES.kraken}
        </Text>
        <View style={swapCards.card}>
          {sourceStatus('kraken')}
          <Text style={look.note}>No key needed.</Text>
        </View>
      </SwapFields>
      <SwapFooter
        keyboardHeight={keyboardHeight}
        notice={
          error ? (
            <Text testID="mbsx-rates-error" style={styles.error}>
              {error}
            </Text>
          ) : status ? (
            <Text testID="mbsx-rates-saved" style={styles.status}>
              {status}
            </Text>
          ) : null
        }>
        {dirty ? (
          <TouchableOpacity
            testID="mbsx-rates-save"
            style={[styles.button, saving ? styles.buttonDisabled : null]}
            disabled={saving}
            onPress={save}>
            <Text style={styles.buttonText}>Save</Text>
          </TouchableOpacity>
        ) : null}
      </SwapFooter>
    </View>
  );
};

const look = StyleSheet.create({
  blockTitle: {
    marginTop: 18,
    marginBottom: 12,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  note: {
    marginTop: 8,
    fontFamily: 'Satoshi Variable',
    color: '#747E87',
    fontSize: 14,
  },
  fieldLabel: {
    marginTop: 12,
  },
});

export default CoinRateServices;
