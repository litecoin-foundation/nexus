import React from 'react';
import {StyleSheet, TouchableOpacity} from 'react-native';
import {act, fireEvent, render} from '@testing-library/react-native';
import {withSpring, type SharedValue} from 'react-native-reanimated';

import {LiquidGlassModalSurface} from './LiquidGlassModalSurface';
import LiquidGlassWalletModal from './LiquidGlassWalletModal';
import {useModalSnapshot} from './useModalSnapshot';

let mockGlassFrames = 0;
let mockRowFrames = 0;
let mockFinishClose: (finished: boolean) => void;
const mockRecordRows = jest.fn();
const mockRelease = jest.fn();
const mockClose = jest.fn();
const mockSnapshot = {isMounted: true, snapshot: {}, release: mockRelease};

jest.mock('./useModalSnapshot', () => ({
  useModalSnapshot: jest.fn(() => mockSnapshot),
}));
jest.mock('./LiquidGlassModalSurface', () => ({
  LiquidGlassModalSurface: ({canvasRef}: any) => {
    require('react').useImperativeHandle(canvasRef, () => ({
      getStats: () => ({frames: {presented: mockGlassFrames}}),
    }));
    return null;
  },
}));
jest.mock('react-native-skia', () => ({
  useCanvasRef: () => require('react').useRef(null),
  Canvas: ({ref, children}: any) => {
    const {useImperativeHandle, useLayoutEffect} = require('react');
    useImperativeHandle(ref, () => ({
      getStats: () => ({frames: {presented: mockRowFrames}}),
    }));
    useLayoutEffect(() => {
      mockRecordRows();
    }, [children]);
    return children;
  },
  Group: 'Group',
  Picture: 'Picture',
  Rect: 'Rect',
  Skia: {
    gpu: {isAvailable: true},
    XYWHRect: (x: number, y: number) => ({x, y}),
  },
}));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useSharedValue: (value: unknown) => require('react').useRef({value}).current,
  withSpring: jest.fn((target: number) => target),
  withTiming: (
    target: number,
    _: unknown,
    finish?: (finished: boolean) => void,
  ) => {
    if (finish) mockFinishClose = finish;
    return target;
  },
}));
jest.mock('react-native-gesture-handler', () => ({
  ...jest.requireActual('react-native-gesture-handler'),
  GestureDetector: ({children}: any) => children,
}));
jest.mock('@react-navigation/elements', () => ({useHeaderHeight: () => 64}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({t: (s: string) => s}),
}));
jest.mock('../GlassTxRows', () => ({SHEET_BACKGROUND: '#f7f7f7'}));
jest.mock('../GlassTxTitleRow', () => ({useGlassTxTitleElements: () => null}));
jest.mock('../glassTxRowOverlay', () => {
  const picture = {value: {}};
  return {
    useGlassTxRowOverlay: ({enabled}: {enabled: boolean}) => ({
      picture: enabled ? picture : null,
    }),
  };
});
jest.mock('../Tabs/WalletTab', () => 'WalletTab');
jest.mock('../../store/hooks', () => ({
  useAppSelector: (fn: (state: object) => unknown) =>
    fn({balance: {totalBalance: 0}}),
}));
jest.mock('../../reducers/settings', () => ({
  satsToSubunitSelector: () => () => 0,
}));
jest.mock('../../reducers/ticker', () => ({fiatValueSelector: () => () => 0}));
jest.mock('../../reducers/chart', () => ({
  chartPercentageChangeSelector: () => '0%',
}));

const presented = {value: false} as SharedValue<boolean>;
const offset = {value: 0} as SharedValue<number>;
const modal = (open: boolean, showTxRows = true, gapInPixels = 60) => (
  <LiquidGlassWalletModal
    isOpened={open}
    close={mockClose}
    gapInPixels={gapInPixels}
    mainSheetsTranslationY={offset}
    txListScrollY={offset}
    listHeaderOffset={offset}
    showTxRows={showTxRows}
    presented={presented}
  />
);
const tick = (ms = 32) =>
  act(() => {
    jest.advanceTimersByTime(ms);
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockGlassFrames = mockRowFrames = 0;
  presented.value = false;
});

it('waits for the visible wallet layers and retains the recording through a rapid reopen', () => {
  const view = render(modal(true));
  mockGlassFrames = 1;
  tick(1000);
  expect(presented.value).toBe(false);
  expect(withSpring).not.toHaveBeenCalled();
  mockRowFrames = 1;
  tick();
  expect(presented.value).toBe(true);
  view.rerender(modal(false));
  const finish = mockFinishClose;
  view.rerender(modal(true));
  act(() => finish(true));
  tick();
  expect(mockRelease).not.toHaveBeenCalled();
  expect(mockRecordRows).toHaveBeenCalledTimes(1);
  expect(presented.value).toBe(true);
  view.rerender(modal(false));
  act(() => mockFinishClose(true));
  expect(presented.value).toBe(false);
  expect(mockRelease).toHaveBeenCalledTimes(1);
});

it('waits only for glass on a native sheet and uses the header before pill measurement', () => {
  render(modal(true, false, 0));
  expect(jest.mocked(useModalSnapshot).mock.calls[0][3]).toMatchObject({
    x: 16,
    y: 68,
  });
  tick();
  expect(presented.value).toBe(false);
  mockGlassFrames = 1;
  tick();
  expect(presented.value).toBe(true);
  expect(mockRecordRows).not.toHaveBeenCalled();
});

it('uses the native fallback without motion if glass never presents', () => {
  mockRowFrames = 1;
  const view = render(modal(true));
  tick(2000);
  expect(presented.value).toBe(false);
  expect(view.UNSAFE_queryByType(LiquidGlassModalSurface)).not.toBeNull();
  tick(1100);
  expect(presented.value).toBe(true);
  expect(view.UNSAFE_queryByType(LiquidGlassModalSurface)).toBeNull();
  mockGlassFrames = 1;
  tick();
  expect(mockRecordRows).toHaveBeenCalledTimes(1);
  expect(withSpring).not.toHaveBeenCalled();
});

it('releases a close before the first presentation immediately', () => {
  const view = render(modal(true));
  tick();
  const card = view.UNSAFE_getByType(LiquidGlassModalSurface).parent!;
  expect(StyleSheet.flatten(card.props.style).pointerEvents).toBe('none');
  fireEvent.press(view.UNSAFE_getByType(TouchableOpacity));
  expect(mockClose).toHaveBeenCalledTimes(1);
  view.rerender(modal(false));
  expect(mockRelease).toHaveBeenCalledTimes(1);
  mockGlassFrames = mockRowFrames = 1;
  tick(3200);
  expect(presented.value).toBe(false);
  expect(withSpring).not.toHaveBeenCalled();
});

it('allows dismissal while the wallet snapshot is still pending', () => {
  jest.mocked(useModalSnapshot).mockReturnValueOnce({
    isMounted: false,
    snapshot: null,
    snapshotBounds: undefined,
    release: mockRelease,
  });
  const view = render(modal(true));
  fireEvent.press(view.UNSAFE_getByType(TouchableOpacity));
  expect(mockClose).toHaveBeenCalledTimes(1);
  expect(presented.value).toBe(false);
});

it('does not restart the entrance when the active sheet changes', () => {
  mockGlassFrames = mockRowFrames = 1;
  const view = render(modal(true, false));
  tick();
  const entrances = jest.mocked(withSpring).mock.calls.length;
  expect(entrances).toBeGreaterThan(0);
  view.rerender(modal(true));
  tick();
  const card = view.UNSAFE_getByType(LiquidGlassModalSurface).parent!;
  expect(StyleSheet.flatten(card.props.style).pointerEvents).toBe('auto');
  expect(withSpring).toHaveBeenCalledTimes(entrances);
});
