import React from 'react';
import {
  Dimensions,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
} from 'react-native';
import {fireEvent, render} from '@testing-library/react-native';
import {ScreenSizeContext} from '../../context/screenSize';
import {getTabBarBandHeight} from '../glassTabBarLayout';
import SwapFooter from './SwapFooter';
import SwapFields from './SwapFields';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({bottom: 34, left: 0, right: 0, top: 44}),
}));

const size = {
  height: 812,
  width: 375,
  isDeviceRotated: false,
  testDeviceHeaderHeight: 103,
};

const footer = (keyboardHeight: number, aboveTabs = false) => (
  <ScreenSizeContext.Provider value={size}>
    <SwapFooter aboveTabs={aboveTabs} keyboardHeight={keyboardHeight}>
      <Text>Save</Text>
    </SwapFooter>
  </ScreenSizeContext.Provider>
);

afterEach(() => jest.restoreAllMocks());

it('uses the full-screen safe area or the space already reserved for tabs', () => {
  const view = render(footer(0));
  const bottom = () =>
    StyleSheet.flatten(view.getByTestId('mbsx-footer').props.style)
      .paddingBottom;
  expect(bottom()).toBe(34);
  view.rerender(footer(0, true));
  const gap = bottom();
  expect(gap).toBeGreaterThan(0);
  expect(gap).toBeLessThan(34);
  view.rerender(footer(310, true));
  expect(bottom() + getTabBarBandHeight(size.height, 34)).toBeCloseTo(
    310 + gap,
  );
  view.rerender(footer(310));
  expect(bottom()).toBeCloseTo(310 + gap);
});

it('does not lift the button twice when Android resizes the window', () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const {height} = Dimensions.get('window');
  jest.spyOn(Keyboard, 'metrics').mockReturnValue({
    screenX: 0,
    screenY: height,
    height: 310,
    width: size.width,
  });
  const view = render(footer(310));
  expect(view.getByTestId('mbsx-footer')).toHaveStyle({paddingBottom: 12});
});

it('scrolls a covered input into view when the space above the footer shrinks', () => {
  const input = {
    measureLayout: jest.fn((_root, measured) => measured(0, 375, 240, 44)),
  } as unknown as ReturnType<typeof TextInput.State.currentlyFocusedInput>;
  jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(input);
  const view = render(
    <SwapFields>
      <TextInput />
    </SwapFields>,
  );
  const fields = view.getByTestId('mbsx-fields');
  const scrollTo = view.UNSAFE_getByType(ScrollView).instance.scrollTo;
  // The RN Jest scroll view does not attach the native content ref.
  fields.props.innerViewRef.current = {};
  const resize = (height: number) =>
    fireEvent(fields, 'layout', {nativeEvent: {layout: {height}}});
  resize(500);
  expect(scrollTo).not.toHaveBeenCalled();
  resize(300);
  expect(scrollTo).toHaveBeenCalledWith({y: 131, animated: true});
  fireEvent.scroll(fields, {nativeEvent: {contentOffset: {y: 131, x: 0}}});
  resize(310);
  expect(scrollTo).toHaveBeenCalledTimes(1);
});
