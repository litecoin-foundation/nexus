import React from 'react';
import type {ViewProps} from 'react-native';
import {fireEvent, render, screen, within} from '@testing-library/react-native';
import {
  getTransactions,
  OutputScriptType,
  WalletKitAddressType,
  walletKitListAddresses,
  type ListAddressesResponse,
  type TransactionDetails,
} from 'react-native-nitro-lndltc';

import {listWalletAddresses} from '../../services/walletAddresses';
import '../../utils/i18n';
import WalletAddresses from './WalletAddresses';

jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('react-native-linear-gradient', () => (props: ViewProps) => {
  const {View} = require('react-native');
  return <View {...props} testID="gradient-background" />;
});
jest.mock(
  '../../components/Wrappers/Glass',
  () => require('react-native').View,
);
jest.mock('../../components/ScreenHeader', () => ({
  __esModule: true,
  default: () => null,
  ScreenHeaderCard: () => null,
  useScreenHeaderArrival: () => ({}),
  useScreenHeaderLayout: () => ({cardHeight: 60, paddingHorizontal: 16}),
}));
jest.mock('../../utils/tor', () => ({}));
jest.mock('../../reducers/buy', () => ({}));
jest.mock('../../store/hooks', () => ({
  useAppSelector: (selector: (state: object) => unknown) =>
    selector({
      settings: {subunit: 0},
      wallets: {selectedWalletId: 'main', wallets: mockWallets},
    }),
}));
jest.mock('react-native-nitro-lndltc', () => ({
  OutputScriptType: {
    SCRIPT_TYPE_WITNESS_V0_PUBKEY_HASH: 2,
    SCRIPT_TYPE_WITNESS_V1_TAPROOT: 9,
    SCRIPT_TYPE_MWEB: 12,
  },
  WalletKitAddressType: {WITNESS_PUBKEY_HASH: 1, TAPROOT_PUBKEY: 4, MWEB: 5},
  getTransactions: jest.fn(),
  walletKitListAddresses: jest.fn(),
}));

const mockWallets = [{id: 'main', type: 'main', label: 'Main Wallet'}];
const listAddresses = jest.mocked(walletKitListAddresses);
const listTransactions = jest.mocked(getTransactions);

type Account = ListAddressesResponse['accountWithAddresses'][number];
type Address = Account['addresses'][number];

const address = (value: string, balance = 0n, isInternal = false): Address => ({
  $typeName: 'walletrpc.AddressProperty',
  address: value,
  balance,
  isInternal,
});

const account = (
  name: string,
  addressType: WalletKitAddressType,
  addresses: Address[],
): Account => ({
  $typeName: 'walletrpc.AccountWithAddresses',
  name,
  addressType,
  derivationPath: '',
  addresses,
});

const response = (...accounts: Account[]): ListAddressesResponse => ({
  $typeName: 'walletrpc.ListAddressesResponse',
  accountWithAddresses: accounts,
});

type Transaction = TransactionDetails['transactions'][number];
type Output = Transaction['outputDetails'][number];

const output = (
  value: string,
  outputIndex: bigint,
  outputType = OutputScriptType.SCRIPT_TYPE_WITNESS_V0_PUBKEY_HASH,
) => ({address: value, outputIndex, outputType}) as Output;

const tx = (txHash: string, outputs: Output[], spends: string[] = []) =>
  ({
    txHash,
    outputDetails: outputs,
    previousOutpoints: spends.map(outpoint => ({outpoint})),
  }) as unknown as Transaction;

const history = (...transactions: Transaction[]) =>
  ({transactions}) as TransactionDetails;

beforeEach(() => {
  listAddresses.mockReset();
  listTransactions.mockReset();
  listTransactions.mockResolvedValue(history());
});

it('combines the header filters without reloading addresses', async () => {
  listAddresses.mockResolvedValue(
    response(
      account('default', WalletKitAddressType.WITNESS_PUBKEY_HASH, [
        address('ltc1qreceive', 100000000n),
        address('ltc1qchange', 0n, true),
      ]),
      account('default', WalletKitAddressType.MWEB, [
        address('ltcmweb1funded', 1n),
        address('ltcmweb1empty'),
      ]),
      account('default', WalletKitAddressType.MWEB, [
        address('ltcmweb1legacy'),
      ]),
    ),
  );

  render(<WalletAddresses />);

  const header = within(screen.getByTestId('wallet-addresses-header'));
  expect(await screen.findByText('ltcmweb1legacy')).toBeOnTheScreen();
  expect(header.queryByText('ltcmweb1legacy')).toBeNull();
  expect(
    header.getByRole('tab', {name: 'All', selected: true}),
  ).toBeOnTheScreen();
  expect(
    screen.getByRole('header', {name: 'Regular Litecoin'}),
  ).toBeOnTheScreen();
  expect(screen.getByRole('header', {name: 'MWEB Litecoin'})).toBeOnTheScreen();
  expect(screen.getByText('ltc1qchange')).toHaveStyle({fontWeight: '700'});
  expect(screen.getByText('ltcmweb1empty')).toBeOnTheScreen();
  expect(screen.getByText('Change')).toBeOnTheScreen();
  expect(screen.getByText('0.00000001 LTC')).toBeOnTheScreen();

  fireEvent(header.getByRole('tab', {name: 'MWEB'}), 'accessibilityTap');
  expect(
    header.getByRole('tab', {name: 'MWEB', selected: true}),
  ).toBeOnTheScreen();
  expect(screen.queryByText('ltc1qreceive')).toBeNull();
  expect(screen.getByText('ltcmweb1empty')).toBeOnTheScreen();

  const fundedOnly = header.getByRole('switch', {
    name: 'Only addresses with coins',
  });
  fireEvent.press(fundedOnly);

  expect(screen.getByText('ltcmweb1funded')).toBeOnTheScreen();
  expect(screen.queryByText('ltcmweb1empty')).toBeNull();
  expect(screen.queryByText('ltcmweb1legacy')).toBeNull();

  fireEvent(
    header.getByRole('tab', {name: 'Litecoin'}),
    'accessibilityAction',
    {
      nativeEvent: {actionName: 'activate'},
    },
  );
  expect(screen.getByText('ltc1qreceive')).toBeOnTheScreen();
  expect(screen.queryByText('ltc1qchange')).toBeNull();
  expect(screen.queryByText('ltcmweb1funded')).toBeNull();

  fireEvent.press(fundedOnly);
  expect(screen.getByText('ltc1qchange')).toBeOnTheScreen();

  fireEvent(header.getByRole('tab', {name: 'All'}), 'accessibilityTap');
  expect(screen.getByText('ltcmweb1legacy')).toBeOnTheScreen();
  expect(screen.getByText('ltc1qreceive')).toBeOnTheScreen();
  expect(listAddresses).toHaveBeenCalledTimes(1);
  expect(listAddresses).toHaveBeenCalledWith({accountName: 'default'});
  expect(screen.queryByText('(used)')).toBeNull();
});

it('marks addresses whose public key is on-chain as used', async () => {
  listAddresses.mockResolvedValue(
    response(
      account('default', WalletKitAddressType.WITNESS_PUBKEY_HASH, [
        address('ltc1qspent'),
        address('ltc1qreused', 5n),
        address('ltc1qfresh', 7n),
      ]),
      account('default', WalletKitAddressType.TAPROOT_PUBKEY, [
        address('ltc1pfunded', 3n, true),
        address('ltc1punfunded', 0n, true),
      ]),
      account('default', WalletKitAddressType.MWEB, [address('ltcmweb1spent')]),
    ),
  );
  listTransactions.mockResolvedValue(
    history(
      tx('aa', [
        output('ltc1qspent', 0n),
        output('ltc1qreused', 1n),
        output('ltc1qfresh', 2n),
        // shares index 0 with ltc1qspent
        output('ltcmweb1spent', 0n, OutputScriptType.SCRIPT_TYPE_MWEB),
      ]),
      tx(
        'bb',
        [
          output(
            'ltc1pfunded',
            0n,
            OutputScriptType.SCRIPT_TYPE_WITNESS_V1_TAPROOT,
          ),
        ],
        ['aa:0', 'aa:1', 'unknown:0'],
      ),
      tx('cc', [output('ltc1qreused', 0n)]),
    ),
  );

  const addresses = await listWalletAddresses({
    ltcAccount: 'default',
    mwebAccount: 'default',
  });

  expect(addresses.map(({address: value, used}) => [value, used])).toEqual([
    ['ltc1qfresh', false],
    ['ltc1qreused', true],
    ['ltc1qspent', true],
    ['ltc1pfunded', true],
    ['ltc1punfunded', false],
    ['ltcmweb1spent', false],
  ]);
  expect(listTransactions).toHaveBeenCalledWith({account: 'default'});

  render(<WalletAddresses />);

  expect(await screen.findByText('Change (used)')).toBeOnTheScreen();
  expect(screen.getAllByText('Receive (used)')).toHaveLength(2);
  expect(screen.getAllByText('(used)')[0]).toHaveStyle({color: '#bb2038'});
});

it('keeps the gradient as a background and shows a type-specific empty list', async () => {
  listAddresses.mockResolvedValue(response());
  render(<WalletAddresses />);
  expect(await screen.findByText('No wallet addresses yet.')).toBeOnTheScreen();

  const background = screen.getByTestId('gradient-background');
  expect(background).toBeEmptyElement();
  expect(background).toHaveStyle({position: 'absolute', top: 0});

  fireEvent(screen.getByRole('tab', {name: 'MWEB'}), 'accessibilityTap');
  expect(screen.getByText('No MWEB addresses.')).toBeOnTheScreen();
});

it('allows retrying a failed wallet address read', async () => {
  listAddresses
    .mockRejectedValueOnce(new Error('Wallet RPC unavailable'))
    .mockResolvedValueOnce(response());

  render(<WalletAddresses />);

  expect(
    await screen.findByText("Couldn't load wallet addresses."),
  ).toBeOnTheScreen();
  fireEvent.press(screen.getByRole('button', {name: 'Try Again'}));
  expect(await screen.findByText('No wallet addresses yet.')).toBeOnTheScreen();
});

it('queries both accounts of a hardware wallet and keeps only their addresses', async () => {
  listAddresses
    .mockResolvedValueOnce(
      response(
        account('hw-ltc', WalletKitAddressType.WITNESS_PUBKEY_HASH, [
          address('ltc1qexternal'),
        ]),
        account('default', WalletKitAddressType.MWEB, [
          address('ltcmweb1otherwallet'),
        ]),
      ),
    )
    .mockResolvedValueOnce(
      response(
        account('hw-mweb', WalletKitAddressType.MWEB, [
          address('ltcmweb1external'),
        ]),
      ),
    );

  const addresses = await listWalletAddresses({
    ltcAccount: 'hw-ltc',
    mwebAccount: 'hw-mweb',
  });

  expect(addresses.map(row => row.address)).toEqual([
    'ltc1qexternal',
    'ltcmweb1external',
  ]);
  expect(listAddresses.mock.calls).toEqual([
    [{accountName: 'hw-ltc'}],
    [{accountName: 'hw-mweb'}],
  ]);
  expect(listTransactions.mock.calls).toEqual([[{account: 'hw-ltc'}]]);
});
