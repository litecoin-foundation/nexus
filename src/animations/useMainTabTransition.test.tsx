import React from 'react';
import {act, renderHook} from '@testing-library/react-native';
import {cancelAnimation, type SharedValue} from 'react-native-reanimated';

import {
  MainTabHeaderOriginContext,
  MainTabSlideContext,
  type TabSlide,
} from '../navigation/mainTabs';
import {TAB_OPEN, TAB_CLOSE, TAB_SWITCH} from './tabScreenTransitions';
import {useMainTabTransition} from './useMainTabTransition';

type Animation = {
  node: {value: number};
  from: number;
  to: number;
  config: {duration: number};
  complete?: (finished: boolean) => void;
};
const mockAnimations: Animation[] = [];

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: React.EffectCallback) =>
    require('react').useEffect(effect, [effect]),
}));
jest.mock('../components/glassChromeFeeds', () => ({
  useGlassWalletFeed: () => null,
}));
jest.mock('./useNewMainAnims', () => ({
  getFoldedTopHalfHeight: () => 500,
  getNewMainSheetPoints: () => ({}),
}));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  cancelAnimation: jest.fn(),
  runOnJS: (callback: (...args: unknown[]) => unknown) => callback,
  useAnimatedReaction: (
    prepare: () => boolean,
    react: (value: boolean, previous: boolean | null) => void,
  ) => {
    const hooks = require('react');
    const last = hooks.useRef(null);
    hooks.useEffect(() => {
      const next = prepare();
      react(next, last.current);
      last.current = next;
    });
  },
  interpolate: (value: number, input: number[], output: number[]) =>
    output[0] +
    Math.max(0, Math.min(1, (value - input[0]) / (input[1] - input[0]))) *
      (output[1] - output[0]),
  useSharedValue: (initial: number) => {
    const ref = require('react').useRef(null);
    if (!ref.current) {
      let value = initial;
      const node = {
        get value() {
          return value;
        },
        set value(next: any) {
          if (next?.animation) {
            mockAnimations.push({
              node,
              from: value,
              to: next.target,
              config: next.config,
              complete: next.complete,
            });
          } else value = next;
        },
      };
      ref.current = node;
    }
    return ref.current;
  },
  useDerivedValue: (calculate: () => number) => {
    const react = require('react');
    const callback = react.useRef(calculate);
    callback.current = calculate;
    return react.useMemo(
      () => ({
        get value() {
          return callback.current();
        },
      }),
      [],
    );
  },
  withTiming: (
    target: number,
    config: {duration: number},
    complete?: (finished: boolean) => void,
  ) => ({animation: true, target, config, complete}),
}));

beforeEach(() => {
  mockAnimations.length = 0;
  jest.clearAllMocks();
});

const mount = (
  origin: number | null,
  target = 170,
  slide: TabSlide | null = null,
  ready?: boolean,
) => {
  const onClosed = jest.fn();
  const hook = renderHook(
    (settled: boolean | undefined) =>
      useMainTabTransition(
        {value: target} as SharedValue<number>,
        onClosed,
        settled,
      ),
    {
      initialProps: ready,
      wrapper: ({children}) => (
        <MainTabHeaderOriginContext.Provider value={origin}>
          <MainTabSlideContext.Provider value={slide}>
            {children}
          </MainTabSlideContext.Provider>
        </MainTabHeaderOriginContext.Provider>
      ),
    },
  );
  return {
    ...hook,
    onClosed,
    setSlide: (next: TabSlide | null) => {
      slide = next;
      hook.rerender(ready);
    },
    setReady: (next: boolean) => {
      ready = next;
      hook.rerender(ready);
    },
  };
};
const closeAnimation = () =>
  mockAnimations.find(
    animation => animation.to === 1 && animation.config === TAB_CLOSE,
  )!;

it.each([
  [170, 220],
  [220, 170],
])(
  'travels from the visible %s-point tab header to %s on the search curve',
  (origin, target) => {
    const {result} = mount(origin, target);
    expect(mockAnimations).toHaveLength(1);
    expect(mockAnimations[0].config).toBe(TAB_SWITCH);
    expect(result.current.headerHeight.value).toBe(origin);
    expect(result.current.surfaceOpacity.value).toBe(1);
    act(() => {
      result.current.transition.value = 0.5;
    });
    expect(result.current.headerHeight.value).toBe(
      origin + (target - origin) * (1 - 0.5 ** 5),
    );
    act(() => {
      result.current.transition.value = 1;
    });
    expect(result.current.headerHeight.value).toBe(target);
  },
);

it('keeps the wallet header inactive on direct tab entry until a swipe back', () => {
  const {result, rerender} = mount(220);
  expect(result.current.ownsHeader).toBe(true);
  act(() => {
    result.current.transition.value = 1;
  });
  rerender(undefined);
  expect(result.current.ownsHeader).toBe(true);
  act(() => {
    result.current.transition.value = 0.3;
  });
  rerender(undefined);
  expect(result.current.ownsHeader).toBe(false);
});

it('reveals Wallet progressively before popping the outgoing route', () => {
  const {result, onClosed} = mount(null);
  expect(mockAnimations).toHaveLength(1);
  expect(mockAnimations[0].config).toBe(TAB_OPEN);
  act(() => {
    result.current.transition.value = 1;
  });
  act(() => result.current.close());
  const animation = closeAnimation();
  expect(result.current.surfaceOpacity.value).toBe(1);
  expect(result.current.headerHeight.value).toBe(170);
  act(() => {
    result.current.transition.value = 0.275;
    animation.node.value = 0.725;
  });
  expect(result.current.surfaceOpacity.value).toBeCloseTo(0.5);
  expect(result.current.headerHeight.value).toBe(500);
  expect(onClosed).not.toHaveBeenCalled();
  act(() => {
    result.current.transition.value = 0;
    animation.node.value = 1;
    animation.complete!(true);
  });
  expect(result.current.surfaceOpacity.value).toBe(0);
  expect(result.current.headerHeight.value).toBe(500);
  expect(onClosed).not.toHaveBeenCalled();
  act(() => jest.runOnlyPendingTimers());
  expect(onClosed).toHaveBeenCalledTimes(1);
});

it('returns to Wallet from the current height when interrupted halfway through entry', () => {
  const {result} = mount(220);
  act(() => {
    result.current.transition.value = 0.5;
  });
  const height = result.current.headerHeight.value;
  act(() => result.current.close());
  expect(result.current.headerHeight.value).toBe(height);
  act(() => {
    closeAnimation().node.value = 0.31;
  });
  expect(result.current.headerHeight.value).toBeCloseTo((height + 500) / 2);
});

it('ignores a queued animation completion after another tab unmounts the page', () => {
  const {result, unmount, onClosed} = mount(220);
  act(() => result.current.close());
  const animation = closeAnimation();
  unmount();
  act(() => {
    animation.complete!(true);
    jest.runOnlyPendingTimers();
  });
  expect(cancelAnimation).toHaveBeenCalledWith(result.current.transition);
  expect(onClosed).not.toHaveBeenCalled();
});

it('cancels a pending navigation frame when switching tabs after expansion finishes', () => {
  const {result, unmount, onClosed} = mount(220);
  act(() => result.current.close());
  act(() => closeAnimation().complete!(true));
  unmount();
  act(() => jest.runOnlyPendingTimers());
  expect(onClosed).not.toHaveBeenCalled();
});

it('expands toward the wallet when swiping back after arriving from the other tab', () => {
  const {result} = mount(220);
  const entry = mockAnimations.find(
    animation => animation.config === TAB_SWITCH,
  )!;
  act(() => {
    result.current.transition.value = 1;
    entry.complete!(true);
  });
  expect(result.current.headerHeight.value).toBe(170);
  act(() => {
    result.current.transition.value = 0.69;
  });
  expect(result.current.headerHeight.value).toBeCloseTo(335);
});

it('starts a slide only when the canvas has the same clock, then honours Back', () => {
  const {result, setSlide} = mount(220, 170, {target: 2});
  expect(mockAnimations).toHaveLength(0);
  setSlide({
    target: 2,
    progress: result.current.transition,
    height: result.current.headerHeight,
  });
  expect(mockAnimations).toHaveLength(1);
  const entry = mockAnimations[0];
  act(() => result.current.close());
  expect(closeAnimation()).toBeUndefined();
  act(() => {
    entry.node.value = 1;
    entry.complete!(true);
  });
  setSlide(null);
  expect(closeAnimation()).toBeDefined();
  expect(result.current.headerHeight.value).toBe(170);
});

it('holds a switch until the incoming page has finished mounting', () => {
  const {result, setSlide, setReady} = mount(220, 170, {target: 2}, false);
  setSlide({
    target: 2,
    progress: result.current.transition,
    height: result.current.headerHeight,
  });
  expect(mockAnimations).toHaveLength(0);
  expect(result.current.headerHeight.value).toBe(220);
  setReady(true);
  expect(mockAnimations).toHaveLength(1);
  expect(mockAnimations[0].config).toBe(TAB_SWITCH);
});

it('opens from Wallet immediately with the same duration as switching tabs and returning', () => {
  mount(null, 170, null, false);
  expect(mockAnimations).toHaveLength(1);
  const {duration} = mockAnimations[0].config;
  expect(duration).toBe(TAB_SWITCH.duration);
  expect(duration).toBe(TAB_CLOSE.duration);
});
