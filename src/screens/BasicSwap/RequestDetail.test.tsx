import React from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';
import {Provider} from 'react-redux';
import {configureStore, type UnknownAction} from '@reduxjs/toolkit';

import {ScreenSizeContext} from '../../context/screenSize';
import RequestDetail from './RequestDetail';
import PinModalContent from '../../components/Modals/PinModalContent';

jest.mock('../../components/Modals/PinModalContent', () => () => null);
import {acceptOffer, getRequestInfo} from '../../services/basicswap';
import {UNCHECKED_RATE} from '../../components/BasicSwap/useSwapAmounts';

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: () => void | (() => void)) =>
    require('react').useEffect(effect, [effect]),
}));
jest.mock('@dr.pogodin/react-native-fs', () => ({
  DocumentDirectoryPath: '/tmp',
}));
jest.mock('@react-native-clipboard/clipboard', () => ({
  setString: jest.fn(),
}));
jest.mock('../../services/basicswap/network', () => ({getNetwork: () => 'mainnet'}));
jest.mock('../../utils/haptic', () => ({triggerLightFeedback: jest.fn()}));
jest.mock('../../components/Buttons/HeaderButton', () => () => null);
jest.mock('../../services/basicswap', () => ({
  isGone: (rv: {error?: string}) => rv.error === 'Swap request not found',
  acceptOffer: jest.fn(() => Promise.resolve({})),
  acceptedSwap: () => undefined,
  getRequestInfo: jest.fn(),
  getSwapInfo: jest.fn(() => null),
  isUnderwayState: () => false,
  listDeposits: () => null,
  onMessage: () => ({remove: jest.fn()}),
  readConfig: () => Promise.resolve(null),
  removeRequest: jest.fn(),
}));

const screenSize = {
  width: 375,
  height: 812,
  isDeviceRotated: false,
  testDeviceHeaderHeight: 103,
};

const offer = (id: string, amount_receive: string) => ({
  id,
  kind: 'PRIVATE',
  expire_at: '2999-01-01T00:00:00',
  accepted: false,
  state: 'RECEIVED',
  coin_send: 'LTC',
  coin_receive: 'BTC',
  amount_send: '1',
  amount_receive,
  market_amount_receive: amount_receive,
});

const renderRequest = (
  rates = {},
  offers: object[] = [offer('low', '0.00072'), offer('fair', '0.00079')],
  extra: object = {},
) => {
  (getRequestInfo as jest.Mock).mockReturnValue({
    id: 'r1',
    created_at: '2026-10-03T00:00:00',
    expire_at: '2999-01-01T00:00:00',
    state: 'OFFER_RECEIVED',
    coin_from: 'LTC',
    coin_to: 'BTC',
    amount_from: '1',
    min_amount_to: '0.0007',
    offers,
    ...extra,
  });
  const store = configureStore({
    reducer: {
      mbsx: (state = {rates}, action: UnknownAction) =>
        action.type === 'rates' ? {rates: action.rates as typeof rates} : state,
    },
  });
  const element = (requestId: string) => (
    <Provider store={store}>
      <ScreenSizeContext.Provider value={screenSize}>
        <RequestDetail
          navigation={{setOptions: jest.fn(), navigate: jest.fn(), popTo: jest.fn()} as any}
          route={{params: {requestId}} as any}
        />
      </ScreenSizeContext.Provider>
    </Provider>
  );
  const view = render(element('r1'));
  return Object.assign(view, {
    openRequest: (id: string) => view.rerender(element(id)),
    setRates: (next: object) =>
      act(() => {
        store.dispatch({type: 'rates', rates: next});
      }),
  });
};

const freshRates = () => {
  const now = Math.floor(Date.now() / 1000);
  return {
    LTC: {usd: 80, source: 'coingecko', at: now},
    BTC: {usd: 100000, source: 'coingecko', at: now},
  };
};

describe('RequestDetail', () => {
  it('hides the previous request and its actions when a new request cannot be loaded', () => {
    const view = renderRequest(freshRates());
    expect(view.getByTestId('mbsx-request-id-r1')).toBeTruthy();
    (getRequestInfo as jest.Mock).mockReturnValue({error: 'starting'});
    view.openRequest('r2');
    expect(view.queryByTestId('mbsx-request-id-r1')).toBeNull();
    expect(view.queryByTestId('mbsx-remove-request')).toBeNull();
  });

  it('holds Accept when fees take the quoted rate below tolerance', () => {
    const view = renderRequest(freshRates(), [
      {
        ...offer('fees', '0.00077'),
        amount_receive_after_fees: '0.000765',
        fees_coin: 'LTC',
        fees_bps: 100n,
        fees_total: '0.01',
      },
    ]);
    expect(view.getByTestId('mbsx-footer')).toContainElement(
      view.getByTestId('mbsx-accept-fees'),
    );
    expect(view.getByTestId('mbsx-accept-fees')).toBeDisabled();
    expect(view.getByTestId('mbsx-offer-warning-fees')).toHaveTextContent(
      /5% less than the CoinGecko rate/,
    );
  });

  it('holds Accept on a warned offer until the warning is tapped', () => {
    const view = renderRequest(freshRates());

    expect(view.getByTestId('mbsx-offer-warning-low')).toHaveTextContent(
      'You would receive 10% less than the CoinGecko rate. Tap this warning to accept anyway.',
    );
    expect(view.getByTestId('mbsx-accept-low')).toBeDisabled();
    expect(view.queryByTestId('mbsx-offer-warning-fair')).toBeNull();
    expect(view.getByTestId('mbsx-accept-fair')).toBeEnabled();

    fireEvent.press(view.getByTestId('mbsx-offer-warning-low'));
    expect(view.getByTestId('mbsx-offer-warning-low')).toHaveTextContent(
      'You would receive 10% less than the CoinGecko rate.',
    );
    expect(view.getByTestId('mbsx-accept-low')).toBeEnabled();
  });

  it("names a private offer's provider and its warnings, or the swap server", () => {
    const view = renderRequest(freshRates(), [
      {
        ...offer('low', '0.00072'),
        offerer_reliability: 80n,
        provider: {
          fingerprint: 'ab12 cd34 ef56 7890',
          label: 'Night Owl',
          listed: false,
          warnings: ['unlisted', 'label_held_by_another_key'],
        },
      },
      offer('fair', '0.00079'),
    ]);

    expect(view.getByTestId('mbsx-offer-provider-low')).toHaveTextContent(
      'From Night Owl · ab12 cd34 ef56 7890',
    );
    expect(view.getByText("Not on this app's list of providers")).toBeTruthy();
    expect(
      view.getByText('Another provider already uses this name'),
    ).toBeTruthy();
    expect(view.getByTestId('mbsx-offer-provider-fair')).toHaveTextContent(
      'From the swap server',
    );
  });

  it('ranks offers by what is sent, fee included', () => {
    const view = renderRequest({}, [
      {
        ...offer('dear', '0.0008'),
        fees: [
          {
            desc: 'Platform fee',
            bps: 100n,
            amount: '0.01',
            coin: 'LTC',
            paid_by: 'APP',
          },
        ],
        fees_coin: 'LTC',
        fees_total: '0.01',
        fees_bps: 100n,
      },
      {
        ...offer('cheap', '0.000795'),
        fees: [
          {
            desc: 'Platform fee',
            bps: 100n,
            amount: '0.01',
            coin: 'LTC',
            paid_by: 'PROVIDER',
          },
        ],
        fees_coin: 'LTC',
        fees_total: '0.01',
        fees_bps: 0n,
      },
    ]);
    expect(view.getByTestId('mbsx-best-rate-cheap')).toBeTruthy();
    expect(view.queryByTestId('mbsx-best-rate-dear')).toBeNull();
  });

  it('leaves out a fee that is not in the coin sent', () => {
    const view = renderRequest({}, [
      {
        ...offer('other', '0.0008'),
        fees: [],
        fees_coin: 'BTC',
        fees_total: '0.01',
        fees_bps: 100n,
      },
      {...offer('plain', '0.000795'), fees: []},
    ]);
    expect(view.getByTestId('mbsx-best-rate-other')).toBeTruthy();
  });

  it('names the total sent, fee included, before Accept', () => {
    const view = renderRequest(freshRates(), [
      {
        ...offer('fee', '0.00079'),
        fees: [
          {
            desc: 'Platform fee',
            bps: 15n,
            amount: '0.0015',
            coin: 'LTC',
            paid_by: 'APP',
          },
        ],
        fees_coin: 'LTC',
        fees_total: '0.0015',
        fees_bps: 15n,
      },
    ]);
    fireEvent.press(view.getByTestId('mbsx-accept-fee'));
    expect(view.getByTestId('mbsx-accept-total')).toHaveTextContent(
      'Total sent incl. fees: 1.0015 LTC, plus the network fee.',
    );
  });

  it('shows an offer fee compactly and its breakdown on a tap', () => {
    const view = renderRequest({}, [
      {
        ...offer('fee', '0.00079'),
        fees: [
          {
            desc: 'Platform fee',
            bps: 15n,
            amount: '0.0015',
            coin: 'LTC',
            paid_by: 'APP',
          },
          {
            desc: 'Platform fee',
            bps: 15n,
            amount: '0.00000012',
            coin: 'BTC',
            paid_by: 'PROVIDER',
          },
        ],
        fees_coin: 'LTC',
        fees_total: '0.0015',
        fees_bps: 15n,
      },
      {...offer('free', '0.00079'), fees: []},
      {
        ...offer('raised', '0.00079'),
        fees: [
          {
            desc: 'Nexus',
            bps: 196n,
            amount: '0.0000294',
            coin: 'LTC',
            paid_by: 'APP',
          },
        ],
        fees_coin: 'LTC',
        fees_total: '0.0000294',
        fees_bps: 196n,
        nominal_fee_bps: 100n,
        fees_raised: true,
      },
    ]);

    expect(view.getByTestId('mbsx-offer-fee-fee')).toHaveTextContent(
      'Swap fee 0.15% (0.0015 LTC)',
    );
    expect(view.queryByTestId('mbsx-offer-fee-raised-fee')).toBeNull();
    expect(view.getByTestId('mbsx-offer-fee-raised-raised')).toHaveTextContent(
      'Raised from 1% because the amount is small',
    );
    expect(view.queryByText('Fee paid by provider')).toBeNull();
    fireEvent.press(view.getByTestId('mbsx-offer-fee-fee'));
    expect(view.getByText('Fee paid by provider')).toBeTruthy();
    expect(view.getByText('0.00000012 BTC')).toBeTruthy();
    expect(view.getByText('No swap fee')).toBeTruthy();
  });

  it('shows what an offer pays once a fee on what it receives is out', () => {
    const view = renderRequest(freshRates(), [
      {
        ...offer('spend', '0.00081005'),
        amount_receive_after_fees: '0.000806',
        fees: [
          {
            desc: 'Platform fee',
            bps: 50n,
            amount: '0.00000405',
            coin: 'BTC',
            paid_by: 'APP',
          },
        ],
        fees_coin: 'LTC',
        fees_total: '0.00000000',
        fees_receive_coin: 'BTC',
        fees_receive_total: '0.00000405',
        fees_bps: 50n,
      },
    ]);

    expect(view.getByTestId('mbsx-offer-fee-spend')).toHaveTextContent(
      'Swap fee 0.5% (0.00000405 BTC)',
    );
    expect(view.getByText('0.000806')).toBeTruthy();
    expect(view.queryByText('0.00081005')).toBeNull();
    fireEvent.press(view.getByTestId('mbsx-accept-spend'));
    expect(view.getByTestId('mbsx-accept-confirm')).toHaveTextContent(
      /Send 1 LTC for 0\.000806 BTC\./,
    );
    expect(view.queryByTestId('mbsx-accept-total')).toBeNull();
  });

  it('folds the fee breakdown under its total until tapped', () => {
    const view = renderRequest({}, [], {
      fees: [
        {desc: 'Nexus', bps: 50n, amount: '0.005'},
        {desc: 'BSX', bps: 50n, amount: '0.005'},
      ],
      fees_coin: 'LTC',
      fees_total: '0.01',
    });

    expect(view.getByTestId('mbsx-request-fees')).toHaveTextContent(
      /Total\s*1%\s*0\.01 LTC/,
    );
    expect(view.queryByText('Nexus')).toBeNull();
    expect(
      view.getByText(
        'Added to the LTC you send. The exact amount follows the offer you accept.',
      ),
    ).toBeTruthy();
    fireEvent.press(view.getByTestId('mbsx-request-fees'));
    expect(view.getByText('Nexus')).toBeTruthy();
    expect(view.getByText('BSX')).toBeTruthy();
  });

  it('holds Accept on a short lock time until the warning is tapped', () => {
    const bridged = (id: string, lock_time: bigint, short_lock: boolean) => ({
      ...offer(id, '0.00079'),
      kind: 'BRIDGED',
      lock_time,
      short_lock,
    });
    const view = renderRequest(freshRates(), [
      bridged('brief', 9000n, true),
      bridged('long', 172800n, false),
      {...bridged('untimed', 0n, true), lock_time: undefined},
    ]);

    expect(view.getByTestId('mbsx-offer-warning-untimed')).toHaveTextContent(
      /^This offer's lock time is short\. Keep your phone online/,
    );
    expect(view.getByTestId('mbsx-accept-untimed')).toBeDisabled();

    expect(view.getByTestId('mbsx-offer-warning-brief')).toHaveTextContent(
      "This offer's lock time is only 2.5 hours. Keep your phone online until the swap completes: if it stalls and your phone is offline that long, you could lose funds. Tap this warning to accept anyway.",
    );
    expect(view.getByTestId('mbsx-accept-brief')).toBeDisabled();
    expect(view.queryByTestId('mbsx-offer-warning-long')).toBeNull();
    expect(view.getByTestId('mbsx-accept-long')).toBeEnabled();

    fireEvent.press(view.getByTestId('mbsx-offer-warning-brief'));
    expect(view.getByTestId('mbsx-accept-brief')).toBeEnabled();
  });

  it('pins only the selected offer and clears its confirmation on cancel', () => {
    const view = renderRequest(freshRates());
    expect(view.queryByTestId('mbsx-footer')).toBeNull();
    fireEvent.press(view.getByTestId('mbsx-accept-fair'));
    const footer = view.getByTestId('mbsx-footer');
    expect(footer).toHaveTextContent(/Send 1 LTC for 0\.00079 BTC/);
    expect(footer).toContainElement(
      view.getByTestId('mbsx-accept-confirm-button'),
    );
    expect(view.getByTestId('mbsx-offer-fair')).not.toContainElement(footer);
    fireEvent.press(view.getByTestId('mbsx-accept-cancel'));
    expect(view.queryByTestId('mbsx-footer')).toBeNull();
    expect(view.getByTestId('mbsx-accept-low')).toBeDisabled();
  });

  it('stops at an offer withdrawn since it was picked', async () => {
    (acceptOffer as jest.Mock).mockClear();
    const view = renderRequest(freshRates());
    fireEvent.press(view.getByTestId('mbsx-accept-fair'));
    const before = (getRequestInfo as jest.Mock).mock.results[0].value;
    (getRequestInfo as jest.Mock).mockReturnValue({
      ...before,
      offers: before.offers.map((o: {id: string}) =>
        o.id === 'fair' ? {...o, state: 'REVOKED'} : o,
      ),
    });
    await act(async () => {
      fireEvent.press(view.getByTestId('mbsx-accept-confirm-button'));
    });
    await act(async () =>
      view.UNSAFE_getByType(PinModalContent).props.handleValidationSuccess(),
    );
    expect(acceptOffer).not.toHaveBeenCalled();
    expect(view.getByTestId('mbsx-accept-gone')).toHaveTextContent(
      'This offer is no longer available.',
    );
    expect(view.queryByTestId('mbsx-accept-confirm-button')).toBeNull();
  });

  it('accepts the displayed offer only once after wallet authorization', async () => {
    (acceptOffer as jest.Mock).mockClear();
    const view = renderRequest(freshRates());
    fireEvent.press(view.getByTestId('mbsx-accept-fair'));
    fireEvent.press(view.getByTestId('mbsx-accept-confirm-button'));
    expect(acceptOffer).not.toHaveBeenCalled();
    const challenge = view.UNSAFE_getByType(PinModalContent).props;
    await act(async () => {
      challenge.handleValidationSuccess();
      challenge.handleValidationSuccess();
    });
    expect(acceptOffer).toHaveBeenCalledTimes(1);
    expect(acceptOffer).toHaveBeenCalledWith('fair');
  });

  it('requires a new confirmation if the same offer changes while authenticating', async () => {
    (acceptOffer as jest.Mock).mockClear();
    const view = renderRequest(freshRates());
    fireEvent.press(view.getByTestId('mbsx-accept-fair'));
    fireEvent.press(view.getByTestId('mbsx-accept-confirm-button'));
    const before = (getRequestInfo as jest.Mock).mock.results.at(-1)?.value;
    (getRequestInfo as jest.Mock).mockReturnValue({
      ...before,
      offers: [offer('fair', '0.00071')],
    });
    await act(async () =>
      view.UNSAFE_getByType(PinModalContent).props.handleValidationSuccess(),
    );
    expect(acceptOffer).not.toHaveBeenCalled();
    expect(view.queryByTestId('mbsx-accept-confirm-button')).toBeNull();
  });

  it('ignores delayed authentication results after leaving the request', async () => {
    (acceptOffer as jest.Mock).mockClear();
    const view = renderRequest(freshRates());
    fireEvent.press(view.getByTestId('mbsx-accept-fair'));
    fireEvent.press(view.getByTestId('mbsx-accept-confirm-button'));
    const challenge = view.UNSAFE_getByType(PinModalContent).props;
    view.unmount();
    await act(async () => challenge.handleValidationSuccess());
    expect(acceptOffer).not.toHaveBeenCalled();
  });

  it('holds an offer no independent rate checks, and again when its warning changes', () => {
    const view = renderRequest();

    expect(view.getByTestId('mbsx-offer-warning-low')).toHaveTextContent(
      `${UNCHECKED_RATE} Tap this warning to accept anyway.`,
    );
    expect(view.getByTestId('mbsx-accept-low')).toBeDisabled();
    expect(view.getByTestId('mbsx-accept-fair')).toBeDisabled();
    fireEvent.press(view.getByTestId('mbsx-offer-warning-low'));
    expect(view.getByTestId('mbsx-accept-low')).toBeEnabled();

    view.setRates(freshRates());
    expect(view.getByTestId('mbsx-offer-warning-low')).toHaveTextContent(
      'You would receive 10% less than the CoinGecko rate. Tap this warning to accept anyway.',
    );
    expect(view.getByTestId('mbsx-accept-low')).toBeDisabled();
    expect(view.queryByTestId('mbsx-offer-warning-fair')).toBeNull();
    expect(view.getByTestId('mbsx-accept-fair')).toBeEnabled();
  });
});
