import React from 'react';
import {act, render} from '@testing-library/react-native';
import {cancelAnimation, withRepeat, withTiming} from 'react-native-reanimated';

import PasscodeInput, {PIN_OUTRO_MS, type PasscodeInputRef} from './index';

jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useSharedValue: (value: unknown) => require('react').useRef({value}).current,
  cancelAnimation: jest.fn(),
  withRepeat: jest.fn(value => value),
  withTiming: jest.fn(value => value),
}));

beforeEach(() => jest.clearAllMocks());

it('retains the typed, active and disabled boxes and wrong-PIN shake', () => {
  const ref = React.createRef<PasscodeInputRef>();
  const input = (activeDotIndex: number, pinInactive = false) => (
    <PasscodeInput
      ref={ref}
      dotsLength={6}
      activeDotIndex={activeDotIndex}
      pinInactive={pinInactive}
    />
  );
  const view = render(input(2));
  const states = () =>
    view.root
      .findAll(node => !!node.props.buttonState)
      .map(box => box.props.buttonState);
  expect(states()).toEqual([
    'used',
    'used',
    'active',
    'inactive',
    'inactive',
    'inactive',
  ]);
  view.rerender(input(6));
  expect(states()).toEqual(Array(6).fill('used'));
  act(() => ref.current?.playIncorrectAnimation());
  expect(withRepeat).toHaveBeenCalledWith(expect.anything(), 3, true);
  view.rerender(input(0, true));
  expect(states()).toEqual(Array(6).fill('disabled'));
  view.rerender(input(0));
  expect(states()[0]).toBe('active');
});

it('stops the unlock wave as its amplitude reaches zero, before the sheet handoff', () => {
  const props = {dotsLength: 6, activeDotIndex: 0, pinInactive: false};
  const view = render(<PasscodeInput {...props} unlockPhase="waiting" />);
  expect(view.root.findAllByProps({buttonState: 'used'})).toHaveLength(6);
  expect(withRepeat).toHaveBeenCalledWith(1, -1);
  jest.mocked(withTiming).mockClear();
  view.rerender(<PasscodeInput {...props} unlockPhase="outro" />);
  const timings = jest.mocked(withTiming).mock.calls;
  const [target, fade, finish] = timings[0];
  expect(target).toBe(0);
  expect(fade?.duration).toBeLessThan(PIN_OUTRO_MS);
  expect(withTiming).toHaveBeenCalledWith(
    1,
    expect.objectContaining({duration: PIN_OUTRO_MS}),
  );
  expect(cancelAnimation).not.toHaveBeenCalled();
  finish!(true);
  expect(cancelAnimation).toHaveBeenCalledTimes(1);
});
