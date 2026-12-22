import React from 'react';
import {act, render} from '@testing-library/react-native';
import {withDelay, type SharedValue} from 'react-native-reanimated';
import type {CanvasRef} from 'react-native-skia';

import MainIntroOverlay from './MainIntroOverlay';
import {WalletCanvasesContext} from './glassChromeFeeds';

jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  withDelay: jest.fn((_: number, target: number) => target),
  withTiming: (target: number) => target,
}));
jest.mock('./FoldedSkinView', () => () => null);
jest.mock('./GlassTxRows', () => ({SHEET_BACKGROUND: '#fff'}));
jest.mock('./GlassBottomSheet', () => ({SHEET_TOP_RADIUS_RATIO: 0.03}));
jest.mock('../animations/useNewMainAnims', () => ({
  getNewMainSheetPoints: () => ({FOLD_SHEET_POINT: 510}),
}));

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

const canvas = (presented: number) => ({
  current: {
    getStats: jest.fn(() => ({frames: {presented}})),
  } as unknown as CanvasRef,
});

const mount = (top: number, bottom: number) => {
  const canvases = {backdrop: canvas(top), rows: canvas(bottom)};
  const sheetOpacity = {value: 1} as SharedValue<number>;
  const view = render(
    <WalletCanvasesContext.Provider value={canvases}>
      <MainIntroOverlay online sheetOpacity={sheetOpacity} onDone={jest.fn()} />
    </WalletCanvasesContext.Provider>,
  );
  return {...view, canvases, sheetOpacity};
};

const advance = (ms: number) => {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
};
const delays = () => jest.mocked(withDelay).mock.calls.map(call => call[0]);

it('counts an early presentation towards the normal unlock timing', () => {
  const {canvases} = mount(1, 1);
  advance(32);
  const [top, sheet] = delays();
  expect(top).toBeGreaterThanOrEqual(168);
  expect(top).toBeLessThanOrEqual(200);
  expect(sheet - top).toBe(120);
  advance(1000);
  expect(canvases.backdrop.current.getStats).toHaveBeenCalledTimes(1);
});

it.each(['backdrop', 'rows'] as const)(
  'keeps the skin up until the %s canvas has presented',
  waiting => {
    const {canvases, sheetOpacity} = mount(1, 1);
    canvases[waiting] = canvas(0);
    advance(352);
    expect(withDelay).not.toHaveBeenCalled();
    expect(sheetOpacity.value).toBe(1);
    canvases[waiting] = canvas(1);
    advance(32);
    expect(delays()).toEqual([0, 120]);
    expect(sheetOpacity.value).toBe(0);
  },
);

it('bounds the wait if a surface never presents', () => {
  mount(1, 0);
  advance(592);
  expect(withDelay).not.toHaveBeenCalled();
  advance(32);
  expect(delays()).toEqual([0, 120]);
});

it('stops polling when the overlay leaves early', () => {
  const {unmount} = mount(0, 0);
  advance(64);
  unmount();
  advance(1000);
  expect(withDelay).not.toHaveBeenCalled();
});
