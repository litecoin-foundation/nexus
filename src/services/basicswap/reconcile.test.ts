import * as RNFS from '@dr.pogodin/react-native-fs';
import NitroBSX from 'react-native-nitro-bsx';

import {
  dismissDispute,
  getInfo,
  installBalanceProvider,
  installSigner,
  mountSection,
  readDismissedDisputes,
  reconcileLeases,
  removeRequest,
  rememberFinishedSwaps,
  start,
  stopIfIdle,
} from './index';
import {loadOrCreateConfig, readConfig} from './config';
import {
  lndUp,
  releaseLeases,
  releaseRemovedRequestLeases,
  requestIdsWithLocks,
} from './leases';
import {signingRequestIds} from './signingRecords';
import {signSwapTx} from './signTx';

jest.mock('react-native-nitro-bsx', () => {
  const fns: Record<string, jest.Mock> = {};
  return {
    __esModule: true,
    default: new Proxy(fns, {
      get: (target, key: string) => (target[key] ??= jest.fn()),
    }),
    setBackgroundSwapActive: jest.fn(),
    startBackgroundService: jest.fn(),
    stopBackgroundService: jest.fn(),
  };
});

jest.mock('@dr.pogodin/react-native-fs', () => ({
  DocumentDirectoryPath: '/tmp',
  exists: jest.fn(() => Promise.resolve(false)),
  mkdir: jest.fn(() => Promise.resolve()),
  readFile: jest.fn(),
  moveFile: jest.fn(async () => undefined),
  writeFile: jest.fn(() => Promise.resolve()),
}));

jest.mock('./network', () => ({getNetwork: () => 'regtest'}));

const mockLightning = {lndActive: true};
jest.mock('../../store', () => ({
  store: {
    getState: () => ({lightning: mockLightning, settings: {torEnabled: false}}),
    dispatch: jest.fn(),
    subscribe: jest.fn(),
  },
  pStore: {},
}));

jest.mock('../../utils/tor', () => ({
  canUseTorOnThisDevice: jest.fn(),
  startTor: jest.fn(),
}));

jest.mock('./config', () => ({
  ...jest.requireActual('./config'),
  loadOrCreateConfig: jest.fn(),
  readConfig: jest.fn(),
  writeConfig: jest.fn(() => Promise.resolve()),
}));

jest.mock('./leases', () => ({
  lndUp: jest.fn(() => Promise.resolve(mockLightning.lndActive)),
  requestIdsWithLocks: jest.fn(() => ['aa']),
  releaseLeases: jest.fn(() => Promise.resolve()),
  releaseOrphanLeases: jest.fn(() => Promise.resolve()),
  releaseRemovedRequestLeases: jest.fn(() => Promise.resolve()),
}));
jest.mock('./prevouts', () => ({}));
jest.mock('./signTx', () => ({
  signSwapTx: jest.fn(() => Promise.resolve('02')),
}));
jest.mock('./signingRecords', () => ({
  signingRequestIds: jest.fn(async () => []),
}));
jest.mock('./mainKey', () => ({
  APP_TYPE_NEXUS: 1,
  deriveMainExtkey: jest.fn(() => Promise.resolve('xprv')),
  restoreBirthday: jest.fn(() => Promise.resolve('2026-11-18')),
  storedSeedKeyId: jest.fn(() => Promise.resolve('a'.repeat(40))),
}));
jest.mock('./notify', () => ({notifySwapEnded: jest.fn()}));
jest.mock('./wake', () => ({scheduleWakes: jest.fn()}));

const nitro = NitroBSX as unknown as Record<string, jest.Mock>;

beforeAll(async () => {
  nitro.isRunning.mockReturnValue(true);
  nitro.setDataDir.mockReturnValue(0);
  nitro.setMainExtkey.mockReturnValue(0);
  nitro.listSwaps.mockReturnValue({swaps: []});
  nitro.initialise.mockResolvedValue(0);
  const config = {chain: 'regtest', debug: false, coins: {}} as any;
  (loadOrCreateConfig as jest.Mock).mockResolvedValue(config);
  (readConfig as jest.Mock).mockResolvedValue(config);
  await start();
});

beforeEach(() => {
  (releaseLeases as jest.Mock).mockClear();
});

describe('start', () => {
  it('keeps the mbsx directory out of iOS backups before the core opens it', async () => {
    const mkdir = RNFS.mkdir as jest.Mock;
    mkdir.mockClear();
    nitro.setDataDir.mockClear();
    nitro.isRunning.mockReturnValue(false);
    try {
      await start();
    } finally {
      nitro.isRunning.mockReturnValue(true);
    }
    const excluded = mkdir.mock.calls.findIndex(
      ([path, options]) =>
        path === '/tmp/mbsx' && options?.NSURLIsExcludedFromBackupKey === true,
    );
    expect(excluded).toBeGreaterThanOrEqual(0);
    expect(mkdir.mock.invocationCallOrder[excluded]).toBeLessThan(
      nitro.setDataDir.mock.invocationCallOrder[0],
    );
  });
});

describe('reconcileLeases', () => {
  it('leaves the native wallet-lock database unopened before startup', async () => {
    (requestIdsWithLocks as jest.Mock).mockClear();
    nitro.isRunning.mockReturnValue(false);
    try {
      await reconcileLeases();
      expect(requestIdsWithLocks).not.toHaveBeenCalled();
    } finally {
      nitro.isRunning.mockReturnValue(true);
    }
  });

  it('leaves the coins of a request it could not read', async () => {
    for (const error of [
      'The module is starting',
      'Could not open the database',
    ]) {
      nitro.getRequestInfo.mockReturnValue({error});
      await reconcileLeases();
    }
    expect(releaseLeases).not.toHaveBeenCalled();
  });

  it('reconciles old signing permissions with no recorded wallet lock', async () => {
    (signingRequestIds as jest.Mock).mockResolvedValueOnce(['orphan']);
    nitro.getRequestInfo.mockReturnValue({error: 'Swap request not found'});
    await reconcileLeases();
    expect(releaseLeases).toHaveBeenCalledWith('orphan');
  });

  it('frees the coins of a request that is gone or has ended', async () => {
    nitro.getRequestInfo.mockReturnValue({error: 'Swap request not found'});
    await reconcileLeases();
    nitro.getRequestInfo.mockReturnValue({state: 'EXPIRED', swapids: []});
    await reconcileLeases();
    expect(releaseLeases).toHaveBeenCalledTimes(2);
  });
});

describe('removeRequest', () => {
  it('keeps signing permission and funding when native refuses removal', async () => {
    nitro.removeRequest.mockReturnValueOnce({error: 'Swap is active'});
    await expect(removeRequest('active')).rejects.toThrow('Swap is active');
    expect(releaseRemovedRequestLeases).not.toHaveBeenCalled();
  });

  it('cleans up a deleted request including partly recorded funding', async () => {
    nitro.removeRequest.mockReturnValueOnce({});
    const prevouts = [
      {
        txid: 'ab'.repeat(32),
        vout: 1,
        amountSat: 20,
        pkScript: '',
        leaseId: 'ac'.repeat(32),
      },
    ];
    await removeRequest('deleted', prevouts);
    expect(releaseRemovedRequestLeases).toHaveBeenCalledWith(
      'deleted',
      prevouts,
    );
  });
});

describe('section lifecycle', () => {
  it('does not stop after a newer screen mounted during receipt caching', async () => {
    let complete!: () => void;
    let writing!: () => void;
    const writeStarted = new Promise<void>(resolve => {
      writing = resolve;
    });
    nitro.listSwaps.mockReturnValue({
      swaps: [{id: 'race', state: 'COMPLETED'}],
    });
    nitro.hasActiveSwaps.mockReturnValue({has_swaps: false});
    nitro.listRequests.mockReturnValue({requests: []});
    (RNFS.writeFile as jest.Mock).mockImplementationOnce(
      () =>
        new Promise<void>(resolve => {
          complete = resolve;
          writing();
        }),
    );
    const stopping = stopIfIdle();
    await writeStarted;
    const unmount = mountSection();
    complete();
    await expect(stopping).resolves.toBe(false);
    expect(nitro.stop).not.toHaveBeenCalled();
    nitro.hasActiveSwaps.mockReturnValue({has_swaps: true});
    await unmount();
  });

  it('does not revoke open requests on behalf of an older screen', async () => {
    (readConfig as jest.Mock).mockResolvedValue({
      revoke_open_requests_on_exit: true,
    });
    nitro.revokeOpenRequests.mockReturnValue({revoked: []});
    const leaveOld = mountSection();
    const exiting = leaveOld();
    const leaveNew = mountSection();
    await expect(exiting).resolves.toBe(false);
    expect(nitro.revokeOpenRequests).not.toHaveBeenCalled();
    nitro.hasActiveSwaps.mockReturnValue({has_swaps: true});
    await leaveNew();
    expect(nitro.revokeOpenRequests).toHaveBeenCalledTimes(1);
    (readConfig as jest.Mock).mockResolvedValue(null);
  });
});

describe('getInfo', () => {
  it('reads a failed call as nothing known', () => {
    nitro.getInfo.mockImplementation(() => {
      throw new Error('The module is starting');
    });
    expect(getInfo()).toBeNull();
  });
});

describe('the callbacks while lnd is down', () => {
  it('ask for a signature later and refuse a balance at once', async () => {
    installSigner();
    installBalanceProvider();
    const signCalls = nitro.setSignTx.mock.calls;
    const balanceCalls = nitro.setGetBalance.mock.calls;
    const sign = signCalls[signCalls.length - 1][0];
    const balance = balanceCalls[balanceCalls.length - 1][0];
    mockLightning.lndActive = false;
    try {
      await expect(sign('70736274ff', 'LTC')).resolves.toEqual({
        outcome: 'later',
        tx_hex: '',
      });
      expect(signSwapTx).not.toHaveBeenCalled();
      await expect(balance('LTC')).rejects.toThrow('lnd is not running');
    } finally {
      mockLightning.lndActive = true;
    }
  });
});

describe('the signer', () => {
  it('hands back what lnd signed', async () => {
    installSigner();
    const signCalls = nitro.setSignTx.mock.calls;
    const sign = signCalls[signCalls.length - 1][0];
    (signSwapTx as jest.Mock).mockResolvedValueOnce('02aa');
    await expect(sign('70736274ff', 'LTC')).resolves.toEqual({
      outcome: 'signed',
      tx_hex: '02aa',
    });
  });
  it('defers when WalletKit goes away during finalization', async () => {
    installSigner();
    const calls = nitro.setSignTx.mock.calls;
    const sign = calls[calls.length - 1][0];
    (lndUp as jest.Mock)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    (signSwapTx as jest.Mock).mockRejectedValueOnce(
      new Error('wallet stopped'),
    );
    await expect(sign('70736274ff', 'LTC')).resolves.toEqual({
      outcome: 'later',
      tx_hex: '',
    });
  });

  it('passes a refusal on, so the module can report why', async () => {
    installSigner();
    const signCalls = nitro.setSignTx.mock.calls;
    const sign = signCalls[signCalls.length - 1][0];
    (signSwapTx as jest.Mock).mockRejectedValueOnce(
      new Error('Refusing to sign: 5000 sat would leave the wallet'),
    );
    await expect(sign('70736274ff', 'LTC')).rejects.toThrow(
      'Refusing to sign: 5000 sat would leave the wallet',
    );
  });
});

describe('rememberFinishedSwaps', () => {
  it('writes the finished swaps only when they change', async () => {
    const writeFile = RNFS.writeFile as jest.Mock;
    const swap = (id: string) => ({
      id,
      state: 'COMPLETED',
      created_at: `2026-10-08T10:00:0${id.length}`,
    });
    nitro.listSwaps.mockReturnValue({swaps: [swap('a')]});
    writeFile.mockClear();
    await rememberFinishedSwaps();
    await rememberFinishedSwaps();
    expect(writeFile).toHaveBeenCalledTimes(1);
    nitro.listSwaps.mockReturnValue({swaps: [swap('a'), swap('bb')]});
    await rememberFinishedSwaps();
    expect(writeFile).toHaveBeenCalledTimes(2);
  });
});

describe('dismissDispute', () => {
  it('keeps the newest dismissals, each once', async () => {
    const files: Record<string, string> = {};
    (RNFS.writeFile as jest.Mock).mockImplementation(
      async (path: string, data: string) => {
        files[path] = data;
      },
    );
    (RNFS.exists as jest.Mock).mockImplementation(
      async (path: string) => path in files,
    );
    (RNFS.readFile as jest.Mock).mockImplementation(
      async (path: string) => files[path],
    );
    for (let n = 0; n < 25; n++) {
      void dismissDispute(`k${n}`);
    }
    await dismissDispute('k3');
    const keys = await readDismissedDisputes();
    expect(keys).toHaveLength(20);
    expect(keys[0]).toBe('k6');
    expect(keys[19]).toBe('k3');
  });
});
