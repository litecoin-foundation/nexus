import {createContext} from 'react';
import {CommonActions} from '@react-navigation/native';
import type {NavigationHelpers} from '@react-navigation/native';

import type {MainStackParamList} from './types';

export type MainTabNavigation = Pick<
  NavigationHelpers<MainStackParamList>,
  'dispatch'
>;

export const MainTabHeaderOriginContext = createContext<number | null>(null);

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
    const routes = index === 0 ? [wallet] : [wallet, target];
    return CommonActions.reset({...state, routes, index: routes.length - 1});
  });
};
