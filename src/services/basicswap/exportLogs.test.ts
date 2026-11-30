import {buildReport} from './exportLogs';
import {
  getInfo,
  listDeposits,
  listRequests,
  listSwaps,
  readConfig,
} from '.';

jest.mock('@dr.pogodin/react-native-fs', () => ({}));
jest.mock('.', () => ({
  getInfo: jest.fn(),
  getSwapInfo: () => ({
    txns: [{txid: 'public-tx', confirms: 2n, extra: 'omit-tx'}],
  }),
  getVersion: () => 'test-build',
  isRunning: () => true,
  listDeposits: jest.fn(),
  listRequests: jest.fn(),
  listSwaps: jest.fn(),
  readConfig: jest.fn(),
}));

it('shares documented fields and strips endpoint credentials and unlisted RPC data', async () => {
  (getInfo as jest.Mock).mockReturnValue({
    coins: {LTC: {chain_height: 123, extra: 'omit-coin'}},
    identity_keyid: 'public-identity',
    extra: 'omit-info',
  });
  (readConfig as jest.Mock).mockResolvedValue({
    bridge_host: 'wss://user:omit-auth@example.com:9002/path?token=omit-query',
    coins: {
      btc: {
        enabled: true,
        electrumx: [{url: 'ssl://node.example:50002/omit-path'}],
      },
    },
    extra: 'omit-config',
  });
  (listRequests as jest.Mock).mockReturnValue([
    {id: 'request-1', extra: 'omit-request'},
  ]);
  (listSwaps as jest.Mock).mockReturnValue([
    {id: 'swap-1', events: ['omit-event']},
  ]);
  (listDeposits as jest.Mock).mockReturnValue([
    {deposit_id: 'deposit-1', extra: 'omit-deposit'},
  ]);
  const report = await buildReport();
  for (const value of [
    'public-identity',
    'example.com:9002',
    'node.example:50002',
    'request-1',
    'swap-1',
    'public-tx',
    'deposit-1',
  ]) {
    expect(report).toContain(value);
  }
  expect(report).not.toContain('omit-');
});
