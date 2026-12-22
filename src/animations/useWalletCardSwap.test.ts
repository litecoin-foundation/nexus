import {act, renderHook} from '@testing-library/react-native';
import {withTiming} from 'react-native-reanimated';
import type {CanvasRef} from 'react-native-skia';

import {useWalletCardSwap} from './useWalletCardSwap';

jest.mock('react-native-skia', () => ({Skia: {gpu: {isAvailable: true}}}));
jest.mock('react-native-reanimated', () => ({
  useSharedValue: (value: number) => require('react').useRef({value}).current,
  runOnJS: (fn: () => void) => fn,
  withTiming: jest.fn((target: number) => target),
}));

const mount = () =>
  renderHook((tab: number) => useWalletCardSwap(tab), {initialProps: 0});
const fadeCompletion = () => jest.mocked(withTiming).mock.lastCall![2]!;
const canvas = (frames: {presented: number}) =>
  ({getStats: () => ({frames})}) as CanvasRef;

it('switches native content and Skia rows only after the outgoing fade completes', () => {
  const {result, rerender} = mount();
  const opacity = result.current.cardSwapOpacity;
  rerender(4);
  expect(result.current.displayedTab).toBe(0);
  expect(opacity.value).toBe(0);
  act(() => fadeCompletion()(true));
  expect(result.current.displayedTab).toBe(4);
  expect(result.current.cardSwapOpacity).toBe(opacity);
  expect(opacity.value).toBe(1);
  rerender(0);
  expect(result.current.displayedTab).toBe(4);
  act(() => fadeCompletion()(true));
  expect(result.current.displayedTab).toBe(0);
});

it('ignores cancelled fades and stale completions after a quick retarget', () => {
  const {result, rerender} = mount();
  rerender(1);
  const trade = fadeCompletion();
  rerender(5);
  const receive = fadeCompletion();
  act(() => trade(true));
  expect(result.current.displayedTab).toBe(0);
  act(() => receive(false));
  expect(result.current.displayedTab).toBe(0);
  rerender(0);
  expect(result.current.cardSwapOpacity.value).toBe(1);
});

it('keeps the incoming card hidden until its mounted canvases present', () => {
  const {result, rerender} = mount();
  rerender(4);
  const frames = {presented: 0};
  const attach = result.current.cardCanvas;
  attach(canvas(frames));
  const detachKeypad = attach(canvas({presented: 0}));
  act(() => fadeCompletion()(true));
  expect(result.current.displayedTab).toBe(4);
  expect(result.current.cardCanvas).toBe(attach);
  act(() => jest.advanceTimersByTime(700));
  expect(result.current.cardSwapOpacity.value).toBe(0);
  frames.presented++;
  act(() => jest.advanceTimersByTime(32));
  expect(result.current.cardSwapOpacity.value).toBe(0);
  detachKeypad?.();
  act(() => jest.advanceTimersByTime(32));
  expect(result.current.cardSwapOpacity.value).toBe(1);
});

it('starts the fade immediately for an already presented card', () => {
  const {result, rerender} = mount();
  rerender(1);
  result.current.cardCanvas(canvas({presented: 1}));
  act(() => fadeCompletion()(true));
  expect(withTiming).toHaveBeenLastCalledWith(1, {duration: 300});
  expect(result.current.cardSwapOpacity.value).toBe(1);
});

it('cancels the incoming frame check when switching to native Receive', () => {
  const {result, rerender} = mount();
  rerender(1);
  const frames = {presented: 0};
  const detach = result.current.cardCanvas(canvas(frames));
  act(() => fadeCompletion()(true));
  rerender(5);
  frames.presented++;
  act(() => jest.advanceTimersByTime(32));
  expect(result.current.cardSwapOpacity.value).toBe(0);
  detach?.();
  act(() => fadeCompletion()(true));
  expect(result.current.displayedTab).toBe(5);
  expect(result.current.cardSwapOpacity.value).toBe(1);
});

it('skips the fade if a stalled canvas cannot present', () => {
  const {result, rerender} = mount();
  rerender(4);
  result.current.cardCanvas(canvas({presented: 0}));
  act(() => fadeCompletion()(true));
  jest.mocked(withTiming).mockClear();
  act(() => jest.advanceTimersByTime(4000));
  expect(withTiming).not.toHaveBeenCalled();
  expect(result.current.cardSwapOpacity.value).toBe(1);
});
