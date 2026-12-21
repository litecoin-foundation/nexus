import React from 'react';
import {StyleSheet, Text} from 'react-native';
import Animated from 'react-native-reanimated';
import {act, fireEvent, render} from '@testing-library/react-native';
import {configureStore} from '@reduxjs/toolkit';
import {Provider} from 'react-redux';
import {GestureDetector} from 'react-native-gesture-handler';

import NexusSwap from './NexusSwap';
import BasicSwapStack from '../navigation/BasicSwapStack';
import TabScreenHeader from '../components/TabScreenHeader';
import mbsx, {setRunning, setConsentDue} from '../reducers/basicswap';
import {useSwapSession} from '../components/BasicSwap/useSwapSession';
import {useGlassSwapFeedPublisher} from '../components/glassChromeFeeds';
import {
  MainTabHeaderOriginContext,
  MainTabSlideContext,
  type TabSlide,
} from '../navigation/mainTabs';

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: React.EffectCallback) =>
    require('react').useEffect(effect, [effect]),
  CommonActions: {
    navigate: (name: string) => ({type: 'NAVIGATE', payload: {name}}),
  },
}));
jest.mock('../components/BasicSwap/useSwapSession', () => ({
  useSwapSession: jest.fn(),
}));
jest.mock('../navigation/BasicSwapStack', () =>
  jest.fn(() =>
    require('react').createElement(
      require('react-native').Text,
      {},
      'Swap form',
    ),
  ),
);
jest.mock('../services/basicswap', () => ({}));
jest.mock('../services/basicswap/consent', () => ({
  acceptTerms: jest.fn(() => Promise.resolve()),
}));
jest.mock('../services/basicswap/rates', () => ({refreshRates: jest.fn()}));
jest.mock('../services/basicswap/http', () => ({httpGet: jest.fn()}));
jest.mock('../components/BasicSwap/BridgeStatus', () => () => null);
jest.mock('../components/BasicSwap/AnchorDispute', () => () => null);
jest.mock('../components/BasicSwap/ScanBanner', () => () => null);
jest.mock('../components/TabScreenHeader', () =>
  jest.fn(() =>
    require('react').createElement(
      require('react-native').Text,
      {},
      'Swap header',
    ),
  ),
);
jest.mock('../components/ScreenHeader', () => ({
  useScreenHeaderLayout: () => ({cardHeight: 100}),
}));
jest.mock('../components/glassChromeFeeds', () => ({
  SwapFormContext: require('react').createContext(null),
  useGlassWalletFeed: () => null,
  useGlassSwapFeedPublisher: jest.fn(),
}));
jest.mock('../components/FoldedSkinView', () => ({
  SKIN_GRADIENT_COLORS: ['blue', 'black'],
  SKIN_GRADIENT_LOCATIONS: [0, 1],
}));
jest.mock('@shopify/react-native-skia', () => ({
  Skia: {
    PictureRecorder: () => ({
      beginRecording: () => ({}),
      finishRecordingAsPicture: () => ({}),
    }),
  },
}));
jest.mock('../components/GlassBalanceGraphics', () => ({
  useSatoshiFontMgr: () => ({}),
}));
jest.mock('../components/GlassTxRows', () => ({
  SHEET_BACKGROUND: '#f7f7f7',
  makeCachedSkiaIcons: () => () => new Proxy({}, {get: () => true}),
}));
jest.mock('../components/GiftCardShop/GlassShopRows', () => ({
  getShopHeaderHeight: () => 220,
  getShopSearchBlock: () => 50,
  getShopSegmentsTop: () => 100,
  SHOP_HEADER_INSET_RATIO: 0.04,
}));
jest.mock('../animations/useNewMainAnims', () => ({
  CARD_FOLD_RADIUS_RATIO: 0.037,
  getFoldedTopHalfHeight: () => 400,
  getNewMainSheetPoints: () => ({}),
}));
jest.mock('../animations/tabScreenTransitions', () => ({
  ...jest.requireActual('../animations/tabScreenTransitions'),
  tabGradientHeight: (
    _progress: number,
    from: number,
    target: number,
    fromTab: boolean,
  ) => (fromTab ? from : target),
  tabSwitchContent: (page: number, target: number, progress: number) =>
    page === target ? progress : 1 - progress,
}));

const navigation = {popTo: jest.fn(), dispatch: jest.fn(), navigate: jest.fn()};
const mount = (
  accepted: boolean,
  origin: number | null = null,
  slide: TabSlide | null = null,
) => {
  const store = configureStore({reducer: {mbsx}});
  store.dispatch(setRunning(true));
  store.dispatch(setConsentDue(!accepted));
  const view = render(
    <Provider store={store}>
      <MainTabHeaderOriginContext.Provider value={origin}>
        <MainTabSlideContext.Provider value={slide}>
          <NexusSwap
            navigation={navigation as any}
            route={{key: 'swap', name: 'NexusSwap'} as any}
          />
        </MainTabSlideContext.Provider>
      </MainTabHeaderOriginContext.Provider>
    </Provider>,
  );
  return {view, store};
};

beforeEach(() => {
  jest.clearAllMocks();
  jest
    .mocked(useSwapSession)
    .mockReturnValue({checkedConsent: true, retry: jest.fn()});
});

it('shows the shared animated header before mounting any swap content for new consent', () => {
  const {view} = mount(false);
  expect(view.getByText('Swap header')).toBeTruthy();
  expect(view.queryByText('Swap form')).toBeNull();
  expect(view.queryByText('History')).toBeNull();
  expect(BasicSwapStack).not.toHaveBeenCalled();
  expect(jest.mocked(TabScreenHeader).mock.lastCall![0].title).toBe('Swaps');
});

it('keeps swap content unmounted while the persisted agreement is being checked', () => {
  jest
    .mocked(useSwapSession)
    .mockReturnValue({checkedConsent: false, retry: jest.fn()});
  const {view} = mount(true);
  expect(view.getByLabelText('Loading swaps')).toBeTruthy();
  expect(BasicSwapStack).not.toHaveBeenCalled();
});

it('opens the swap form as soon as consent is accepted, before the bridge connects', async () => {
  const {view, store} = mount(false);
  act(() => {
    store.dispatch(setRunning(false));
  });
  fireEvent.press(view.getByTestId('mbsx-consent-accept'));
  expect(await view.findByText('Swap form')).toBeTruthy();
  expect(store.getState().mbsx.running).toBe(false);
  expect(view.queryByTestId('mbsx-consent')).toBeNull();
  expect(view.queryByTestId('mbsx-starting')).toBeNull();
  expect(
    jest.mocked(useGlassSwapFeedPublisher).mock.lastCall![0].form,
  ).not.toBeNull();
});

it('opens the standalone settings stack from the Swaps header', () => {
  mount(true);
  act(() => jest.mocked(TabScreenHeader).mock.lastCall![0].onToggleDrawer());
  expect(navigation.navigate).toHaveBeenCalledWith('NexusSwapStack', {
    screen: 'MbsxSettings',
  });
});

it.each([
  [1, 'SwapList'],
  [2, 'RequestList'],
] as const)(
  'opens section %s through an actual selector touch',
  (index, destination) => {
    const child = {
      dispatch: jest.fn(),
      getState: () => ({routes: [{name: 'CreateSwap'}]}),
    };
    jest.mocked(BasicSwapStack).mockImplementation(({onScreenChange}) => {
      React.useEffect(
        () => onScreenChange('CreateSwap', child as any),
        [onScreenChange],
      );
      return <Text>Swap form</Text>;
    });
    const {view} = mount(true);
    const selectorNode = view
      .UNSAFE_getAllByType(GestureDetector)
      .find(node => node.props.gesture.handlers.onTouchesUp)!;
    const selector = selectorNode.props.gesture;
    const track = selectorNode.findByType(Animated.View);
    const style = StyleSheet.flatten(track.props.style);
    const x = (style.width * (index + 0.5)) / 3;
    act(() => {
      selector.handlers.onBegin();
      selector.handlers.onTouchesUp({
        changedTouches: [{x, y: style.height / 2}],
      });
    });
    expect(child.dispatch).toHaveBeenCalledWith({
      type: 'NAVIGATE',
      payload: {name: destination},
    });
    expect(jest.mocked(TabScreenHeader).mock.lastCall![0].actionLabel).toBe(
      'Swap settings',
    );
  },
);

it('moves the form from the Shop header without resizing the navigator', () => {
  const {view} = mount(true, 220);
  const content = StyleSheet.flatten(
    view.getByTestId('nexus-swap-content').props.style,
  );
  expect(content.top).toBe(170);
  expect(content.transform).toEqual([{translateY: 50}]);
  expect(content.bottom).toBe(0);
});

it('does not re-render the swap stack or publish a new tab feed when the form draws', () => {
  mount(true, 220);
  const publish = jest.mocked(useGlassSwapFeedPublisher);
  const form = publish.mock.lastCall![0].form!;
  const renders = jest.mocked(BasicSwapStack).mock.calls.length;
  const publishes = publish.mock.calls.length;
  act(() => form.setRows([{height: 200, parts: []}]));
  expect(form.picture.value).not.toBeNull();
  expect(BasicSwapStack).toHaveBeenCalledTimes(renders);
  expect(publish).toHaveBeenCalledTimes(publishes);
});

it('extends only the swap form behind the glass bar', () => {
  const {view} = mount(true);
  const currentFeed = () =>
    jest.mocked(useGlassSwapFeedPublisher).mock.lastCall![0];
  const bottom = () =>
    StyleSheet.flatten(view.getByTestId('nexus-swap-content').props.style)
      .bottom;
  expect(currentFeed().form).not.toBeNull();
  expect(bottom()).toBe(0);
  const {onScreenChange} = jest.mocked(BasicSwapStack).mock.lastCall![0];
  act(() => onScreenChange('SwapList', {} as any));
  expect(currentFeed().form).toBeNull();
  expect(bottom()).toBeGreaterThan(0);
  act(() => onScreenChange('CreateSwap', {} as any));
  expect(currentFeed().form).not.toBeNull();
  expect(bottom()).toBe(0);
});

it('keeps the current form mounted through a native engine reconnect', () => {
  const unmount = jest.fn();
  jest.mocked(BasicSwapStack).mockImplementation(() => {
    React.useEffect(() => unmount, []);
    return <Text>Existing swap form</Text>;
  });
  const {view, store} = mount(true);
  act(() => {
    store.dispatch(setRunning(false));
  });
  expect(unmount).not.toHaveBeenCalled();
  act(() => {
    store.dispatch(setRunning(true));
  });
  expect(view.getByText('Existing swap form')).toBeTruthy();
  expect(unmount).not.toHaveBeenCalled();
  view.unmount();
  expect(unmount).toHaveBeenCalledTimes(1);
});

it.each([1, 2] as const)(
  'fades the native form in place with the canvas towards tab %s',
  target => {
    const slide = {
      target,
      progress: {value: 0.25},
      height: {value: 196},
    } as TabSlide;
    const {view} = mount(true, 220, slide);
    const content = StyleSheet.flatten(
      view.getByTestId('nexus-swap-content').props.style,
    );
    expect(content.top).toBe(170);
    expect(content.transform).toEqual([{translateY: 26}]);
    expect(content.opacity).toBe(target === 2 ? 0.25 : 0.75);
    expect(view.getByTestId('nexus-swaps').props.pointerEvents).toBe(
      'box-only',
    );
  },
);
