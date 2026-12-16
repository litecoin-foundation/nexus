import {createContext} from 'react';
import type {DerivedValue, SharedValue} from 'react-native-reanimated';
import {CommonActions} from '@react-navigation/native';
import type {NavigationHelpers} from '@react-navigation/native';

import type {MainStackParamList} from './types';

export type MainTabNavigation = Pick<
  NavigationHelpers<MainStackParamList>,
  'dispatch'
>;

export const MainTabHeaderOriginContext = createContext<number | null>(null);

// Only present while the two secondary pages are neighbours in the stack.
// The incoming page's clock moves both pages, including the shared canvas.
export interface TabSlide {
  target: 1 | 2;
  progress?: SharedValue<number>;
  height?: DerivedValue<number>;
}

export const MainTabSlideContext = createContext<TabSlide | null>(null);

const TAB_ROUTES = ['MainScreen', 'NexusShop', 'NexusSwap'] as const;

export const selectMainTab = (
  navigation: MainTabNavigation,
  index: number,
  headerOrigin?: number,
) => {
  const name = TAB_ROUTES[index];
  if (!name) return;

  navigation.dispatch(state => {
    if (state.routes[state.index].name === name) {
      return CommonActions.reset(state);
    }
    const wallet = state.routes.find(route => route.name === 'MainScreen')!;
    const existing = state.routes.find(route => route.name === name);
    const target = {
      ...(existing ?? {name}),
      params: {...existing?.params, headerOrigin},
    };
    const current = state.routes[state.index];
    const slide =
      headerOrigin !== undefined &&
      (current.name === 'NexusShop' || current.name === 'NexusSwap');
    const routes =
      index === 0
        ? [wallet]
        : slide
          ? [wallet, current, target]
          : [wallet, target];
    return CommonActions.reset({...state, routes, index: routes.length - 1});
  });
};

// A completion can arrive after a Back, a notification or another switch.
// Never remove a route from a different transition.
export const finishTabSlide = (navigation: MainTabNavigation, key: string) => {
  navigation.dispatch(state => {
    const current = state.routes[state.index];
    if (state.index !== 2 || current.key !== key)
      return CommonActions.reset(state);
    return CommonActions.reset({
      ...state,
      routes: [state.routes[0], current],
      index: 1,
    });
  });
};
