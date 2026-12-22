import React from 'react';
import {StyleSheet} from 'react-native';
import {fireEvent, render} from '@testing-library/react-native';
import type {SharedValue} from 'react-native-reanimated';

import GlassTabSelector from './GlassTabSelector';
import {ScreenSizeContext} from '../context/screenSize';

jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  interpolate: (x: number, [lo, hi]: number[], [start, end]: number[]) =>
    start + (end - start) * Math.min(1, Math.max(0, (x - lo) / (hi - lo))),
}));
jest.mock('react-native-gesture-handler', () => ({
  ...jest.requireActual('react-native-gesture-handler'),
  GestureDetector: ({children}: any) => children,
}));
jest.mock(
  './TranslateText',
  () =>
    ({textKey}: {textKey: string}) =>
      require('react').createElement(require('react-native').Text, {}, textKey),
);
jest.mock('./GlassBottomSheet.tsx', () => ({SHEET_TOP_RADIUS_RATIO: 0.03}));
jest.mock('./glassTopHalfLayout', () => ({
  GLASS_TAB_BUTTON_HEIGHT_RATIO: 0.057,
  GLASS_TAB_CLUSTER_HEIGHT_RATIO: 0.09,
  getGlassTopHalfRhythm: () => ({
    foldedClusterTopOffset: -60,
    unfoldedClusterTopOffset: -80,
  }),
}));

const screen = {
  width: 375,
  height: 667,
  isDeviceRotated: false,
  testDeviceHeaderHeight: 0,
};

it('moves all hit targets with the row and keeps Sell untappable until the split', () => {
  const onPressTab = jest.fn();
  const selector = (progress: number, online = true) => {
    const sheetY = {
      value: screen.height * (0.5 - 0.22 * progress),
    } as SharedValue<number>;
    return (
      <ScreenSizeContext.Provider value={screen}>
        <GlassTabSelector
          mainSheetsTranslationY={sheetY}
          mainSheetsTranslationYStart={sheetY}
          folded={progress === 0}
          foldUnfold={jest.fn()}
          activeTab={0}
          onPressTab={onPressTab}
          isInternetReachable={online}
        />
      </ScreenSizeContext.Provider>
    );
  };
  const view = render(selector(0));
  const press = (name: string) => fireEvent.press(view.getAllByText(name)[0]);
  const rowY = () =>
    StyleSheet.flatten(view.root.props.style).transform[0].translateY;
  expect(rowY()).toBeCloseTo(0.5 * screen.height - 60);
  press('trade');
  press('send');
  press('receive');
  view.rerender(selector(0.87));
  expect(rowY()).toBeCloseTo(
    (0.5 - 0.22 * 0.87) * screen.height - 60 - 20 * 0.87,
  );
  press('sell');
  expect(onPressTab.mock.calls).toEqual([[1], [4], [5]]);
  view.rerender(selector(1));
  expect(rowY()).toBeCloseTo(0.28 * screen.height - 80);
  press('sell');
  expect(onPressTab).toHaveBeenLastCalledWith(2);
  onPressTab.mockClear();
  view.rerender(selector(1, false));
  press('trade');
  press('sell');
  press('send');
  press('receive');
  expect(onPressTab.mock.calls).toEqual([[5]]);
});
