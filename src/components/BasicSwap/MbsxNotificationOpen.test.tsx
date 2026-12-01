import React from 'react';
import {AppState, type AppStateStatus} from 'react-native';
import {act, renderAsync} from '@testing-library/react-native';
import notifee, {Event, EventType} from '@notifee/react-native';
import * as RNFS from '@dr.pogodin/react-native-fs';

import {navigationRef} from '../../navigation/NavigationService';
import {handleSwapNotificationPress} from '../../services/basicswap/notificationPress';
import MbsxNotificationOpen from './MbsxNotificationOpen';

jest.mock('@notifee/react-native', () => ({
  __esModule: true,
  default: {onForegroundEvent: jest.fn(), getInitialNotification: jest.fn()},
  EventType: {PRESS: 1, DELIVERED: 3},
}));
jest.mock('@dr.pogodin/react-native-fs', () => ({
  exists: jest.fn(),
  readFile: jest.fn(),
  writeFile: jest.fn(),
  unlink: jest.fn(),
}));
jest.mock('../../services/basicswap/config', () => ({MBSX_DATA_DIR: '/swaps'}));
jest.mock('../../navigation/NavigationService', () => ({
  navigationRef: {
    isReady: jest.fn(),
    getRootState: jest.fn(),
    getCurrentRoute: jest.fn(),
    navigate: jest.fn(),
    addListener: jest.fn(),
  },
}));

const pendingPath = '/swaps/pending-notification';
const files = new Map<string, string>();
const press = (swapId: string): Event => ({
  type: EventType.PRESS,
  detail: {notification: {data: {swapId}}},
});
const nav = jest.mocked(navigationRef);
let onState: () => void;
let onActive: (state: AppStateStatus) => void;
let onForeground: (event: Event) => void;
let current: {name: string; params?: {swapId: string}};

beforeEach(() => {
  jest.clearAllMocks();
  files.clear();
  files.set('/swaps', '');
  current = {name: 'NewMain'};
  (RNFS.exists as jest.Mock).mockImplementation(async path => files.has(path));
  (RNFS.readFile as jest.Mock).mockImplementation(async path =>
    files.get(path),
  );
  (RNFS.writeFile as jest.Mock).mockImplementation(async (path, value) => {
    files.set(path, value);
  });
  (RNFS.unlink as jest.Mock).mockImplementation(async path => {
    files.delete(path);
  });
  (notifee.getInitialNotification as jest.Mock).mockResolvedValue(null);
  (notifee.onForegroundEvent as jest.Mock).mockImplementation(listener => {
    onForeground = listener;
    return () => {};
  });
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
    onActive = listener;
    return {remove: jest.fn()};
  });
  nav.isReady.mockReturnValue(true);
  (nav.getRootState as jest.Mock).mockReturnValue({
    routes: [{name: 'NewWalletStack'}],
  });
  (nav.getCurrentRoute as jest.Mock).mockImplementation(() => current);
  (nav.navigate as jest.Mock).mockImplementation((_, route) => {
    current = {name: route.params.params.screen, params: route.params.params.params};
  });
  (nav.addListener as jest.Mock).mockImplementation((_, listener) => {
    onState = listener;
    return () => {};
  });
});

afterEach(() => jest.restoreAllMocks());

it('keeps a background tap through process startup and unlock, then consumes it once', async () => {
  await handleSwapNotificationPress(press('swap-a'));
  expect(files.get(pendingPath)).toBe('swap-a');
  (nav.getRootState as jest.Mock).mockReturnValueOnce({
    routes: [{name: 'Auth'}],
  });
  await renderAsync(<MbsxNotificationOpen />);
  expect(nav.navigate).not.toHaveBeenCalled();
  expect(files.get(pendingPath)).toBe('swap-a');
  await act(async () => {
    onState();
  });
  expect(current).toEqual({name: 'SwapDetail', params: {swapId: 'swap-a'}});
  expect(files.has(pendingPath)).toBe(false);
  await act(async () => {
    onActive('active');
  });
  expect(nav.navigate).toHaveBeenCalledTimes(1);
});

it('waits for a backgrounded running wallet and honors the most recent tap', async () => {
  await renderAsync(<MbsxNotificationOpen />);
  AppState.currentState = 'background';
  await act(async () => {
    await Promise.all([
      handleSwapNotificationPress(press('first')),
      handleSwapNotificationPress(press('second')),
    ]);
  });
  expect(nav.navigate).not.toHaveBeenCalled();
  expect(files.get(pendingPath)).toBe('second');
  AppState.currentState = 'active';
  await act(async () => {
    onActive('active');
  });
  expect(current.params?.swapId).toBe('second');
  expect(files.has(pendingPath)).toBe(false);
});

it('handles cold and foreground taps without reopening the current swap', async () => {
  (notifee.getInitialNotification as jest.Mock).mockResolvedValue({
    notification: {data: {swapId: 'cold'}},
  });
  await renderAsync(<MbsxNotificationOpen />);
  expect(current.params?.swapId).toBe('cold');
  await act(async () => {
    await onForeground(press('cold'));
  });
  expect(nav.navigate).toHaveBeenCalledTimes(1);
  await act(async () => {
    await onForeground(press('other'));
  });
  expect(current.params?.swapId).toBe('other');
  expect(nav.navigate).toHaveBeenCalledTimes(2);
});

it('ignores unrelated events and never recreates a wiped swap directory', async () => {
  await handleSwapNotificationPress({
    ...press('unused'),
    type: EventType.DELIVERED,
  });
  await handleSwapNotificationPress({type: EventType.PRESS, detail: {}});
  files.delete('/swaps');
  await handleSwapNotificationPress(press('stale'));
  expect(RNFS.writeFile).not.toHaveBeenCalled();
});
