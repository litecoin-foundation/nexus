import * as RNFS from '@dr.pogodin/react-native-fs';

import {fileExists} from '../../utils/file';
import {
  CONFIG_VERSION,
  autoRemoveDays,
  MbsxConfig,
  defaultConfig,
  electrumUrlError,
  loadOrCreateConfig,
  migrateConfig,
  monerodUrlError,
  setCompiledCheck,
  readConfig,
  updateConfig,
  writeConfig,
} from './config';

jest.mock('@dr.pogodin/react-native-fs', () => ({
  DocumentDirectoryPath: '/docs',
  exists: jest.fn(),
  readFile: jest.fn(),
  writeFile: jest.fn(),
  moveFile: jest.fn(),
  mkdir: jest.fn(),
  unlink: jest.fn(),
}));

jest.mock('../../utils/file', () => ({fileExists: jest.fn()}));

jest.mock('./network', () => ({getNetwork: () => 'regtest'}));

const readFile = RNFS.readFile as jest.Mock;
const writeFile = RNFS.writeFile as jest.Mock;
const moveFile = RNFS.moveFile as jest.Mock;
const unlink = RNFS.unlink as jest.Mock;
const exists = fileExists as jest.Mock;

const versionZero = (): MbsxConfig => ({
  chain: 'regtest',
  debug: true,
  bridge_host: '10.0.2.2',
  bridge_pubkey: '02aa',
  coins: {
    ltc: {electrumx: [{url: 'tcp://10.0.2.2:50004'}], wallet: {type: 'host'}},
    btc: {electrumx: [{url: 'tcp://10.0.2.2:50001'}]},
  },
});

beforeEach(() => {
  jest.clearAllMocks();
  exists.mockResolvedValue(true);
  (RNFS.exists as jest.Mock).mockImplementation((path: string) => exists(path));
});

describe('electrumUrlError', () => {
  it('accepts what the module accepts', () => {
    for (const url of [
      'tcp://host:50001',
      'SSL://electrum.example.org:50002',
      'ssl://[2001:db8::1]:50002',
      'tcp://10.0.2.2:1/path',
    ]) {
      expect(electrumUrlError(url)).toBe('');
    }
  });

  it('refuses what the module would drop', () => {
    for (const url of [
      'tcp://host',
      'host:50001',
      'ws://host:50001',
      'tcp://:50001',
      'tcp://2001:db8::1:50002',
      'tcp://host:50001 ',
      'tcp://host:port',
    ]) {
      expect(electrumUrlError(url)).not.toBe('');
    }
    expect(electrumUrlError('tcp://host:65536')).toBe(
      'has a port out of range',
    );
    expect(electrumUrlError('tcp://host:0')).toBe('has a port out of range');
  });
});

describe('monerodUrlError', () => {
  it('accepts what the module accepts', () => {
    for (const url of [
      'http://10.0.2.2:21792',
      'HTTPS://node.example.org:18089',
      'https://[2001:db8::1]:18089',
      'http://abc.onion:18081/path',
    ]) {
      expect(monerodUrlError(url)).toBe('');
    }
  });

  it('refuses what the module would drop', () => {
    for (const url of [
      'ssl://host:18089',
      'tcp://host:18081',
      'https://host',
      'host:18089',
      'https://:18089',
      'https://2001:db8::1:18089',
    ]) {
      expect(monerodUrlError(url)).not.toBe('');
    }
    expect(monerodUrlError('https://host:65536')).toBe(
      'has a port out of range',
    );
  });
});

describe('migrateConfig', () => {
  it('keeps a version 0 config’s coins as they were', () => {
    const config = versionZero();
    expect(migrateConfig(config)).toBe(true);
    expect(config.config_version).toBe(CONFIG_VERSION);
    expect(config.coins.ltc.enabled).toBe(true);
    expect(config.coins.btc.enabled).toBe(true);
  });

  it('leaves a current config alone, so a coin with no flag stays off', () => {
    const config = {...versionZero(), config_version: CONFIG_VERSION};
    expect(migrateConfig(config)).toBe(false);
    expect(config.coins.btc.enabled).toBeUndefined();
  });

  it('extends only the old mainnet ltc default', () => {
    const mainnet = (urls: string[]): MbsxConfig => ({
      ...versionZero(),
      chain: 'mainnet',
      config_version: 1,
      coins: {
        ltc: {
          enabled: true,
          electrumx: urls.map(url => ({url, haveverbosetx: false})),
        },
      },
    });
    const old = mainnet(['ssl://backup.electrum-ltc.org:443']);
    expect(migrateConfig(old)).toBe(true);
    expect(old.coins.ltc.electrumx.map(s => s.url)).toEqual([
      'ssl://backup.electrum-ltc.org:443',
      'ssl://electrum-ltc.org:50002',
      'ssl://electrum1.cipig.net:20063',
    ]);

    const edited = mainnet([
      'ssl://backup.electrum-ltc.org:443',
      'ssl://ltc.example:50002',
    ]);
    expect(migrateConfig(edited)).toBe(true);
    expect(edited.coins.ltc.electrumx).toHaveLength(2);
    expect(edited.coins.ltc.electrumx[1].url).toBe('ssl://ltc.example:50002');

    const regtest = {...versionZero(), config_version: 1};
    expect(migrateConfig(regtest)).toBe(true);
    expect(regtest.coins.ltc.electrumx[0].url).toBe('tcp://10.0.2.2:50004');
  });

  it('extends only the old mainnet btc default', () => {
    const mainnet = (urls: string[]): MbsxConfig => ({
      ...versionZero(),
      chain: 'mainnet',
      config_version: 4,
      coins: {
        btc: {enabled: true, electrumx: urls.map(url => ({url}))},
      },
    });
    const old = mainnet(['ssl://electrum.bitaroo.net:50002']);
    expect(migrateConfig(old)).toBe(true);
    expect(old.coins.btc.electrumx).toEqual([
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
    ]);

    const edited = mainnet([
      'ssl://electrum.bitaroo.net:50002',
      'ssl://btc.example:50002',
    ]);
    expect(migrateConfig(edited)).toBe(true);
    expect(edited.coins.btc.electrumx.map(s => s.url)).toEqual([
      'ssl://electrum.bitaroo.net:50002',
      'ssl://btc.example:50002',
    ]);

    const regtest = {...versionZero(), config_version: 4};
    expect(migrateConfig(regtest)).toBe(true);
    expect(regtest.coins.btc.electrumx[0].url).toBe('tcp://10.0.2.2:50001');
  });

  it('checks the default servers’ certificates in an older mainnet config', () => {
    const old: MbsxConfig = {
      ...versionZero(),
      chain: 'mainnet',
      config_version: 6,
      bridge_host: 'wss://glue.coreswaps.com:9002',
      coins: {
        btc: {
          enabled: true,
          electrumx: [
            {url: 'ssl://electrum.bitaroo.net:50002'},
            {
              url: 'ssl://electrum.blockstream.info:50002',
              haveverbosetx: false,
            },
            {url: 'ssl://btc.example:50002'},
          ],
        },
        xmr: {
          electrumx: [],
          monerod: [
            {
              url: 'https://node.monerodevs.org:18089',
              verify_certs_mode: 'optional',
            },
            {url: 'https://xmr-node.cakewallet.com:18081'},
          ],
        },
      },
    };
    expect(migrateConfig(old)).toBe(true);
    expect(old.coins.btc.electrumx).toEqual([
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
      {url: 'ssl://btc.example:50002'},
    ]);
    expect(old.coins.xmr.monerod).toEqual([
      {url: 'https://node.monerodevs.org:18089', verify_certs_mode: 'optional'},
      {
        url: 'https://xmr-node.cakewallet.com:18081',
        verify_certs_mode: 'strict',
      },
    ]);
    expect(old.bridge_cert_sha256).toBe(
      'cfef2b95447662cfcfff8cc008de1f7ded013aac6bbac4172a9af8b66b28d0d0',
    );
    expect(old.forget_pins).toEqual([
      {host: 'electrum.blockstream.info', port: 50002},
      {host: 'xmr-node.cakewallet.com', port: 18081},
    ]);

    const regtest = {...versionZero(), config_version: 6};
    expect(migrateConfig(regtest)).toBe(true);
    expect(regtest.forget_pins).toBeUndefined();
    expect(regtest.bridge_cert_sha256).toBeUndefined();
  });

  it('moves only the unmodified mainnet bridge to its new host and certificate', () => {
    const oldBridge = {
      bridge_host: 'wss://glue.basicswapdex.com:9002',
      bridge_pubkey: '03f7b229a9733e925745e0df01c8c3e69386a0fc8c165c157ae258a9cc51c1782b',
    };
    const config: MbsxConfig = {
      ...versionZero(),
      ...oldBridge,
      chain: 'mainnet',
      config_version: 5,
    };
    for (const edit of [
      {bridge_host: 'wss://my-bridge.example:9002', bridge_cert_sha256: 'my-pin'},
      {bridge_cert_sha256: 'my-pin'},
      {bridge_pubkey: 'my-key'},
      {bridge_port: 9003},
    ]) {
      const custom = {...config, ...edit};
      migrateConfig(custom);
      expect(custom).toMatchObject({...oldBridge, ...edit});
    }
    expect(migrateConfig(config)).toBe(true);
    expect(config.bridge_host).toBe('wss://glue.coreswaps.com:9002');
    expect(config.bridge_cert_sha256).toBe(
      'cfef2b95447662cfcfff8cc008de1f7ded013aac6bbac4172a9af8b66b28d0d0',
    );
  });

  it('names the app to the glue in an older config', () => {
    const old = {...versionZero(), config_version: 3};
    expect(migrateConfig(old)).toBe(true);
    expect(old.client).toBe('nexus');
    expect(defaultConfig().client).toBe('nexus');
  });

  it('enables Monero by default and preserves custom nodes', () => {
    const regtest = {...versionZero(), config_version: 2};
    expect(migrateConfig(regtest)).toBe(true);
    expect(regtest.coins.xmr).toEqual(defaultConfig().coins.xmr);

    const mainnet: MbsxConfig = {
      ...versionZero(),
      chain: 'mainnet',
      config_version: 2,
    };
    expect(migrateConfig(mainnet)).toBe(true);
    const daemons = mainnet.coins.xmr.monerod ?? [];
    expect(mainnet.coins.xmr.enabled).toBe(true);
    expect(daemons).toHaveLength(8);
    expect(daemons.map(daemon => monerodUrlError(daemon.url))).toEqual(
      daemons.map(() => ''),
    );

    const xmr = {
      enabled: true,
      electrumx: [],
      monerod: [{url: 'https://mine.example:18089'}],
    };
    const own: MbsxConfig = {
      ...versionZero(),
      config_version: 2,
      coins: {...versionZero().coins, xmr},
    };
    expect(migrateConfig(own)).toBe(true);
    expect(own.coins.xmr).toEqual(xmr);
  });

  it('removes development assets on upgrade and keeps explicit opt-outs', () => {
    const old = {
      ...versionZero(),
      config_version: 7,
      chain: 'mainnet' as const,
    };
    old.coins.btc.enabled = false;
    old.coins.retired = {enabled: true, electrumx: []};
    old.coins.xmr = {
      electrumx: [],
      monerod: [{url: 'https://mine.example:18089'}],
    };
    expect(migrateConfig(old)).toBe(true);
    expect(Object.keys(old.coins)).toEqual(['ltc', 'btc', 'xmr']);
    expect(old.coins.ltc.enabled).toBe(true);
    expect(old.coins.btc.enabled).toBe(false);
    expect(old.coins.xmr.enabled).toBe(true);
    expect(old.coins.xmr.monerod).toEqual([
      {url: 'https://mine.example:18089'},
    ]);
    old.coins.xmr.enabled = false;
    expect(migrateConfig(old)).toBe(false);
    expect(old.coins.xmr.enabled).toBe(false);
  });

  it('leaves out a coin the build does not have', () => {
    setCompiledCheck(coin => coin.toUpperCase() !== 'XMR');
    try {
      expect(defaultConfig().coins.xmr).toBeUndefined();
      expect(defaultConfig().coins.btc).toBeDefined();
      const old = {...versionZero(), config_version: 2};
      expect(migrateConfig(old)).toBe(true);
      expect(old.coins.xmr).toBeUndefined();
    } finally {
      setCompiledCheck(() => true);
    }
  });

  it('has nothing to do for the defaults', () => {
    const config = defaultConfig();
    expect(migrateConfig(config)).toBe(false);
    expect(Object.keys(config.coins)).toEqual(['ltc', 'btc', 'xmr']);
    expect(Object.values(config.coins).every(coin => coin.enabled)).toBe(true);
  });
});

describe('readConfig', () => {
  it('saves a migrated config', async () => {
    readFile.mockResolvedValue(JSON.stringify(versionZero()));
    const config = await readConfig();
    expect(config?.coins.ltc.enabled).toBe(true);
    expect(writeFile).toHaveBeenCalledTimes(1);
    const saved = JSON.parse(writeFile.mock.calls[0][1]);
    expect(saved.config_version).toBe(CONFIG_VERSION);
    expect(saved.coins.btc.enabled).toBe(true);
  });

  it('does not save a current config', async () => {
    readFile.mockResolvedValue(
      JSON.stringify({...versionZero(), config_version: CONFIG_VERSION}),
    );
    await readConfig();
    expect(writeFile).not.toHaveBeenCalled();
  });
});

describe('the config file', () => {
  const path = '/docs/mbsx/regtest/config.json';

  it('is written beside and renamed into place', async () => {
    await writeConfig(defaultConfig());
    expect(writeFile).toHaveBeenCalledWith(`${path}.tmp`, expect.any(String));
    expect(moveFile).toHaveBeenCalledWith(`${path}.tmp`, path);
  });

  it('is kept aside rather than reset when unreadable', async () => {
    readFile.mockResolvedValue('{"chain": "regt');
    await expect(loadOrCreateConfig()).rejects.toThrow('config.json.bad');
    expect(moveFile).toHaveBeenCalledWith(path, `${path}.bad`);
    expect(writeFile).not.toHaveBeenCalled();
  });

  it('is kept aside when it is JSON of the wrong shape', async () => {
    for (const content of ['null', '[]', '"x"']) {
      jest.clearAllMocks();
      readFile.mockResolvedValue(content);
      await expect(loadOrCreateConfig()).rejects.toThrow('config.json.bad');
      expect(unlink).toHaveBeenCalledWith(`${path}.bad`);
      expect(moveFile).toHaveBeenCalledWith(path, `${path}.bad`);
      expect(writeFile).not.toHaveBeenCalled();
    }
  });
});

describe('updateConfig', () => {
  it('changes the stored config in turn with other writes, migrating it in one write', async () => {
    const files: Record<string, string> = {};
    const path = '/docs/mbsx/regtest/config.json';
    exists.mockImplementation(
      async (file: string) => file === '/docs/mbsx/regtest' || file in files,
    );
    readFile.mockImplementation(async (file: string) => files[file]);
    writeFile.mockImplementation(async (file: string, data: string) => {
      files[file] = data;
    });
    moveFile.mockImplementation(async (from: string, to: string) => {
      if (!(from in files)) {
        throw new Error(`ENOENT: ${from}`);
      }
      files[to] = files[from];
      delete files[from];
    });
    try {
      const named = (bridge_host: string) => ({
        ...defaultConfig(),
        bridge_host,
      });
      await Promise.all([
        writeConfig(named('a')),
        writeConfig(named('b')),
        writeConfig(named('c')),
      ]);
      expect(JSON.parse(files[path]).bridge_host).toBe('c');

      await Promise.all([
        writeConfig(named('written')),
        updateConfig(config => ({...config, show_debug: true})),
      ]);
      expect(JSON.parse(files[path])).toMatchObject({
        bridge_host: 'written',
        show_debug: true,
      });

      files[path] = JSON.stringify(versionZero());
      writeFile.mockClear();
      await updateConfig(config => ({...config, notify_swaps: false}));
      expect(writeFile).toHaveBeenCalledTimes(1);
      expect(JSON.parse(files[path])).toMatchObject({
        config_version: CONFIG_VERSION,
        notify_swaps: false,
      });
    } finally {
      [exists, readFile, writeFile, moveFile].forEach(mock => mock.mockReset());
    }
  });
});

describe('autoRemoveDays', () => {
  it('is on at 30 days unless turned off, and never under 2', () => {
    const config = defaultConfig();
    expect(autoRemoveDays(null)).toBe(30);
    expect(autoRemoveDays(config)).toBe(30);
    expect(autoRemoveDays({...config, auto_remove_days: 7})).toBe(7);
    expect(autoRemoveDays({...config, auto_remove_days: 1})).toBe(2);
    expect(
      autoRemoveDays({...config, auto_remove: false, auto_remove_days: 7}),
    ).toBeNull();
  });
});
