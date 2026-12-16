import React from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';
import {StyleSheet} from 'react-native';
import {useKeyboardHeight} from './useKeyboardHeight';
import SwapFormScrollView from './SwapFormScrollView';
import {SwapView, SwapText} from './SwapLayout';
import {SwapFormContext, type GlassSwapFeed} from '../glassChromeFeeds';

jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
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
  rows: [],
  setRows,
} as unknown as NonNullable<GlassSwapFeed['form']>;

const form = (text = 'Review swap') => (
  <SwapFormContext.Provider value={feed}>
    <SwapFormScrollView>
      <SwapView testID="card" style={styles.card}>
        <SwapText testID="label" style={styles.text}>
          {text}
        </SwapText>
      </SwapView>
    </SwapFormScrollView>
  </SwapFormContext.Provider>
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
  jest.useFakeTimers();
  jest.mocked(useKeyboardHeight).mockReturnValue(0);
  feed.scrollY.value = 0;
  setRows.mockClear();
});
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

it('hands off to native editing on iOS without adding another keyboard inset', () => {
  const view = mount();
  const props = () => view.getByTestId('mbsx-form').props;
  expect(props().contentContainerStyle.paddingBottom).toBeGreaterThan(0);
  jest.mocked(useKeyboardHeight).mockReturnValue(310);
  view.rerender(form());
  expect(setRows).toHaveBeenLastCalledWith([]);
  expect(props().automaticallyAdjustKeyboardInsets).toBe(true);
  expect(props().contentContainerStyle.paddingBottom).toBe(0);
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
