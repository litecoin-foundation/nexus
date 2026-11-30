import * as RNFS from '@dr.pogodin/react-native-fs';
import NitroBSX from 'react-native-nitro-bsx';
import {store} from '../../store';
import {addressesCleared} from '../../reducers/basicswapAddresses';
import {mbsxCleared, setTorApplied} from '../../reducers/basicswap';
import {canUseTorOnThisDevice} from '../../utils/tor';
import {
  applyConfig,
  clearMbsxDataUnlessFor,
  coinsInUse,
  firstStartDue,
  resumeIfNeeded,
  saveFirstStart,
  start,
} from './index';
import {consentDue} from './consent';
import {
  loadOrCreateConfig,
  MBSX_DATA_DIR,
  MBSX_ROOT_DIR,
  proxyForTor,
  readConfig,
  updateConfig,
  writeConfig,
} from './config';
import {mainKeyId, storedSeedKeyId} from './mainKey';

jest.mock('react-native-nitro-bsx', () => {
  const fns: Record<string, jest.Mock> = {};
  return {
    __esModule: true,
    default: new Proxy(fns, {
      get: (target, key: string) => (target[key] ??= jest.fn()),
    }),
    cancelWake: jest.fn(),
    setBackgroundSwapActive: jest.fn(),
    startBackgroundService: jest.fn(),
    stopBackgroundService: jest.fn(),
  };
});
jest.mock('@dr.pogodin/react-native-fs', () => ({
  DocumentDirectoryPath: '/tmp',
  exists: jest.fn(() => Promise.resolve(true)),
  mkdir: jest.fn(() => Promise.resolve()),
  moveFile: jest.fn(() => Promise.resolve()),
  readFile: jest.fn(() => Promise.resolve('')),
  unlink: jest.fn(() => Promise.resolve()),
  writeFile: jest.fn(() => Promise.resolve()),
}));
jest.mock('./network', () => ({getNetwork: () => 'regtest'}));
const mockSettings = {torEnabled: false};
jest.mock('../../store', () => ({
  store: {
    getState: () => ({settings: mockSettings}),
    dispatch: jest.fn(),
    subscribe: jest.fn(),
  },
  pStore: {getState: () => ({bootstrapped: true}), subscribe: jest.fn()},
}));
jest.mock('../../utils/tor', () => ({
  canUseTorOnThisDevice: jest.fn(),
  startTor: jest.fn(),
}));
jest.mock('./config', () => ({
  ...jest.requireActual('./config'),
  loadOrCreateConfig: jest.fn(),
  readConfig: jest.fn(),
  updateConfig: jest.fn(() => Promise.resolve()),
  writeConfig: jest.fn(() => Promise.resolve()),
}));
jest.mock('./leases', () => ({}));
jest.mock('./prevouts', () => ({}));
jest.mock('./signTx', () => ({}));
jest.mock('./mainKey', () => ({
  APP_TYPE_NEXUS: 1,
  deriveMainExtkey: jest.fn(() => Promise.resolve('xprv')),
  restoreBirthday: jest.fn(() => Promise.resolve('2026-11-18')),
  mainKeyId: jest.fn(),
  storedSeedKeyId: jest.fn(() => Promise.resolve(null)),
}));
jest.mock('./notify', () => ({notifySwapEnded: jest.fn()}));
jest.mock('./consent', () => ({
  consentDue: jest.fn(() => Promise.resolve(false)),
}));
jest.mock('./wake', () => ({scheduleWakes: jest.fn()}));

const settle = () => new Promise(resolve => setImmediate(resolve));

describe('applyConfig', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('restarts on the new config after a start already in flight', async () => {
    const nitro = NitroBSX as unknown as Record<string, jest.Mock>;
    let running = false;
    let finishFirst: (rv: number) => void = () => {};
    nitro.isRunning.mockImplementation(() => running);
    nitro.setDataDir.mockReturnValue(0);
    nitro.setMainExtkey.mockReturnValue(0);
    nitro.listSwaps.mockReturnValue({swaps: []});
    nitro.stop.mockImplementation(() => {
      running = false;
    });
    nitro.initialise
      .mockImplementationOnce(() =>
        new Promise<number>(resolve => {
          finishFirst = resolve;
        }).then(rv => {
          running = true;
          return rv;
        }),
      )
      .mockImplementation(() => {
        running = true;
        return Promise.resolve(0);
      });
    const config = {chain: 'regtest', debug: false, coins: {}} as any;
    (loadOrCreateConfig as jest.Mock).mockResolvedValue(config);
    (readConfig as jest.Mock).mockResolvedValue(config);

    const first = start();
    await settle();
    expect(nitro.initialise).toHaveBeenCalledTimes(1);

    const saved = applyConfig({...config, debug: true});
    await settle();
    expect(writeConfig).toHaveBeenCalledWith({...config, debug: true});
    expect(nitro.stop).not.toHaveBeenCalled();

    finishFirst(0);
    await first;
    await saved;
    expect(nitro.stop).toHaveBeenCalledTimes(1);
    expect(nitro.initialise).toHaveBeenCalledTimes(2);
  });

  it('runs a second save only after the first has restarted', async () => {
    const nitro = NitroBSX as unknown as Record<string, jest.Mock>;
    let running = false;
    let finishFirst: (rv: number) => void = () => {};
    nitro.isRunning.mockImplementation(() => running);
    nitro.stop.mockImplementation(() => {
      running = false;
    });
    nitro.initialise
      .mockReset()
      .mockImplementationOnce(() =>
        new Promise<number>(resolve => {
          finishFirst = resolve;
        }).then(rv => {
          running = true;
          return rv;
        }),
      )
      .mockImplementation(() => {
        running = true;
        return Promise.resolve(0);
      });
    const config = {chain: 'regtest', debug: false, coins: {}} as any;
    (loadOrCreateConfig as jest.Mock).mockResolvedValue(config);
    (readConfig as jest.Mock).mockResolvedValue(config);
    (writeConfig as jest.Mock).mockClear();

    const first = applyConfig({...config, debug: true});
    const second = applyConfig({...config, debug: false});
    await settle();
    expect(writeConfig).toHaveBeenCalledTimes(1);
    expect(nitro.initialise).toHaveBeenCalledTimes(1);

    finishFirst(0);
    await first;
    await second;
    expect((writeConfig as jest.Mock).mock.calls).toEqual([
      [{...config, debug: true}],
      [{...config, debug: false}],
    ]);
    expect(nitro.initialise).toHaveBeenCalledTimes(2);
  });

  it("saves the Tor switch's proxy, not the draft's", async () => {
    const config = {chain: 'regtest', debug: false, coins: {}} as any;
    (readConfig as jest.Mock).mockResolvedValue(config);
    (loadOrCreateConfig as jest.Mock).mockImplementation(() =>
      Promise.resolve((writeConfig as jest.Mock).mock.lastCall[0]),
    );
    (store.dispatch as jest.Mock).mockClear();

    mockSettings.torEnabled = true;
    const onTor = await applyConfig(config);
    expect(onTor).toEqual({...config, proxy: proxyForTor(true)});
    expect(writeConfig).toHaveBeenLastCalledWith(onTor);
    expect(store.dispatch).toHaveBeenLastCalledWith(setTorApplied(true));

    mockSettings.torEnabled = false;
    const offTor = await applyConfig({...config, proxy: proxyForTor(true)});
    expect(offTor).toEqual(config);
    expect(writeConfig).toHaveBeenLastCalledWith(config);
    expect(store.dispatch).toHaveBeenLastCalledWith(setTorApplied(false));
  });
});

describe('the Tor switch', () => {
  const nitro = NitroBSX as unknown as Record<string, jest.Mock>;
  const switched = async (tor: boolean) => {
    mockSettings.torEnabled = tor;
    const listener = (store.subscribe as jest.Mock).mock.calls[0][0];
    listener();
    for (let i = 0; i < 20; i++) {
      await settle();
    }
  };

  it('restarts a running core on its proxy', async () => {
    let running = true;
    nitro.isRunning.mockImplementation(() => running);
    nitro.stop.mockReset().mockImplementation(() => {
      running = false;
    });
    nitro.initialise.mockReset().mockImplementation(() => {
      running = true;
      return Promise.resolve(0);
    });
    (canUseTorOnThisDevice as jest.Mock).mockResolvedValue(true);
    const config = {chain: 'regtest', debug: false, coins: {}} as any;
    (loadOrCreateConfig as jest.Mock).mockResolvedValue(config);
    (RNFS.writeFile as jest.Mock).mockClear();
    (store.dispatch as jest.Mock).mockClear();

    await switched(true);
    expect(nitro.stop).toHaveBeenCalledTimes(1);
    const written = (RNFS.writeFile as jest.Mock).mock.calls.filter(
      ([path]) => path === `${MBSX_DATA_DIR}/config.json.tmp`,
    );
    expect(written).toHaveLength(1);
    expect(JSON.parse(written[0][1])).toEqual({
      ...config,
      proxy: proxyForTor(true),
    });
    expect(nitro.initialise).toHaveBeenCalledTimes(1);
    expect(store.dispatch).toHaveBeenLastCalledWith(setTorApplied(true));
  });

  it('leaves a stopped core stopped', async () => {
    nitro.isRunning.mockReturnValue(false);
    nitro.initialise.mockClear();
    (store.dispatch as jest.Mock).mockClear();

    await switched(false);
    expect(nitro.initialise).not.toHaveBeenCalled();
    expect(store.dispatch).not.toHaveBeenCalled();
  });
});

describe('clearMbsxDataUnlessFor', () => {
  const nitro = NitroBSX as unknown as Record<string, jest.Mock>;
  const keyIdPath = `${MBSX_ROOT_DIR}/key_id`;

  beforeEach(() => {
    nitro.isRunning.mockReturnValue(false);
    (RNFS.exists as jest.Mock).mockResolvedValue(true);
    (RNFS.readFile as jest.Mock).mockResolvedValue('aaaa\n');
    (storedSeedKeyId as jest.Mock).mockResolvedValue('aaaa');
    (RNFS.unlink as jest.Mock).mockClear();
    (store.dispatch as jest.Mock).mockClear();
  });

  it('keeps the data of the seed being stored', async () => {
    (mainKeyId as jest.Mock).mockResolvedValue('aaaa');
    await clearMbsxDataUnlessFor(['same']);
    expect(RNFS.unlink).not.toHaveBeenCalled();
    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it('keeps data without a key id, which no module has made', async () => {
    (RNFS.exists as jest.Mock).mockImplementation((path: string) =>
      Promise.resolve(path !== keyIdPath),
    );
    (mainKeyId as jest.Mock).mockResolvedValue('bbbb');
    (storedSeedKeyId as jest.Mock).mockResolvedValue('bbbb');
    await clearMbsxDataUnlessFor(['same']);
    expect(RNFS.unlink).not.toHaveBeenCalled();

    (storedSeedKeyId as jest.Mock).mockResolvedValue(null);
    await clearMbsxDataUnlessFor(['same']);
    expect(RNFS.unlink).not.toHaveBeenCalled();
  });

  it("removes another seed's data only once a start in flight is stopped", async () => {
    (mainKeyId as jest.Mock).mockResolvedValue('bbbb');
    const order: string[] = [];
    let running = false;
    let finishStart: (rv: number) => void = () => {};
    nitro.isRunning.mockImplementation(() => running);
    nitro.stop.mockImplementation(() => {
      running = false;
      order.push('stop');
    });
    nitro.initialise.mockReset().mockImplementationOnce(() =>
      new Promise<number>(resolve => {
        finishStart = resolve;
      }).then(rv => {
        running = true;
        return rv;
      }),
    );
    (RNFS.unlink as jest.Mock).mockImplementation((path: string) => {
      order.push(`unlink ${path}`);
      return Promise.resolve();
    });
    const config = {chain: 'regtest', debug: false, coins: {}} as any;
    (loadOrCreateConfig as jest.Mock).mockResolvedValue(config);

    const starting = start();
    await settle();
    const clearing = clearMbsxDataUnlessFor(['other']);
    await settle();
    expect(order).toEqual([]);

    finishStart(0);
    await starting;
    await clearing;
    // The start's own unlink is of its first-start choice, done with it
    expect(order).toEqual([
      `unlink ${MBSX_ROOT_DIR}/first_start`,
      'stop',
      `unlink ${MBSX_ROOT_DIR}`,
    ]);
    expect(store.dispatch).toHaveBeenCalledWith(mbsxCleared());
    expect(store.dispatch).toHaveBeenCalledWith(addressesCleared());
  });

  it('records the key id before the module first makes its data', async () => {
    const order: string[] = [];
    (RNFS.exists as jest.Mock).mockImplementation((path: string) =>
      Promise.resolve(path !== keyIdPath),
    );
    (storedSeedKeyId as jest.Mock).mockResolvedValue('cccc');
    (RNFS.writeFile as jest.Mock).mockImplementation((path: string) => {
      order.push(`write ${path}`);
      return Promise.resolve();
    });
    nitro.initialise.mockReset().mockImplementation(() => {
      order.push('initialise');
      return Promise.resolve(0);
    });
    (loadOrCreateConfig as jest.Mock).mockResolvedValue({
      chain: 'regtest',
      debug: false,
      coins: {},
    });

    await start();
    expect(RNFS.writeFile).toHaveBeenCalledWith(keyIdPath, 'cccc', 'utf8');
    expect(order.slice(0, 2)).toEqual([`write ${keyIdPath}`, 'initialise']);
  });

  it('forgets the pins a config migration listed once the module starts', async () => {
    nitro.initialise.mockReset().mockResolvedValue(0);
    nitro.removePinnedCert
      .mockReset()
      .mockImplementation((host: string) =>
        host === 'gone.example'
          ? {error: 'No pinned certificate for that server'}
          : {},
      );
    const pins = [
      {host: 'gone.example', port: 50002},
      {host: 'node.example', port: 18089},
    ];
    (loadOrCreateConfig as jest.Mock).mockResolvedValue({
      chain: 'regtest',
      debug: false,
      coins: {},
      forget_pins: pins,
    });
    (updateConfig as jest.Mock).mockClear();

    await start();
    expect(nitro.removePinnedCert.mock.calls).toEqual([
      ['gone.example', 50002],
      ['node.example', 18089],
    ]);
    const [change] = (updateConfig as jest.Mock).mock.lastCall;
    expect(
      change({chain: 'regtest', debug: false, coins: {}, forget_pins: pins}),
    ).toEqual({chain: 'regtest', debug: false, coins: {}});
  });

  it("refuses to start on another seed's data", async () => {
    (storedSeedKeyId as jest.Mock).mockResolvedValue('dddd');
    nitro.setMainExtkey.mockClear();
    nitro.initialise.mockClear();
    (loadOrCreateConfig as jest.Mock).mockResolvedValue({
      chain: 'regtest',
      debug: false,
      coins: {},
    });

    await expect(start()).rejects.toThrow(
      'The mbsx data belongs to another seed phrase',
    );
    expect(nitro.setMainExtkey).not.toHaveBeenCalled();
    expect(nitro.initialise).not.toHaveBeenCalled();
    expect(RNFS.unlink).not.toHaveBeenCalled();
  });
});

describe('the first start', () => {
  const nitro = NitroBSX as unknown as Record<string, jest.Mock>;
  const files: Record<string, string> = {};
  const keyIdPath = `${MBSX_ROOT_DIR}/key_id`;
  const choicePath = `${MBSX_ROOT_DIR}/first_start`;
  const recoveredPath = `${MBSX_ROOT_DIR}/seed_recovered`;
  let running = false;

  beforeEach(() => {
    for (const path of Object.keys(files)) {
      delete files[path];
    }
    running = false;
    (RNFS.exists as jest.Mock).mockImplementation((path: string) =>
      Promise.resolve(path in files),
    );
    (RNFS.readFile as jest.Mock).mockImplementation((path: string) =>
      Promise.resolve(files[path] ?? ''),
    );
    (RNFS.writeFile as jest.Mock).mockImplementation(
      (path: string, content: string) => {
        files[path] = content;
        return Promise.resolve();
      },
    );
    (RNFS.unlink as jest.Mock).mockImplementation((path: string) => {
      delete files[path];
      return Promise.resolve();
    });
    (storedSeedKeyId as jest.Mock).mockResolvedValue('cccc');
    nitro.isRunning.mockImplementation(() => running);
    nitro.setDataDir.mockReturnValue(0);
    nitro.setMainExtkey.mockReturnValue(0);
    nitro.listSwaps.mockReturnValue({swaps: []});
    nitro.initialise.mockReset().mockImplementation(() => {
      running = true;
      return Promise.resolve(0);
    });
    nitro.setRestoreBirthday.mockClear();
    nitro.setSkipRecovery.mockClear();
    (loadOrCreateConfig as jest.Mock).mockResolvedValue({
      chain: 'regtest',
      debug: false,
      coins: {},
    });
  });

  const recovery = async () => {
    await start();
    return {
      birthday: nitro.setRestoreBirthday.mock.calls,
      skipped: nitro.setSkipRecovery.mock.calls.length,
    };
  };

  it('recovers or skips as the choice says, then drops the choice', async () => {
    files[choicePath] = JSON.stringify({recover: true});
    expect(await recovery()).toEqual({birthday: [['2026-11-18']], skipped: 0});
    expect(choicePath in files).toBe(false);

    running = false;
    delete files[keyIdPath];
    nitro.setRestoreBirthday.mockClear();
    files[choicePath] = JSON.stringify({recover: false});
    expect(await recovery()).toEqual({birthday: [], skipped: 1});
  });

  it("without a choice, recovers only a recovered seed's new datadir", async () => {
    files[recoveredPath] = 'cccc';
    expect(await recovery()).toEqual({birthday: [['2026-11-18']], skipped: 0});

    running = false;
    delete files[keyIdPath];
    delete files[recoveredPath];
    nitro.setRestoreBirthday.mockClear();
    expect(await recovery()).toEqual({birthday: [], skipped: 1});

    running = false;
    nitro.setSkipRecovery.mockClear();
    expect(files[keyIdPath]).toBe('cccc');
    expect(await recovery()).toEqual({birthday: [], skipped: 0});
  });

  it("is due on a datadir new to the seed, defaulting to the seed's recovery", async () => {
    expect(await firstStartDue()).toEqual({recovered: false});
    files[recoveredPath] = 'cccc';
    expect(await firstStartDue()).toEqual({recovered: true});
    files[recoveredPath] = 'dddd';
    expect(await firstStartDue()).toEqual({recovered: false});

    files[choicePath] = JSON.stringify({recover: false});
    expect(await firstStartDue()).toBeNull();
    delete files[choicePath];
    files[keyIdPath] = 'cccc';
    expect(await firstStartDue()).toBeNull();
  });

  it('saves the coins chosen, never turning off the host coin, and the choice', async () => {
    await saveFirstStart({ltc: false, btc: false, xmr: true}, true);
    const change = (updateConfig as jest.Mock).mock.lastCall[0];
    expect(
      change({
        chain: 'regtest',
        coins: {
          ltc: {enabled: true, wallet: {type: 'host'}},
          btc: {enabled: true},
          xmr: {enabled: false},
          part: {enabled: true},
        },
      }).coins,
    ).toEqual({
      ltc: {enabled: true, wallet: {type: 'host'}},
      btc: {enabled: false},
      xmr: {enabled: true},
      part: {enabled: true},
    });
    expect(JSON.parse(files[choicePath])).toEqual({recover: true});
  });
});

describe('coinsInUse', () => {
  const nitro = NitroBSX as unknown as Record<string, jest.Mock>;

  it('names what needs each coin: an open swap, or else a watched pay-in', async () => {
    let running = false;
    nitro.isRunning.mockImplementation(() => running);
    nitro.initialise.mockReset().mockImplementation(() => {
      running = true;
      return Promise.resolve(0);
    });
    nitro.listSwaps.mockReturnValue({
      swaps: [
        {state: 'SCRIPT_COIN_LOCKED', coin_from: 'LTC', coin_to: 'XMR'},
        {state: 'COMPLETED', coin_from: 'LTC', coin_to: 'FIRO'},
      ],
    });
    nitro.listDeposits.mockReturnValue({
      deposits: [
        {state: 'RECOVERED', coin: 'BTC'},
        {state: 'WAITING', coin: 'XMR'},
        {state: 'SWEPT', coin: 'PART'},
      ],
    });
    await start();

    expect(coinsInUse()).toEqual(
      new Map([
        ['BTC', 'pay-in'],
        ['XMR', 'swap'],
        ['LTC', 'swap'],
      ]),
    );
    nitro.listDeposits.mockReturnValue({error: 'Database error'});
    expect(coinsInUse()).toBeNull();
  });
});

describe('resumeIfNeeded', () => {
  it('resumes a swap only once the terms are accepted', async () => {
    const nitro = NitroBSX as unknown as Record<string, jest.Mock>;
    nitro.isRunning.mockReturnValue(false);
    nitro.setDataDir.mockReturnValue(0);
    nitro.hasActiveSwaps.mockReturnValue({has_swaps: true});
    nitro.initialise.mockReset().mockResolvedValue(0);
    (loadOrCreateConfig as jest.Mock).mockResolvedValue({
      chain: 'regtest',
      debug: false,
      coins: {},
    });

    (consentDue as jest.Mock).mockResolvedValueOnce(true);
    expect(await resumeIfNeeded()).toBe(false);
    expect(nitro.initialise).not.toHaveBeenCalled();

    (consentDue as jest.Mock).mockResolvedValueOnce(false);
    expect(await resumeIfNeeded()).toBe(true);
    expect(nitro.initialise).toHaveBeenCalledTimes(1);
  });
});
