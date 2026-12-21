import React from 'react';
import {act, render} from '@testing-library/react-native';
import {configureStore, createSlice, PayloadAction} from '@reduxjs/toolkit';
import {Provider} from 'react-redux';

import {resumeIfNeeded} from '../../services/basicswap';
import {lndUp} from '../../services/basicswap/leases';
import mbsx from '../../reducers/basicswap';
import {isWalletRpcLive} from '../../reducers/lightning';
import MbsxResume from './MbsxResume';

jest.mock('../../services/basicswap', () => ({
  isRunning: jest.fn(() => true),
  resumeIfNeeded: jest.fn(),
}));
jest.mock('../../services/basicswap/leases', () => ({lndUp: jest.fn()}));
jest.mock('../../services/basicswap/notify', () => ({notifySwapProblem: jest.fn()}));
jest.mock('../../reducers/lightning', () => ({
  isWalletRpcReady: (state: string | null) =>
    state === 'RPC_ACTIVE' || state === 'SERVER_ACTIVE',
  isWalletRpcLive: jest.fn(() => true),
}));

const makeStore = (walletState: string) => {
  const lightning = createSlice({
    name: 'lightning',
    initialState: {lndActive: true, walletState},
    reducers: {
      changed(state, action: PayloadAction<string>) {
        state.walletState = action.payload;
      },
    },
  });
  const store = configureStore({reducer: {lightning: lightning.reducer, mbsx}});
  return {store, changed: lightning.actions.changed};
};

beforeEach(() => {
  jest.clearAllMocks();
  (isWalletRpcLive as jest.Mock).mockReturnValue(true);
});

it('does not ask lnd for leases before the wallet is unlocked', async () => {
  const {store} = makeStore('LOCKED');
  render(
    <Provider store={store}>
      <MbsxResume />
    </Provider>,
  );
  await act(async () => {});
  expect(lndUp).not.toHaveBeenCalled();
});

it('ignores an unlocked state left over from the previous launch', async () => {
  (isWalletRpcLive as jest.Mock).mockReturnValue(false);
  const {store} = makeStore('SERVER_ACTIVE');
  render(
    <Provider store={store}>
      <MbsxResume />
    </Provider>,
  );
  await act(async () => {});
  expect(lndUp).not.toHaveBeenCalled();
});

it('resumes a locked wallet when WalletKit becomes available', async () => {
  const {store, changed} = makeStore('LOCKED');
  (lndUp as jest.Mock).mockResolvedValueOnce(false).mockResolvedValue(true);
  let finish!: (resumed: boolean) => void;
  (resumeIfNeeded as jest.Mock)
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finish = resolve;
        }),
    )
    .mockResolvedValue(false);
  render(
    <Provider store={store}>
      <MbsxResume />
    </Provider>,
  );
  await act(async () => {});
  expect(lndUp).not.toHaveBeenCalled();

  // WalletKit not answering yet
  await act(async () => {
    store.dispatch(changed('RPC_ACTIVE'));
  });
  expect(lndUp).toHaveBeenCalledTimes(1);
  expect(resumeIfNeeded).not.toHaveBeenCalled();

  await act(async () => {
    store.dispatch(changed('SERVER_ACTIVE'));
  });
  expect(resumeIfNeeded).toHaveBeenCalledTimes(1);
  await act(async () => {
    finish(true);
  });
  expect(store.getState().mbsx.running).toBe(true);
});
