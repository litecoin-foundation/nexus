import React from 'react';
import {StyleSheet, Text} from 'react-native';
import Animated from 'react-native-reanimated';
import {act, render} from '@testing-library/react-native';
import {configureStore} from '@reduxjs/toolkit';
import {Provider} from 'react-redux';
import {GestureDetector} from 'react-native-gesture-handler';

import NexusSwap from './NexusSwap';
import BasicSwapStack from '../navigation/BasicSwapStack';
import TabScreenHeader from '../components/TabScreenHeader';
import mbsx, {setRunning, setConsentDue} from '../reducers/basicswap';
import {useSwapSession} from '../components/BasicSwap/useSwapSession';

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
jest.mock(
  '../components/BasicSwap/StartingScreen',
  () => () =>
    require('react').createElement(
      require('react-native').Text,
      {},
      'Swap startup',
    ),
);
jest.mock('../components/BasicSwap/BridgeStatus', () => () => null);
jest.mock('../components/BasicSwap/AnchorDispute', () => () => null);
jest.mock('../components/BasicSwap/ScanBanner', () => () => null);
jest.mock('../components/BasicSwap/TorIndicator', () => () => null);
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
  useGlassWalletFeed: () => null,
  useGlassSwapFeedPublisher: jest.fn(),
}));
jest.mock('../components/FoldedSkinView', () => ({
  SKIN_GRADIENT_COLORS: ['blue', 'black'],
  SKIN_GRADIENT_LOCATIONS: [0, 1],
}));
jest.mock('../components/GlassTxRows', () => ({SHEET_BACKGROUND: '#f7f7f7'}));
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

const navigation = {popTo: jest.fn(), dispatch: jest.fn()};
const mount = (accepted: boolean) => {
  const store = configureStore({reducer: {mbsx}});
  store.dispatch(setRunning(true));
  store.dispatch(setConsentDue(!accepted));
  const view = render(
    <Provider store={store}>
      <NexusSwap
        navigation={navigation as any}
        route={{key: 'swap', name: 'NexusSwap'} as any}
      />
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
