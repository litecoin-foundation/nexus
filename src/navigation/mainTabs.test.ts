import {CommonActions, StackRouter} from '@react-navigation/routers';

import {selectMainTab, type MainTabNavigation} from './mainTabs';

it('keeps one wallet route while switching Shop and Swaps without duplicates', () => {
  const router = StackRouter({initialRouteName: 'MainScreen'});
  const options = {
    routeNames: ['MainScreen', 'NexusShop', 'NexusSwap', 'SearchTransaction'],
    routeParamList: {},
    routeGetIdList: {},
  };
  let state = router.getInitialState(options);
  const wallet = state.routes[0];
  const navigation = {
    dispatch(action) {
      const next = router.getStateForAction(
        state,
        (typeof action === 'function' ? action(state) : action) as Parameters<
          typeof router.getStateForAction
        >[1],
        options,
      );
      if (!next) throw new Error('Unhandled tab action');
      state = router.getRehydratedState(next, options);
    },
  } as MainTabNavigation;
  for (const tab of [2, 2, 1, 1, 2, 0, 2, 1, 0]) {
    selectMainTab(navigation, tab);
    expect(state.routes[0]).toEqual(wallet);
    expect(state.routes.map(route => route.name)).toEqual(
      tab === 0
        ? ['MainScreen']
        : ['MainScreen', tab === 1 ? 'NexusShop' : 'NexusSwap'],
    );
  }
});

it('clears a transaction-search route when changing tabs from a swap notification', () => {
  const router = StackRouter({initialRouteName: 'MainScreen'});
  const options = {
    routeNames: ['MainScreen', 'NexusShop', 'NexusSwap', 'SearchTransaction'],
    routeParamList: {},
    routeGetIdList: {},
  };
  let state = router.getInitialState(options);
  for (const name of ['SearchTransaction', 'NexusSwap']) {
    state = router.getRehydratedState(
      router.getStateForAction(state, CommonActions.navigate(name), options)!,
      options,
    );
  }
  const navigation = {
    dispatch(action) {
      const next = router.getStateForAction(
        state,
        (typeof action === 'function' ? action(state) : action) as Parameters<
          typeof router.getStateForAction
        >[1],
        options,
      )!;
      state = router.getRehydratedState(next, options);
    },
  } as MainTabNavigation;
  selectMainTab(navigation, 1);
  expect(state.routes.map(route => route.name)).toEqual([
    'MainScreen',
    'NexusShop',
  ]);
});
