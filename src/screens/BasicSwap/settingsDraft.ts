import {useCallback, useEffect, useMemo, useRef} from 'react';
import {Alert} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import {useStore} from 'react-redux';

import type {AppDispatch, RootState} from '../../store';
import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {
  applyConfig,
  coinServers,
  coinsInUse,
  defaultConfig,
  readConfig,
  serverList,
  serverUrlError,
} from '../../services/basicswap';
import type {
  CoinConfig,
  CoinUse,
  ElectrumServer,
  MbsxConfig,
  VerifyCertsMode,
} from '../../services/basicswap';
import {draftChanged, draftLoaded, draftSaved, setError} from '../../reducers/basicswap';
import {getNetwork} from '../../services/basicswap/network';
import {AUTO_REMOVE_MIN_DAYS} from '../../services/basicswap/config';

const SETTINGS_ROUTES = [
  'MbsxSettings',
  'ElectrumServers',
  'ElectrumServer',
  'CoinRateServices',
];

export const persisted = (cfg: MbsxConfig) => {
  const copy = {...cfg};
  delete copy.show_raw_states;
  delete copy.notify_swaps;
  delete copy.show_debug;
  delete copy.show_utc_times;
  return JSON.stringify(copy);
};

// The module refuses verify_certs_mode none off regtest
const normaliseModes = (
  cfg: MbsxConfig,
): {config: MbsxConfig; coerced: boolean} => {
  if (getNetwork() === 'regtest') {
    return {config: cfg, coerced: false};
  }
  let coerced = false;
  const coins = Object.fromEntries(
    Object.entries(cfg.coins).map(([coin, settings]) => [
      coin,
      {
        ...settings,
        [serverList(settings)]: coinServers(settings).map(server => {
          if (server.verify_certs_mode !== 'none') {
            return server;
          }
          coerced = true;
          return {...server, verify_certs_mode: 'pinned' as VerifyCertsMode};
        }),
      },
    ]),
  ) as MbsxConfig['coins'];
  return {config: {...cfg, coins}, coerced};
};

// True when certificate checking had to be turned back on
export const loadSettingsDraft = async (dispatch: AppDispatch) => {
  const stored = (await readConfig()) ?? defaultConfig();
  const {config, coerced} = normaliseModes(stored);
  dispatch(
    draftLoaded({
      config,
      savedJson: persisted(config),
      storedJson: persisted(stored),
    }),
  );
  return coerced;
};

export const useSettingsDraft = () => {
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();
  const config = useAppSelector(state => state.mbsx.settingsDraft);
  const savedJson = useAppSelector(state => state.mbsx.settingsSavedJson);
  const setConfig = useCallback(
    (update: (prev: MbsxConfig) => MbsxConfig) => {
      const prev = store.getState().mbsx.settingsDraft;
      if (prev) {
        dispatch(draftChanged(update(prev)));
      }
    },
    [dispatch, store],
  );
  const dirty =
    config !== null && savedJson !== null && persisted(config) !== savedJson;
  const saved = useMemo(
    () => (savedJson ? (JSON.parse(savedJson) as MbsxConfig) : null),
    [savedJson],
  );
  return {config, setConfig, dirty, saved};
};

export const changedElsewhere = async (storedJson: string | null) =>
  storedJson !== null &&
  persisted((await readConfig()) ?? defaultConfig()) !== storedJson;

const withServers = (
  cfg: MbsxConfig,
  coin: string,
  change: (servers: ElectrumServer[]) => ElectrumServer[],
): MbsxConfig => {
  const settings: CoinConfig = cfg.coins[coin];
  return {
    ...cfg,
    coins: {
      ...cfg.coins,
      [coin]: {
        ...settings,
        [serverList(settings)]: change(coinServers(settings)),
      },
    },
  };
};

const serverHost = (url: string) => serverHostPort(url)?.host.toLowerCase();

// A pin belongs to its host: a url moved to another host takes the saved pin for that host, or none
export const editServer = (
  cfg: MbsxConfig,
  coin: string,
  index: number,
  patch: Partial<ElectrumServer>,
  saved: MbsxConfig | null,
): MbsxConfig =>
  withServers(cfg, coin, servers =>
    servers.map((server, i) => {
      if (i !== index) {
        return server;
      }
      const next = {...server, ...patch};
      const host = serverHost(next.url);
      if (patch.url === undefined || host === serverHost(server.url)) {
        return next;
      }
      const savedCoin = saved?.coins[coin];
      const pinned = savedCoin
        ? coinServers(savedCoin).find(
            candidate =>
              candidate.cert_sha256 !== undefined &&
              host !== undefined &&
              serverHost(candidate.url) === host,
          )
        : undefined;
      return {...next, cert_sha256: pinned?.cert_sha256};
    }),
  );

const bridgeHostName = (bridgeHost: string | undefined) => {
  const trimmed = (bridgeHost ?? '').trim();
  if (bridgeHostError(trimmed)) {
    return undefined;
  }
  const match = /^(?:wss?:\/\/)?(?:\[([^\]]+)\]|([^:/]+))/i.exec(trimmed);
  return (match?.[1] ?? match?.[2])?.toLowerCase();
};

export const editBridgeHost = (
  cfg: MbsxConfig,
  bridge_host: string,
  saved: MbsxConfig | null,
): MbsxConfig => {
  const host = bridgeHostName(bridge_host);
  if (host === bridgeHostName(cfg.bridge_host)) {
    return {...cfg, bridge_host};
  }
  const pinned =
    host !== undefined && saved && bridgeHostName(saved.bridge_host) === host;
  return {
    ...cfg,
    bridge_host,
    bridge_cert_sha256: pinned ? saved.bridge_cert_sha256 : undefined,
  };
};

export const addServer = (cfg: MbsxConfig, coin: string): MbsxConfig =>
  withServers(cfg, coin, servers => [...servers, {url: ''}]);

export const removeServer = (
  cfg: MbsxConfig,
  coin: string,
  index: number,
): MbsxConfig =>
  withServers(cfg, coin, servers => servers.filter((_, i) => i !== index));

export const editCoinCap = (
  cfg: MbsxConfig,
  coin: string,
  text: string,
): MbsxConfig => ({
  ...cfg,
  coins: {
    ...cfg.coins,
    [coin]: {
      ...cfg.coins[coin],
      max_electrum_servers: text ? Number(text) : undefined,
    },
  },
});

// An ipv6 host comes back without its brackets, the form the module keys
// certificates by.
export const serverHostPort = (
  url: string,
): {host: string; port: number} | null => {
  const trimmed = url.trim();
  if (
    serverUrlError('electrumx', trimmed) !== '' &&
    serverUrlError('monerod', trimmed) !== ''
  ) {
    return null;
  }
  const match = /^(?:tcp|ssl|https?):\/\/(?:\[([^\]]+)\]|([^:/]+)):(\d+)/i.exec(
    trimmed,
  );
  return match ? {host: match[1] ?? match[2], port: Number(match[3])} : null;
};

export type ServerRow = {
  url: string;
  state: 'active' | 'idle' | 'cooldown';
  live: boolean;
  error: string;
  version?: string;
};

export const serverStateLabel = (server: ElectrumServer, row?: ServerRow) => {
  if (server.disabled) {
    return 'Disabled';
  }
  if (!row) {
    return 'Not started';
  }
  if (row.state === 'cooldown') {
    return 'Cooling down';
  }
  if (row.state === 'idle') {
    return 'Standby';
  }
  return row.live ? 'Connected' : 'Connecting';
};

export const serverErrorLabel = (error: string) =>
  error === 'connect failed' ? 'Connect failed' : error;

type DraftProblem = {message: string; coin: string};

// BSXModule::initialise takes ws:// or wss://, or a bare host it reaches over plain ws
const bridgeHostError = (host: string): string | null => {
  const trimmed = host.trim();
  if (!trimmed) {
    return 'is empty';
  }
  if (trimmed.includes('://')) {
    return /^wss?:\/\/\S+$/i.test(trimmed)
      ? null
      : 'must start wss:// or ws://';
  }
  return /^[^\s/:]+$/.test(trimmed) ? null : 'must be wss://host:port';
};

export const draftProblem = (config: MbsxConfig): DraftProblem | null => {
  const badCap = (cap?: number) =>
    cap !== undefined && !(Number.isInteger(cap) && cap >= 1);
  if (!/^0[23][0-9a-fA-F]{64}$/.test(config.bridge_pubkey ?? '')) {
    return {
      message:
        'The swap server pubkey must be 66 hex characters starting 02 or 03',
      coin: '',
    };
  }
  const hostError = bridgeHostError(config.bridge_host ?? '');
  if (hostError) {
    return {message: `The swap server address ${hostError}`, coin: ''};
  }
  const port = config.bridge_port;
  if (
    port !== undefined &&
    !(Number.isInteger(port) && port >= 1 && port <= 65535)
  ) {
    return {
      message: 'The swap server port must be a whole number from 1 to 65535',
      coin: '',
    };
  }
  if (badCap(config.max_electrum_servers)) {
    return {
      message: 'Servers kept connected must be a whole number, at least 1',
      coin: '',
    };
  }
  const days = config.auto_remove_days;
  if (
    config.auto_remove !== false &&
    days !== undefined &&
    !(Number.isInteger(days) && days >= AUTO_REMOVE_MIN_DAYS)
  ) {
    return {
      message: `Remove after must be a whole number of days, at least ${AUTO_REMOVE_MIN_DAYS}`,
      coin: '',
    };
  }
  for (const [coin, settings] of Object.entries(config.coins)) {
    if (settings.enabled !== true) {
      continue;
    }
    if (badCap(settings.max_electrum_servers)) {
      return {
        message: `Servers kept connected for ${coin} must be a whole number, at least 1`,
        coin,
      };
    }
    const servers = coinServers(settings);
    if (servers.some(server => !server.url.trim())) {
      return {message: `Empty server url for ${coin}`, coin};
    }
    const urlError = (url: string) => serverUrlError(serverList(settings), url);
    const bad = servers.find(server => urlError(server.url));
    if (bad) {
      return {
        message: `Server url ${bad.url} for ${coin} ${urlError(bad.url)}`,
        coin,
      };
    }
  }
  return null;
};

export const draftWarnings = async (
  config: MbsxConfig,
  storedJson: string | null,
) => {
  const warnings: string[] = [];
  const unserved = Object.entries(config.coins)
    .filter(
      ([, settings]) =>
        settings.enabled === true &&
        !coinServers(settings).some(server => !server.disabled),
    )
    .map(([coin]) => coin);
  if (unserved.length > 0) {
    warnings.push(
      `${unserved.join(', ')} has no enabled server, so the app can't watch it.`,
    );
  }
  const stored = storedJson ? (JSON.parse(storedJson) as MbsxConfig) : null;
  if (stored && stored.bridge_pubkey !== config.bridge_pubkey) {
    warnings.push(
      'This changes which swap server the app trusts. Use only a server you run or know.',
    );
  }
  if (
    config.chain === 'mainnet' &&
    stored?.bridge_host !== config.bridge_host &&
    !/^wss:\/\//i.test(config.bridge_host.trim())
  ) {
    warnings.push(
      'The swap server is not reached over wss://, so the connection is unencrypted: ' +
        'anyone on the network path can see when this wallet uses it, and delay or drop its messages.',
    );
  }
  if (config.chain === 'mainnet') {
    const storedUrls = new Set(
      Object.values(stored?.coins ?? {}).flatMap(coin =>
        coinServers(coin).map(server => server.url),
      ),
    );
    const plain = Object.values(config.coins)
      .filter(coin => coin.enabled === true)
      .flatMap(coin => coin.electrumx)
      .filter(
        server =>
          !server.disabled &&
          /^tcp:\/\//i.test(server.url) &&
          !storedUrls.has(server.url),
      )
      .map(server => server.url);
    if (plain.length > 0) {
      warnings.push(
        `${plain.join(', ')} is reached over plain tcp://: anyone on the network path ` +
          'can see which addresses this wallet watches, or pose as the server. ssl:// avoids both.',
      );
    }
    // Tor encrypts an .onion daemon's traffic itself
    const plainDaemons = Object.values(config.coins)
      .filter(coin => coin.enabled === true)
      .flatMap(coin => coin.monerod ?? [])
      .filter(
        server =>
          !server.disabled &&
          /^http:\/\//i.test(server.url) &&
          !/^http:\/\/[^/:]+\.onion[:/]/i.test(server.url) &&
          !storedUrls.has(server.url),
      )
      .map(server => server.url);
    if (plainDaemons.length > 0) {
      warnings.push(
        `${plainDaemons.join(', ')} is reached over plain http://: anyone on the network path ` +
          'can see which transactions this wallet asks about, or pose as the daemon. https:// avoids both.',
      );
    }
  }
  if (await changedElsewhere(storedJson)) {
    warnings.push(
      'The settings were changed outside this screen since it loaded them, ' +
        'for example by the server banner, and saving replaces those changes.',
    );
  }
  return warnings;
};

const confirmSave = (warnings: string[]) =>
  new Promise<boolean>(resolve =>
    Alert.alert('Save Settings?', warnings.join('\n\n'), [
      {text: 'Cancel', style: 'cancel', onPress: () => resolve(false)},
      {text: 'Save', onPress: () => resolve(true)},
    ]),
  );

export const coinInUseProblem = (
  coin: string,
  inUse: Map<string, CoinUse> | null,
): string => {
  if (inUse === null) {
    return 'Cannot check for swaps and pay-ins in progress';
  }
  const use = inUse.get(coin.toUpperCase());
  return use ? `${coin.toUpperCase()} has a ${use} in progress` : '';
};

// A coin in use stays on: with it off, its swap or pay-in is not watched
export const withCoinsInUseKept = (
  draft: MbsxConfig,
  current: MbsxConfig,
  inUse: Map<string, CoinUse> | null,
): MbsxConfig => {
  const coins = {...draft.coins};
  for (const [coin, settings] of Object.entries(current.coins)) {
    if (
      coins[coin] &&
      settings.enabled === true &&
      coinInUseProblem(coin, inUse) !== ''
    ) {
      coins[coin] = {...coins[coin], enabled: true};
    }
  }
  return {...draft, coins};
};

const coinTurnedOffInUse = (
  config: MbsxConfig,
  storedJson: string | null,
): DraftProblem | null => {
  const stored: MbsxConfig | null = storedJson ? JSON.parse(storedJson) : null;
  const turnedOff = Object.keys(config.coins).filter(
    coin =>
      config.coins[coin].enabled !== true &&
      (stored === null || stored.coins?.[coin]?.enabled === true),
  );
  if (turnedOff.length === 0) {
    return null;
  }
  const inUse = coinsInUse();
  for (const coin of turnedOff) {
    const message = coinInUseProblem(coin, inUse);
    if (message) {
      return {message, coin};
    }
  }
  return null;
};

// False when nothing was applied
export const saveSettingsDraft = async (
  config: MbsxConfig,
  storedJson: string | null,
  dispatch: AppDispatch,
  onProblem: (problem: DraftProblem) => void,
) => {
  const problem =
    draftProblem(config) ?? coinTurnedOffInUse(config, storedJson);
  if (problem) {
    onProblem(problem);
    return false;
  }
  const warnings = await draftWarnings(config, storedJson);
  if (warnings.length > 0 && !(await confirmSave(warnings))) {
    return false;
  }
  dispatch(setError(null));
  let applied: MbsxConfig;
  try {
    applied = await applyConfig(config);
  } catch (e) {
    dispatch(setError((e as Error).message));
    throw e;
  }
  if (applied !== config) {
    dispatch(draftChanged(applied));
  }
  dispatch(draftSaved(persisted(applied)));
  return true;
};

export const useUnsavedDraftGuard = (
  dirty: boolean,
  route: string,
  onDiscard?: () => void,
) => {
  const navigation = useNavigation();
  const dispatch = useAppDispatch();
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const discardRef = useRef(onDiscard);
  discardRef.current = onDiscard;
  useEffect(() => {
    return navigation.addListener('blur', () => {
      if (!dirtyRef.current) {
        return;
      }
      const state = navigation.getState?.();
      const focused = state?.routes[state.index]?.name;
      if (focused && SETTINGS_ROUTES.includes(focused)) {
        return;
      }
      Alert.alert('Settings Not Applied', 'Save to apply your changes.', [
        {
          text: 'Discard',
          style: 'destructive',
          onPress: () =>
            discardRef.current
              ? discardRef.current()
              : loadSettingsDraft(dispatch),
        },
        {
          text: 'Keep Editing',
          onPress: () => navigation.navigate(route as never),
        },
      ]);
    });
  }, [navigation, dispatch, route]);
};
