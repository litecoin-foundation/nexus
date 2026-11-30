import {address as btcAddress, Transaction} from 'bitcoinjs-lib';
import {walletKitFinalizePsbt} from 'react-native-nitro-lndltc';

import {withPendingOutputs} from './leases';
import {serialisePrevout} from './prevouts';
import {confirmedSpend, recordSigning} from './signingRecords';
import {signSwapTx} from './signTx';

jest.mock('react-native-nitro-lndltc', () => ({
  ChangeAddressType: {UNSPECIFIED: 0, P2TR: 1, MWEB: 2},
  walletKitFinalizePsbt: jest.fn(),
  walletKitListLeases: jest.fn(),
  walletKitReleaseOutput: jest.fn(),
}));

jest.mock('react-native-nitro-bsx', () => ({
  __esModule: true,
  default: {listWalletLocks: jest.fn(() => ({locks: []}))},
}));

jest.mock('../../store', () => ({store: {getState: jest.fn(() => ({}))}}));

jest.mock('../../reducers/wallets', () => ({
  selectedAccountNamesSelector: jest.fn(() => ({})),
}));

jest.mock('./config', () => ({MBSX_DATA_DIR: '/mbsx'}));

const mockFiles = new Map<string, string>();
jest.mock('@dr.pogodin/react-native-fs', () => ({
  exists: jest.fn(
    async (path: string) => path === '/mbsx' || mockFiles.has(path),
  ),
  mkdir: jest.fn(async () => undefined),
  readFile: jest.fn(async (path: string) => mockFiles.get(path)),
  writeFile: jest.fn(async (path: string, data: string) => {
    mockFiles.set(path, data);
  }),
  moveFile: jest.fn(async (from: string, to: string) => {
    mockFiles.set(to, mockFiles.get(from)!);
    mockFiles.delete(from);
  }),
  unlink: jest.fn(async (path: string) => {
    mockFiles.delete(path);
  }),
}));

const finalizePsbt = walletKitFinalizePsbt as jest.Mock;

type In = {txid: string; vout: number; sighash?: number; extra?: Buffer[]};
type Out = {value: bigint; script: string};

const field = (key: Buffer, value: Buffer) =>
  Buffer.concat([
    Buffer.from([key.length]),
    key,
    Buffer.from([value.length]),
    value,
  ]);
const u32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};
const u64 = (n: bigint) => {
  const b = Buffer.alloc(8);
  b.writeBigInt64LE(n);
  return b;
};

// As the module's makePsbtV2 lays one out
const psbtV2 = (ins: In[], outs: Out[]) => {
  const end = Buffer.from([0]);
  const parts: Buffer[] = [
    Buffer.from('70736274ff', 'hex'),
    field(Buffer.from([0xfb]), u32(2)),
    field(Buffer.from([0x02]), u32(2)),
    field(Buffer.from([0x04]), Buffer.from([ins.length])),
    field(Buffer.from([0x05]), Buffer.from([outs.length])),
    end,
  ];
  for (const input of ins) {
    parts.push(
      field(Buffer.from([0x0e]), Buffer.from(input.txid, 'hex')),
      field(Buffer.from([0x0f]), u32(input.vout)),
    );
    if (input.sighash !== undefined) {
      parts.push(field(Buffer.from([0x03]), u32(input.sighash)));
    }
    parts.push(...(input.extra ?? []), end);
  }
  for (const output of outs) {
    parts.push(
      field(Buffer.from([0x03]), u64(output.value)),
      field(Buffer.from([0x04]), Buffer.from(output.script, 'hex')),
      end,
    );
  }
  return Buffer.concat(parts).toString('hex');
};

const signedTx = (ins: In[], outs: Out[], locktime = 0) => {
  const tx = new Transaction();
  tx.version = 2;
  tx.locktime = locktime;
  ins.forEach(input =>
    tx.addInput(Buffer.from(input.txid, 'hex'), input.vout, 0xfffffffe),
  );
  outs.forEach(output =>
    tx.addOutput(Buffer.from(output.script, 'hex'), Number(output.value)),
  );
  ins.forEach((_, n) =>
    tx.setWitness(n, [Buffer.alloc(72, 1), Buffer.alloc(33, 2)]),
  );
  return new Uint8Array(tx.toBuffer());
};

const OWN = `0014${'cc'.repeat(20)}`;
const CHANGE = `0014${'dd'.repeat(20)}`;
const CHANGE_ADDRESS = btcAddress.toBech32(Buffer.alloc(20, 0xdd), 0, 'rltc');
const LOCK = `0020${'bb'.repeat(32)}`;
const FEE = `0014${'aa'.repeat(20)}`;

// No txid equals its own reversal
const txid = (seed: number) =>
  Buffer.from(Array.from({length: 32}, (_, i) => (seed + i) % 256)).toString(
    'hex',
  );

const prevout = (seed: number, amountSat = 500000) => ({
  txid: txid(seed),
  vout: 3,
  amountSat,
  pkScript: OWN,
  leaseId: '',
});

const funding = [
  {address: 'lock', value: 200000},
  {address: 'fee', value: 1000},
];

const lockOuts = (change: bigint): Out[] => [
  {value: 200000n, script: LOCK},
  {value: 1000n, script: FEE},
  {value: change, script: CHANGE},
];

const signs = (ins: In[], outs: Out[], locktime = 0) => {
  finalizePsbt.mockResolvedValue({rawFinalTx: signedTx(ins, outs, locktime)});
  return signSwapTx(psbtV2(ins, outs), 'LTC');
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('the ownership proof', () => {
  const input = {txid: txid(0x11), vout: 3, sighash: 1};
  const proof: Out[] = [
    {value: 0n, script: `6a20${'ee'.repeat(32)}`},
    {value: 500000n, script: OWN},
  ];
  const output = serialisePrevout(prevout(0x11));

  it('signs while the request is built, and not before or after', async () => {
    await expect(signs([input], proof, 499999999)).rejects.toThrow(
      'no one request leased',
    );
    await withPendingOutputs([output], async () => {
      await expect(signs([input], proof, 499999999)).resolves.toMatch(/^02/);
    });
    await expect(signs([input], proof, 499999999)).rejects.toThrow(
      'no one request leased',
    );
  });

  it('stops signing when the request fails', async () => {
    await expect(
      withPendingOutputs([output], async () => {
        throw new Error('send failed');
      }),
    ).rejects.toThrow('send failed');
    await expect(signs([input], proof, 499999999)).rejects.toThrow(
      'no one request leased',
    );
  });

  it('must pay everything back and never confirm', async () => {
    await withPendingOutputs([output], async () => {
      await expect(
        signs([input], [proof[0], {value: 500000n, script: FEE}], 499999999),
      ).rejects.toThrow('500000 sat would leave the wallet, at most 0 may');
      await expect(signs([input], proof, 0)).rejects.toThrow('locktime 0');
    });
  });
});

describe('the confirmed spend', () => {
  it('is the amount typed and the swap fee shown', () => {
    expect(confirmedSpend(funding, '0.002', 1000n)).toBe(201000n);
    expect(() => confirmedSpend(funding, '0.0021', 1000n)).toThrow(
      'would lock 200000 sat, not the 210000 sat confirmed',
    );
    expect(() => confirmedSpend(funding, '0.002', 999n)).toThrow(
      'swap fee would be 1000 sat, above the 999 sat shown',
    );
    expect(() => confirmedSpend(funding, '0.000000001', 1000n)).toThrow(
      'Could not read the amount',
    );
  });
});

describe('a swap transaction', () => {
  it("pays at most ten times lnd's fee rate, and never over 1000 sat/vB", async () => {
    await recordSigning(
      'request h',
      [prevout(0x2a)],
      CHANGE_ADDRESS,
      201000n,
      1n,
    );
    const low = [{txid: txid(0x2a), vout: 3}];
    await expect(signs(low, lockOuts(297000n))).rejects.toThrow(
      'would leave the wallet',
    );
    await recordSigning(
      'request i',
      [prevout(0x2b)],
      CHANGE_ADDRESS,
      201000n,
      500n,
    );
    const high = [{txid: txid(0x2b), vout: 3}];
    await expect(signs(high, lockOuts(100000n))).rejects.toThrow(
      'would leave the wallet',
    );
  });

  it('signs the lock, its fees and change back', async () => {
    await recordSigning(
      'request a',
      [prevout(0x21)],
      CHANGE_ADDRESS,
      201000n,
      10n,
    );
    const ins = [{txid: txid(0x21), vout: 3, sighash: 1}];
    await expect(signs(ins, lockOuts(297000n))).resolves.toMatch(/^02/);
  });

  it('refuses to send the change anywhere else', async () => {
    await recordSigning(
      'request b',
      [prevout(0x22)],
      CHANGE_ADDRESS,
      201000n,
      10n,
    );
    const ins = [{txid: txid(0x22), vout: 3}];
    await expect(signs(ins, lockOuts(50000n))).rejects.toThrow(
      'would leave the wallet',
    );
    await expect(
      signs(ins, [...lockOuts(0n).slice(0, 2), {value: 297000n, script: FEE}]),
    ).rejects.toThrow('would leave the wallet');
  });

  it('signs again only over a coin every earlier tx spent', async () => {
    await recordSigning(
      'request j',
      [prevout(0x2c), prevout(0x2d)],
      CHANGE_ADDRESS,
      201000n,
      10n,
    );
    const a = {txid: txid(0x2c), vout: 3};
    const b = {txid: txid(0x2d), vout: 3};
    await expect(signs([a], lockOuts(297000n))).resolves.toMatch(/^02/);
    expect(
      JSON.parse(mockFiles.get('/mbsx/signing.json')!)['request j'].signed,
    ).toEqual([`${a.txid}:3`]);

    await expect(signs([b], lockOuts(297000n))).rejects.toThrow(
      'share no coin',
    );
    expect(finalizePsbt).toHaveBeenCalledTimes(1);
    await expect(signs([b, a], lockOuts(797000n))).resolves.toMatch(/^02/);
    await expect(signs([a], lockOuts(297000n))).resolves.toMatch(/^02/);
  });

  it('refuses to sign when the coins it signs cannot be saved', async () => {
    await recordSigning(
      'request k',
      [prevout(0x2e)],
      CHANGE_ADDRESS,
      201000n,
      10n,
    );
    const RNFS = jest.requireMock('@dr.pogodin/react-native-fs');
    RNFS.writeFile.mockRejectedValueOnce(new Error('disk full'));
    await expect(
      signs([{txid: txid(0x2e), vout: 3}], lockOuts(297000n)),
    ).rejects.toThrow('disk full');
    expect(finalizePsbt).not.toHaveBeenCalled();
  });

  it("spends one request's coins only", async () => {
    await recordSigning(
      'request c',
      [prevout(0x23)],
      CHANGE_ADDRESS,
      201000n,
      10n,
    );
    await recordSigning(
      'request d',
      [prevout(0x24)],
      CHANGE_ADDRESS,
      201000n,
      10n,
    );
    const ins = [
      {txid: txid(0x23), vout: 3},
      {txid: txid(0x24), vout: 3},
    ];
    await expect(signs(ins, lockOuts(797000n))).rejects.toThrow(
      'no one request leased',
    );
    expect(finalizePsbt).not.toHaveBeenCalled();
  });

  it('refuses another sighash, a duplicated key, or another coin', async () => {
    await recordSigning(
      'request e',
      [prevout(0x25)],
      CHANGE_ADDRESS,
      201000n,
      10n,
    );
    const spent = txid(0x25);
    await expect(
      signs([{txid: spent, vout: 3, sighash: 0x82}], lockOuts(297000n)),
    ).rejects.toThrow('sighash other than ALL');
    const again = field(Buffer.from([0x0e]), Buffer.from(txid(0x26), 'hex'));
    await expect(
      signs([{txid: spent, vout: 3, extra: [again]}], lockOuts(297000n)),
    ).rejects.toThrow('Duplicate psbt key');
    await expect(
      signSwapTx(psbtV2([{txid: spent, vout: 3}], lockOuts(297000n)), 'BTC'),
    ).rejects.toThrow('Refusing to sign for BTC');
    expect(finalizePsbt).not.toHaveBeenCalled();
  });

  it('gives up when lnd never signs', async () => {
    await recordSigning(
      'request g',
      [prevout(0x29)],
      CHANGE_ADDRESS,
      201000n,
      10n,
    );
    jest.useFakeTimers();
    try {
      finalizePsbt.mockReturnValue(new Promise(() => {}));
      const signing = signSwapTx(
        psbtV2([{txid: txid(0x29), vout: 3}], lockOuts(297000n)),
        'LTC',
      );
      const settled = expect(signing).rejects.toThrow(
        'FinalizePsbt did not answer in 90s',
      );
      await jest.advanceTimersByTimeAsync(90_000);
      await settled;
    } finally {
      jest.useRealTimers();
    }
  });

  it('checks what lnd signed, not just the psbt', async () => {
    await recordSigning(
      'request f',
      [prevout(0x27)],
      CHANGE_ADDRESS,
      201000n,
      10n,
    );
    const ins = [{txid: txid(0x27), vout: 3}];
    finalizePsbt.mockResolvedValue({
      rawFinalTx: signedTx([{txid: txid(0x28), vout: 3}], lockOuts(297000n)),
    });
    await expect(
      signSwapTx(psbtV2(ins, lockOuts(297000n)), 'LTC'),
    ).rejects.toThrow('lnd signed other inputs');
    finalizePsbt.mockResolvedValue({
      rawFinalTx: signedTx(ins, lockOuts(50000n)),
    });
    await expect(
      signSwapTx(psbtV2(ins, lockOuts(297000n)), 'LTC'),
    ).rejects.toThrow('would leave the wallet');
  });
});
