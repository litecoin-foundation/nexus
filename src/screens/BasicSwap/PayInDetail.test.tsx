import React from 'react';
import {act, fireEvent, render, waitFor} from '@testing-library/react-native';
import {Provider} from 'react-redux';
import {configureStore} from '@reduxjs/toolkit';

import {ScreenSizeContext} from '../../context/screenSize';
import PayInDetail from './PayInDetail';
import PinModalContent from '../../components/Modals/PinModalContent';

jest.mock('../../components/Modals/PinModalContent', () => () => null);
import type {Deposit} from '../../services/basicswap/types';

jest.mock('../../utils/haptic', () => ({
  triggerLightFeedback: jest.fn(),
}));

jest.mock('@react-native-clipboard/clipboard', () => ({
  setString: jest.fn(),
}));

const mockQrValues: string[] = [];
jest.mock('react-native-qrcode-svg', () => ({value}: {value: string}) => {
  mockQrValues.push(value);
  return null;
});

jest.mock('../../components/Buttons/HeaderButton', () => () => null);

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const {useEffect} = require('react');
    useEffect(effect, [effect]);
  },
  useIsFocused: () => true,
}));

jest.mock('../../components/BasicSwap/useKeyboardHeight', () => ({useKeyboardHeight: () => 0}));

jest.mock('react-native-nitro-lndltc', () => ({
  AddressType: {WITNESS_PUBKEY_HASH: 0, UNUSED_WITNESS_PUBKEY_HASH: 2},
  newAddress: jest.fn(() => Promise.resolve({address: 'ltc1qhost'})),
}));

jest.mock('../../reducers/wallets', () => ({
  selectedAccountNamesSelector: () => ({ltcAccount: 'main'}),
}));

jest.mock('../../services/basicswap/network', () => ({getNetwork: () => 'mainnet'}));

jest.mock('@dr.pogodin/react-native-fs', () => ({
  DocumentDirectoryPath: '/tmp',
}));

jest.mock('../../services/basicswap', () => ({
  cancelDeposit: jest.fn(),
  rescueDeposit: jest.fn(),
  getCoinPrices: jest.fn(() => null),
  getInfo: jest.fn(() => ({max_margin_bps: 100})),
  getOffersEstimate: jest.fn(),
  getRequestInfo: jest.fn(),
  getSwapInfo: jest.fn(),
  isUnderwayState: jest.fn(() => false),
  listDeposits: jest.fn(),
  readConfig: () => Promise.resolve(null),
  requestDepositAgain: jest.fn(),
  requestOffersEstimate: jest.fn(() => ({error: 'not running'})),
  setDepositRefundAddress: jest.fn(),
  validateAddress: jest.fn(() => true),
}));

const screenSize = {width: 400, height: 800};
const navigation = {
  setOptions: jest.fn(),
  navigate: jest.fn(), popTo: jest.fn(),
  goBack: jest.fn(),
};
const route = {
  key: 'PayInDetail',
  name: 'PayInDetail',
  params: {depositId: 'd1'},
} as any;

const deposit = (fields: Partial<Deposit>): Deposit => ({
  deposit_id: 'd1',
  coin: 'BTC',
  address: 'bcrt1qdeposit',
  state: 'WAITING',
  amount_due: '0.01000000',
  received: '0.00000000',
  unconfirmed: '0.00000000',
  cancelled: false,
  remaining: '0.01000000',
  payable: true,
  refund_address: 'bcrt1qrefund',
  refund_address_open: false,
  coin_to: 'LTC',
  min_amount_to: '1.00000000',
  address_to: 'ltc-dest',
  created_at: 0n,
  expire_at: 3600n,
  ...fields,
});

const renderScreen = (shown: Deposit, rates = {}) => {
  jest.requireMock('../../services/basicswap').listDeposits.mockReturnValue([shown]);
  const store = configureStore({reducer: {mbsx: (state = {rates}) => state}});
  return render(
    <Provider store={store}>
      <ScreenSizeContext.Provider value={screenSize as any}>
        <PayInDetail navigation={navigation as any} route={route} />
      </ScreenSizeContext.Provider>
    </Provider>,
  );
};

describe('PayInDetail', () => {
  it('switches the pinned action between re-quoting and confirming cancellation', () => {
    const view = renderScreen(
      deposit({
        state: 'NO_OFFER',
        received: '0.01',
        payable: false,
        expire_at: BigInt(Math.floor(Date.now() / 1000) + 3600),
      }),
    );
    const footer = view.getByTestId('mbsx-footer');
    expect(view.getByTestId('mbsx-fields')).not.toContainElement(footer);
    expect(footer).toContainElement(view.getByTestId('mbsx-payin-requote'));
    fireEvent.press(view.getByTestId('mbsx-payin-cancel'));
    expect(view.queryByTestId('mbsx-payin-requote')).toBeNull();
    expect(footer).toContainElement(
      view.getByTestId('mbsx-payin-cancel-confirm-button'),
    );
    fireEvent.press(view.getByTestId('mbsx-payin-cancel-keep'));
    expect(footer).toContainElement(view.getByTestId('mbsx-payin-requote'));
  });

  it('returns a funded deposit only after approval of its current refund terms', async () => {
    const adapter = jest.requireMock('../../services/basicswap');
    adapter.cancelDeposit.mockClear();
    const funded = deposit({
      state: 'RECEIVED',
      payable: false,
      received: '0.01',
      remaining: '0',
      expire_at: BigInt(Math.floor(Date.now() / 1000) + 3600),
    });
    const shown = renderScreen(funded);
    fireEvent.press(await shown.findByTestId('mbsx-payin-cancel'));
    fireEvent.press(shown.getByTestId('mbsx-payin-cancel-confirm-button'));
    expect(adapter.cancelDeposit).not.toHaveBeenCalled();
    adapter.listDeposits.mockReturnValue([
      {...funded, refund_address: 'new-refund'},
    ]);
    await act(async () =>
      shown.UNSAFE_getByType(PinModalContent).props.handleValidationSuccess(),
    );
    expect(adapter.cancelDeposit).not.toHaveBeenCalled();
    expect(shown.getByTestId('mbsx-payin-error')).toHaveTextContent(
      /payment changed/,
    );
    fireEvent.press(shown.getByTestId('mbsx-payin-cancel-confirm-button'));
    await act(async () =>
      shown.UNSAFE_getByType(PinModalContent).props.handleValidationSuccess(),
    );
    expect(adapter.cancelDeposit).toHaveBeenCalledWith('d1');
  });

  it('requires fresh approval when an apparently empty pay-in receives an unconfirmed payment', async () => {
    const adapter = jest.requireMock('../../services/basicswap');
    adapter.cancelDeposit.mockClear();
    const empty = deposit({
      expire_at: BigInt(Math.floor(Date.now() / 1000) + 3600),
    });
    const shown = renderScreen(empty);
    fireEvent.press(await shown.findByTestId('mbsx-payin-cancel'));
    expect(adapter.cancelDeposit).not.toHaveBeenCalled();
    const confirm = () => shown.getByTestId('mbsx-payin-cancel-confirm');
    const confirmButton = () =>
      shown.getByTestId('mbsx-payin-cancel-confirm-button');
    expect(confirm()).toHaveTextContent(/already sent.*bcrt1qrefund/);
    fireEvent.press(confirmButton());
    expect(adapter.cancelDeposit).not.toHaveBeenCalled();
    adapter.listDeposits.mockReturnValue([
      {...empty, state: 'SEEN', unconfirmed: '0.00600000'},
    ]);
    await act(async () =>
      shown.UNSAFE_getByType(PinModalContent).props.handleValidationSuccess(),
    );
    expect(adapter.cancelDeposit).not.toHaveBeenCalled();
    expect(confirm()).toHaveTextContent(/0\.00600000 BTC unconfirmed/);
    expect(confirm()).not.toHaveTextContent(/0\.00000000 BTC/);
    fireEvent.press(confirmButton());
    await act(async () =>
      shown.UNSAFE_getByType(PinModalContent).props.handleValidationSuccess(),
    );
    expect(adapter.cancelDeposit).toHaveBeenCalledTimes(1);
    expect(adapter.cancelDeposit).toHaveBeenCalledWith('d1');
  });

  it('counts a deposit up to spendable, as the module sends it', async () => {
    const waiting = renderScreen(
      deposit({
        coin: 'XMR',
        address: '4xmrdeposit',
        state: 'SEEN',
        confirms: 7n,
        confirms_needed: 10n,
      }),
    );
    expect(await waiting.findByTestId('mbsx-payin-confirms')).toHaveTextContent(
      'Confirmations: 7 of 10',
    );
    waiting.unmount();
    const none = renderScreen(deposit({}));
    await none.findByTestId('mbsx-payin-amount');
    expect(none.queryByTestId('mbsx-payin-confirms')).toBeNull();
  });

  it("puts the payment in the coin's own uri, Monero's with tx_amount", async () => {
    mockQrValues.length = 0;
    const btc = renderScreen(deposit({}));
    await btc.findByTestId('mbsx-payin-amount');
    btc.unmount();
    const xmr = renderScreen(
      deposit({coin: 'XMR', address: '4xmrdeposit', remaining: '0.5'}),
    );
    await xmr.findByTestId('mbsx-payin-amount');
    expect(mockQrValues).toContain('bitcoin:bcrt1qdeposit?amount=0.01000000');
    expect(mockQrValues).toContain('monero:4xmrdeposit?tx_amount=0.5');
  });

  it('asks a short pay-in for what is still missing', async () => {
    const {findByTestId, queryByTestId} = renderScreen(
      deposit({
        state: 'SHORT',
        received: '0.00600000',
        remaining: '0.00400000',
      }),
    );

    expect(await findByTestId('mbsx-payin-amount')).toHaveTextContent(
      '0.00400000 BTC',
    );
    expect(queryByTestId('mbsx-payin-ended')).toBeNull();
  });

  it('shows what an unpaid pay-in would be offered, and warns when nothing would', async () => {
    const adapter = jest.requireMock('../../services/basicswap');
    adapter.requestOffersEstimate.mockReturnValue({message_id: 'e1'});
    adapter.getOffersEstimate.mockReturnValue({
      state: 'answered',
      num_private: 0n,
      num_providers: 1n,
      num_bridged: 2n,
      num_below_minimum: 1n,
    });
    try {
      const shown = renderScreen(deposit({}));
      expect(await shown.findByTestId('mbsx-payin-estimate')).toHaveTextContent(
        'Offers Now: 2 bridged (1 below your minimum)',
      );
      expect(shown.getByText('1 market maker will be asked.')).toBeTruthy();
      expect(shown.queryByTestId('mbsx-payin-no-offers')).toBeNull();
      expect(adapter.requestOffersEstimate).toHaveBeenCalledWith({
        coin_from: 'BTC',
        amount_from: '0.01000000',
        coin_to: 'LTC',
        min_amount_to: '1.00000000',
      });
      shown.unmount();

      adapter.getOffersEstimate.mockReturnValue({state: 'answered'});
      const empty = renderScreen(deposit({}));
      expect(await empty.findByTestId('mbsx-payin-no-offers')).toBeTruthy();
      empty.unmount();

      adapter.requestOffersEstimate.mockReturnValue({error: 'not running'});
      const none = renderScreen(deposit({}));
      expect(await none.findByTestId('mbsx-payin-estimate')).toHaveTextContent(
        'Offers Now: No estimate, the swap server did not answer',
      );
      expect(none.queryByTestId('mbsx-payin-no-offers')).toBeNull();
    } finally {
      adapter.requestOffersEstimate.mockReturnValue({error: 'not running'});
      adapter.getOffersEstimate.mockReset();
    }
  });

  it('stops asking for payment once the pay-in has ended', async () => {
    const {findByTestId, queryByTestId} = renderScreen(
      deposit({state: 'SEEN', payable: false}),
    );

    expect(await findByTestId('mbsx-payin-ended')).toBeTruthy();
    expect(queryByTestId('mbsx-payin-amount')).toBeNull();
    expect(queryByTestId('mbsx-payin-address')).toBeNull();
  });

  it("suggests a new minimum from the app's own rate over the server's", async () => {
    jest.requireMock('../../services/basicswap').getCoinPrices.mockReturnValue({
      prices: {BTC: '50000', LTC: '80'},
    });
    const now = Math.floor(Date.now() / 1000);
    const paused = deposit({state: 'NO_OFFER', received: '0.01000000'});
    const checked = renderScreen(paused, {
      BTC: {usd: 100000, source: 'coingecko', at: now},
      LTC: {usd: 80, source: 'coingecko', at: now},
    });

    expect(await checked.findByTestId('mbsx-payin-floor')).toHaveProp(
      'value',
      '12.375',
    );
    expect(checked.getByText('CoinGecko rate')).toBeTruthy();
    expect(checked.getByTestId('mbsx-payin-rate')).toHaveTextContent(
      '1 BTC ≈ 1250 LTC',
    );
    expect(checked.queryByTestId('mbsx-payin-floor-warning')).toBeNull();
    fireEvent.changeText(checked.getByTestId('mbsx-payin-floor'), '10');
    expect(checked.getByTestId('mbsx-payin-floor-warning')).toHaveTextContent(
      'This minimum is 20% below the CoinGecko rate.',
    );
    checked.unmount();

    const unchecked = renderScreen(paused);
    expect(await unchecked.findByTestId('mbsx-payin-floor')).toHaveProp(
      'value',
      '6.1875',
    );
    expect(unchecked.getByText("Server's rate, not checked")).toBeTruthy();
    expect(unchecked.getByTestId('mbsx-payin-rate')).toHaveTextContent(
      '1 BTC ≈ 625 LTC',
    );
  });

  const recovered = (fields: Partial<Deposit> = {}) =>
    deposit({
      state: 'RECOVERED',
      payable: false,
      received: '0.01000000',
      remaining: '0.00000000',
      coin_to: undefined,
      min_amount_to: undefined,
      address_to: undefined,
      ...fields,
    });

  it('asks a recovered pay-in for its refund address before anything else', async () => {
    const adapter = jest.requireMock('../../services/basicswap');
    const shown = renderScreen(
      recovered({refund_address: '', refund_address_open: true}),
    );

    expect(await shown.findByTestId('mbsx-payin-state')).toHaveTextContent(
      'Found by a rescan, paused',
    );
    expect(shown.queryByTestId('mbsx-payin-requote')).toBeNull();
    expect(shown.queryByTestId('mbsx-payin-cancel')).toBeNull();

    adapter.validateAddress.mockReturnValueOnce(false);
    fireEvent.changeText(
      shown.getByTestId('mbsx-payin-refund-address'),
      ' bc1qwrong ',
    );
    fireEvent.press(shown.getByTestId('mbsx-payin-set-refund'));
    expect(shown.getByTestId('mbsx-payin-error')).toHaveTextContent(
      'The refund address is not a valid BTC address',
    );
    expect(adapter.setDepositRefundAddress).not.toHaveBeenCalled();

    fireEvent.changeText(
      shown.getByTestId('mbsx-payin-refund-address'),
      ' bc1qmine ',
    );
    fireEvent.press(shown.getByTestId('mbsx-payin-set-refund'));
    expect(adapter.setDepositRefundAddress).not.toHaveBeenCalled();
    const first = shown.UNSAFE_getByType(PinModalContent).props;
    await act(async () => first.close());
    await act(async () => first.handleValidationSuccess());
    expect(adapter.setDepositRefundAddress).not.toHaveBeenCalled();
    fireEvent.press(shown.getByTestId('mbsx-payin-set-refund'));
    await act(async () =>
      shown.UNSAFE_getByType(PinModalContent).props.handleValidationSuccess(),
    );
    expect(adapter.setDepositRefundAddress).toHaveBeenCalledWith(
      'd1',
      'bc1qmine',
    );
  });

  it('requests a swap from a recovered pay-in, to the Nexus wallet or a typed address', async () => {
    const adapter = jest.requireMock('../../services/basicswap');
    const lnd = jest.requireMock('react-native-nitro-lndltc');
    adapter.getCoinPrices.mockReturnValue(null);
    adapter.getInfo.mockReturnValue({
      max_margin_bps: 100,
      coins: {BTC: {}, LTC: {}, XMR: {}},
    });
    try {
      jest
        .requireActual('react-native/jest/MockNativeMethods')
        .default.measureInWindow.mockImplementation(
          (measure: (...rect: number[]) => void) => measure(245, 432, 105, 46),
        );
      const shown = renderScreen(recovered());
      const picker = await shown.findByTestId('mbsx-payin-coin-to-pill');
      expect(shown.queryByTestId('mbsx-payin-coin-to-LTC')).toBeNull();
      fireEvent.press(picker);
      expect(shown.getByTestId('mbsx-payin-coin-to-LTC')).toBeTruthy();
      expect(shown.queryByTestId('mbsx-payin-coin-to-BTC')).toBeNull();
      expect(shown.getByTestId('mbsx-payin-requote')).toHaveTextContent(
        'Request Swap',
      );
      fireEvent.changeText(shown.getByTestId('mbsx-payin-floor'), '1.5');
      expect(shown.getByTestId('mbsx-payin-requote')).toBeDisabled();

      fireEvent.press(shown.getByTestId('mbsx-payin-coin-to-LTC'));
      expect(shown.getByTestId('mbsx-payin-to-wallet')).toHaveTextContent(
        'To Nexus Wallet: main',
      );
      fireEvent.press(shown.getByTestId('mbsx-payin-requote'));
      await act(async () =>
        shown.UNSAFE_getByType(PinModalContent).props.handleValidationSuccess(),
      );
      await waitFor(() =>
        expect(adapter.requestDepositAgain).toHaveBeenCalledWith(
          expect.objectContaining({deposit_id: 'd1'}),
          '1.5',
          {coin_to: 'LTC', address_to: 'ltc1qhost'},
        ),
      );
      expect(lnd.newAddress).toHaveBeenCalledWith({
        type: lnd.AddressType.WITNESS_PUBKEY_HASH,
        account: 'main',
      });

      fireEvent.press(picker);
      fireEvent.press(shown.getByTestId('mbsx-payin-coin-to-XMR'));
      expect(shown.getByTestId('mbsx-payin-requote')).toBeDisabled();
      fireEvent.changeText(
        shown.getByTestId('mbsx-payin-address-to'),
        '4xmrdest',
      );
      fireEvent.press(shown.getByTestId('mbsx-payin-requote'));
      await act(async () =>
        shown.UNSAFE_getByType(PinModalContent).props.handleValidationSuccess(),
      );
      await waitFor(() =>
        expect(adapter.requestDepositAgain).toHaveBeenLastCalledWith(
          expect.objectContaining({deposit_id: 'd1'}),
          '1.5',
          {coin_to: 'XMR', address_to: '4xmrdest'},
        ),
      );
      expect(adapter.validateAddress).toHaveBeenLastCalledWith(
        'XMR',
        '4xmrdest',
      );
    } finally {
      adapter.getInfo.mockReturnValue({max_margin_bps: 100});
    }
  });
});
