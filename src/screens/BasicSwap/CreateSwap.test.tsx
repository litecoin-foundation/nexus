import React from 'react';
import {act, fireEvent, render, waitFor} from '@testing-library/react-native';
import {Provider} from 'react-redux';
import {configureStore} from '@reduxjs/toolkit';

import {ScreenSizeContext} from '../../context/screenSize';
import mbsxAddressesReducer from '../../reducers/basicswapAddresses';
import CreateSwap from './CreateSwap';
import PinModalContent from '../../components/Modals/PinModalContent';

jest.mock('../../components/Modals/PinModalContent', () => () => null);

jest.mock('@dr.pogodin/react-native-fs', () => ({
  DocumentDirectoryPath: '/tmp',
}));
jest.mock('react-native-nitro-lndltc', () => ({
  AddressType: {WITNESS_PUBKEY_HASH: 0, UNUSED_WITNESS_PUBKEY_HASH: 2},
  newAddress: jest.fn(),
}));

jest.mock('../../utils/haptic', () => ({
  triggerLightFeedback: jest.fn(),
}));

jest.mock('@react-native-clipboard/clipboard', () => ({
  getString: jest.fn(),
  setString: jest.fn(),
}));

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const {useEffect} = require('react');
    useEffect(effect, [effect]);
  },
}));

jest.mock('../../services/basicswap', () => ({
  PAY_IN_COINS: ['BTC', 'PART', 'XMR'],
  isCompiled: () => true,
  confirmedSpend: jest.fn(() => 0n),
  createDeposit: jest.fn(),
  fundingFeeRate: jest.fn(() => Promise.resolve(1n)),
  getCoinPrices: jest.fn(() => null),
  getInfo: jest.fn(() => null),
  getOffersEstimate: jest.fn(),
  getSwapFundingOutputs: jest.fn(() => ({error: 'not running'})),
  isRunning: jest.fn(() => false),
  parseAmount: (_coin: string, amount: string) => {
    const match = /^(\d*)(?:\.(\d{0,8}))?$/.exec(amount);
    if (!match || !`${match[1]}${match[2] ?? ''}`) {
      throw new Error('Invalid amount');
    }
    return (
      BigInt(match[1] || '0') * 100_000_000n +
      BigInt((match[2] ?? '').padEnd(8, '0'))
    );
  },
  recordLeases: jest.fn(),
  recordSigning: jest.fn(),
  removeRequest: jest.fn(),
  releasePrevouts: jest.fn(),
  requestOffersEstimate: jest.fn(() => ({error: 'not running'})),
  requestSwap: jest.fn(),
  savedAddresses: jest.fn(() => []),
  rememberAddress: jest.fn(),
  selectAndLeasePrevouts: jest.fn(),
  serialisePrevout: jest.fn(),
  swapBalances: jest.fn(() => Promise.resolve(null)),
  addressErrorText: jest.fn((coin: string) => `Not a ${coin} address`),
  validateAddress: jest.fn(() => true),
}));

jest.mock('../../components/BasicSwap/useKeyboardHeight', () => ({useKeyboardHeight: () => 0}));
jest.mock('../../services/basicswap/notify', () => ({
  notifySwapProblem: jest.fn(() => Promise.resolve()),
}));

const screenSize = {
  width: 375,
  height: 812,
  isDeviceRotated: false,
  testDeviceHeaderHeight: 103,
};

const navigation = {
  navigate: jest.fn(),
  getParent: jest.fn(),
  setParams: jest.fn(),
} as any;

const route = {key: 'CreateSwap', name: 'CreateSwap', params: undefined} as any;

const renderScreen = (connected = false, rates = {}) => {
  const store = configureStore({
    reducer: {
      mbsx: (
        state: {connected: boolean; rates: object; running: boolean} = {
          connected,
          rates,
          running: jest.requireMock('../../services/basicswap').isRunning(),
        },
        action: {type: string; payload?: boolean},
      ) =>
        action.type === 'test/running'
          ? {...state, running: action.payload === true}
          : state,
      mbsxAddresses: mbsxAddressesReducer,
      wallets: (state = {wallets: [], selectedWalletId: ''}) => state,
    },
  });
  const screen = render(
    <Provider store={store}>
      <ScreenSizeContext.Provider value={screenSize}>
        <CreateSwap navigation={navigation} route={route} />
      </ScreenSizeContext.Provider>
    </Provider>,
  );
  return {...screen, store};
};

describe('CreateSwap', () => {
  it('uses the selected coin’s saved receiver and requires an explicit refund address', () => {
    const adapter = jest.requireMock('../../services/basicswap');
    adapter.savedAddresses.mockClear();
    adapter.savedAddresses.mockImplementation((coin: string) => [
      {address: `${coin}-merchant`, label: 'Merchant'},
    ]);
    try {
      const {getByTestId, store} = renderScreen();
      expect(adapter.savedAddresses).not.toHaveBeenCalled();
      act(() => {
        store.dispatch({type: 'test/running', payload: true});
      });
      const select = (coin: string) => {
        fireEvent.press(getByTestId('mbsx-coin-pill'));
        fireEvent.press(getByTestId(`mbsx-coin-${coin}`));
      };
      select('BTC');
      expect(getByTestId('mbsx-address-to').props.value).toBe('BTC-merchant');
      select('PART');
      expect(getByTestId('mbsx-address-to').props.value).toBe('PART-merchant');
      fireEvent.press(getByTestId('mbsx-flip'));
      expect(getByTestId('mbsx-address-to').props.value).toBe('');
      select('BTC');
      expect(getByTestId('mbsx-address-to').props.value).toBe('');
      fireEvent.changeText(getByTestId('mbsx-address-to'), 'my-refund');
      fireEvent.press(getByTestId('mbsx-flip'));
      expect(getByTestId('mbsx-address-to').props.value).toBe('BTC-merchant');
    } finally {
      adapter.savedAddresses.mockImplementation(() => []);
    }
  });

  it('keeps funding reserved and alerts the user when request rollback fails', async () => {
    const adapter = jest.requireMock('../../services/basicswap');
    const {newAddress} = jest.requireMock('react-native-nitro-lndltc');
    const {notifySwapProblem} = jest.requireMock('../../services/basicswap/notify');
    const bridged = {bridge_supported: true};
    adapter.getInfo.mockReturnValue({
      connected: true,
      coins: {LTC: bridged, BTC: bridged},
    });
    adapter.isRunning.mockReturnValue(true);
    adapter.getSwapFundingOutputs.mockReturnValue({outputs: []});
    adapter.swapBalances.mockResolvedValueOnce({
      spendable: 200_000_000n,
      unconfirmed: 0n,
    });
    newAddress.mockResolvedValueOnce({address: 'wallet-change'});
    const prevouts = [{vout: 1}];
    adapter.selectAndLeasePrevouts.mockResolvedValueOnce(prevouts);
    adapter.requestSwap.mockResolvedValueOnce({request_id: 'request-1'});
    adapter.recordSigning.mockRejectedValueOnce(
      new Error('storage unavailable'),
    );
    adapter.removeRequest.mockRejectedValueOnce(new Error('revocation failed'));
    adapter.releasePrevouts.mockClear();
    try {
      const {getByTestId, UNSAFE_getByType} = renderScreen(true);
      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      fireEvent.changeText(getByTestId('mbsx-address-to'), 'receiver');
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '1');
      fireEvent.changeText(getByTestId('mbsx-amount-to'), '2');
      await waitFor(() => expect(getByTestId('mbsx-submit')).toBeEnabled());
      fireEvent.press(getByTestId('mbsx-submit'));
      fireEvent.press(getByTestId('mbsx-submit'));
      expect(adapter.requestSwap).not.toHaveBeenCalled();
      const first = UNSAFE_getByType(PinModalContent).props;
      await act(async () => first.handleValidationFailure());
      expect(adapter.requestSwap).not.toHaveBeenCalled();
      fireEvent.press(getByTestId('mbsx-submit'));
      const changed = UNSAFE_getByType(PinModalContent).props;
      await act(async () => first.handleValidationSuccess());
      expect(adapter.requestSwap).not.toHaveBeenCalled();
      fireEvent.changeText(getByTestId('mbsx-address-to'), 'new-receiver');
      await act(async () => changed.handleValidationSuccess());
      expect(adapter.requestSwap).not.toHaveBeenCalled();
      fireEvent.press(getByTestId('mbsx-submit'));
      fireEvent.press(getByTestId('mbsx-submit'));
      const second = UNSAFE_getByType(PinModalContent).props;
      await act(async () => {
        second.handleValidationSuccess();
        second.handleValidationSuccess();
      });
      expect(adapter.requestSwap).toHaveBeenCalledTimes(1);
      expect(adapter.requestSwap).toHaveBeenCalledWith(
        expect.objectContaining({
          address_to: 'new-receiver',
          amount_from: '1',
          amount_to: '2',
        }),
      );
      await waitFor(() =>
        expect(getByTestId('mbsx-error')).toHaveTextContent(
          /revocation failed/,
        ),
      );
      expect(adapter.removeRequest).toHaveBeenCalledWith('request-1', prevouts);
      expect(adapter.releasePrevouts).not.toHaveBeenCalled();
      expect(notifySwapProblem).toHaveBeenCalledWith(
        expect.stringContaining('reserved'),
      );
    } finally {
      adapter.getInfo.mockReturnValue(null);
      adapter.isRunning.mockReturnValue(false);
      adapter.getSwapFundingOutputs.mockReturnValue({error: 'not running'});
    }
  });

  it('takes a scanned address once, so a coin change does not bring it back', () => {
    route.params = {scanData: 'rltc1qscanned'};
    try {
      renderScreen();
      expect(navigation.setParams).toHaveBeenCalledWith({scanData: undefined});
    } finally {
      route.params = undefined;
    }
  });

  it('locks every other input until a coin is chosen', () => {
    const {getByTestId, queryByTestId} = renderScreen();

    expect(getByTestId('mbsx-address-to')).toBeDisabled();
    expect(getByTestId('mbsx-amount-to')).toBeEnabled();
    expect(getByTestId('mbsx-amount-from')).toBeEnabled();
    expect(getByTestId('mbsx-scan')).toBeDisabled();
    expect(getByTestId('mbsx-addresses')).toBeDisabled();
    expect(getByTestId('mbsx-submit')).toBeDisabled();
    expect(getByTestId('mbsx-select-coin-note')).toBeTruthy();

    fireEvent.press(getByTestId('mbsx-coin-pill'));
    fireEvent.press(getByTestId('mbsx-coin-BTC'));

    expect(getByTestId('mbsx-address-to')).toBeEnabled();
    expect(getByTestId('mbsx-amount-to')).toBeEnabled();
    expect(getByTestId('mbsx-amount-from')).toBeEnabled();
    expect(getByTestId('mbsx-scan')).toBeEnabled();
    expect(getByTestId('mbsx-addresses')).toBeEnabled();
    expect(queryByTestId('mbsx-select-coin-note')).toBeNull();
  });

  it('flipped, pays in a coin with no host wallet and asks where to refund it', () => {
    const {getByTestId, queryByTestId, queryByText} = renderScreen();

    expect(queryByText(/From Nexus Wallet/i)).toBeNull();

    fireEvent.press(getByTestId('mbsx-flip'));

    expect(queryByText(/From Another Wallet|To Nexus Wallet/i)).toBeNull();
    expect(queryByTestId('mbsx-max')).toBeNull();
    expect(getByTestId('mbsx-address-to')).toBeDisabled();
    expect(getByTestId('mbsx-address-to').props.placeholder).toBe(
      'Refund Address',
    );
    fireEvent.press(getByTestId('mbsx-coin-pill'));
    expect(queryByTestId('mbsx-coin-FIRO')).toBeNull();
    fireEvent.press(getByTestId('mbsx-coin-BTC'));
    expect(getByTestId('mbsx-address-to')).toBeEnabled();

    fireEvent.press(getByTestId('mbsx-flip'));
    expect(getByTestId('mbsx-max')).toBeTruthy();
    expect(getByTestId('mbsx-address-to').props.placeholder).toBe(
      'Receive Address',
    );
  });

  it('shows the fee at this amount, and says when it was raised', () => {
    const adapter = jest.requireMock('../../services/basicswap');
    adapter.getInfo.mockReturnValueOnce({
      connected: true,
      coins: {LTC: {bridge_supported: true}, BTC: {bridge_supported: true}},
    });
    adapter.getSwapFundingOutputs.mockReturnValue({
      outputs: [],
      total_fee_bps: 200n,
      max_fee_bps: 500n,
      fee_bps: 196n,
      nominal_fee_bps: 100n,
      fees_raised: true,
    });
    adapter.isRunning.mockReturnValue(true);
    try {
      const {getByTestId, getByText} = renderScreen();

      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '0.0015');

      expect(getByText('Swap fee 1.96%')).toBeTruthy();
      expect(getByTestId('mbsx-fee-raised')).toHaveTextContent(
        'Raised from 1% because the amount is small',
      );
    } finally {
      adapter.getSwapFundingOutputs.mockReturnValue({error: 'not running'});
      adapter.isRunning.mockReturnValue(false);
    }
  });

  it('quotes the fee and reads the balance again once the core runs', async () => {
    const adapter = jest.requireMock('../../services/basicswap');
    adapter.getInfo.mockReturnValue({
      connected: true,
      coins: {LTC: {bridge_supported: true}, BTC: {bridge_supported: true}},
    });
    adapter.getSwapFundingOutputs.mockReturnValue({
      outputs: [],
      total_fee_bps: 200n,
      max_fee_bps: 500n,
      fee_bps: 196n,
    });
    try {
      const {getByTestId, queryByText, store} = renderScreen();
      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '0.0015');
      expect(queryByText('Swap fee 1.96%')).toBeNull();
      const reads = adapter.swapBalances.mock.calls.length;

      act(() => {
        store.dispatch({type: 'test/running', payload: true});
      });
      await waitFor(() => expect(queryByText('Swap fee 1.96%')).toBeTruthy());
      expect(adapter.swapBalances.mock.calls.length).toBeGreaterThan(reads);
    } finally {
      adapter.getInfo.mockReturnValue(null);
      adapter.getSwapFundingOutputs.mockReturnValue({error: 'not running'});
    }
  });

  it('notes server fees above the limit, which cross from native as bigint', () => {
    const adapter = jest.requireMock('../../services/basicswap');
    adapter.getInfo.mockReturnValueOnce({
      connected: true,
      coins: {LTC: {bridge_supported: true}, BTC: {bridge_supported: true}},
    });
    adapter.getSwapFundingOutputs.mockReturnValueOnce({
      outputs: [],
      total_fee_bps: 500n,
      max_fee_bps: 200n,
    });
    adapter.isRunning.mockReturnValue(true);
    try {
      const {getByTestId} = renderScreen();

      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '1');

      expect(getByTestId('mbsx-bridge-note')).toHaveTextContent(
        'The swap server charges 5%, above your limit of 2%',
      );
    } finally {
      adapter.isRunning.mockReturnValue(false);
    }
  });

  it('names the smallest amount the server fees allow, and holds the swap', () => {
    const adapter = jest.requireMock('../../services/basicswap');
    adapter.getInfo.mockReturnValueOnce({
      connected: true,
      coins: {LTC: {bridge_supported: true}, BTC: {bridge_supported: true}},
    });
    adapter.getSwapFundingOutputs.mockReturnValueOnce({
      error: "Too small for the swap server's fees: send at least 0.01176 LTC",
      min_amount: '0.01176',
    });
    adapter.isRunning.mockReturnValue(true);
    try {
      const {getByTestId} = renderScreen();

      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '0.0026');

      expect(getByTestId('mbsx-bridge-note')).toHaveTextContent(
        "Too small for the swap server's fees: send at least 0.01176 LTC",
      );
      expect(getByTestId('mbsx-submit')).toBeDisabled();
    } finally {
      adapter.isRunning.mockReturnValue(false);
    }
  });

  it('pays in for any other coin, and asks where one with no host wallet goes', async () => {
    const adapter = jest.requireMock('../../services/basicswap');
    const bridged = {bridge_supported: true};
    adapter.getInfo.mockReturnValue({
      connected: true,
      coins: {LTC: bridged, BTC: bridged, PART: bridged, FIRO: bridged},
    });
    adapter.isRunning.mockReturnValue(true);
    adapter.getSwapFundingOutputs.mockReturnValue({outputs: []});
    adapter.createDeposit.mockReturnValueOnce({deposit_id: 'd1'});
    adapter.validateAddress.mockImplementation(
      (coin: string, address: string) => address !== `not ${coin}`,
    );
    try {
      const {getByTestId, queryByTestId} = renderScreen(true);

      fireEvent.press(getByTestId('mbsx-flip'));
      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      expect(queryByTestId('mbsx-buy-address')).toBeNull();
      fireEvent.press(getByTestId('mbsx-buy-pill'));
      expect(queryByTestId('mbsx-buy-BTC')).toBeNull();
      fireEvent.press(getByTestId('mbsx-buy-PART'));
      expect(getByTestId('mbsx-buy-address')).toBeTruthy();

      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-PART'));
      expect(queryByTestId('mbsx-buy-address')).toBeNull();

      fireEvent.press(getByTestId('mbsx-buy-pill'));
      fireEvent.press(getByTestId('mbsx-buy-FIRO'));
      fireEvent.changeText(getByTestId('mbsx-address-to'), 'refund');
      fireEvent.changeText(getByTestId('mbsx-buy-address'), 'not FIRO');
      expect(getByTestId('mbsx-buy-address-error')).toBeTruthy();
      expect(getByTestId('mbsx-submit')).toBeDisabled();
      fireEvent.changeText(getByTestId('mbsx-buy-address'), 'firo-dest');
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '1');
      fireEvent.changeText(getByTestId('mbsx-amount-to'), '2');
      fireEvent.press(getByTestId('mbsx-submit'));
      expect(getByTestId('mbsx-confirm')).toHaveTextContent(/To firo-dest/);
      fireEvent.press(getByTestId('mbsx-submit'));

      await waitFor(() =>
        expect(adapter.createDeposit).toHaveBeenCalledWith({
          coin_from: 'PART',
          amount_from: '1',
          coin_to: 'FIRO',
          min_amount_to: '2',
          refund_address: 'refund',
          address_to: 'firo-dest',
        }),
      );
      expect(navigation.navigate).toHaveBeenCalledWith('PayInDetail', {
        depositId: 'd1',
      });
      expect(adapter.rememberAddress).toHaveBeenCalledWith('PART', 'refund');
      expect(adapter.rememberAddress).toHaveBeenCalledWith('FIRO', 'firo-dest');
    } finally {
      adapter.getInfo.mockReturnValue(null);
      adapter.isRunning.mockReturnValue(false);
      adapter.getSwapFundingOutputs.mockReturnValue({error: 'not running'});
      adapter.validateAddress.mockImplementation(() => true);
    }
  });

  it('allows a Monero pay-in when its preview has no lock address', () => {
    const adapter = jest.requireMock('../../services/basicswap');
    const bridged = {bridge_supported: true};
    adapter.getInfo.mockReturnValue({
      connected: true,
      coins: {LTC: bridged, XMR: bridged},
    });
    adapter.isRunning.mockReturnValue(true);
    adapter.getSwapFundingOutputs.mockReturnValue({
      error: 'Could not resolve the swap fees',
    });
    try {
      const {getByTestId} = renderScreen(true);
      fireEvent.press(getByTestId('mbsx-flip'));
      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-XMR'));
      fireEvent.changeText(getByTestId('mbsx-address-to'), 'refund');
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '1');
      fireEvent.changeText(getByTestId('mbsx-amount-to'), '2');
      expect(getByTestId('mbsx-submit')).toBeDisabled();

      adapter.getSwapFundingOutputs.mockReturnValue({
        error: 'Could not encode a lock address',
      });
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '1.5');
      expect(getByTestId('mbsx-submit')).toBeEnabled();
    } finally {
      adapter.getInfo.mockReturnValue(null);
      adapter.isRunning.mockReturnValue(false);
      adapter.getSwapFundingOutputs.mockReturnValue({error: 'not running'});
    }
  });

  it('enables offers only with valid amounts, a receiver and enough spendable Litecoin', async () => {
    const adapter = jest.requireMock('../../services/basicswap');
    const haptic = jest.requireMock('../../utils/haptic');
    adapter.selectAndLeasePrevouts.mockClear();
    adapter.requestSwap.mockClear();
    adapter.createDeposit.mockClear();
    haptic.triggerLightFeedback.mockClear();
    const bridged = {bridge_supported: true};
    adapter.getInfo.mockReturnValue({
      connected: true,
      coins: {LTC: bridged, BTC: bridged},
    });
    adapter.isRunning.mockReturnValue(true);
    adapter.getSwapFundingOutputs.mockReturnValue({outputs: []});
    adapter.swapBalances.mockResolvedValueOnce({
      spendable: 150_000_000n,
      unconfirmed: 0n,
    });
    try {
      const {getByTestId, queryByTestId} = renderScreen(true);
      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      const offerButton = () => getByTestId('mbsx-submit');
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '1');
      fireEvent.changeText(getByTestId('mbsx-amount-to'), '2');
      expect(offerButton()).toBeDisabled();
      fireEvent.press(offerButton());

      expect(queryByTestId('mbsx-confirm')).toBeNull();
      expect(haptic.triggerLightFeedback).not.toHaveBeenCalled();
      expect(adapter.selectAndLeasePrevouts).not.toHaveBeenCalled();
      expect(adapter.requestSwap).not.toHaveBeenCalled();
      expect(adapter.createDeposit).not.toHaveBeenCalled();

      fireEvent.changeText(getByTestId('mbsx-amount-to'), '');
      fireEvent.changeText(getByTestId('mbsx-address-to'), 'receiver');
      expect(offerButton()).toBeDisabled();
      fireEvent.changeText(getByTestId('mbsx-amount-to'), '0');
      expect(offerButton()).toBeDisabled();
      fireEvent.changeText(getByTestId('mbsx-amount-to'), '0.000000001');
      expect(offerButton()).toBeDisabled();
      fireEvent.changeText(getByTestId('mbsx-amount-to'), '2');
      await waitFor(() => expect(offerButton()).toBeEnabled());

      fireEvent.changeText(getByTestId('mbsx-amount-from'), '1.5');
      expect(offerButton()).toBeDisabled();
      expect(getByTestId('mbsx-spend-note')).toBeTruthy();
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '1');
      fireEvent.press(offerButton());
      expect(getByTestId('mbsx-confirm')).toBeTruthy();
    } finally {
      adapter.getInfo.mockReturnValue(null);
      adapter.isRunning.mockReturnValue(false);
      adapter.getSwapFundingOutputs.mockReturnValue({error: 'not running'});
    }
  });

  it('holds a pay-in no offer would take until the warning is tapped', async () => {
    const adapter = jest.requireMock('../../services/basicswap');
    adapter.createDeposit.mockClear();
    const bridged = {bridge_supported: true};
    adapter.getInfo.mockReturnValue({
      connected: true,
      coins: {LTC: bridged, BTC: bridged, PART: bridged, FIRO: bridged},
    });
    adapter.isRunning.mockReturnValue(true);
    adapter.getSwapFundingOutputs.mockReturnValue({outputs: []});
    adapter.createDeposit.mockReturnValueOnce({deposit_id: 'd1'});
    adapter.requestOffersEstimate.mockReturnValue({message_id: 'e1'});
    adapter.getOffersEstimate.mockReturnValue({
      state: 'answered',
      num_private: 0n,
      num_providers: 0n,
      num_bridged: 0n,
      num_below_minimum: 0n,
    });
    try {
      const {getByTestId} = renderScreen(true);
      fireEvent.press(getByTestId('mbsx-flip'));
      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      fireEvent.press(getByTestId('mbsx-buy-pill'));
      fireEvent.press(getByTestId('mbsx-buy-PART'));
      fireEvent.changeText(getByTestId('mbsx-address-to'), 'refund');
      fireEvent.changeText(getByTestId('mbsx-buy-address'), 'part-dest');
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '1');
      fireEvent.changeText(getByTestId('mbsx-amount-to'), '2');
      fireEvent.press(getByTestId('mbsx-submit'));

      await waitFor(() =>
        expect(getByTestId('mbsx-offers-estimate')).toHaveTextContent(
          'Offers Now: None',
        ),
      );
      expect(adapter.requestOffersEstimate).toHaveBeenCalledWith({
        coin_from: 'BTC',
        amount_from: '1',
        coin_to: 'PART',
        min_amount_to: '2',
      });
      expect(getByTestId('mbsx-submit')).toBeDisabled();
      fireEvent.press(getByTestId('mbsx-no-offers-warning'));
      expect(getByTestId('mbsx-submit')).not.toBeDisabled();
      fireEvent.press(getByTestId('mbsx-submit'));
      await waitFor(() => expect(adapter.createDeposit).toHaveBeenCalled());
    } finally {
      adapter.getInfo.mockReturnValue(null);
      adapter.isRunning.mockReturnValue(false);
      adapter.getSwapFundingOutputs.mockReturnValue({error: 'not running'});
      adapter.requestOffersEstimate.mockReturnValue({error: 'not running'});
      adapter.getOffersEstimate.mockReset();
    }
  });

  it('rechecks the fee limit and the bridge from the confirm card', async () => {
    jest.useFakeTimers();
    const adapter = jest.requireMock('../../services/basicswap');
    adapter.createDeposit.mockClear();
    const bridged = {bridge_supported: true};
    adapter.getInfo.mockReturnValue({
      connected: true,
      coins: {LTC: bridged, BTC: bridged, PART: bridged, FIRO: bridged},
    });
    adapter.isRunning.mockReturnValue(true);
    adapter.getSwapFundingOutputs.mockReturnValue({outputs: []});
    try {
      const {getByTestId} = renderScreen(true);
      fireEvent.press(getByTestId('mbsx-flip'));
      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-PART'));
      fireEvent.press(getByTestId('mbsx-buy-pill'));
      fireEvent.press(getByTestId('mbsx-buy-FIRO'));
      fireEvent.changeText(getByTestId('mbsx-address-to'), 'refund');
      fireEvent.changeText(getByTestId('mbsx-buy-address'), 'firo-dest');
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '1');
      fireEvent.changeText(getByTestId('mbsx-amount-to'), '2');
      fireEvent.press(getByTestId('mbsx-submit'));
      expect(getByTestId('mbsx-confirm')).toBeTruthy();

      adapter.getSwapFundingOutputs.mockReturnValue({
        outputs: [],
        total_fee_bps: 500n,
        max_fee_bps: 200n,
      });
      fireEvent.press(getByTestId('mbsx-submit'));
      await waitFor(() =>
        expect(getByTestId('mbsx-error')).toHaveTextContent(
          'The swap server charges 5%, above your limit of 2%',
        ),
      );
      expect(adapter.createDeposit).not.toHaveBeenCalled();

      adapter.getSwapFundingOutputs.mockReturnValue({outputs: []});
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '1.5');
      fireEvent.press(getByTestId('mbsx-submit'));
      expect(getByTestId('mbsx-submit')).toBeEnabled();
      adapter.getInfo.mockReturnValue({
        connected: true,
        coins: {LTC: bridged, BTC: bridged, PART: bridged, FIRO: {}},
      });
      act(() => {
        jest.advanceTimersByTime(2000);
      });
      expect(getByTestId('mbsx-confirm')).toBeTruthy();
      expect(getByTestId('mbsx-submit')).toBeDisabled();
    } finally {
      jest.useRealTimers();
      adapter.getInfo.mockReturnValue(null);
      adapter.isRunning.mockReturnValue(false);
      adapter.getSwapFundingOutputs.mockReturnValue({error: 'not running'});
    }
  });

  it('notes a coin to buy that the server has no bridge for', () => {
    const adapter = jest.requireMock('../../services/basicswap');
    const bridged = {bridge_supported: true};
    adapter.getInfo.mockReturnValue({
      connected: true,
      coins: {LTC: bridged, BTC: bridged, FIRO: {bridge_supported: false}},
    });
    try {
      const {getByTestId, queryByTestId} = renderScreen(true);

      fireEvent.press(getByTestId('mbsx-flip'));
      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      expect(queryByTestId('mbsx-bridge-note')).toBeNull();
      fireEvent.press(getByTestId('mbsx-buy-pill'));
      fireEvent.press(getByTestId('mbsx-buy-FIRO'));
      expect(getByTestId('mbsx-bridge-note')).toHaveTextContent(
        'The swap server has no bridge for FIRO',
      );
    } finally {
      adapter.getInfo.mockReturnValue(null);
    }
  });

  it('takes a fee on what it receives out of the amount to receive, and quotes it', () => {
    const adapter = jest.requireMock('../../services/basicswap');
    adapter.getInfo.mockReturnValueOnce({
      connected: true,
      coins: {LTC: {bridge_supported: true}, BTC: {bridge_supported: true}},
    });
    adapter.getCoinPrices.mockReturnValue({
      currency: 'USD',
      prices: {LTC: '100', BTC: '50000'},
    });
    adapter.getSwapFundingOutputs.mockReturnValue({
      outputs: [],
      total_fee_bps: 50n,
      max_fee_bps: 500n,
      fee_bps: 0n,
      receive_fee_bps: 50n,
    });
    adapter.isRunning.mockReturnValue(true);
    try {
      const now = Math.floor(Date.now() / 1000);
      const {getByTestId, getByText} = renderScreen(false, {
        LTC: {usd: 80, source: 'coingecko', at: now},
        BTC: {usd: 100000, source: 'coinpaprika', at: now},
      });
      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '1');

      expect(getByTestId('mbsx-amount-to').props.value).toBe('0.00078804');
      expect(getByText('Swap fee 0.5% (0.00000396 BTC)')).toBeTruthy();
    } finally {
      adapter.getSwapFundingOutputs.mockReturnValue({error: 'not running'});
      adapter.isRunning.mockReturnValue(false);
    }
  });

  it('derives the amounts from the independent rate and names it', () => {
    const adapter = jest.requireMock('../../services/basicswap');
    adapter.getCoinPrices.mockReturnValue({
      currency: 'USD',
      prices: {LTC: '100', BTC: '50000'},
    });
    try {
      const now = Math.floor(Date.now() / 1000);
      const {getByTestId, getByText} = renderScreen(false, {
        LTC: {usd: 80, source: 'coingecko', at: now},
        BTC: {usd: 100000, source: 'coinpaprika', at: now},
      });
      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '1');

      expect(getByTestId('mbsx-amount-to').props.value).toBe('0.000792');
      expect(getByText('CoinGecko and CoinPaprika rate')).toBeTruthy();
      expect(getByTestId('mbsx-reference')).toHaveTextContent(
        '1 LTC ≈ 0.0008 BTC',
      );
      expect(getByTestId('mbsx-server-price-note')).toHaveTextContent(
        "The server's prices differ from the CoinGecko and CoinPaprika rate by 150%.",
      );
    } finally {
      adapter.getCoinPrices.mockReturnValue(null);
    }
  });

  it('recalculates the receive amount when the receive coin is chosen or changed', () => {
    const adapter = jest.requireMock('../../services/basicswap');
    adapter.getCoinPrices.mockReturnValue({
      currency: 'USD',
      prices: {LTC: '100', BTC: '50000', PART: '1'},
    });
    try {
      const {getByTestId} = renderScreen();
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '1');
      expect(getByTestId('mbsx-amount-to').props.value).toBe('');

      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      expect(getByTestId('mbsx-amount-to').props.value).toBe('0.00198');

      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-PART'));
      expect(getByTestId('mbsx-amount-to').props.value).toBe('99');
      expect(getByTestId('mbsx-amount-from').props.value).toBe('1');
    } finally {
      adapter.getCoinPrices.mockReturnValue(null);
    }
  });

  it('pay-in: keeps a USD figure typed before the pay coin and reprices the coins', () => {
    const adapter = jest.requireMock('../../services/basicswap');
    adapter.getCoinPrices.mockReturnValue({
      currency: 'USD',
      prices: {LTC: '100', BTC: '50000', PART: '1'},
    });
    try {
      const {getByTestId} = renderScreen();
      fireEvent.press(getByTestId('mbsx-flip'));
      fireEvent.changeText(getByTestId('mbsx-usd-from'), '50');

      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      expect(getByTestId('mbsx-amount-from').props.value).toBe('0.001');
      expect(getByTestId('mbsx-amount-to').props.value).toBe('0.495');

      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-PART'));
      expect(getByTestId('mbsx-usd-from').props.value).toBe('50');
      expect(getByTestId('mbsx-amount-from').props.value).toBe('50');
      expect(getByTestId('mbsx-amount-to').props.value).toBe('0.495');
    } finally {
      adapter.getCoinPrices.mockReturnValue(null);
    }
  });

  it("uses the server's prices, labelled, when no rate is fresh", () => {
    const adapter = jest.requireMock('../../services/basicswap');
    adapter.getCoinPrices.mockReturnValue({
      currency: 'USD',
      prices: {LTC: '100', BTC: '50000'},
    });
    try {
      const old = Math.floor(Date.now() / 1000) - 301;
      const {getByTestId, getByText, queryByTestId} = renderScreen(false, {
        LTC: {usd: 80, source: 'coingecko', at: old},
        BTC: {usd: 100000, source: 'coingecko', at: old},
      });
      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '1');

      expect(getByTestId('mbsx-amount-to').props.value).toBe('0.00198');
      expect(getByText("Server's rate, not checked")).toBeTruthy();
      expect(getByTestId('mbsx-reference')).toHaveTextContent(
        '1 LTC ≈ 0.002 BTC',
      );
      expect(queryByTestId('mbsx-server-price-note')).toBeNull();
    } finally {
      adapter.getCoinPrices.mockReturnValue(null);
    }
  });
});
