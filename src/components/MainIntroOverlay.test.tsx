import React from 'react';
import {act, render} from '@testing-library/react-native';
import {withDelay, type SharedValue} from 'react-native-reanimated';
import type {CanvasRef} from 'react-native-skia';

import MainIntroOverlay from './MainIntroOverlay';
import {WalletCanvasesContext} from './glassChromeFeeds';

const mockGPU = {isAvailable: true};
jest.mock('react-native-skia', () => ({
  Skia: {
    get gpu() {
      return mockGPU;
    },
  },
}));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useSharedValue: (value: number) => require('react').useRef({value}).current,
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
  mockGPU.isAvailable = true;
});

afterEach(() => {
  jest.useRealTimers();
});

const canvas = (presented: number | null) =>
  presented === null
    ? null
    : ({
        getStats: jest.fn(() => ({frames: {presented}})),
      } as unknown as CanvasRef);

const mount = (top: number, bottom: number | null, animate = true) => {
  const canvases = {
    backdrop: {current: canvas(top)},
    rows: {current: canvas(bottom)},
  };
  const sheetOpacity = {value: 1} as SharedValue<number>;
  const onDone = jest.fn();
  const view = render(
    <WalletCanvasesContext.Provider value={canvases}>
      <MainIntroOverlay
        online
        animate={animate}
        sheetOpacity={sheetOpacity}
        onDone={onDone}
      />
    </WalletCanvasesContext.Provider>,
  );
  return {...view, canvases, sheetOpacity, onDone};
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
  expect(canvases.backdrop.current?.getStats).toHaveBeenCalledTimes(1);
});

it.each(['backdrop', 'rows'] as const)(
  'keeps the skin up until the %s canvas has presented',
  waiting => {
    const {canvases, sheetOpacity, onDone} =
      waiting === 'backdrop' ? mount(0, 1) : mount(1, 0);
    advance(1200);
    expect(withDelay).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    expect(sheetOpacity.value).toBe(1);
    canvases[waiting].current = canvas(1);
    advance(32);
    expect(delays()).toEqual([0, 120]);
    expect(sheetOpacity.value).toBe(0);
  },
);

it('waits for the rows canvas to mount and present', () => {
  const {canvases} = mount(1, null);
  advance(64);
  canvases.rows.current = canvas(0);
  advance(64);
  expect(withDelay).not.toHaveBeenCalled();
  canvases.rows.current = canvas(1);
  advance(32);
  expect(delays()).toHaveLength(2);
});

it('releases the wallet without animating when a surface never presents', () => {
  const {canvases, sheetOpacity, onDone} = mount(1, 0);
  advance(3200);
  expect(sheetOpacity.value).toBe(0);
  expect(onDone).toHaveBeenCalledTimes(1);
  canvases.rows.current = canvas(1);
  advance(32);
  expect(withDelay).not.toHaveBeenCalled();
});

it('skips the reveal if Skia cannot render', () => {
  mockGPU.isAvailable = false;
  const {sheetOpacity, onDone} = mount(0, 0);
  advance(32);
  expect(withDelay).not.toHaveBeenCalled();
  expect(sheetOpacity.value).toBe(0);
  expect(onDone).toHaveBeenCalledTimes(1);
});

it('cannot block the wallet outside the chrome provider', () => {
  const sheetOpacity = {value: 1} as SharedValue<number>;
  const onDone = jest.fn();
  render(
    <MainIntroOverlay online sheetOpacity={sheetOpacity} onDone={onDone} />,
  );
  expect(withDelay).not.toHaveBeenCalled();
  expect(sheetOpacity.value).toBe(0);
  expect(onDone).toHaveBeenCalledTimes(1);
});

it('stops polling when the overlay leaves early', () => {
  const {unmount, onDone} = mount(0, 0);
  advance(64);
  unmount();
  advance(3200);
  expect(withDelay).not.toHaveBeenCalled();
  expect(onDone).not.toHaveBeenCalled();
});

it('holds a cold payment link under the cover but skips the fade', () => {
  const {canvases, sheetOpacity, onDone} = mount(1, 0, false);
  advance(800);
  expect(sheetOpacity.value).toBe(1);
  expect(onDone).not.toHaveBeenCalled();
  canvases.rows.current = canvas(1);
  advance(32);
  expect(sheetOpacity.value).toBe(0);
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(withDelay).not.toHaveBeenCalled();
});
