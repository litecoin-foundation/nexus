import React from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';
import {StyleSheet, Text} from 'react-native';
import {ScreenSizeContext} from '../../context/screenSize';
import {BUTTON_HEIGHT_RATIO} from '../ButtonsV2/BlueButtonV2';
import {getTabBarBandHeight} from '../glassTabBarLayout';
import {MainTabSlideContext} from '../../navigation/mainTabs';
import {useKeyboardHeight} from './useKeyboardHeight';
import SwapFormScrollView from './SwapFormScrollView';
import {SwapView, SwapText} from './SwapLayout';
import {SwapFormContext, type GlassSwapFeed} from '../glassChromeFeeds';

let mockFocused = true;
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => mockFocused,
}));
jest.mock('./useKeyboardHeight', () => ({useKeyboardHeight: jest.fn()}));
jest.mock('./ScanBanner', () => () => null);
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useAnimatedScrollHandler:
    ({onScroll}: {onScroll: (event: object) => void}) =>
    ({nativeEvent}: {nativeEvent: object}) =>
      onScroll(nativeEvent),
}));

const setRows = jest.fn();
const feed = {
  contentTop: {value: 0},
  viewportHeight: {value: 0},
  scrollY: {value: 0},
  picture: {value: null},
  offsetY: {value: 0},
  opacity: {value: 1},
  setRows,
} as unknown as NonNullable<GlassSwapFeed['form']>;

const size = {
  height: 812,
  width: 375,
  isDeviceRotated: false,
  testDeviceHeaderHeight: 103,
};

const form = (text = 'Review swap', leaving = false) => (
  <ScreenSizeContext.Provider value={size}>
    <MainTabSlideContext.Provider value={leaving ? {target: 1} : null}>
      <SwapFormContext.Provider value={feed}>
        <SwapFormScrollView action={<Text testID="submit">Continue</Text>}>
          <SwapView testID="card" style={styles.card}>
            <SwapText testID="label" style={styles.text}>
              {text}
            </SwapText>
          </SwapView>
        </SwapFormScrollView>
      </SwapFormContext.Provider>
    </MainTabSlideContext.Provider>
  </ScreenSizeContext.Provider>
);
const styles = StyleSheet.create({
  card: {backgroundColor: '#fff', borderRadius: 24},
  text: {fontSize: 16, color: '#333'},
});

const mount = () => {
  const view = render(form());
  const layout = (
    id: string,
    x: number,
    y: number,
    width: number,
    height: number,
  ) =>
    fireEvent(view.getByTestId(id), 'layout', {
      nativeEvent: {layout: {x, y, width, height}},
    });
  layout('mbsx-form', 0, 0, 390, 640);
  layout('mbsx-form-content', 0, 70, 390, 780);
  layout('card', 16, 550, 358, 96);
  layout('label', 16, 62, 100, 20);
  act(() => jest.advanceTimersByTime(32));
  return view;
};

beforeEach(() => {
  mockFocused = true;
  jest.useFakeTimers();
  jest.mocked(useKeyboardHeight).mockReturnValue(0);
  feed.scrollY.value = 0;
  setRows.mockClear();
});
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

it('keeps the action above the tabs while the entire form scrolls past it', () => {
  const view = mount();
  const scroll = view.getByTestId('mbsx-form');
  const action = view.getByTestId('mbsx-footer');
  expect(action).toContainElement(view.getByTestId('submit'));
  expect(scroll).not.toContainElement(action);
  const bottom = StyleSheet.flatten(action.props.style).bottom;
  expect(bottom).toBeGreaterThan(getTabBarBandHeight(size.height, 0));
  expect(scroll.props.contentContainerStyle.paddingBottom).toBeCloseTo(
    bottom + size.height * BUTTON_HEIGHT_RATIO,
  );
  fireEvent.scroll(scroll, {nativeEvent: {contentOffset: {x: 0, y: 140}}});
  expect(action).toHaveStyle({position: 'absolute', bottom});
});

it('keeps the action clear of the tab bar as the Shop header slides away', () => {
  const view = render(
    <SwapFormContext.Provider
      value={{...feed, offsetY: {...feed.offsetY, value: 35}}}>
      <SwapFormScrollView action={<Text>Continue</Text>} />
    </SwapFormContext.Provider>,
  );
  expect(view.getByTestId('mbsx-footer')).toHaveStyle({
    transform: [{translateY: -35}],
  });
});

it('hands off to native editing on iOS without adding another keyboard inset', () => {
  const view = mount();
  const props = () => view.getByTestId('mbsx-form').props;
  const {height} = size;
  const restingPadding = props().contentContainerStyle.paddingBottom;
  expect(restingPadding).toBeGreaterThan(getTabBarBandHeight(height, 0));
  jest.mocked(useKeyboardHeight).mockReturnValue(310);
  view.rerender(form());
  expect(setRows).toHaveBeenLastCalledWith([]);
  expect(props().automaticallyAdjustKeyboardInsets).toBe(true);
  expect(props().contentContainerStyle.paddingBottom).toBeCloseTo(
    restingPadding - getTabBarBandHeight(height, 0),
  );
  expect(
    StyleSheet.flatten(view.getByTestId('mbsx-footer').props.style).bottom,
  ).toBeGreaterThan(310);
  expect(StyleSheet.flatten(props().style).paddingBottom).toBeUndefined();
  expect(props().keyboardDismissMode).toBe('interactive');
  jest.mocked(useKeyboardHeight).mockReturnValue(0);
  view.rerender(form());
  act(() => jest.advanceTimersByTime(32));
  expect(setRows.mock.lastCall![0]).toHaveLength(1);
});

it('keeps the models in content coordinates when the native scroll view moves', () => {
  const view = mount();
  expect(feed.viewportHeight.value).toBe(640);
  expect(feed.contentTop.value).toBe(70);
  expect(setRows.mock.lastCall![0]).toMatchObject([
    {
      height: 646,
      parts: [
        {x: 16, y: 550, shape: {kind: 'box', radius: 24}},
        {x: 32, y: 612, shape: {kind: 'text', text: 'Review swap'}},
      ],
    },
  ]);
  fireEvent.scroll(view.getByTestId('mbsx-form'), {
    nativeEvent: {contentOffset: {x: 0, y: 187.5}},
  });
  expect(feed.scrollY.value).toBe(187.5);
  expect(setRows).toHaveBeenCalledTimes(1);
  view.rerender(form('Connecting…'));
  act(() => jest.advanceTimersByTime(32));
  expect(setRows.mock.lastCall![0][0].parts[1].shape.text).toBe('Connecting…');
  expect(setRows).toHaveBeenCalledTimes(2);
});

it('updates the live viewport and scan offset without recording the same form again', () => {
  const view = mount();
  fireEvent(view.getByTestId('mbsx-form'), 'layout', {
    nativeEvent: {layout: {x: 0, y: 0, width: 390, height: 582}},
  });
  fireEvent(view.getByTestId('mbsx-form-content'), 'layout', {
    nativeEvent: {layout: {x: 0, y: 112, width: 390, height: 780}},
  });
  view.rerender(form());
  act(() => jest.advanceTimersByTime(32));
  expect(feed.viewportHeight.value).toBe(582);
  expect(feed.contentTop.value).toBe(112);
  expect(setRows).toHaveBeenCalledTimes(1);
});

it('keeps the last form recording while Swaps leaves, then releases it on unmount', () => {
  const view = mount();
  mockFocused = false;
  view.rerender(form('Review swap', true));
  expect(setRows.mock.lastCall![0]).toHaveLength(1);
  view.unmount();
  expect(setRows).toHaveBeenLastCalledWith([]);
});
