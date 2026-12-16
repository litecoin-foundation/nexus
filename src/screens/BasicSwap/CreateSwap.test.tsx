import React from 'react';
import {act, fireEvent, render, waitFor} from '@testing-library/react-native';
import {Provider} from 'react-redux';
import {configureStore} from '@reduxjs/toolkit';

import {ScreenSizeContext} from '../../context/screenSize';
import mbsxAddressesReducer, {
  setLastCoin,
} from '../../reducers/basicswapAddresses';
import CreateSwap from './CreateSwap';
import NexusSwapStack from '../../navigation/NexusSwapStack';
import {DropdownHost} from '../../components/DropdownLayer';
import {
  NavigationContainer,
  createNavigationContainerRef,
} from '@react-navigation/native';
import {createStackNavigator} from '@react-navigation/stack';
import type {
  BasicSwapStackParamList,
  MainStackParamList,
  NewWalletStackParamList,
} from '../../navigation/types';
import {Modal, Text} from 'react-native';
import PinModalContent from '../../components/Modals/PinModalContent';

jest.mock('../../components/ScreenHeader', () => ({
  __esModule: true,
  default: ({titleValue}: {titleValue: string}) =>
    require('react').createElement(
      require('react-native').Text,
      {},
      titleValue,
    ),
  ScreenHeaderCard: () => null,
  ScreenHeaderNavigationOptions: {headerShown: false, animation: 'none'},
  useScreenHeaderArrival: () => ({}),
  useScreenHeaderLayout: () => ({
    cardHeight: 100,
    rects: {},
    paddingHorizontal: 16,
  }),
}));
jest.mock('./AddressList', () => () => null);
jest.mock('./CoinAddresses', () => () => null);
jest.mock('./MbsxSettings', () => () => null);
jest.mock('./ElectrumServers', () => () => null);
jest.mock('./ElectrumServer', () => () => null);
jest.mock('./CoinRateServices', () => () => null);
jest.mock('./MbsxDebug', () => () => null);
jest.mock('../../components/BasicSwap/LegalPage', () => ({
  TermsOfService: () => null,
  PrivacyPolicy: () => null,
  Disclaimer: () => null,
}));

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

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

jest.mock('../../services/basicswap', () => ({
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

jest.mock('../../components/BasicSwap/useKeyboardHeight', () => ({
  useKeyboardHeight: () => 0,
}));
jest.mock('../../services/basicswap/notify', () => ({
  notifySwapProblem: jest.fn(() => Promise.resolve()),
}));

const screenSize = {
  width: 375,
  height: 812,
  isDeviceRotated: false,
  testDeviceHeaderHeight: 103,
};

const Wallet = createStackNavigator<NewWalletStackParamList>();
const Main = createStackNavigator<MainStackParamList>();
const Stack = createStackNavigator<BasicSwapStackParamList>();
const options = {headerShown: false, animation: 'none'} as const;
const Details = () => <Text>Swap submitted</Text>;

const renderScreen = (
  connected = false,
  rates = {},
  scanData?: string,
  swapMarketRate = true,
) => {
  const navigation = createNavigationContainerRef<NewWalletStackParamList>();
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
      settings: (state = {swapMarketRate}) => state,
      wallets: (state = {wallets: [], selectedWalletId: ''}) => state,
    },
  });
  const screen = render(
    <Provider store={store}>
      <ScreenSizeContext.Provider value={screenSize}>
        <NavigationContainer ref={navigation}>
          <Wallet.Navigator screenOptions={options}>
            <Wallet.Screen name="Main">
              {() => (
                <DropdownHost>
                  <Main.Navigator screenOptions={options}>
                    <Main.Screen name="NexusSwap">
                      {() => (
                        <Stack.Navigator screenOptions={options}>
                          <Stack.Screen
                            name="CreateSwap"
                            component={CreateSwap}
                            initialParams={{scanData}}
                          />
                          <Stack.Screen
                            name="PayInDetail"
                            component={Details}
                          />
                          <Stack.Screen
                            name="RequestDetail"
                            component={Details}
                          />
                        </Stack.Navigator>
                      )}
                    </Main.Screen>
                  </Main.Navigator>
                  <Text testID="glass-tab-bar">Main tabs</Text>
                </DropdownHost>
              )}
            </Wallet.Screen>
            <Wallet.Screen name="NexusSwapStack" component={NexusSwapStack} />
          </Wallet.Navigator>
        </NavigationContainer>
      </ScreenSizeContext.Provider>
    </Provider>,
  );
  return {...screen, store, navigation};
};

describe('CreateSwap', () => {
  beforeEach(() => {
    jest
      .requireActual('react-native/jest/MockNativeMethods')
      .default.measureInWindow.mockImplementation(
        (measure: (...rect: number[]) => void) => measure(32, 245, 105, 46),
      );
  });

  it('drops a menu from the coin pill without opening a modal or changing the draft on dismiss', () => {
    const {getByTestId, queryByTestId, UNSAFE_queryByType} = renderScreen();
    const pill = () => getByTestId('mbsx-coin-pill');
    fireEvent.press(pill());
    expect(UNSAFE_queryByType(Modal)).toBeNull();
    expect(pill().props.accessibilityState.expanded).toBe(true);
    expect(getByTestId('mbsx-coin-dropdown')).toHaveStyle({left: 32, top: 297});
    fireEvent.press(getByTestId('mbsx-coin-dismiss'));
    expect(queryByTestId('mbsx-coin-dropdown')).toBeNull();
    expect(pill().props.accessibilityState.expanded).toBe(false);
    expect(pill()).toHaveTextContent('Select coin');
  });

  it('clears unsupported selections and offers only the enabled swap assets', () => {
    const adapter = jest.requireMock('../../services/basicswap');
    adapter.getInfo.mockReturnValueOnce({
      coins: {LTC: {}, BTC: {}, XMR: {}, OLD: {}},
    });
    const {getByTestId, queryByTestId, store} = renderScreen();
    act(() => {
      store.dispatch(setLastCoin('OLD'));
    });
    expect(store.getState().mbsxAddresses.lastCoin).toBe('');
    fireEvent.press(getByTestId('mbsx-coin-pill'));
    expect(getByTestId('mbsx-coin-BTC')).toBeTruthy();
    expect(getByTestId('mbsx-coin-XMR')).toBeTruthy();
    expect(queryByTestId('mbsx-coin-OLD')).toBeNull();
  });

  it('opens above the pill when there is no space above the tab bar', () => {
    const {getByTestId} = renderScreen();
    jest
      .requireActual('react-native/jest/MockNativeMethods')
      .default.measureInWindow.mockImplementationOnce(
        (measure: (...rect: number[]) => void) => measure(32, 650, 105, 46),
      );
    fireEvent.press(getByTestId('mbsx-coin-pill'));
    expect(getByTestId('mbsx-coin-dropdown')).toHaveStyle({
      left: 32,
      bottom: 168,
    });
  });

  it('inverts both displayed rates without changing the order or bypassing its warning', () => {
    const adapter = jest.requireMock('../../services/basicswap');
    const bridged = {bridge_supported: true};
    adapter.getInfo.mockReturnValue({
      connected: true,
      coins: {LTC: bridged, BTC: bridged},
    });
    adapter.getCoinPrices.mockReturnValue({
      currency: 'USD',
      prices: {LTC: 100, BTC: 50000},
    });
    adapter.isRunning.mockReturnValue(true);
    adapter.getSwapFundingOutputs.mockReturnValue({
      outputs: [],
      total_fee_bps: 25n,
      max_fee_bps: 200n,
      fee_bps: 25n,
    });
    adapter.createDeposit.mockClear();
    try {
      const {getByTestId, queryByTestId, navigation} = renderScreen(
        true,
        {},
        undefined,
        false,
      );
      const tap = (id: string) => fireEvent.press(getByTestId(`mbsx-${id}`));
      tap('flip');
      tap('coin-pill');
      tap('coin-BTC');
      fireEvent.changeText(getByTestId('mbsx-address-to'), 'refund');
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '0.01');
      fireEvent.changeText(getByTestId('mbsx-amount-to'), '4');
      tap('submit');
      expect(navigation.getCurrentRoute()?.name).toBe('ReviewSwap');
      expect(queryByTestId('mbsx-amount-from')).toBeNull();
      expect(queryByTestId('glass-tab-bar')).toBeNull();
      expect(navigation.getRootState().routes.map(r => r.name)).toEqual([
        'Main',
        'NexusSwapStack',
      ]);
      expect(getByTestId('mbsx-reference')).toHaveTextContent(
        '1 BTC ≈ 500 LTC',
      );
      expect(getByTestId('mbsx-minimum-rate')).toHaveTextContent(
        '1 BTC ≈ 400 LTC',
      );
      tap('invert-rates');
      expect(getByTestId('mbsx-reference')).toHaveTextContent(
        '1 LTC ≈ 0.002 BTC',
      );
      expect(getByTestId('mbsx-minimum-rate')).toHaveTextContent(
        '1 LTC ≈ 0.0025 BTC',
      );
      expect(getByTestId('mbsx-submit')).toBeDisabled();
      tap('rate-warning');
      expect(getByTestId('mbsx-submit')).toBeEnabled();
      expect(queryByTestId('mbsx-confirm-cancel')).toBeNull();
      act(() => navigation.goBack());
      expect(getByTestId('mbsx-amount-from').props.value).toBe('0.01');
      expect(getByTestId('mbsx-amount-to').props.value).toBe('4');
      expect(getByTestId('mbsx-address-to').props.value).toBe('refund');
      tap('submit');
      expect(getByTestId('mbsx-submit')).toBeDisabled();
      expect(adapter.createDeposit).not.toHaveBeenCalled();
    } finally {
      adapter.getCoinPrices.mockReturnValue(null);
      adapter.getInfo.mockReturnValue(null);
      adapter.isRunning.mockReturnValue(false);
      adapter.getSwapFundingOutputs.mockReturnValue({error: 'not running'});
    }
  });

  it('opens settings and its child pages above Main and returns to the draft', () => {
    const {getByText, getByTestId, queryByTestId, navigation} = renderScreen();
    fireEvent.changeText(getByTestId('mbsx-amount-from'), '0.123');
    const open = (screen: 'MbsxSettings' | 'MbsxPrivacy') =>
      act(() => navigation.navigate('NexusSwapStack', {screen}));
    open('MbsxSettings');
    expect(getByText('Swap settings')).toBeTruthy();
    expect(queryByTestId('glass-tab-bar')).toBeNull();
    open('MbsxPrivacy');
    expect(getByText('Privacy Policy')).toBeTruthy();
    expect(queryByTestId('glass-tab-bar')).toBeNull();
    act(() => navigation.goBack());
    expect(getByText('Swap settings')).toBeTruthy();
    act(() => navigation.goBack());
    expect(getByTestId('glass-tab-bar')).toBeTruthy();
    expect(getByTestId('mbsx-amount-from').props.value).toBe('0.123');
  });

  it('changes either coin directly, drops the old refund and reverses an external pair', () => {
    const {getByTestId, queryByTestId, getByText} = renderScreen();
    const tap = (id: string) => fireEvent.press(getByTestId(`mbsx-${id}`));
    tap('coin-pill');
    tap('coin-XMR');
    fireEvent.changeText(getByTestId('mbsx-address-to'), 'merchant');
    tap('send-pill');
    expect(getByText('Litecoin')).toBeTruthy();
    expect(getByText('Bitcoin')).toBeTruthy();
    expect(getByTestId('mbsx-send-LTC').props.accessibilityState.selected).toBe(
      true,
    );
    tap('send-BTC');
    expect(getByTestId('mbsx-address-to').props.value).toBe('');
    expect(getByTestId('mbsx-buy-address')).toBeEnabled();
    expect(queryByTestId('mbsx-half')).toBeNull();
    fireEvent.changeText(getByTestId('mbsx-address-to'), 'refund');
    fireEvent.changeText(getByTestId('mbsx-buy-address'), 'destination');
    tap('coin-pill');
    tap('coin-BTC');
    expect(getByTestId('mbsx-address-to').props.value).toBe('refund');
    tap('flip');
    expect(getByTestId('mbsx-coin-pill')).toHaveTextContent('XMR');
    expect(getByTestId('mbsx-buy-pill')).toHaveTextContent('BTC');
    expect(getByTestId('mbsx-address-to').props.value).toBe('');
    expect(getByTestId('mbsx-buy-address').props.value).toBe('');
    tap('coin-pill');
    tap('coin-LTC');
    expect(getByTestId('mbsx-coin-pill')).toHaveTextContent('BTC');
    expect(queryByTestId('mbsx-buy-address')).toBeNull();
    expect(getByTestId('mbsx-half')).toBeTruthy();
  });

  it('rounds Half down to whole sats and keeps both fee reserves for Max', async () => {
    const adapter = jest.requireMock('../../services/basicswap');
    adapter.swapBalances.mockResolvedValueOnce({
      spendable: 29096151n,
      unconfirmed: 0n,
    });
    const {getByTestId, getByText} = renderScreen();
    fireEvent.press(getByTestId('mbsx-coin-pill'));
    fireEvent.press(getByTestId('mbsx-coin-XMR'));
    await waitFor(() => expect(getByTestId('mbsx-half')).toBeEnabled());
    expect(getByText('0.29096151 LTC')).toBeTruthy();
    fireEvent.press(getByTestId('mbsx-half'));
    expect(getByTestId('mbsx-amount-from').props.value).toBe('0.14548075');
    adapter.getSwapFundingOutputs.mockReturnValueOnce({
      outputs: [{value: 29096151n}, {value: 500n}],
    });
    fireEvent.press(getByTestId('mbsx-max'));
    expect(getByTestId('mbsx-amount-from').props.value).toBe('0.29085651');
  });

  it('selects a saved recipient and pastes a URI without its parameters', async () => {
    const adapter = jest.requireMock('../../services/basicswap');
    const clipboard = jest.requireMock('@react-native-clipboard/clipboard');
    adapter.savedAddresses.mockImplementation((coin: string) =>
      coin === 'BTC' ? [{address: 'home'}, {address: 'work'}] : [],
    );
    try {
      const {getByTestId, store} = renderScreen();
      act(() => {
        store.dispatch({type: 'test/running', payload: true});
      });
      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      fireEvent.press(getByTestId('mbsx-addresses'));
      fireEvent.press(getByTestId('mbsx-saved-work'));
      expect(getByTestId('mbsx-address-to').props.value).toBe('work');
      clipboard.getString.mockResolvedValueOnce('bitcoin:btc-dest?amount=1');
      await act(async () => {
        fireEvent.press(getByTestId('mbsx-paste'));
      });
      expect(getByTestId('mbsx-address-to').props.value).toBe('btc-dest');
    } finally {
      adapter.savedAddresses.mockImplementation(() => []);
    }
  });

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
      select('XMR');
      expect(getByTestId('mbsx-address-to').props.value).toBe('XMR-merchant');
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
    const {notifySwapProblem} = jest.requireMock(
      '../../services/basicswap/notify',
    );
    const bridged = {bridge_supported: true};
    adapter.getInfo.mockReturnValue({
      connected: true,
      coins: {LTC: bridged, BTC: bridged},
    });
    adapter.isRunning.mockReturnValue(true);
    adapter.getSwapFundingOutputs.mockReturnValue({outputs: []});
    adapter.swapBalances.mockResolvedValue({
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
      const {getByTestId, UNSAFE_getByType, navigation} = renderScreen(true);
      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      fireEvent.changeText(getByTestId('mbsx-address-to'), 'receiver');
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '1');
      fireEvent.changeText(getByTestId('mbsx-amount-to'), '2');
      await waitFor(() => expect(getByTestId('mbsx-submit')).toBeEnabled());
      fireEvent.press(getByTestId('mbsx-submit'));
      await waitFor(() => expect(getByTestId('mbsx-submit')).toBeEnabled());
      fireEvent.press(getByTestId('mbsx-submit'));
      expect(adapter.requestSwap).not.toHaveBeenCalled();
      const first = UNSAFE_getByType(PinModalContent).props;
      await act(async () => first.handleValidationFailure());
      expect(adapter.requestSwap).not.toHaveBeenCalled();
      fireEvent.press(getByTestId('mbsx-submit'));
      const changed = UNSAFE_getByType(PinModalContent).props;
      await act(async () => first.handleValidationSuccess());
      expect(adapter.requestSwap).not.toHaveBeenCalled();
      act(() => navigation.goBack());
      expect(getByTestId('mbsx-address-to').props.value).toBe('receiver');
      fireEvent.changeText(getByTestId('mbsx-address-to'), 'new-receiver');
      await act(async () => changed.handleValidationSuccess());
      expect(adapter.requestSwap).not.toHaveBeenCalled();
      fireEvent.press(getByTestId('mbsx-submit'));
      await waitFor(() => expect(getByTestId('mbsx-submit')).toBeEnabled());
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
      fireEvent.press(getByTestId('mbsx-request'));
      expect(navigation.getCurrentRoute()).toMatchObject({
        name: 'RequestDetail',
        params: {requestId: 'request-1'},
      });
      expect(adapter.requestSwap).toHaveBeenCalledTimes(1);
    } finally {
      adapter.swapBalances.mockResolvedValue(null);
      adapter.getInfo.mockReturnValue(null);
      adapter.isRunning.mockReturnValue(false);
      adapter.getSwapFundingOutputs.mockReturnValue({error: 'not running'});
    }
  });

  it('takes a scanned address once, so a coin change does not bring it back', () => {
    const {navigation} = renderScreen(false, {}, 'rltc1qscanned');
    expect(navigation.getCurrentRoute()?.params).toMatchObject({
      scanData: undefined,
    });
  });

  it('shows the recipient only once a receive coin is selected', () => {
    const {getByTestId, queryByTestId, queryByText} = renderScreen();

    const footer = getByTestId('mbsx-footer');
    expect(footer).toContainElement(getByTestId('mbsx-submit'));
    expect(getByTestId('mbsx-form')).not.toContainElement(footer);
    expect(queryByText('Recipient')).toBeNull();
    expect(queryByTestId('mbsx-address-to')).toBeNull();
    expect(queryByTestId('mbsx-paste')).toBeNull();
    expect(queryByTestId('mbsx-buy-address')).toBeNull();
    expect(getByTestId('mbsx-amount-to')).toBeEnabled();
    expect(getByTestId('mbsx-amount-from')).toBeEnabled();
    expect(queryByTestId('mbsx-scan')).toBeNull();
    expect(queryByTestId('mbsx-addresses')).toBeNull();
    expect(getByTestId('mbsx-submit')).toBeDisabled();
    expect(getByTestId('mbsx-select-coin-note')).toBeTruthy();

    fireEvent.press(getByTestId('mbsx-coin-pill'));
    fireEvent.press(getByTestId('mbsx-coin-BTC'));

    expect(footer).toContainElement(getByTestId('mbsx-submit'));
    expect(queryByText('BTC recipient')).toBeTruthy();
    expect(getByTestId('mbsx-address-to')).toBeEnabled();
    expect(getByTestId('mbsx-paste')).toBeEnabled();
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
    expect(queryByTestId('mbsx-address-to')).toBeNull();
    fireEvent.press(getByTestId('mbsx-coin-pill'));
    fireEvent.press(getByTestId('mbsx-coin-BTC'));
    expect(getByTestId('mbsx-address-to')).toBeEnabled();
    expect(getByTestId('mbsx-address-to').props.placeholder).toBe(
      'Refund Address',
    );

    fireEvent.press(getByTestId('mbsx-flip'));
    expect(getByTestId('mbsx-max')).toBeTruthy();
    expect(getByTestId('mbsx-address-to').props.placeholder).toBe(
      'Receive Address',
    );
  });

  describe('review pricing', () => {
    const adapter = jest.requireMock('../../services/basicswap');
    beforeEach(() => {
      adapter.getInfo.mockReturnValue({
        connected: true,
        coins: {LTC: {bridge_supported: true}, BTC: {bridge_supported: true}},
      });
      adapter.getCoinPrices.mockReturnValue({
        currency: 'USD',
        prices: {LTC: '100', BTC: '50000'},
      });
      adapter.swapBalances.mockResolvedValue({
        spendable: 200_000_000n,
        unconfirmed: 0n,
      });
      adapter.isRunning.mockReturnValue(true);
    });
    afterEach(() => {
      adapter.getSwapFundingOutputs.mockReturnValue({error: 'not running'});
      adapter.getCoinPrices.mockReturnValue(null);
      adapter.getInfo.mockReturnValue(null);
      adapter.swapBalances.mockResolvedValue(null);
      adapter.isRunning.mockReturnValue(false);
    });

    const review = async (amount: string, rates = {}) => {
      const view = renderScreen(true, rates);
      const {getByTestId, queryByTestId} = view;
      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      fireEvent.changeText(getByTestId('mbsx-address-to'), 'receiver');
      fireEvent.changeText(getByTestId('mbsx-amount-from'), amount);
      await waitFor(() => expect(getByTestId('mbsx-submit')).toBeEnabled());
      expect(queryByTestId('mbsx-advanced')).toBeNull();
      expect(queryByTestId('mbsx-fix-rate')).toBeNull();
      expect(queryByTestId('mbsx-reference')).toBeNull();
      expect(queryByTestId('mbsx-quote')).toBeNull();
      expect(queryByTestId('mbsx-server-price-note')).toBeNull();
      const received = getByTestId('mbsx-amount-to').props.value;
      fireEvent.press(getByTestId('mbsx-submit'));
      return {...view, received};
    };

    it('only shows fees and the small-amount surcharge on Review', async () => {
      adapter.getSwapFundingOutputs.mockReturnValue({
        outputs: [],
        total_fee_bps: 200n,
        max_fee_bps: 500n,
        fee_bps: 196n,
        nominal_fee_bps: 100n,
        fees_raised: true,
      });
      const {getByTestId, getByText} = await review('0.0015');
      expect(getByText('1.96%')).toBeTruthy();
      expect(getByTestId('mbsx-fee-raised')).toHaveTextContent(
        'Raised from 1% because the amount is small',
      );
    });

    it('deducts the receive fee using the independent rate and shows its source on Review', async () => {
      adapter.getSwapFundingOutputs.mockReturnValue({
        outputs: [],
        total_fee_bps: 50n,
        max_fee_bps: 500n,
        fee_bps: 0n,
        receive_fee_bps: 50n,
      });
      const now = Math.floor(Date.now() / 1000);
      const {received, getByTestId, getByText} = await review('1', {
        LTC: {usd: 80, source: 'coingecko', at: now},
        BTC: {usd: 100000, source: 'coinpaprika', at: now},
      });
      expect(received).toBe('0.00078804');
      expect(getByText('0.5%')).toBeTruthy();
      expect(getByText('0.00000396 BTC')).toBeTruthy();
      expect(getByText('CoinGecko and CoinPaprika rate')).toBeTruthy();
      expect(getByTestId('mbsx-reference')).toHaveTextContent(
        '1 LTC ≈ 0.0008 BTC',
      );
      expect(getByTestId('mbsx-server-price-note')).toHaveTextContent(
        "The server's prices differ from the CoinGecko and CoinPaprika rate by 150%.",
      );
    });

    it('labels the server fallback on Review when no rate is fresh', async () => {
      adapter.getSwapFundingOutputs.mockReturnValue({
        outputs: [],
        total_fee_bps: 0n,
        max_fee_bps: 500n,
      });
      const old = Math.floor(Date.now() / 1000) - 301;
      const {received, getByText, getByTestId, queryByTestId} = await review(
        '1',
        {
          LTC: {usd: 80, source: 'coingecko', at: old},
          BTC: {usd: 100000, source: 'coingecko', at: old},
        },
      );
      expect(received).toBe('0.00198');
      expect(getByText("Server's rate, not checked")).toBeTruthy();
      expect(getByTestId('mbsx-reference')).toHaveTextContent(
        '1 LTC ≈ 0.002 BTC',
      );
      expect(queryByTestId('mbsx-server-price-note')).toBeNull();
    });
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
      const {getByTestId, store} = renderScreen();
      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '0.0015');
      adapter.getSwapFundingOutputs.mockClear();
      expect(getByTestId('mbsx-submit')).toBeDisabled();
      const reads = adapter.swapBalances.mock.calls.length;

      act(() => {
        store.dispatch({type: 'test/running', payload: true});
      });
      await waitFor(() =>
        expect(adapter.getSwapFundingOutputs).toHaveBeenCalled(),
      );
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
      coins: {LTC: bridged, BTC: bridged, XMR: bridged},
    });
    adapter.isRunning.mockReturnValue(true);
    adapter.getSwapFundingOutputs.mockReturnValue({outputs: []});
    adapter.createDeposit.mockReturnValueOnce({deposit_id: 'd1'});
    adapter.validateAddress.mockImplementation(
      (coin: string, address: string) => address !== `not ${coin}`,
    );
    try {
      const {getByTestId, queryByTestId, navigation} = renderScreen(true);

      fireEvent.press(getByTestId('mbsx-flip'));
      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      expect(queryByTestId('mbsx-buy-address')).toBeNull();
      fireEvent.press(getByTestId('mbsx-buy-pill'));
      expect(queryByTestId('mbsx-buy-BTC')).toBeNull();
      fireEvent.press(getByTestId('mbsx-buy-XMR'));
      expect(getByTestId('mbsx-buy-address')).toBeTruthy();

      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-XMR'));
      expect(queryByTestId('mbsx-buy-address')).toBeNull();

      fireEvent.press(getByTestId('mbsx-buy-pill'));
      fireEvent.press(getByTestId('mbsx-buy-BTC'));
      fireEvent.changeText(getByTestId('mbsx-address-to'), 'refund');
      fireEvent.changeText(getByTestId('mbsx-buy-address'), 'not BTC');
      expect(getByTestId('mbsx-buy-address-error')).toBeTruthy();
      expect(getByTestId('mbsx-submit')).toBeDisabled();
      fireEvent.changeText(getByTestId('mbsx-buy-address'), 'btc-dest');
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '1');
      fireEvent.changeText(getByTestId('mbsx-amount-to'), '2');
      fireEvent.press(getByTestId('mbsx-submit'));
      expect(navigation.getCurrentRoute()?.name).toBe('ReviewSwap');
      expect(queryByTestId('mbsx-form')).toBeNull();
      expect(getByTestId('mbsx-confirm')).toHaveTextContent(/btc-dest/);
      expect(getByTestId('mbsx-confirm')).toHaveTextContent(/refund/);
      fireEvent.press(getByTestId('mbsx-submit'));

      await waitFor(() =>
        expect(adapter.createDeposit).toHaveBeenCalledWith({
          coin_from: 'XMR',
          amount_from: '1',
          coin_to: 'BTC',
          min_amount_to: '2',
          refund_address: 'refund',
          address_to: 'btc-dest',
        }),
      );
      await waitFor(() =>
        expect(navigation.getCurrentRoute()).toMatchObject({
          name: 'PayInDetail',
          params: {depositId: 'd1'},
        }),
      );
      act(() => navigation.goBack());
      expect(navigation.getCurrentRoute()?.name).toBe('CreateSwap');
      expect(getByTestId('mbsx-amount-from').props.value).toBe('');
      expect(getByTestId('mbsx-address-to').props.value).toBe('');
      expect(adapter.rememberAddress).toHaveBeenCalledWith('XMR', 'refund');
      expect(adapter.rememberAddress).toHaveBeenCalledWith('BTC', 'btc-dest');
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
      coins: {LTC: bridged, BTC: bridged, XMR: bridged},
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
      fireEvent.press(getByTestId('mbsx-buy-XMR'));
      fireEvent.changeText(getByTestId('mbsx-address-to'), 'refund');
      fireEvent.changeText(getByTestId('mbsx-buy-address'), 'xmr-dest');
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '1');
      fireEvent.changeText(getByTestId('mbsx-amount-to'), '2');
      fireEvent.press(getByTestId('mbsx-submit'));

      await waitFor(() =>
        expect(getByTestId('mbsx-offers-estimate')).toHaveTextContent('None'),
      );
      expect(adapter.requestOffersEstimate).toHaveBeenCalledWith({
        coin_from: 'BTC',
        amount_from: '1',
        coin_to: 'XMR',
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

  it('rechecks the fee limit and the bridge on the review screen', async () => {
    jest.useFakeTimers();
    const adapter = jest.requireMock('../../services/basicswap');
    adapter.createDeposit.mockClear();
    const bridged = {bridge_supported: true};
    adapter.getInfo.mockReturnValue({
      connected: true,
      coins: {LTC: bridged, BTC: bridged, XMR: bridged},
    });
    adapter.isRunning.mockReturnValue(true);
    adapter.getSwapFundingOutputs.mockReturnValue({outputs: []});
    try {
      const {getByTestId, navigation} = renderScreen(true);
      fireEvent.press(getByTestId('mbsx-flip'));
      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      fireEvent.press(getByTestId('mbsx-buy-pill'));
      fireEvent.press(getByTestId('mbsx-buy-XMR'));
      fireEvent.changeText(getByTestId('mbsx-address-to'), 'refund');
      fireEvent.changeText(getByTestId('mbsx-buy-address'), 'xmr-dest');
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
      act(() => navigation.goBack());
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '1.5');
      fireEvent.press(getByTestId('mbsx-submit'));
      expect(getByTestId('mbsx-submit')).toBeEnabled();
      adapter.getInfo.mockReturnValue({
        connected: true,
        coins: {LTC: bridged, BTC: bridged, XMR: {}},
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
      coins: {LTC: bridged, BTC: bridged, XMR: {bridge_supported: false}},
    });
    try {
      const {getByTestId, queryByTestId} = renderScreen(true);

      fireEvent.press(getByTestId('mbsx-flip'));
      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      expect(queryByTestId('mbsx-bridge-note')).toBeNull();
      fireEvent.press(getByTestId('mbsx-buy-pill'));
      fireEvent.press(getByTestId('mbsx-buy-XMR'));
      expect(getByTestId('mbsx-bridge-note')).toHaveTextContent(
        'The swap server has no bridge for XMR',
      );
    } finally {
      adapter.getInfo.mockReturnValue(null);
    }
  });

  it('keeps a receive amount entered before choosing the first coin', () => {
    const adapter = jest.requireMock('../../services/basicswap');
    adapter.getCoinPrices.mockReturnValue({
      currency: 'USD',
      prices: {LTC: '100', BTC: '50000'},
    });
    try {
      const {getByTestId} = renderScreen();
      fireEvent.changeText(getByTestId('mbsx-amount-to'), '0.0010');
      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      expect(getByTestId('mbsx-amount-to').props.value).toBe('0.0010');
      expect(getByTestId('mbsx-amount-from').props.value).toBe('0.50505051');
    } finally {
      adapter.getCoinPrices.mockReturnValue(null);
    }
  });

  it('recalculates the receive amount when the receive coin is chosen or changed', () => {
    const adapter = jest.requireMock('../../services/basicswap');
    adapter.getCoinPrices.mockReturnValue({
      currency: 'USD',
      prices: {LTC: '100', BTC: '50000', XMR: '1'},
    });
    try {
      const {getByTestId} = renderScreen();
      fireEvent.changeText(getByTestId('mbsx-amount-from'), '1');
      expect(getByTestId('mbsx-amount-to').props.value).toBe('');

      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-BTC'));
      expect(getByTestId('mbsx-amount-to').props.value).toBe('0.00198');

      fireEvent.press(getByTestId('mbsx-coin-pill'));
      fireEvent.press(getByTestId('mbsx-coin-XMR'));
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
      prices: {LTC: '100', BTC: '50000', XMR: '1'},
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
      fireEvent.press(getByTestId('mbsx-coin-XMR'));
      expect(getByTestId('mbsx-usd-from').props.value).toBe('50');
      expect(getByTestId('mbsx-amount-from').props.value).toBe('50');
      expect(getByTestId('mbsx-amount-to').props.value).toBe('0.495');
    } finally {
      adapter.getCoinPrices.mockReturnValue(null);
    }
  });
});
