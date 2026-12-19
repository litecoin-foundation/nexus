import React, {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {useKeyboardHeight} from '../../components/BasicSwap/useKeyboardHeight';
import {useNavigation} from '@react-navigation/native';
import type {StackNavigationProp} from '@react-navigation/stack';
import notifee from '@notifee/react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import {ScreenSizeContext} from '../../context/screenSize';
import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {getMbsxStyles} from '../../theme/basicswap';
import {
  COIN_ICONS,
  coinPlate,
  swapCards,
} from '../../theme/basicswap/swapCards';
import {setSwapMarketRate} from '../../reducers/settings';
import {HOST_COIN, SWAP_COINS} from '../../services/basicswap/coins';
import {slippageFor} from '../../components/BasicSwap/useSwapAmounts';
import {setRunning} from '../../reducers/basicswap';
import {
  addCaCert,
  coinServers,
  coinsInUse,
  getInfo,
  isCompiled,
  defaultConfig,
  isRunning,
  listCaCerts,
  removeCaCert,
  rescanDeposits,
  stopDepositScan,
  requestSwapRecovery,
  restoreBirthday,
  serverList,
  updateConfig,
} from '../../services/basicswap';
import type {CaCert, MbsxConfig} from '../../services/basicswap';
import {
  AUTO_REMOVE_DAYS,
  AUTO_REMOVE_MIN_DAYS,
} from '../../services/basicswap/config';
import {
  changedElsewhere,
  coinInUseProblem,
  editBridgeHost,
  withCoinsInUseKept,
  loadSettingsDraft,
  saveSettingsDraft,
  useSettingsDraft,
  useUnsavedDraftGuard,
} from './settingsDraft';
import type {ServerRow} from './settingsDraft';
import {readRateServices} from '../../services/basicswap/rates';
import {
  EXPORT_CONTENTS,
  canSaveLogs,
  exportLogs,
  saveLogs,
} from '../../services/basicswap/exportLogs';
import type {NexusSwapStackParamList} from '../../navigation/types';

// The module's own default when the config leaves it out.
const DEFAULT_MAX_ELECTRUM_SERVERS = 2;

const MbsxSettings: React.FC = () => {
  const {height: SCREEN_HEIGHT} = useContext(ScreenSizeContext);
  const styles = getMbsxStyles(SCREEN_HEIGHT);
  const insets = useSafeAreaInsets();
  const fixedRate = useAppSelector(
    state => state.settings.swapMarketRate !== false,
  );
  const [advanced, setAdvanced] = useState(false);
  const keyboardHeight = useKeyboardHeight();

  const dispatch = useAppDispatch();
  const {config, setConfig, dirty, saved} = useSettingsDraft();
  const storedJson = useAppSelector(state => state.mbsx.settingsStoredJson);
  const [error, setError] = useState('');
  // A coin-scoped error renders inside that coin's block. At the foot of the
  // screen, next to Save, it is off screen for whichever coin was pressed.
  const [errorCoin, setErrorCoin] = useState('');
  const [status, setStatus] = useState('');
  const [rescanned, setRescanned] = useState('');
  const [scanning, setScanning] = useState<Record<string, boolean>>({});
  const [stoppedAt, setStoppedAt] = useState<Record<string, number>>({});
  const [scanHeight, setScanHeight] = useState<Record<string, string>>({});
  const [exporting, setExporting] = useState(false);
  const messages = useAppSelector(state => state.mbsx.messages);

  const [recoveryAsked, setRecoveryAsked] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');
  const [saving, setSaving] = useState(false);
  const [ratesOn, setRatesOn] = useState<boolean | null>(null);
  const [certs, setCerts] = useState<CaCert[]>([]);
  const [certLabel, setCertLabel] = useState('');
  const [certHost, setCertHost] = useState('');
  const [certPort, setCertPort] = useState('');
  const [certPem, setCertPem] = useState('');

  const [serverStates, setServerStates] = useState<Record<string, ServerRow>>(
    {},
  );

  const exportReport = () => {
    // Asked before the file is written, not after: the point of the
    // share sheet is that the user chooses the recipient, and that is
    // only a choice if they know what is in it first.
    Alert.alert(
      'Export Debug Report',
      `The report includes:\n\n${EXPORT_CONTENTS.map(s => `• ${s}`).join(
        '\n',
      )}\n\nYou choose who receives this report.`,
      [
        {text: 'Cancel', style: 'cancel'},
        ...(canSaveLogs
          ? [
              {
                text: 'Save to Downloads',
                onPress: () =>
                  runExport(async () => {
                    const name = await saveLogs(messages);
                    Alert.alert(
                      'Report Saved',
                      `Saved to Downloads as ${name}.`,
                    );
                  }),
              },
            ]
          : []),
        {text: 'Share', onPress: () => runExport(() => exportLogs(messages))},
      ],
    );
  };

  const runExport = async (run: () => Promise<void>) => {
    setExporting(true);
    try {
      await run();
    } catch (e) {
      Alert.alert('Export Failed', (e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  const fail = (message: string, coin = '') => {
    setError(message);
    setErrorCoin(coin);
  };

  const rescan = async (coin: string) => {
    setRescanned('');
    try {
      rescanDeposits(coin.toUpperCase(), await restoreBirthday());
      fail('');
      setRescanned(coin);
    } catch (e) {
      fail((e as Error).message, coin);
    }
  };

  const recoverSwaps = () => {
    setRecoveryAsked(false);
    setRecoveryError('');
    try {
      requestSwapRecovery();
      setRecoveryAsked(true);
    } catch (e) {
      setRecoveryError((e as Error).message);
    }
  };

  const loadCerts = useCallback(() => {
    try {
      setCerts(listCaCerts());
    } catch (e) {
      // Reaches only the db, so this is a real failure rather than the core not
      // being up.  Said out loud: an empty list on a security screen reads as
      // "no anchors" when it means "could not tell".
      setCerts([]);
      fail(`Could not read certificates: ${String(e)}`);
    }
  }, []);

  const readServerStates = useCallback(() => {
    const info = getInfo();
    const states: Record<string, ServerRow> = {};
    const running: Record<string, boolean> = {};
    const stopped: Record<string, number> = {};
    for (const [ticker, coin] of Object.entries(info?.coins ?? {})) {
      for (const server of coin.electrum_servers ?? []) {
        states[`${ticker.toLowerCase()} ${server.url}`] = server;
      }
      running[ticker.toLowerCase()] = coin.deposit_scan !== undefined;
      if (coin.deposit_scan_stopped_at !== undefined) {
        stopped[ticker.toLowerCase()] = Number(coin.deposit_scan_stopped_at);
      }
    }
    setServerStates(states);
    setScanning(running);
    setStoppedAt(stopped);
  }, []);

  const stopScan = (coin: string) => {
    setRescanned('');
    try {
      stopDepositScan(coin.toUpperCase());
      fail('');
    } catch (e) {
      fail((e as Error).message, coin);
    }
    readServerStates();
  };

  const scanFromHeight = (coin: string, height: string) => {
    setRescanned('');
    if (!/^\d+$/.test(height.trim())) {
      fail('Enter a block height', coin);
      return;
    }
    try {
      rescanDeposits(coin.toUpperCase(), undefined, Number(height.trim()));
      fail('');
      setRescanned(coin);
    } catch (e) {
      fail((e as Error).message, coin);
    }
    readServerStates();
  };

  const load = useCallback(async () => {
    if (await loadSettingsDraft(dispatch)) {
      setStatus('Certificate checking was off; set to pinned');
    }
    readServerStates();
    loadCerts();
  }, [dispatch, loadCerts, readServerStates]);

  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const storedJsonRef = useRef(storedJson);
  storedJsonRef.current = storedJson;

  const offerReload = useCallback(async () => {
    if (!(await changedElsewhere(storedJsonRef.current))) {
      return;
    }
    if (!dirtyRef.current) {
      load();
      return;
    }
    Alert.alert(
      'Settings Changed',
      'The settings were changed outside this screen, for example by the ' +
        'server banner. Reload them and drop your unsaved changes?',
      [
        {text: 'Keep Editing', style: 'cancel'},
        {text: 'Reload', style: 'destructive', onPress: () => load()},
      ],
    );
  }, [load]);

  // Keep unsaved edits when returning to this section.
  useEffect(() => {
    if (!dirtyRef.current) {
      load();
      return;
    }
    readServerStates();
    loadCerts();
    offerReload();
  }, [load, loadCerts, offerReload, readServerStates]);

  const navigation =
    useNavigation<StackNavigationProp<NexusSwapStackParamList>>();
  useEffect(() => {
    const readRates = () =>
      readRateServices().then(
        services => setRatesOn(services.enabled),
        () => setRatesOn(null),
      );
    readRates();
    return navigation.addListener('focus', () => {
      readServerStates();
      readRates();
      offerReload();
    });
  }, [navigation, offerReload, readServerStates]);
  useUnsavedDraftGuard(dirty);

  const edit = (patch: Partial<MbsxConfig>) => {
    setStatus('');
    setConfig(prev => (prev ? {...prev, ...patch} : prev));
  };

  // Disabling a coin stops it loading, and a swap whose coin never loads is
  // never watched: its timelocks pass with nothing acting on them.
  const toggleCoin = (coin: string, enabled: boolean) => {
    setStatus('');
    if (!enabled) {
      const problem = coinInUseProblem(coin, coinsInUse());
      if (problem) {
        fail(problem, coin);
        return;
      }
    }
    fail('');
    setConfig(prev =>
      prev
        ? {
            ...prev,
            coins: {...prev.coins, [coin]: {...prev.coins[coin], enabled}},
          }
        : prev,
    );
  };

  // The module reloads its anchors and reconnects the affected clients on its
  // next pass, so this needs no restart.
  const addCert = () => {
    fail('');
    setStatus('');
    if (!certPem.trim()) {
      fail('Paste a certificate first');
      return;
    }
    // An anchor is looked up by host and port together, so a host without a
    // usable port is stored where nothing will ever match it.
    const host = certHost.trim();
    const port = certPort.trim() ? Number(certPort.trim()) : 0;
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
      fail('Port must be a whole number from 1 to 65535');
      return;
    }
    if (host && port === 0) {
      fail('A certificate for one server needs its port');
      return;
    }
    try {
      addCaCert(certLabel.trim(), host, port, certPem.trim());
      setCertLabel('');
      setCertHost('');
      setCertPort('');
      setCertPem('');
      setStatus('Certificate added');
      loadCerts();
    } catch (e) {
      fail((e as Error).message);
    }
  };

  const confirmRemoveCert = (id: bigint) => {
    Alert.alert('Remove Certificate', 'Remove this certificate?', [
      {text: 'Cancel', style: 'cancel'},
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => removeCert(id),
      },
    ]);
  };

  const removeCert = (id: bigint) => {
    fail('');
    setStatus('');
    try {
      removeCaCert(id);
      setStatus('Certificate removed');
      loadCerts();
    } catch (e) {
      fail((e as Error).message);
    }
  };

  const save = async () => {
    if (!config) {
      return;
    }
    fail('');
    setStatus('');
    setSaving(true);
    try {
      if (
        await saveSettingsDraft(config, storedJson, dispatch, problem => {
          setAdvanced(true);
          fail(problem.message, problem.coin);
        })
      ) {
        setStatus('Saved and restarted');
      }
    } catch (e) {
      fail(`Saved, but the restart failed: ${(e as Error).message}`);
    } finally {
      setSaving(false);
      dispatch(setRunning(isRunning()));
      readServerStates();
    }
  };

  if (!config) {
    return (
      <View style={styles.container}>
        <Text style={styles.empty}>Loading…</Text>
      </View>
    );
  }

  const compiledCoins = SWAP_COINS.map(coin => coin.toLowerCase()).filter(
    coin => config.coins[coin] && isCompiled(coin),
  );
  const optionalCoins = compiledCoins.filter(
    coin => coin !== HOST_COIN.toLowerCase(),
  );

  const saveActions = (
    <>
      <TouchableOpacity
        testID="mbsx-settings-save"
        style={[styles.button, saving ? styles.buttonDisabled : null]}
        disabled={saving}
        onPress={save}>
        <Text style={styles.buttonText}>
          {saving ? 'Restarting…' : dirty ? 'Save and Restart' : 'Save'}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.buttonSecondary} onPress={load}>
        <Text style={styles.buttonSecondaryText}>Revert</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.buttonSecondary}
        onPress={() =>
          setConfig(current =>
            current
              ? {
                  ...withCoinsInUseKept(defaultConfig(), current, coinsInUse()),
                  show_raw_states: current.show_raw_states,
                  notify_swaps: current.notify_swaps,
                  show_debug: current.show_debug,
                  show_utc_times: current.show_utc_times,
                }
              : defaultConfig(),
          )
        }>
        <Text style={styles.buttonSecondaryText}>Restore Defaults</Text>
      </TouchableOpacity>
      {error !== '' && errorCoin === '' ? (
        <Text testID="mbsx-settings-error" style={styles.error}>
          {error}
        </Text>
      ) : null}
      {status !== '' ? (
        <Text testID="mbsx-settings-status" style={styles.status}>
          {status}
        </Text>
      ) : null}
    </>
  );

  return (
    <View style={[styles.container, {paddingBottom: keyboardHeight}]}>
      <ScrollView
        style={look.scroller}
        contentContainerStyle={[
          styles.scroll,
          {paddingBottom: Math.max(insets.bottom, 16) + 24},
        ]}
        keyboardShouldPersistTaps="handled">
        <View style={swapCards.card}>
          <Text style={swapCards.section}>Requests</Text>
          <View style={look.cardRow}>
            <Text style={[styles.label, look.rowLabel]}>
              Revoke Open Requests on Exit
            </Text>
            <Switch
              testID="mbsx-revoke-on-exit"
              value={config.revoke_open_requests_on_exit === true}
              onValueChange={value =>
                edit({revoke_open_requests_on_exit: value})
              }
            />
          </View>
          <Text style={look.note}>
            Leaving the BasicSwap section withdraws any request that has not
            accepted an offer, and frees the coins held for it.
          </Text>
          <View style={look.cardRow}>
            <Text style={[styles.label, look.rowLabel]}>Auto Remove</Text>
            <Switch
              testID="mbsx-auto-remove"
              value={config.auto_remove !== false}
              onValueChange={value => edit({auto_remove: value})}
            />
          </View>
          {config.auto_remove !== false ? (
            <>
              <Text style={styles.inputLabel}>Remove After (Days)</Text>
              <TextInput
                testID="mbsx-auto-remove-days"
                style={styles.input}
                value={
                  config.auto_remove_days !== undefined
                    ? String(config.auto_remove_days)
                    : ''
                }
                placeholder={String(AUTO_REMOVE_DAYS)}
                onChangeText={text =>
                  edit({auto_remove_days: text ? Number(text) : undefined})
                }
                keyboardType="numeric"
              />
            </>
          ) : null}
          <Text style={look.note}>
            {`Deletes each finished or expired request, with its swaps' history and keys, once nothing under it has changed for that many days, at least ${AUTO_REMOVE_MIN_DAYS}. A swap whose coins may still be at stake is kept.`}
          </Text>
          <TouchableOpacity
            testID="mbsx-recover-swaps"
            style={styles.buttonSecondary}
            disabled={!isRunning()}
            onPress={recoverSwaps}>
            <Text style={styles.buttonSecondaryText}>Find Earlier Swaps</Text>
          </TouchableOpacity>
          {recoveryAsked ? (
            <Text testID="mbsx-recover-swaps-started" style={look.note}>
              Asked the swap server for this seed's open swaps
            </Text>
          ) : null}
          {recoveryError !== '' ? (
            <Text testID="mbsx-recover-swaps-error" style={styles.error}>
              {recoveryError}
            </Text>
          ) : null}

          <Text style={swapCards.section}>Privacy</Text>
          <View style={look.cardRow}>
            <Text style={[styles.label, look.rowLabel]}>
              Swap Notifications
            </Text>
            <Switch
              testID="mbsx-notify-swaps"
              value={config.notify_swaps !== false}
              onValueChange={value => {
                edit({notify_swaps: value});
                if (value) {
                  void notifee.requestPermission();
                }
                updateConfig(current => ({
                  ...current,
                  notify_swaps: value,
                })).catch(e => setError((e as Error).message));
              }}
            />
          </View>
          <Text style={look.note}>
            Alerts when a swap ends or needs attention. Amounts are never
            included.
          </Text>
        </View>

        {optionalCoins.length > 0 ? (
          <Text style={swapCards.section}>Coins</Text>
        ) : null}
        {optionalCoins.map(coin => {
          const enabled = config.coins[coin].enabled === true;
          const ticker = coin.toUpperCase();
          const shownHeight =
            scanHeight[coin] ??
            (stoppedAt[coin] !== undefined ? String(stoppedAt[coin]) : '');
          return (
            <View key={coin} style={swapCards.card}>
              <View style={look.cardRow}>
                <View style={look.coinTitle}>
                  <View
                    style={[
                      look.coinCircle,
                      {
                        backgroundColor: coinPlate(ticker),
                      },
                    ]}>
                    {COIN_ICONS[ticker] ? (
                      <Image
                        source={COIN_ICONS[ticker]}
                        style={look.coinMark}
                      />
                    ) : null}
                  </View>
                  <Text style={styles.label}>{ticker}</Text>
                </View>
                <Switch
                  testID={`mbsx-coin-enabled-${coin}`}
                  value={enabled}
                  onValueChange={value => toggleCoin(coin, value)}
                />
              </View>
              {enabled ? (
                <>
                  <TouchableOpacity
                    testID={`mbsx-rescan-deposits-${coin}`}
                    style={styles.buttonSecondary}
                    disabled={!isRunning()}
                    onPress={() => rescan(coin)}>
                    <Text style={styles.buttonSecondaryText}>
                      Find Payments from Other Wallets
                    </Text>
                  </TouchableOpacity>
                  {rescanned === coin ? (
                    <Text
                      testID={`mbsx-rescan-started-${coin}`}
                      style={look.note}>
                      Looking for pay-ins made from this seed
                    </Text>
                  ) : null}
                  {ticker === 'XMR' && scanning[coin] ? (
                    <TouchableOpacity
                      testID={`mbsx-stop-scan-${coin}`}
                      style={styles.buttonSecondary}
                      disabled={!isRunning()}
                      onPress={() => stopScan(coin)}>
                      <Text style={styles.buttonSecondaryText}>Stop Scan</Text>
                    </TouchableOpacity>
                  ) : null}
                  {ticker === 'XMR' && !scanning[coin] ? (
                    <>
                      {stoppedAt[coin] !== undefined ? (
                        <Text
                          testID={`mbsx-scan-stopped-${coin}`}
                          style={look.note}>
                          {`Stopped at height ${stoppedAt[coin]}`}
                        </Text>
                      ) : null}
                      <Text style={styles.inputLabel}>Start Height</Text>
                      <TextInput
                        testID={`mbsx-scan-height-${coin}`}
                        style={styles.input}
                        value={shownHeight}
                        onChangeText={text =>
                          setScanHeight(heights => ({...heights, [coin]: text}))
                        }
                        keyboardType="numeric"
                      />
                      <TouchableOpacity
                        testID={`mbsx-scan-from-height-${coin}`}
                        style={styles.buttonSecondary}
                        disabled={!isRunning()}
                        onPress={() => scanFromHeight(coin, shownHeight)}>
                        <Text style={styles.buttonSecondaryText}>
                          Scan from Height
                        </Text>
                      </TouchableOpacity>
                    </>
                  ) : null}
                </>
              ) : null}
              {errorCoin === coin ? (
                <Text testID={`mbsx-coin-error-${coin}`} style={styles.error}>
                  {error}
                </Text>
              ) : null}
            </View>
          );
        })}

        <Text style={swapCards.section}>Public Servers</Text>
        <View style={swapCards.card}>
          {compiledCoins
            .filter(coin => config.coins[coin].enabled === true)
            .map((coin, i) => {
              const servers = coinServers(config.coins[coin]);
              // The module reports no state per monerod daemon
              const electrum = serverList(config.coins[coin]) === 'electrumx';
              const enabledCount = servers.filter(
                server => !server.disabled,
              ).length;
              const connected = servers.filter(server => {
                const row = serverStates[`${coin} ${server.url}`];
                return !server.disabled && row?.state === 'active' && row.live;
              }).length;
              const cap =
                config.coins[coin].max_electrum_servers ??
                config.max_electrum_servers ??
                DEFAULT_MAX_ELECTRUM_SERVERS;
              const summary = [
                ...(electrum ? [`${connected} connected`] : []),
                `${enabledCount} enabled`,
                ...(electrum && cap < enabledCount ? [`keeps ${cap}`] : []),
                ...(enabledCount === 0 ? ['no enabled server'] : []),
              ].join(' · ');
              return (
                <TouchableOpacity
                  key={coin}
                  testID={`mbsx-servers-${coin}`}
                  style={[look.cardRow, i > 0 ? look.cardRowLine : null]}
                  onPress={() =>
                    navigation.navigate('ElectrumServers', {coin})
                  }>
                  <Text style={[styles.label, look.rowLabel]}>
                    {coin.toUpperCase()}
                  </Text>
                  <Text
                    testID={`mbsx-servers-summary-${coin}`}
                    style={enabledCount === 0 ? styles.error : styles.value}>
                    {summary}
                  </Text>
                </TouchableOpacity>
              );
            })}
        </View>

        <Text style={[swapCards.section, look.blockTitle]}>
          Coin Rate Services
        </Text>
        <View style={swapCards.card}>
          <TouchableOpacity
            testID="mbsx-rate-services"
            style={look.cardRow}
            onPress={() => navigation.navigate('CoinRateServices')}>
            <Text style={[styles.label, look.rowLabel]}>Fetch Coin Rates</Text>
            <Text testID="mbsx-rate-services-summary" style={styles.value}>
              {ratesOn === null ? '' : ratesOn ? 'On' : "Off, server's prices"}
            </Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={swapCards.advancedToggle}
          onPress={() => setAdvanced(open => !open)}>
          <Text style={swapCards.advancedLabel}>Advanced</Text>
          <Image
            source={require('../../assets/images/forward.png')}
            style={[swapCards.chevron, advanced ? swapCards.chevronOpen : null]}
          />
        </TouchableOpacity>
        {advanced ? (
          <>
            <View style={swapCards.card}>
              <Text style={swapCards.section}>Swap amounts</Text>
              <View style={look.cardRow}>
                <Text style={[styles.label, look.rowLabel]}>
                  Fill in at market rate
                </Text>
                <Switch
                  testID="mbsx-fix-rate"
                  accessibilityLabel="Fill in at market rate"
                  value={fixedRate}
                  onValueChange={value => {
                    dispatch(setSwapMarketRate(value));
                  }}
                />
              </View>
              <Text style={look.note}>
                {fixedRate
                  ? 'Entering one amount calculates the other using the current rate and fees.'
                  : 'Enter both amounts to set your own minimum rate.'}
              </Text>
              {fixedRate ? (
                <View style={[look.cardRow, look.cardRowLine]}>
                  <Text style={[styles.label, look.rowLabel]}>
                    Max slippage
                  </Text>
                  <Text
                    style={
                      styles.value
                    }>{`${+(slippageFor(getInfo()?.max_margin_bps) * 100).toFixed(2)}%`}</Text>
                </View>
              ) : null}
            </View>
            <View style={swapCards.card}>
              <Text style={swapCards.section}>Display</Text>
              <View style={look.cardRow}>
                <Text style={[styles.label, look.rowLabel]}>
                  Show State Names
                </Text>
                <Switch
                  testID="mbsx-show-raw-states"
                  value={config.show_raw_states === true}
                  onValueChange={value => {
                    edit({show_raw_states: value});
                    updateConfig(current => ({
                      ...current,
                      show_raw_states: value,
                    })).catch(e => setError((e as Error).message));
                  }}
                />
              </View>
              <Text style={look.note}>
                Cards say what a swap is doing. Turn this on to also show the
                raw state name.
              </Text>
              <View style={[look.cardRow, look.cardRowLine]}>
                <Text style={[styles.label, look.rowLabel]}>Show Debug</Text>
                <Switch
                  testID="mbsx-show-debug"
                  value={config.show_debug === true}
                  onValueChange={value => {
                    edit({show_debug: value});
                    updateConfig(current => ({
                      ...current,
                      show_debug: value,
                    })).catch(e => setError((e as Error).message));
                  }}
                />
              </View>
              <Text style={look.note}>
                Adds Debug page and options. Off by default.
              </Text>
              <View style={[look.cardRow, look.cardRowLine]}>
                <Text style={[styles.label, look.rowLabel]}>
                  Show Times In UTC
                </Text>
                <Switch
                  testID="mbsx-show-utc-times"
                  value={config.show_utc_times === true}
                  onValueChange={value => {
                    edit({show_utc_times: value});
                    updateConfig(current => ({
                      ...current,
                      show_utc_times: value,
                    })).catch(e => setError((e as Error).message));
                  }}
                />
              </View>
              <Text style={look.note}>
                Times show in this phone's time zone. Turn this on to show them
                in UTC.
              </Text>
            </View>

            <Text style={[swapCards.section, look.blockTitle]}>Bridge</Text>
            <View style={swapCards.card}>
              <Text style={styles.inputLabel}>Pubkey</Text>
              <TextInput
                style={styles.input}
                value={config.bridge_pubkey}
                onChangeText={bridge_pubkey => edit({bridge_pubkey})}
                autoCapitalize="none"
              />
              <Text style={styles.inputLabel}>Host</Text>
              <TextInput
                testID="mbsx-bridge-host"
                style={styles.input}
                value={config.bridge_host}
                onChangeText={bridge_host => {
                  setStatus('');
                  setConfig(prev => editBridgeHost(prev, bridge_host, saved));
                }}
                autoCapitalize="none"
              />
              <Text style={styles.inputLabel}>Port</Text>
              <TextInput
                style={styles.input}
                value={config.bridge_port ? String(config.bridge_port) : ''}
                onChangeText={text =>
                  edit({bridge_port: text ? Number(text) : undefined})
                }
                keyboardType="numeric"
              />
            </View>

            <Text style={[swapCards.section, look.blockTitle]}>
              Electrum Servers
            </Text>
            <View style={swapCards.card}>
              <Text style={styles.inputLabel}>Kept Connected per Coin</Text>
              <TextInput
                testID="mbsx-max-electrum-servers"
                style={styles.input}
                value={
                  config.max_electrum_servers
                    ? String(config.max_electrum_servers)
                    : ''
                }
                placeholder={String(DEFAULT_MAX_ELECTRUM_SERVERS)}
                onChangeText={text =>
                  edit({max_electrum_servers: text ? Number(text) : undefined})
                }
                keyboardType="numeric"
              />
            </View>

            <Text style={[swapCards.section, look.blockTitle]}>
              Certificates
            </Text>
            <View style={swapCards.card}>
              <Text style={swapCards.note}>
                Trust anchors for the optional and strict checks. Naming a
                server confines the certificate to it, and replaces the built in
                roots for that server rather than adding to them.
              </Text>
            </View>
            {certs.length === 0 ? (
              <View style={swapCards.card}>
                <Text style={swapCards.note}>No certificates</Text>
              </View>
            ) : (
              certs.map(cert => (
                <View key={String(cert.id)} style={swapCards.card}>
                  <View style={look.cardRow}>
                    <View style={look.rowLabel}>
                      <Text style={styles.label}>
                        {cert.label || 'Unlabelled'}
                      </Text>
                      <Text style={swapCards.note}>
                        {cert.host
                          ? `${cert.host}:${cert.port}`
                          : 'Every Server'}
                      </Text>
                    </View>
                    <TouchableOpacity
                      testID={`mbsx-remove-cert-${cert.id}`}
                      onPress={() => confirmRemoveCert(cert.id)}>
                      <Text style={look.remove}>Remove</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}
            <Text style={[swapCards.section, look.blockTitle]}>
              Add Certificate
            </Text>
            <View style={swapCards.card}>
              <Text style={styles.inputLabel}>Label</Text>
              <TextInput
                testID="mbsx-cert-label"
                style={styles.input}
                value={certLabel}
                onChangeText={setCertLabel}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="visible-password"
              />
              <Text style={styles.inputLabel}>
                Host (Blank for Every Server)
              </Text>
              <TextInput
                testID="mbsx-cert-host"
                style={styles.input}
                value={certHost}
                onChangeText={setCertHost}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="visible-password"
              />
              <Text style={styles.inputLabel}>Port</Text>
              <TextInput
                testID="mbsx-cert-port"
                style={styles.input}
                value={certPort}
                onChangeText={setCertPort}
                keyboardType="numeric"
              />
              <Text style={styles.inputLabel}>Certificate (PEM)</Text>
              <TextInput
                testID="mbsx-cert-pem"
                style={[styles.input, styles.pemInput]}
                value={certPem}
                onChangeText={setCertPem}
                placeholder="-----BEGIN CERTIFICATE-----"
                multiline
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                testID="mbsx-add-cert"
                style={styles.button}
                onPress={addCert}>
                <Text style={styles.buttonText}>Add</Text>
              </TouchableOpacity>
            </View>
          </>
        ) : null}
        <Text style={swapCards.section}>Tools</Text>
        <View style={swapCards.card}>
          <TouchableOpacity
            testID="mbsx-settings-addresses"
            style={styles.buttonSecondary}
            onPress={() => navigation.navigate('AddressList')}>
            <Text style={styles.buttonSecondaryText}>Saved addresses</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="mbsx-settings-export"
            style={styles.buttonSecondary}
            disabled={exporting}
            onPress={exportReport}>
            <Text style={styles.buttonSecondaryText}>
              {exporting ? 'Exporting…' : 'Export Debug Report'}
            </Text>
          </TouchableOpacity>
          {config.show_debug ? (
            <TouchableOpacity
              testID="mbsx-settings-debug"
              style={styles.buttonSecondary}
              onPress={() => navigation.navigate('MbsxDebug')}>
              <Text style={styles.buttonSecondaryText}>Diagnostics</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <Text style={swapCards.section}>Legal</Text>
        <View style={swapCards.card}>
          <TouchableOpacity
            testID="mbsx-settings-terms"
            style={styles.buttonSecondary}
            onPress={() => navigation.navigate('MbsxTerms')}>
            <Text style={styles.buttonSecondaryText}>Terms and Conditions</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="mbsx-settings-privacy"
            style={styles.buttonSecondary}
            onPress={() => navigation.navigate('MbsxPrivacy')}>
            <Text style={styles.buttonSecondaryText}>Privacy Policy</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="mbsx-settings-disclaimer"
            style={styles.buttonSecondary}
            onPress={() => navigation.navigate('MbsxDisclaimer')}>
            <Text style={styles.buttonSecondaryText}>Disclaimer</Text>
          </TouchableOpacity>
        </View>
        {dirty ? null : saveActions}
      </ScrollView>
      {dirty ? (
        <View
          style={[
            look.footer,
            {
              paddingBottom:
                keyboardHeight > 0 ? 12 : Math.max(insets.bottom, 12),
            },
          ]}>
          {saveActions}
        </View>
      ) : null}
    </View>
  );
};

const look = StyleSheet.create({
  scroller: {
    flex: 1,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  cardRowLine: {
    borderTopWidth: 1,
    borderTopColor: '#E8E8E8',
    marginTop: 8,
  },
  rowLabel: {
    flex: 1,
    marginRight: 12,
  },
  blockTitle: {
    marginTop: 22,
    marginBottom: 12,
  },
  note: {
    fontFamily: 'Satoshi Variable',
    color: '#747E87',
    fontSize: 14,
    marginTop: 6,
  },
  coinTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
  },
  coinCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    overflow: 'hidden',
    marginRight: 10,
  },
  coinMark: {
    width: 32,
    height: 32,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    backgroundColor: '#F2F8FD',
  },
  remove: {
    fontFamily: 'Satoshi Variable',
    fontWeight: '700',
    color: '#2C72FF',
    fontSize: 14,
  },
});

export default MbsxSettings;
