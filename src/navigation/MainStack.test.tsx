import React from 'react';
import {fireEvent, render} from '@testing-library/react-native';
import {NavigationContainer} from '@react-navigation/native';

import MainStack from './MainStack';

const mockSeen: {page: string; origin: number | null}[] = [];

function mockPage(page: string) {
  return () => {
    const react = require('react');
    const origin = react.useContext(
      require('./mainTabs').MainTabHeaderOriginContext,
    );
    mockSeen.push({page, origin});
    return react.createElement(
      require('react-native').Text,
      {},
      page + ' page',
    );
  };
}
jest.mock('../screens/NewMain', () => mockPage('Wallet'));
jest.mock('../screens/NexusShop', () => mockPage('Shop'));
jest.mock('../screens/NexusSwap', () => mockPage('Swaps'));
jest.mock('../screens/Wallet/SearchTransaction', () => mockPage('Search'));
jest.mock('../components/Drawers/ShopAccountDrawerContent', () => () => null);
jest.mock('../components/ShopHeader', () => () => null);
jest.mock('../components/cardUnderlay', () => ({
  CardUnderlayProvider: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('../components/glassChromeFeeds', () => ({
  GlassChromeProvider: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@react-navigation/drawer', () => ({
  createDrawerNavigator: require('@react-navigation/stack')
    .createStackNavigator,
}));
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock(
  '../components/GlassChrome',
  () =>
    ({navigation, routeName}: {navigation: any; routeName: string}) => {
      const react = require('react');
      const {View, Text} = require('react-native');
      const {selectMainTab} = require('./mainTabs');
      return react.createElement(
        View,
        {},
        react.createElement(
          Text,
          {
            onPress: () =>
              selectMainTab(
                navigation,
                1,
                routeName === 'NexusSwap' ? 170 : undefined,
              ),
          },
          'Shop tab',
        ),
        react.createElement(
          Text,
          {
            onPress: () =>
              selectMainTab(
                navigation,
                2,
                routeName === 'NexusShop' ? 220 : undefined,
              ),
          },
          'Swaps tab',
        ),
      );
    },
);

it('gives each incoming page the outgoing header height before its first render', async () => {
  const view = render(
    <NavigationContainer>
      <MainStack />
    </NavigationContainer>,
  );
  fireEvent.press(view.getByText('Shop tab'));
  await view.findByText('Shop page');
  expect(mockSeen.find(entry => entry.page === 'Shop')!.origin).toBeNull();

  mockSeen.length = 0;
  fireEvent.press(view.getByText('Swaps tab'));
  await view.findByText('Swaps page');
  expect(mockSeen.find(entry => entry.page === 'Swaps')!.origin).toBe(220);

  mockSeen.length = 0;
  fireEvent.press(view.getByText('Shop tab'));
  await view.findByText('Shop page');
  expect(mockSeen.find(entry => entry.page === 'Shop')!.origin).toBe(170);
});
