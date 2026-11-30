import React, {useEffect, useState} from 'react';
import {Alert, StyleSheet, Text, TouchableOpacity, View} from 'react-native';

import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {
  applyConfig,
  coinsWithActiveSwaps,
  dismissDispute,
  getInfo,
  isRunning,
  onMessage,
  readConfig,
  readDismissedDisputes,
} from '../../services/basicswap';
import {setError, setRunning} from '../../reducers/basicswap';
import {colors} from '../../theme/basicswap';

type Dispute = {
  ticker: string;
  url: string;
  height: number;
  source: 'glue' | 'database';
};

const disputeKey = (dispute: Dispute) =>
  `${dispute.ticker} ${dispute.url} ${dispute.height} ${dispute.source}`;

const readDisputes = (): Dispute[] =>
  Object.entries(getInfo()?.coins ?? {}).flatMap(([ticker, coin]) =>
    coin.anchor_dispute ? [{ticker, ...coin.anchor_dispute}] : [],
  );

const otherParty = (dispute: Dispute) =>
  dispute.source === 'glue'
    ? 'the swap server'
    : 'the chain stored on this device';

const AnchorDispute: React.FC = () => {
  const dispatch = useAppDispatch();
  const running = useAppSelector(state => state.mbsx.running);
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [dismissed, setDismissed] = useState<Set<string> | null>(null);
  const [disabling, setDisabling] = useState(false);

  useEffect(() => {
    let mounted = true;
    readDismissedDisputes().then(keys => {
      if (mounted) {
        setDismissed(new Set(keys));
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!running) {
      setDisputes([]);
      return;
    }
    const load = () => setDisputes(readDisputes());
    load();
    const subscription = onMessage(load);
    return () => subscription.remove();
  }, [running]);

  const shown = dismissed
    ? disputes.filter(dispute => !dismissed.has(disputeKey(dispute)))
    : [];
  if (shown.length === 0) {
    return null;
  }

  const dismiss = (dispute: Dispute) => {
    const key = disputeKey(dispute);
    setDismissed(previous => new Set(previous).add(key));
    void dismissDispute(key);
  };

  const disable = async ({ticker, url}: Dispute) => {
    setDisabling(true);
    dispatch(setError(null));
    try {
      const config = await readConfig();
      const key = ticker.toLowerCase();
      if (!config?.coins[key]) {
        throw new Error(`No ${ticker} settings to change`);
      }
      await applyConfig({
        ...config,
        coins: {
          ...config.coins,
          [key]: {
            ...config.coins[key],
            electrumx: config.coins[key].electrumx.map(server =>
              server.url === url ? {...server, disabled: true} : server,
            ),
          },
        },
      });
    } catch (e) {
      dispatch(setError((e as Error).message));
    } finally {
      dispatch(setRunning(isRunning()));
      setDisputes(readDisputes());
      setDisabling(false);
    }
  };

  const confirmDisable = async (dispute: Dispute) => {
    const config = await readConfig();
    const enabled = (
      config?.coins[dispute.ticker.toLowerCase()]?.electrumx ?? []
    ).filter(server => !server.disabled);
    if (!enabled.some(server => server.url === dispute.url)) {
      Alert.alert(
        'Disable Server',
        `${dispute.url} is no longer an enabled ${dispute.ticker} server.`,
      );
      dismiss(dispute);
      return;
    }
    if (enabled.length <= 1) {
      Alert.alert(
        'Disable Server',
        `${dispute.url} is the only ${dispute.ticker} server enabled, and the app ` +
          `needs one to watch ${dispute.ticker}. Add another in Settings first.`,
      );
      return;
    }
    const swapping = coinsWithActiveSwaps()?.has(dispute.ticker)
      ? ` A ${dispute.ticker} swap is in progress, so be sure before changing servers.`
      : '';
    Alert.alert(
      'Disable Server',
      `${dispute.url} reported a different ${dispute.ticker} block than ` +
        `${otherParty(dispute)}. Either may be wrong: if this server is right, ` +
        `disabling it lets the other chain through.${swapping} ` +
        'Disable it? It can be turned back on in Settings.',
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Disable',
          style: 'destructive',
          onPress: () => disable(dispute),
        },
      ],
    );
  };

  return (
    <>
      {shown.map(dispute => (
        <View key={dispute.ticker} style={styles.banner}>
          <Text style={styles.text}>
            {`${dispute.ticker} server ${dispute.url} disagrees with ${otherParty(dispute)}`}
          </Text>
          <TouchableOpacity
            testID={`mbsx-anchor-dispute-dismiss-${dispute.ticker}`}
            accessibilityRole="button"
            disabled={disabling}
            onPress={() => dismiss(dispute)}>
            <Text style={styles.action}>Dismiss</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID={`mbsx-anchor-dispute-disable-${dispute.ticker}`}
            accessibilityRole="button"
            disabled={disabling}
            onPress={() => void confirmDisable(dispute)}>
            <Text style={[styles.action, disabling ? styles.actionBusy : null]}>
              {disabling ? 'Disabling…' : 'Disable'}
            </Text>
          </TouchableOpacity>
        </View>
      ))}
    </>
  );
};

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.danger,
    paddingVertical: 4,
    paddingHorizontal: 12,
  },
  text: {
    flexShrink: 1,
    color: colors.white,
    fontFamily: 'Satoshi Variable',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  action: {
    marginLeft: 12,
    color: colors.white,
    fontFamily: 'Satoshi Variable',
    fontSize: 13,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  actionBusy: {
    opacity: 0.6,
    textDecorationLine: 'none',
  },
});

export default AnchorDispute;
