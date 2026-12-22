import React from 'react';
import {act, render} from '@testing-library/react-native';

import GlassChrome from './GlassChrome';
import LiquidGlassTabBar from './LiquidGlassTabBar';
import {useGlassChromeFeeds} from './glassChromeFeeds';
import {MainTabSlideContext, selectMainTab} from '../navigation/mainTabs';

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
  presented: true,
  form: {picture: {value: null}},
  transition: shared(1),
  headerHeight: shared(170),
  onSelectSection: jest.fn(),
};
const shop = {
  presented: true,
  drawerOpen: false,
  rowModels: {models: []},
  logos: {},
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
  expect(bar().swapForm).toBe(swap.form);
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
  expect(bar().swapForm).toBeNull();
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
  expect(bar().swapForm).toBeNull();
});

it('drops Shop models once when the route changes, before the old feed clears', () => {
  const feeds = jest.mocked(useGlassChromeFeeds);
  feeds.mockReturnValue({wallet, swap, shop, search: null} as any);
  const view = render(
    <GlassChrome navigation={navigation} routeName="NexusShop" />,
  );
  expect(bar().shopRowModels).toBe(shop.rowModels);
  view.rerender(<GlassChrome navigation={navigation} routeName="NexusSwap" />);
  const entering = bar();
  expect(entering.shopRowModels).not.toBe(shop.rowModels);
  feeds.mockReturnValue({wallet, swap, shop: null, search: null} as any);
  view.rerender(<GlassChrome navigation={navigation} routeName="NexusSwap" />);
  expect(bar().shopRowModels).toBe(entering.shopRowModels);
  expect(bar().shopLogos).toBe(entering.shopLogos);
  expect(bar().swapForm).toBe(entering.swapForm);
});

it('keeps both row sources on the glass and honours only the last tap during a slide', () => {
  const feeds = jest.mocked(useGlassChromeFeeds);
  feeds.mockReturnValue({wallet, swap, shop, search: null} as any);
  const chrome = <GlassChrome navigation={navigation} routeName="NexusSwap" />;
  const view = render(
    <MainTabSlideContext.Provider value={{target: 2}}>
      {chrome}
    </MainTabSlideContext.Provider>,
  );
  expect(bar().shopRowModels).toBe(shop.rowModels);
  expect(bar().swapForm).toBe(swap.form);
  expect(bar().tabTransition).toBe(swap.transition);
  act(() => bar().onSelectSection(0));
  expect(bar().activeIndex).toBe(0);
  act(() => bar().onSelectSection(1));
  expect(bar().activeIndex).toBe(1);
  expect(selectMainTab).not.toHaveBeenCalled();
  expect(swap.onSelectSection).not.toHaveBeenCalled();
  view.rerender(
    <MainTabSlideContext.Provider value={null}>
      {chrome}
    </MainTabSlideContext.Provider>,
  );
  expect(selectMainTab).toHaveBeenCalledTimes(1);
  expect(selectMainTab).toHaveBeenCalledWith(navigation, 1, 170);
  expect(bar().showShop).toBe(false);
});

it('keeps the form on the glass as the thumb moves back to Wallet', () => {
  const returning = {...swap, presented: false, transition: shared(0.7)};
  jest.mocked(useGlassChromeFeeds).mockReturnValue({
    wallet,
    swap: returning,
    shop: null,
    search: null,
  } as any);
  render(<GlassChrome navigation={navigation} routeName="NexusSwap" />);
  expect(bar().activeIndex).toBe(0);
  expect(bar().tabTransition).toBe(returning.transition);
  expect(bar().swapForm).toBe(swap.form);
});

it('follows the intro fade and keeps rows hidden through the modal exit', () => {
  const walletChromeOpacity = {value: 0.4};
  const chrome = (overlayOpen: boolean) => {
    jest.mocked(useGlassChromeFeeds).mockReturnValue({
      wallet: {
        ...wallet,
        barSuppressed: false,
        walletChromeOpacity,
        overlayOpen,
      },
      swap: null,
      shop: null,
      search: null,
    } as any);
    return <GlassChrome navigation={navigation} routeName="MainScreen" />;
  };
  const view = render(chrome(true));
  const expectOpacity = (opacity: number) =>
    expect(view.toJSON()).toMatchObject({
      props: {
        style: expect.arrayContaining([expect.objectContaining({opacity})]),
      },
    });
  expectOpacity(0.4);
  walletChromeOpacity.value = 1;
  view.rerender(chrome(true));
  expectOpacity(1);
  expect(view.toJSON()).toMatchObject({props: {pointerEvents: 'none'}});
  walletChromeOpacity.value = 0;
  view.rerender(chrome(true));
  expectOpacity(0);
  view.rerender(chrome(false));
  expectOpacity(0);
  walletChromeOpacity.value = 1;
  view.rerender(chrome(false));
  expectOpacity(1);
});
