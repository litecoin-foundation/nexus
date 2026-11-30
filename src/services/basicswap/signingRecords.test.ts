import {address as btcAddress} from 'bitcoinjs-lib';

import {claimSigning, forgetSigningOf, recordSigning} from './signingRecords';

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

describe('the signing records', () => {
  it('set an unreadable file aside and start afresh', async () => {
    mockFiles.set('/mbsx/signing.json', '{"request a": {"spend');
    mockFiles.set('/mbsx/signing.json.bad', 'older');
    const prevout = {
      txid: '31'.repeat(32),
      vout: 3,
      amountSat: 500000,
      pkScript: `0014${'cc'.repeat(20)}`,
      leaseId: '',
    };
    await recordSigning(
      'request b',
      [prevout],
      btcAddress.toBech32(Buffer.alloc(20, 0xdd), 0, 'rltc'),
      201000n,
      10n,
    );
    expect(mockFiles.get('/mbsx/signing.json.bad')).toBe(
      '{"request a": {"spend',
    );
    expect(await claimSigning([`${'31'.repeat(32)}:3`])).toMatchObject({
      spendSat: '201000',
      feeRate: '10',
    });
  });

  it("forget only the records holding a coin that's no longer leased", async () => {
    const change = btcAddress.toBech32(Buffer.alloc(20, 0xdd), 0, 'rltc');
    const coin = (seed: string) => ({
      txid: seed.repeat(32),
      vout: 1,
      amountSat: 500000,
      pkScript: `0014${'cc'.repeat(20)}`,
      leaseId: '',
    });
    await recordSigning('request c', [coin('41')], change, 201000n, 10n);
    await recordSigning('request d', [coin('42')], change, 201000n, 10n);
    const RNFS = jest.requireMock('@dr.pogodin/react-native-fs');
    const writes = RNFS.writeFile.mock.calls.length;
    await forgetSigningOf(`${'43'.repeat(32)}:1`);
    expect(RNFS.writeFile.mock.calls.length).toBe(writes);

    await forgetSigningOf(`${'41'.repeat(32)}:1`);
    const stored = JSON.parse(mockFiles.get('/mbsx/signing.json')!);
    expect(stored['request c']).toBeUndefined();
    expect(stored['request d']).toBeDefined();
  });
});
