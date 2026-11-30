import NitroBSX from 'react-native-nitro-bsx';
import {
  walletKitListLeases,
  walletKitReleaseOutput,
} from 'react-native-nitro-lndltc';

import {
  lndUp,
  recordLeases,
  releaseLeases,
  releaseOrphanLeases,
  releaseRemovedRequestLeases,
} from './leases';
import {forgetSigning, forgetSigningOf} from './signingRecords';

jest.mock('./signingRecords', () => ({
  forgetSigning: jest.fn(async () => undefined),
  forgetSigningOf: jest.fn(async () => undefined),
}));

jest.mock('react-native-nitro-lndltc', () => ({
  ChangeAddressType: {UNSPECIFIED: 0},
  walletKitListLeases: jest.fn(),
  walletKitReleaseOutput: jest.fn(),
}));

jest.mock('react-native-nitro-bsx', () => ({
  __esModule: true,
  default: {
    listWalletLocks: jest.fn(),
    markWalletLockReleased: jest.fn(),
    recordWalletLock: jest.fn(),
  },
}));

jest.mock('../../store', () => ({
  store: {getState: jest.fn(() => ({lightning: {lndActive: true}}))},
}));

jest.mock('../../reducers/wallets', () => ({
  selectedAccountNamesSelector: jest.fn(() => ({ltcAccount: 'ltc'})),
}));

const listLeases = walletKitListLeases as jest.Mock;
const releaseOutput = walletKitReleaseOutput as jest.Mock;
const listWalletLocks = NitroBSX.listWalletLocks as jest.Mock;

const DAY = 24 * 60 * 60;
const now = () => Math.floor(Date.now() / 1000);
const ourId = (n: number) =>
  Buffer.concat([Buffer.from('mbsx'), Buffer.alloc(28, n)]);

const lease = (id: Buffer, n: number, ageSeconds: number) => ({
  id: new Uint8Array(id),
  outpoint: {txidBytes: new Uint8Array(32).fill(n), outputIndex: n},
  expiration: BigInt(now() + DAY - ageSeconds),
});

const row = (id: Buffer, n: number) => ({
  coin: 'LTC',
  txid: Buffer.alloc(32, n).toString('hex'),
  vout: BigInt(n),
  handle: id.toString('hex'),
  request_id: 'aa',
  value: 1000n,
  locked_at: 0n,
  released: false,
});

beforeEach(() => {
  jest.clearAllMocks();
  releaseOutput.mockResolvedValue({});
});

describe('WalletKit readiness', () => {
  it.each(['wallet locked', 'daemon is down'])(
    'reports unavailable when %s even with a persisted active daemon flag',
    async error => {
      listLeases.mockRejectedValueOnce(new Error(error));
      await expect(lndUp()).resolves.toBe(false);
      listLeases.mockResolvedValueOnce({lockedUtxos: []});
      await expect(lndUp()).resolves.toBe(true);
    },
  );
});

describe('recordLeases', () => {
  it('fails when a lease could not be recorded', () => {
    const prevout = (byte: string) => ({
      txid: byte.repeat(32),
      vout: 0,
      amountSat: 1000,
      pkScript: '',
      leaseId: '',
    });
    (NitroBSX.recordWalletLock as jest.Mock)
      .mockReturnValueOnce({})
      .mockReturnValueOnce({error: 'Could not open the database'});
    expect(() => recordLeases('aa', [prevout('11'), prevout('22')])).toThrow(
      'Could not record the lease',
    );
  });
});

describe('releaseOrphanLeases', () => {
  it('releases only an old mbsx lease that no row owns', async () => {
    listWalletLocks.mockReturnValue({locks: [row(ourId(2), 2)]});
    listLeases.mockResolvedValue({
      lockedUtxos: [
        lease(ourId(1), 1, 3600),
        lease(ourId(2), 2, 3600),
        lease(ourId(3), 3, 60),
        lease(Buffer.alloc(32, 9), 4, 3600),
      ],
    });
    await releaseOrphanLeases();
    expect(releaseOutput).toHaveBeenCalledTimes(1);
    expect(releaseOutput).toHaveBeenCalledWith({
      id: ourId(1),
      outpoint: {txidBytes: new Uint8Array(32).fill(1), outputIndex: 1},
    });
  });

  it('a row under another id does not own the lease', async () => {
    listWalletLocks.mockReturnValue({locks: [row(ourId(5), 1)]});
    listLeases.mockResolvedValue({lockedUtxos: [lease(ourId(1), 1, 3600)]});
    await releaseOrphanLeases();
    expect(releaseOutput).toHaveBeenCalledTimes(1);
  });

  it('forgets the signing record of an orphan before releasing it', async () => {
    listWalletLocks.mockReturnValue({locks: []});
    listLeases.mockResolvedValue({lockedUtxos: [lease(ourId(1), 1, 3600)]});
    await releaseOrphanLeases();
    const outpoint = `${Buffer.alloc(32, 1).toString('hex')}:1`;
    expect(forgetSigningOf).toHaveBeenCalledWith(outpoint);
    expect(
      (forgetSigningOf as jest.Mock).mock.invocationCallOrder[0],
    ).toBeLessThan(releaseOutput.mock.invocationCallOrder[0]);
  });

  it('keeps an orphan leased while its signing record cannot be forgotten', async () => {
    listWalletLocks.mockReturnValue({locks: []});
    listLeases.mockResolvedValue({lockedUtxos: [lease(ourId(1), 1, 3600)]});
    (forgetSigningOf as jest.Mock).mockRejectedValueOnce(
      new Error('disk full'),
    );
    await releaseOrphanLeases();
    expect(releaseOutput).not.toHaveBeenCalled();
  });

  it('releases nothing when the rows cannot be read', async () => {
    listWalletLocks.mockReturnValue({error: 'Failed to open database'});
    listLeases.mockResolvedValue({lockedUtxos: [lease(ourId(1), 1, 3600)]});
    await releaseOrphanLeases();
    expect(releaseOutput).not.toHaveBeenCalled();
  });
});

describe('releaseLeases', () => {
  it('forgets the signing record of a request with no leases', async () => {
    listWalletLocks.mockReturnValue({locks: []});
    await releaseLeases('bb');
    expect(forgetSigning).toHaveBeenCalledWith('bb');
  });

  it('keeps the leases while the signing record cannot be forgotten', async () => {
    listWalletLocks.mockReturnValue({locks: [row(ourId(1), 1)]});
    listLeases.mockResolvedValue({lockedUtxos: [lease(ourId(1), 1, 3600)]});
    (forgetSigning as jest.Mock).mockRejectedValueOnce(new Error('disk full'));
    await releaseLeases('aa');
    expect(releaseOutput).not.toHaveBeenCalled();
    expect(NitroBSX.markWalletLockReleased).not.toHaveBeenCalled();

    await releaseLeases('aa');
    expect(releaseOutput).toHaveBeenCalledTimes(1);
    expect(NitroBSX.markWalletLockReleased).toHaveBeenCalledTimes(1);
  });
});

describe('removing newly funded requests', () => {
  it('keeps recorded and unrecorded inputs when permission cannot be revoked', async () => {
    (forgetSigning as jest.Mock).mockRejectedValueOnce(new Error('disk full'));
    await expect(
      releaseRemovedRequestLeases('partial', [
        {
          txid: 'ab'.repeat(32),
          vout: 1,
          amountSat: 20,
          pkScript: '',
          leaseId: ourId(1).toString('hex'),
        },
      ]),
    ).rejects.toThrow('disk full');
    expect(releaseOutput).not.toHaveBeenCalled();
    expect(NitroBSX.markWalletLockReleased).not.toHaveBeenCalled();
  });
});
