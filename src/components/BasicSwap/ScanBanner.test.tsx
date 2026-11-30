import React from 'react';
import {act, render} from '@testing-library/react-native';
import {Provider} from 'react-redux';
import {configureStore} from '@reduxjs/toolkit';

import mbsxReducer from '../../reducers/basicswap';
import ScanBanner from './ScanBanner';
import {getInfo} from '../../services/basicswap';

jest.mock('../../services/basicswap', () => ({
  getInfo: jest.fn(),
  onMessage: jest.fn(() => ({remove: jest.fn()})),
}));

const renderBanner = (running = true) => {
  const store = configureStore({reducer: {mbsx: mbsxReducer}});
  store.dispatch({type: 'mbsx/setRunning', payload: running});
  return render(
    <Provider store={store}>
      <ScanBanner />
    </Provider>,
  );
};

const info = (coins: Record<string, object>) => ({
  connected: true,
  coins: Object.fromEntries(
    Object.entries(coins).map(([coin, fields]) => [
      coin,
      {chain_height: 10, bridge_supported: true, ...fields},
    ]),
  ),
});

describe('ScanBanner', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows each coin scanning, by index or by block', () => {
    (getInfo as jest.Mock).mockReturnValue(
      info({
        LTC: {
          deposit_scan: {
            state: 'scanning',
            rescan: false,
            next_index: 4,
            to_index: 24,
          },
        },
        XMR: {
          scanned_height: 3000500,
          deposit_scan: {
            state: 'scanning',
            rescan: false,
            from_height: 3000000,
            to_height: 3001000,
          },
        },
        BTC: {},
      }),
    );
    const screen = renderBanner();
    expect(screen.getByText('Scanning for Litecoin Pay-ins')).toBeTruthy();
    expect(screen.getByTestId('scan-banner-detail-LTC').props.children).toBe(
      'Checking pay-in addresses. New Litecoin pay-ins wait until it finishes.',
    );
    expect(screen.getByText('Scanning for Monero Pay-ins')).toBeTruthy();
    expect(screen.getByTestId('scan-banner-detail-XMR').props.children).toBe(
      'Block 3,000,500 of 3,001,000. New Monero pay-ins wait until it finishes.',
    );
    expect(screen.queryByTestId('scan-banner-BTC')).toBeNull();
  });

  it('names each stage of a block scan and a rescan', () => {
    const stages: [object, number, string][] = [
      [
        {state: 'searching', from_height: -1},
        -1,
        'Finding the block to start from.',
      ],
      [
        {state: 'catching_up', from_height: 3000000, to_height: 3001000},
        2999000,
        'Checking earlier blocks for pay-ins found later. Block 2,999,000.',
      ],
      [
        {state: 'checking', from_height: 3000000, to_height: 3001000},
        -1,
        'Checking whether the outputs found are spent.',
      ],
      [
        {state: 'scanning', from_height: 3001000, to_height: 3000000},
        -1,
        'Starting.',
      ],
    ];
    for (const [scan, catchUp, text] of stages) {
      (getInfo as jest.Mock).mockReturnValue(
        info({
          XMR: {
            catch_up_height: catchUp,
            deposit_scan: {rescan: true, ...scan},
          },
        }),
      );
      const screen = renderBanner();
      expect(screen.getByText('Rescanning Monero Pay-ins')).toBeTruthy();
      expect(screen.getByTestId('scan-banner-detail-XMR').props.children).toBe(
        `${text} New Monero pay-ins wait until it finishes.`,
      );
      screen.unmount();
    }
  });

  it('goes once the scans finish, and shows nothing while stopped', () => {
    (getInfo as jest.Mock).mockReturnValue(
      info({LTC: {deposit_scan: {state: 'scanning'}}}),
    );
    const screen = renderBanner();
    expect(screen.getByTestId('scan-banner-LTC')).toBeTruthy();

    (getInfo as jest.Mock).mockReturnValue(info({LTC: {}}));
    act(() => {
      jest.advanceTimersByTime(2000);
    });
    expect(screen.queryByTestId('scan-banner-LTC')).toBeNull();
    screen.unmount();

    (getInfo as jest.Mock).mockReturnValue(
      info({LTC: {deposit_scan: {state: 'scanning'}}}),
    );
    expect(renderBanner(false).queryByTestId('scan-banner-LTC')).toBeNull();
  });
});
