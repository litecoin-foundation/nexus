import * as RNFS from '@dr.pogodin/react-native-fs';

import {fileExists} from '../../utils/file';
import {getNetwork} from './network';
import type {LitecoinNetwork} from './network';
import {
  clearRecoveryFiles,
  recoverFile,
  writeRecoverableFile,
} from './recoverableFile';

export type VerifyCertsMode = 'none' | 'pinned' | 'optional' | 'strict';

export type ElectrumServer = {
  url: string;
  disabled?: boolean;
  // electrs answers blockchain.transaction.get non-verbose only.
  haveverbosetx?: boolean;
  // Absent means pinned.
  verify_certs_mode?: VerifyCertsMode;
  // The certificate's sha256, or a list for a rotation; it takes the place of trust at first use.
  cert_sha256?: string | string[];
  // Absent means on, matching TlsOptions::verify_hostname; the settings screen
  // renders the switch from that, so the two have to stay in step.
  verify_hostname?: boolean;
};

export type WalletConfig = {
  // 'host' leaves the funding prevouts and their keys on this side; 'debug' has
  // the module own everything. Absent means debug.
  type: 'host' | 'debug';
};

export type CoinConfig = {
  // Absent means disabled.
  enabled?: boolean;
  // Proof of stake chains only, absent means validated.
  verify_pos?: boolean;
  electrumx: ElectrumServer[];
  // A view-key coin's daemons, in place of its electrumx list.
  monerod?: ElectrumServer[];
  // Absent means the config's max_electrum_servers.
  max_electrum_servers?: number;
  wallet?: WalletConfig;
};

export type MbsxConfig = {
  config_version?: number;
  chain: LitecoinNetwork;
  // The app's name to the glue, which charges it the swap fees for that name.
  client?: string;
  debug: boolean;
  bridge_host: string;
  bridge_pubkey: string;
  bridge_port?: number;
  bridge_cert_sha256?: string;
  // Servers a migration made strict, whose pins came without a chain check and would refuse a
  // renewal. Forgotten once the module next starts.
  forget_pins?: {host: string; port: number}[];
  // Absent means the module's default.
  max_fee_bps?: number;
  // Servers kept connected per coin, drawn at random from its list. Absent
  // means the module's default of 2.
  max_electrum_servers?: number;
  // Owned by the Tor switch, which rewrites it on every start; only
  // timeout_seconds survives a hand edit. Absent is a direct connection.
  proxy?: {host: string; port: number; timeout_seconds?: number};
  // Nexus's own; the module ignores keys it does not read.
  revoke_open_requests_on_exit?: boolean;
  // Absent means on, after AUTO_REMOVE_DAYS.
  auto_remove?: boolean;
  auto_remove_days?: number;
  show_raw_states?: boolean;
  notify_swaps?: boolean;
  show_debug?: boolean;
  show_utc_times?: boolean;
  coins: Record<string, CoinConfig>;
};

export const CONFIG_VERSION = 7;

export const AUTO_REMOVE_DAYS = 30;
export const AUTO_REMOVE_MIN_DAYS = 2;

// Null when off. A hand-edited value below the minimum counts as the minimum.
export const autoRemoveDays = (config: MbsxConfig | null): number | null =>
  config?.auto_remove === false
    ? null
    : Math.max(
        AUTO_REMOVE_MIN_DAYS,
        config?.auto_remove_days ?? AUTO_REMOVE_DAYS,
      );

const CLIENT_NAME = 'nexus';

// The adapter's, which holds the module; unset, every coin counts
let compiledCheck: ((coin: string) => boolean) | null = null;

export const setCompiledCheck = (check: (coin: string) => boolean) => {
  compiledCheck = check;
};

const isCompiled = (coin: string) => compiledCheck?.(coin) ?? true;

// The socks port react-native-nitro-tor listens on, from src/utils/tor.ts.
const TOR_SOCKS_PORT = 9150;

// Nexus's own Tor switch is the only one: a second toggle here could disagree
// with it, and the module would then be the half still in the clear.
export const proxyForTor = (tor_enabled: boolean): MbsxConfig['proxy'] =>
  tor_enabled ? {host: '127.0.0.1', port: TOR_SOCKS_PORT} : undefined;

// What the module's electrum client accepts: tcp or ssl, a host and a port
export const electrumUrlError = (url: string): string => {
  const match =
    /^(tcp|ssl):\/\/(\[[^\]\s]+\]|[^\s:/[\]]+):(\d{1,5})(\/\S*)?$/i.exec(url);
  if (!match) {
    return 'must be tcp://host:port or ssl://host:port';
  }
  const port = Number(match[3]);
  return port >= 1 && port <= 65535 ? '' : 'has a port out of range';
};

// What the module's monerod client accepts: http or https, a host and a port
export const monerodUrlError = (url: string): string => {
  const match =
    /^(https?):\/\/(\[[^\]\s]+\]|[^\s:/[\]]+):(\d{1,5})(\/\S*)?$/i.exec(url);
  if (!match) {
    return 'must be http://host:port or https://host:port';
  }
  const port = Number(match[3]);
  return port >= 1 && port <= 65535 ? '' : 'has a port out of range';
};

export type ServerList = 'electrumx' | 'monerod';

export const serverList = (coin: CoinConfig): ServerList =>
  coin.monerod ? 'monerod' : 'electrumx';

export const coinServers = (coin: CoinConfig): ElectrumServer[] =>
  coin[serverList(coin)] ?? [];

export const serverUrlError = (list: ServerList, url: string): string =>
  list === 'monerod' ? monerodUrlError(url) : electrumUrlError(url);

export const MBSX_ROOT_DIR = `${RNFS.DocumentDirectoryPath}/mbsx`;
export const MBSX_DATA_DIR = `${MBSX_ROOT_DIR}/${getNetwork()}`;

const CONFIG_PATH = `${MBSX_DATA_DIR}/config.json`;

// Seed values only: written once when no config exists, and never applied over
// one the user has edited. On regtest 10.0.2.2 is the host loopback from the
// emulator, and the ports match test_glueserver.py so the app and the python
// tests share a backend.
const DEFAULTS: Record<LitecoinNetwork, MbsxConfig> = {
  regtest: {
    chain: 'regtest',
    client: CLIENT_NAME,
    config_version: CONFIG_VERSION,
    debug: true,
    bridge_host: '10.0.2.2',
    bridge_pubkey:
      '0349fcd0a8e2d7e9472e757d34758f61d1980097326dd7823bfd00072717518a49',
    coins: {
      ltc: {
        enabled: true,
        electrumx: [{url: 'tcp://10.0.2.2:50004', haveverbosetx: false}],
        wallet: {type: 'host'},
      },
      btc: {
        enabled: true,
        electrumx: [{url: 'tcp://10.0.2.2:50001'}],
      },
      part: {
        enabled: true,
        electrumx: [{url: 'tcp://10.0.2.2:50007'}],
      },
      firo: {
        enabled: true,
        electrumx: [{url: 'tcp://10.0.2.2:50010'}],
      },
      xmr: {
        enabled: true,
        electrumx: [],
        monerod: [
          {url: 'http://10.0.2.2:21792'},
          {url: 'http://10.0.2.2:21793'},
          {url: 'http://10.0.2.2:21794'},
        ],
      },
    },
  },
  // Strict where the chain reached Let's Encrypt and a pin where self-signed, as seen on
  // 2026-11-24. Servers that didn't answer then stay on trust at first use.
  mainnet: {
    chain: 'mainnet',
    client: CLIENT_NAME,
    config_version: CONFIG_VERSION,
    debug: false,
    bridge_host: 'wss://glue.coreswaps.com:9002',
    bridge_pubkey:
      '03f7b229a9733e925745e0df01c8c3e69386a0fc8c165c157ae258a9cc51c1782b',
    bridge_cert_sha256:
      'cfef2b95447662cfcfff8cc008de1f7ded013aac6bbac4172a9af8b66b28d0d0',
    coins: {
      ltc: {
        enabled: true,
        electrumx: [
          {url: 'ssl://backup.electrum-ltc.org:443', haveverbosetx: false},
          {url: 'ssl://electrum-ltc.org:50002', haveverbosetx: false},
          {
            url: 'ssl://electrum1.cipig.net:20063',
            haveverbosetx: false,
            verify_certs_mode: 'strict',
          },
        ],
        wallet: {type: 'host'},
      },
      btc: {
        enabled: true,
        electrumx: [
          {
            url: 'ssl://electrum.bitaroo.net:50002',
            cert_sha256:
              '4b7ea68d5e91d87ce0df8662079825410a5859c15eaeab3c3184b5e0beb26bd3',
          },
          {
            url: 'ssl://electrum.blockstream.info:50002',
            haveverbosetx: false,
            verify_certs_mode: 'strict',
          },
        ],
      },
      part: {
        enabled: true,
        electrumx: [
          {
            url: 'ssl://178.62.110.5:50002',
            cert_sha256:
              '5de8911741e09e95d2fe729d4305d85660225644ee480c16deb385f264290f61',
          },
        ],
      },
      firo: {
        electrumx: [
          {url: 'ssl://electrumx.firo.org:50002', verify_certs_mode: 'strict'},
        ],
      },
      // Cake Wallet's node list (assets/node_list.yml)
      xmr: {
        electrumx: [],
        monerod: [
          {
            url: 'https://xmr-node.cakewallet.com:18081',
            verify_certs_mode: 'strict',
          },
          {
            url: 'http://cakexmrkbd7ptshw7vfzhzqgg77xgeavdrxm6zbu57lppfkj3fczbrqd.onion:18081',
          },
          {
            url: 'https://node.sethforprivacy.com:443',
            verify_certs_mode: 'strict',
          },
          {
            url: 'https://node.monerodevs.org:18089',
            verify_certs_mode: 'strict',
          },
          {
            url: 'https://node2.monerodevs.org:18089',
            verify_certs_mode: 'strict',
          },
          {
            url: 'https://node3.monerodevs.org:18089',
            verify_certs_mode: 'strict',
          },
          {url: 'https://selsta1.featherwallet.net:18081'},
          {
            url: 'https://xmr.stormycloud.org:18089',
            cert_sha256:
              'd46288a358fbd7e2e1410eb01017bd2ab720fc3d5f5624fbc6a418115ffb5306',
          },
        ],
      },
    },
  },
};

export const defaultConfig = (): MbsxConfig => {
  const defaults = DEFAULTS[getNetwork()];
  // Structured clone, so an edit to the returned config cannot reach back into
  // the defaults and change what a later reset restores.
  const config: MbsxConfig = JSON.parse(JSON.stringify(defaults));
  config.coins = Object.fromEntries(
    Object.entries(config.coins).filter(([coin]) => isCompiled(coin)),
  );
  return config;
};

// Version 1's only mainnet ltc server.
const OLD_LTC_DEFAULT = 'ssl://backup.electrum-ltc.org:443';
// The only mainnet btc server before version 5.
const OLD_BTC_DEFAULT = 'ssl://electrum.bitaroo.net:50002';
const OLD_BRIDGE_DEFAULT = 'wss://glue.basicswapdex.com:9002';

// Gives the default servers their verify mode and pin, and lists the ones made strict
const adoptServerIdentity = (config: MbsxConfig) => {
  const defaults = DEFAULTS.mainnet;
  const known = new Map<string, ElectrumServer>();
  for (const coin of Object.values(defaults.coins)) {
    for (const server of [...coin.electrumx, ...(coin.monerod ?? [])]) {
      known.set(server.url, server);
    }
  }
  const forget: {host: string; port: number}[] = [];
  for (const coin of Object.values(config.coins ?? {})) {
    for (const server of [...(coin.electrumx ?? []), ...(coin.monerod ?? [])]) {
      const listed = known.get(server.url);
      if (
        !listed ||
        server.verify_certs_mode !== undefined ||
        server.cert_sha256 !== undefined
      ) {
        continue;
      }
      if (listed.verify_certs_mode !== undefined) {
        server.verify_certs_mode = listed.verify_certs_mode;
      }
      if (listed.cert_sha256 !== undefined) {
        server.cert_sha256 = listed.cert_sha256;
      }
      const hostPort = /^[a-z]+:\/\/([^:/]+):(\d+)/i.exec(server.url);
      if (server.verify_certs_mode === 'strict' && hostPort) {
        forget.push({host: hostPort[1], port: Number(hostPort[2])});
      }
    }
  }
  if (
    config.bridge_host === defaults.bridge_host &&
    config.bridge_cert_sha256 === undefined
  ) {
    config.bridge_cert_sha256 = defaults.bridge_cert_sha256;
  }
  if (forget.length > 0) {
    config.forget_pins = forget;
  }
};

export const migrateConfig = (config: MbsxConfig): boolean => {
  const version = config.config_version ?? 0;
  if (version >= CONFIG_VERSION) {
    return false;
  }
  // Version 0 read a coin with no enabled flag as on
  if (version < 1) {
    for (const coin of Object.values(config.coins ?? {})) {
      if (coin.enabled === undefined) {
        coin.enabled = true;
      }
    }
  }
  const ltc = config.coins?.ltc;
  if (
    version < 2 &&
    config.chain === 'mainnet' &&
    ltc?.electrumx.length === 1 &&
    ltc.electrumx[0].url === OLD_LTC_DEFAULT
  ) {
    ltc.electrumx = JSON.parse(
      JSON.stringify(DEFAULTS.mainnet.coins.ltc.electrumx),
    );
  }
  // Off, so an existing install gains only the switch
  const xmr = DEFAULTS[config.chain]?.coins.xmr;
  if (
    version < 3 &&
    config.coins &&
    !config.coins.xmr &&
    xmr &&
    isCompiled('xmr')
  ) {
    config.coins.xmr = JSON.parse(JSON.stringify({...xmr, enabled: false}));
  }
  if (version < 4) {
    config.client = CLIENT_NAME;
  }
  const btc = config.coins?.btc;
  if (
    version < 5 &&
    config.chain === 'mainnet' &&
    btc?.electrumx.length === 1 &&
    btc.electrumx[0].url === OLD_BTC_DEFAULT
  ) {
    btc.electrumx = JSON.parse(
      JSON.stringify(DEFAULTS.mainnet.coins.btc.electrumx),
    );
  }
  if (
    version < 6 &&
    config.chain === 'mainnet' &&
    config.bridge_host === OLD_BRIDGE_DEFAULT &&
    config.bridge_pubkey === DEFAULTS.mainnet.bridge_pubkey &&
    config.bridge_cert_sha256 === undefined &&
    config.bridge_port === undefined
  ) {
    config.bridge_host = DEFAULTS.mainnet.bridge_host;
  }
  if (version < 7 && config.chain === 'mainnet') {
    adoptServerIdentity(config);
  }
  config.config_version = CONFIG_VERSION;
  return true;
};

const readStoredConfig = async (): Promise<{
  config: MbsxConfig;
  migrated: boolean;
} | null> => {
  if (!(await recoverFile(CONFIG_PATH))) {
    return null;
  }
  const content = await RNFS.readFile(CONFIG_PATH);
  try {
    const config: unknown = JSON.parse(content);
    if (
      typeof config !== 'object' ||
      config === null ||
      Array.isArray(config)
    ) {
      throw new Error('not a settings object');
    }
    const settings = config as MbsxConfig;
    return {config: settings, migrated: migrateConfig(settings)};
  } catch (error) {
    console.error('mbsx config is unreadable:', (error as Error).message);
    return null;
  }
};

const readConfigNow = async (): Promise<MbsxConfig | null> => {
  const stored = await readStoredConfig();
  if (stored?.migrated) {
    await writeConfigNow(stored.config);
  }
  return stored?.config ?? null;
};

const writeConfigNow = async (config: MbsxConfig) => {
  if (!(await fileExists(MBSX_DATA_DIR))) {
    await RNFS.mkdir(MBSX_DATA_DIR);
  }
  await writeRecoverableFile(CONFIG_PATH, JSON.stringify(config, null, 2));
};

let configWrites: Promise<void> = Promise.resolve();

const queueConfigWrite = <T>(write: () => Promise<T>): Promise<T> => {
  const run = configWrites.then(write);
  configWrites = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
};

export const readConfig = (): Promise<MbsxConfig | null> =>
  queueConfigWrite(readConfigNow);

export const writeConfig = (config: MbsxConfig): Promise<void> =>
  queueConfigWrite(() => writeConfigNow(config));

export const updateConfig = (
  change: (config: MbsxConfig) => MbsxConfig,
): Promise<void> =>
  queueConfigWrite(async () => {
    const stored = await readStoredConfig();
    if (!stored) {
      throw new Error('There are no swap settings to change');
    }
    await writeConfigNow(change(stored.config));
  });

// The same config when the switch already matches its proxy
export const withTorSetting = (
  config: MbsxConfig,
  tor_enabled: boolean,
): MbsxConfig => {
  const proxy = proxyForTor(tor_enabled);
  if (proxy && config.proxy?.timeout_seconds !== undefined) {
    proxy.timeout_seconds = config.proxy.timeout_seconds;
  }
  if (JSON.stringify(config.proxy) === JSON.stringify(proxy)) {
    return config;
  }
  const updated = {...config, proxy};
  if (!proxy) {
    delete updated.proxy;
  }
  return updated;
};

// The module reads config.json once, in initialise(). Anything written here
// takes effect on the next start, not immediately.
// Rewritten on every start rather than merged, since the module reads it once
// and the switch may have moved while the core was down.
export const applyTorSetting = async (
  config: MbsxConfig,
  tor_enabled: boolean,
): Promise<MbsxConfig> => {
  const updated = withTorSetting(config, tor_enabled);
  if (updated !== config) {
    await writeConfig(updated);
  }
  return updated;
};

export const loadOrCreateConfig = (): Promise<MbsxConfig> =>
  queueConfigWrite(async () => {
    const existing = await readConfigNow();
    if (existing) {
      return existing;
    }
    if (await fileExists(CONFIG_PATH)) {
      // Stale backups must not resurrect settings after deliberate quarantine.
      await clearRecoveryFiles(CONFIG_PATH);
      // moveFile onto an existing file fails on iOS
      if (await fileExists(`${CONFIG_PATH}.bad`)) {
        await RNFS.unlink(`${CONFIG_PATH}.bad`);
      }
      await RNFS.moveFile(CONFIG_PATH, `${CONFIG_PATH}.bad`);
      throw new Error(
        'The swap settings could not be read. They are kept as config.json.bad, and the next start uses the defaults.',
      );
    }
    const config = defaultConfig();
    if (!config.bridge_pubkey) {
      throw new Error(`mbsx has no default config for ${config.chain}`);
    }
    await writeConfigNow(config);
    return config;
  });
