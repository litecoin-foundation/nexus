import type {SwapTxn} from '../../services/basicswap/types';
import React from 'react';
import {Alert} from 'react-native';
import {act, fireEvent, render, waitFor} from '@testing-library/react-native';
import {Provider} from 'react-redux';
import {configureStore} from '@reduxjs/toolkit';

import {ScreenSizeContext} from '../../context/screenSize';
import SwapDetail from './SwapDetail';
import {abandonSwap, getSwapInfo, readConfig} from '../../services/basicswap';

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
jest.mock('../../services/basicswap/network', () => ({getNetwork: () => 'regtest'}));
jest.mock('../../utils/haptic', () => ({triggerLightFeedback: jest.fn()}));
jest.mock('../../components/Buttons/HeaderButton', () => () => null);
jest.mock('../../services/basicswap', () => ({
  abandonSwap: jest.fn(),
  getSwapInfo: jest.fn(),
  isGone: () => false,
  isTerminalState: (state: string) =>
    ['COMPLETED', 'ABANDONED', 'FAILED_REFUNDED'].includes(state),
  onMessage: () => ({remove: jest.fn()}),
  readConfig: jest.fn(),
  removeSwap: jest.fn(),
}));

const screenSize = {
  width: 375,
  height: 812,
  isDeviceRotated: false,
  testDeviceHeaderHeight: 103,
};

const renderSwap = async (
  showDebug: boolean,
  fundsAtRisk = false,
  txns?: SwapTxn[],
  extra: object = {},
) => {
  (readConfig as jest.Mock).mockResolvedValue({show_debug: showDebug});
  (getSwapInfo as jest.Mock).mockReturnValue({
    id: 's1',
    state: 'SCRIPT_COIN_LOCKED',
    created_at: '2026-10-08T00:00:00',
    coin_from: 'LTC',
    coin_to: 'BTC',
    amount_from: '1',
    amount_to: '0.0008',
    fee_rate_from: 1000n,
    fee_rate_to: 1000n,
    funds_at_risk: fundsAtRisk,
    txns,
    events: [],
    ...extra,
  });
  const store = configureStore({
    reducer: {
      mbsx: (state = {running: true}) => state,
    },
  });
  const view = render(
    <Provider store={store}>
      <ScreenSizeContext.Provider value={screenSize}>
        <SwapDetail
          navigation={
            {
              setOptions: jest.fn(),
              navigate: jest.fn(), popTo: jest.fn(),
              goBack: jest.fn(),
            } as any
          }
          route={{params: {swapId: 's1'}} as any}
        />
      </ScreenSizeContext.Provider>
    </Provider>,
  );
  await act(async () => {});
  return view;
};

describe('SwapDetail', () => {
  it('offers to abandon a swap in progress only when debug is shown', async () => {
    const hidden = await renderSwap(false);
    expect(hidden.queryByTestId('mbsx-abandon-swap')).toBeNull();
    hidden.unmount();

    const alert = jest.spyOn(Alert, 'alert');
    const {getByTestId} = await renderSwap(true);
    fireEvent.press(getByTestId('mbsx-abandon-swap'));
    const buttons = alert.mock.calls[0][2]!;
    const abandon = buttons.find(button => button.text === 'Abandon')!;
    await act(async () => {
      abandon.onPress!();
    });
    await waitFor(() => expect(abandonSwap).toHaveBeenCalledWith('s1'));
  });

  it('counts each tx against its target under one header', async () => {
    const {getByTestId, getAllByText} = await renderSwap(false, false, [
      {type: 'Lock A', txid: 'aa', confirms: 12n, confirms_needed: 2n},
      {type: 'Lock B', txid: 'bb', confirms: 7n, confirms_needed: 10n},
      {type: 'Lock B Spend', txid: 'cc', confirms: 0n, confirms_needed: 2n},
      {
        type: 'Lock A pre-Refund',
        txid: 'dd',
        confirms: 2n,
        confirms_needed: 2n,
      },
      {type: 'Lock A Spend', txid: 'ee', confirms_needed: 2n},
      {type: 'Mercy', txid: 'ff', confirms: 1n, confirms_needed: 2n},
    ]);
    expect(getAllByText('Confirmations')).toHaveLength(1);
    expect(getByTestId('mbsx-swap-txn-Lock A')).toHaveTextContent(
      'Lock A (LTC)12',
    );
    expect(getByTestId('mbsx-swap-txn-Lock B')).toHaveTextContent(
      'Lock B (BTC)7 of 10',
    );
    expect(getByTestId('mbsx-swap-txn-Lock B Spend')).toHaveTextContent(
      'Lock B Spend (BTC)0 of 2',
    );
    expect(getByTestId('mbsx-swap-txn-Lock A pre-Refund')).toHaveTextContent(
      'Lock A pre-Refund (LTC)2',
    );
    expect(getByTestId('mbsx-swap-txn-Lock A Spend')).toHaveTextContent(
      /^Lock A Spend \(LTC\)$/,
    );
    expect(getByTestId('mbsx-swap-txn-Mercy')).toHaveTextContent('Mercy1 of 2');
  });

  it('shows a tx id only once its row is tapped', async () => {
    const {getByTestId, queryByTestId} = await renderSwap(false, false, [
      {
        type: 'Lock A',
        txid: 'aa'.repeat(32),
        state: 'CONFIRMED',
        confirms: 1n,
        confirms_needed: 2n,
      },
    ]);
    expect(queryByTestId('mbsx-copy-txn-Lock A')).toBeNull();
    fireEvent.press(getByTestId('mbsx-swap-txn-Lock A'));
    expect(getByTestId('mbsx-copy-txn-Lock A')).toBeTruthy();
    expect(getByTestId('mbsx-swap-txn-state-Lock A')).toHaveTextContent(
      'CONFIRMED',
    );
    fireEvent.press(getByTestId('mbsx-swap-txn-Lock A'));
    expect(queryByTestId('mbsx-copy-txn-Lock A')).toBeNull();
  });

  it('moves a tx count on without a message from the module', async () => {
    const {getByTestId} = await renderSwap(false, false, [
      {type: 'Lock B', txid: 'bb', confirms: 7n, confirms_needed: 10n},
    ]);
    expect(getByTestId('mbsx-swap-txn-Lock B')).toHaveTextContent(
      'Lock B (BTC)7 of 10',
    );
    const shown =
      (getSwapInfo as jest.Mock).getMockImplementation()?.() ??
      (getSwapInfo as jest.Mock).mock.results[0].value;
    (getSwapInfo as jest.Mock).mockReturnValue({
      ...shown,
      txns: [{type: 'Lock B', txid: 'bb', confirms: 8n, confirms_needed: 10n}],
    });
    await waitFor(
      () =>
        expect(getByTestId('mbsx-swap-txn-Lock B')).toHaveTextContent(
          'Lock B (BTC)8 of 10',
        ),
      {timeout: 4000},
    );
  });

  it("names a private swap's provider and its warnings, or the swap server", async () => {
    const view = await renderSwap(false, false, [], {
      kind: 'PRIVATE',
      provider: {
        fingerprint: 'ab12 cd34 ef56 7890',
        label: 'Night Owl',
        listed: true,
        warnings: ['label_changed'],
      },
    });
    expect(view.getByTestId('mbsx-swap-provider')).toHaveTextContent(
      'Provider: Night Owl · ab12 cd34 ef56 7890',
    );
    expect(view.getByText('Its offer came under another name')).toBeTruthy();
    view.unmount();

    const own = await renderSwap(false, false, [], {kind: 'PRIVATE'});
    expect(own.getByTestId('mbsx-swap-provider')).toHaveTextContent(
      'Provider: Swap server',
    );
    own.unmount();

    const bridged = await renderSwap(false, false, [], {kind: 'BRIDGED'});
    expect(bridged.queryByTestId('mbsx-swap-provider')).toBeNull();
  });

  it('shows the address a finished swap paid out to', async () => {
    const view = await renderSwap(false, false, [], {
      state: 'COMPLETED',
      address_to: 'bcrt1qpayout',
    });
    expect(view.getByTestId('mbsx-receipt-address')).toBeTruthy();
    expect(view.getByText('bcrt1qpayout')).toBeTruthy();
  });

  it('offers Delete Swap once a swap has finished, completed included', async () => {
    const moving = await renderSwap(false, false, []);
    expect(moving.queryByTestId('mbsx-remove-swap')).toBeNull();
    moving.unmount();

    for (const state of ['COMPLETED', 'FAILED_REFUNDED']) {
      const view = await renderSwap(false, false, [], {state});
      expect(view.getByTestId('mbsx-remove-swap')).toBeTruthy();
      view.unmount();
    }
  });

  it('shows no transactions section before there are any', async () => {
    const {queryByText} = await renderSwap(false, false, []);
    expect(queryByText('Transactions')).toBeNull();
  });

  it('asks again before abandoning a swap with funds at risk', async () => {
    (abandonSwap as jest.Mock).mockClear();
    const alert = jest.spyOn(Alert, 'alert');
    alert.mockClear();
    const {getByTestId} = await renderSwap(true, true);
    fireEvent.press(getByTestId('mbsx-abandon-swap'));
    const confirm = (call: number) =>
      alert.mock.calls[call][2]!.find(button => button.text === 'Abandon')!;
    await act(async () => {
      confirm(0).onPress!();
    });
    expect(abandonSwap).not.toHaveBeenCalled();
    expect(alert.mock.calls[1][1]).toMatch(/^Funds are at risk/);
    await act(async () => {
      confirm(1).onPress!();
    });
    await waitFor(() => expect(abandonSwap).toHaveBeenCalledWith('s1'));
  });
});
