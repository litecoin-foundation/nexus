import React from 'react';
import {act, renderHook, waitFor} from '@testing-library/react-native';
import {configureStore} from '@reduxjs/toolkit';
import {Provider} from 'react-redux';

import mbsx from '../../reducers/basicswap';
import {consentDue} from '../../services/basicswap/consent';
import {
  start,
  mountSection,
  reconcileNow,
  startAutoRemover,
} from '../../services/basicswap';
import {useSwapSession} from './useSwapSession';

jest.mock('../../services/basicswap/consent', () => ({consentDue: jest.fn()}));
jest.mock('../../services/basicswap/rates', () => ({
  startRateFetcher: jest.fn(() => jest.fn()),
}));
jest.mock('../../services/basicswap', () => ({
  start: jest.fn(() => Promise.resolve()),
  mountSection: jest.fn(),
  reconcileNow: jest.fn(() => Promise.resolve()),
  startAutoRemover: jest.fn(),
  getInfo: jest.fn(() => null),
  onStartup: jest.fn(() => ({remove: jest.fn()})),
  onMessage: jest.fn(() => ({remove: jest.fn()})),
  onBridgeState: jest.fn(() => ({remove: jest.fn()})),
}));

const leave = jest.fn(() => Promise.resolve(true));
const stopRemover = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(consentDue).mockResolvedValue(true);
  jest.mocked(mountSection).mockReturnValue(leave);
  jest.mocked(startAutoRemover).mockReturnValue(stopRemover);
});

const mountSession = () => {
  const store = configureStore({
    reducer: {
      mbsx,
      settings: () => ({torEnabled: true}),
    },
  });
  const hook = renderHook(useSwapSession, {
    wrapper: ({children}) => <Provider store={store}>{children}</Provider>,
  });
  return {...hook, store};
};

it('waits for agreement, then starts once and releases the session on exit', async () => {
  const session = mountSession();
  await waitFor(() => expect(session.result.current.checkedConsent).toBe(true));
  expect(session.store.getState().mbsx.consentDue).toBe(true);
  expect(start).not.toHaveBeenCalled();
  expect(startAutoRemover).not.toHaveBeenCalled();

  jest.mocked(consentDue).mockResolvedValue(false);
  act(() => session.result.current.retry());
  await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
  expect(start).toHaveBeenCalledWith(true);
  expect(session.store.getState().mbsx.consentDue).toBe(false);
  await waitFor(() => expect(reconcileNow).toHaveBeenCalledTimes(1));
  expect(startAutoRemover).toHaveBeenCalledTimes(1);

  session.unmount();
  await act(async () => {});
  expect(leave).toHaveBeenCalledTimes(1);
  expect(stopRemover).toHaveBeenCalledTimes(1);
});

it('releases the form while the engine is still starting after consent', async () => {
  let finish!: () => void;
  jest.mocked(start).mockReturnValueOnce(
    new Promise(resolve => {
      finish = resolve;
    }),
  );
  const session = mountSession();
  await waitFor(() =>
    expect(session.store.getState().mbsx.consentDue).toBe(true),
  );
  jest.mocked(consentDue).mockResolvedValue(false);
  act(() => session.result.current.retry());
  await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
  expect(session.result.current.checkedConsent).toBe(true);
  expect(session.store.getState().mbsx.consentDue).toBe(false);
  expect(session.store.getState().mbsx.running).toBe(false);
  await act(async () => finish());
  expect(session.store.getState().mbsx.running).toBe(true);
});

it('cannot start or publish consent results after the tab has unmounted', async () => {
  let complete!: (due: boolean) => void;
  jest.mocked(consentDue).mockReturnValueOnce(
    new Promise(resolve => {
      complete = resolve;
    }),
  );
  const session = mountSession();
  session.unmount();
  await act(async () => complete(false));
  expect(start).not.toHaveBeenCalled();
});
