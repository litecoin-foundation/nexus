import React from 'react';
import {act, render, screen} from '@testing-library/react-native';
import {configureStore, createSlice} from '@reduxjs/toolkit';
import {Provider} from 'react-redux';

import '../../utils/i18n';
import {ScreenSizeContext} from '../../context/screenSize';
import {
  resetWalletSetupTrace,
  traceWalletSetup,
  traceWalletSetupFailure,
} from '../../utils/walletSetupTrace';
import WalletSetupStalled from './WalletSetupStalled';

jest.mock('react-native-nitro-lndltc', () => ({
  WalletState: {
    0: 'NON_EXISTING',
    1: 'LOCKED',
    NON_EXISTING: 0,
    LOCKED: 1,
  },
}));

const size = {
  height: 812,
  width: 375,
  isDeviceRotated: false,
  testDeviceHeaderHeight: 103,
};

const slice = (name: string, initialState: object) =>
  createSlice({name, initialState, reducers: {}}).reducer;

const renderStalled = (beingRecovered = false) => {
  const store = configureStore({
    reducer: {
      onboarding: slice('onboarding', {
        task: 'complete',
        beingRecovered,
        isOnboarded: false,
      }),
      lightning: slice('lightning', {lndActive: false, walletState: null}),
      settings: slice('settings', {
        litecoinBackend: 'electrum',
        torEnabled: false,
      }),
    },
  });
  return render(
    <Provider store={store}>
      <ScreenSizeContext.Provider value={size}>
        <WalletSetupStalled />
      </ScreenSizeContext.Provider>
    </Provider>,
  );
};

beforeEach(() => resetWalletSetupTrace());

it('says creation is slow and shows the step that failed', () => {
  traceWalletSetup('lnd config written');
  traceWalletSetupFailure('lnd start', new Error('lnd already started'));
  renderStalled();

  expect(
    screen.getByText(/Creating your new wallet is taking longer than usual/),
  ).toBeTruthy();
  const debug = screen.getByText(/lnd start failed: lnd already started/);
  expect(debug.props.children).toMatch(/lnd active no · wallet state none/);
  expect(debug.props.children).toMatch(/backend electrum · tor off/);
  expect(debug.props.children).toMatch(/lnd config written/);
});

it('says restoring when a seed is being recovered', () => {
  renderStalled(true);
  expect(screen.getByText(/Restoring your wallet is taking longer/)).toBeTruthy();
});

it('shows steps recorded after it appears', () => {
  renderStalled();
  act(() => traceWalletSetup('wallet state NON_EXISTING'));
  expect(screen.getByText(/wallet state NON_EXISTING/)).toBeTruthy();
});
