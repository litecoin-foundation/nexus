import React from 'react';
import {render} from '@testing-library/react-native';

import GlassChrome from './GlassChrome';
import LiquidGlassTabBar from './LiquidGlassTabBar';
import {useGlassChromeFeeds} from './glassChromeFeeds';
import {selectMainTab} from '../navigation/mainTabs';

jest.mock('./LiquidGlassTabBar', () => jest.fn(() => null));
jest.mock('./glassChromeFeeds', () => ({useGlassChromeFeeds: jest.fn()}));
jest.mock('../store/hooks', () => ({useAppSelector: () => true}));
jest.mock('../navigation/mainTabs', () => ({
  ...jest.requireActual('../navigation/mainTabs'),
  selectMainTab: jest.fn(),
}));

const navigation = {dispatch: jest.fn()};
const shared = (value = 0) => ({value});
const bar = () => jest.mocked(LiquidGlassTabBar).mock.lastCall![0];
const wallet = {
  activeSheet: 4,
  onSelectSection: jest.fn(),
  barSuppressed: true,
};
const swap = {
  canvasActive: true,
  transition: shared(1),
  headerHeight: shared(170),
  onSelectSection: jest.fn(),
};
const shop = {
  canvasActive: true,
  drawerOpen: false,
  transition: shared(1),
  scrollY: shared(),
  headerHeight: shared(220),
  onSelectSection: jest.fn(),
};

beforeEach(() => jest.clearAllMocks());

it('selects Swaps and keeps the shared bar available above a wallet card', () => {
  jest
    .mocked(useGlassChromeFeeds)
    .mockReturnValue({wallet, swap, shop, search: null} as any);
  const view = render(
    <GlassChrome navigation={navigation} routeName="NexusSwap" />,
  );
  expect(bar().activeIndex).toBe(2);
  expect(bar().activeSheet).toBe(0);
  expect(bar().showSwap).toBe(true);
  expect(bar().showShop).toBe(false);
  expect(bar().showWallet).toBe(false);
  expect(view.toJSON()).toMatchObject({
    props: {pointerEvents: 'box-none', 'aria-hidden': false},
  });
  bar().onSelectSection(1);
  expect(selectMainTab).toHaveBeenCalledWith(navigation, 1, 170);
  bar().onSelectSection(0);
  expect(swap.onSelectSection).toHaveBeenCalledWith(0);
});

it('keeps Swaps selected while its inline agreement is being shown', () => {
  jest
    .mocked(useGlassChromeFeeds)
    .mockReturnValue({wallet, swap: null, shop: null, search: null} as any);
  render(<GlassChrome navigation={navigation} routeName="NexusSwap" />);
  expect(bar().activeIndex).toBe(2);
  bar().onSelectSection(1);
  expect(selectMainTab).toHaveBeenCalledWith(navigation, 1, undefined);
});

it('captures the visible header height when switching during an animation', () => {
  const movingSwap = {...swap, headerHeight: shared(170)};
  jest.mocked(useGlassChromeFeeds).mockReturnValue({
    wallet,
    swap: movingSwap,
    shop: null,
    search: null,
  } as any);
  render(<GlassChrome navigation={navigation} routeName="NexusSwap" />);
  movingSwap.headerHeight.value = 206;
  bar().onSelectSection(1);
  expect(selectMainTab).toHaveBeenCalledWith(navigation, 1, 206);
});

it('returns a visible bar after a swap notification interrupts transaction search', () => {
  jest.mocked(useGlassChromeFeeds).mockReturnValue({
    wallet: {...wallet, barSuppressed: false},
    swap,
    shop: null,
    search: {presented: true, transition: shared(1)},
  } as any);
  const view = render(
    <GlassChrome navigation={navigation} routeName="NexusSwap" />,
  );
  expect(view.toJSON()).toMatchObject({
    props: {
      style: expect.arrayContaining([expect.objectContaining({opacity: 1})]),
    },
  });
  jest.mocked(useGlassChromeFeeds).mockReturnValue({
    wallet: {...wallet, barSuppressed: false},
    swap: null,
    shop,
    search: null,
  } as any);
  view.rerender(<GlassChrome navigation={navigation} routeName="NexusShop" />);
  expect(bar().activeIndex).toBe(1);
  expect(view.toJSON()).toMatchObject({
    props: {
      style: expect.arrayContaining([expect.objectContaining({opacity: 1})]),
    },
  });
});

it('keeps wallet drawings hidden while the incoming Shop feed has not published yet', () => {
  jest.mocked(useGlassChromeFeeds).mockReturnValue({
    wallet: {...wallet, barSuppressed: false},
    swap,
    shop: null,
    search: null,
  } as any);
  render(<GlassChrome navigation={navigation} routeName="NexusShop" />);
  expect(bar().showWallet).toBe(false);
  expect(bar().showShop).toBe(false);
});
