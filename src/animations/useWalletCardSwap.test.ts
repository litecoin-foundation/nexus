import {act, renderHook} from '@testing-library/react-native';
import {withTiming} from 'react-native-reanimated';

import {useWalletCardSwap} from './useWalletCardSwap';

jest.mock('react-native-reanimated', () => ({
  useSharedValue: (value: number) => require('react').useRef({value}).current,
  runOnJS: (fn: () => void) => fn,
  withTiming: jest.fn((target: number) => target),
}));

const mount = () =>
  renderHook((tab: number) => useWalletCardSwap(tab), {initialProps: 0});
const fadeCompletion = () => jest.mocked(withTiming).mock.lastCall![2]!;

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
