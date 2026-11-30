import React from 'react';
import {act, render} from '@testing-library/react-native';
import {configureStore, createSlice, PayloadAction} from '@reduxjs/toolkit';
import {Provider} from 'react-redux';

import {resumeIfNeeded} from '../../services/basicswap';
import {lndUp} from '../../services/basicswap/leases';
import mbsx from '../../reducers/basicswap';
import MbsxResume from './MbsxResume';

jest.mock('../../services/basicswap', () => ({
  isRunning: jest.fn(() => true),
  resumeIfNeeded: jest.fn(),
}));
jest.mock('../../services/basicswap/leases', () => ({lndUp: jest.fn()}));
jest.mock('../../services/basicswap/notify', () => ({notifySwapProblem: jest.fn()}));

it('resumes a locked wallet when WalletKit becomes available', async () => {
  const lightning = createSlice({
    name: 'lightning',
    initialState: {lndActive: true, walletState: 'LOCKED'},
    reducers: {
      changed(state, action: PayloadAction<string>) {
        state.walletState = action.payload;
      },
    },
  });
  const store = configureStore({reducer: {lightning: lightning.reducer, mbsx}});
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
  expect(resumeIfNeeded).not.toHaveBeenCalled();

  await act(async () => {
    store.dispatch(lightning.actions.changed('RPC_ACTIVE'));
  });
  expect(resumeIfNeeded).toHaveBeenCalledTimes(1);
  await act(async () => {
    store.dispatch(lightning.actions.changed('SERVER_ACTIVE'));
  });
  await act(async () => {
    finish(true);
  });
  expect(store.getState().mbsx.running).toBe(true);
});
