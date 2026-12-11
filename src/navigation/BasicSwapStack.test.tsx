import React from 'react';
import {Text, View} from 'react-native';
import {act, fireEvent, render, waitFor} from '@testing-library/react-native';
import {NavigationContainer, CommonActions} from '@react-navigation/native';
import {createStackNavigator} from '@react-navigation/stack';

import BasicSwapStack, {type SwapNavigation} from './BasicSwapStack';

function mockScreen(name: string) {
  return () =>
    require('react').createElement(require('react-native').Text, {}, name);
}
jest.mock('../screens/BasicSwap/CreateSwap', () => mockScreen('Swap form'));
jest.mock('../screens/BasicSwap/SwapList', () => mockScreen('History screen'));
jest.mock('../screens/BasicSwap/SwapDetail', () => mockScreen('Swap details'));
jest.mock('../screens/BasicSwap/RequestList', () =>
  mockScreen('Requests screen'),
);
jest.mock('../screens/BasicSwap/RequestDetail', () =>
  mockScreen('Request details'),
);
jest.mock('../screens/BasicSwap/PayInDetail', () =>
  mockScreen('Pay-in details'),
);
jest.mock('../screens/BasicSwap/AddressList', () => mockScreen('Addresses'));
jest.mock('../screens/BasicSwap/CoinAddresses', () =>
  mockScreen('Coin addresses'),
);
jest.mock('../screens/BasicSwap/MbsxSettings', () => mockScreen('Settings'));
jest.mock('../screens/BasicSwap/ElectrumServers', () => mockScreen('Servers'));
jest.mock('../screens/BasicSwap/ElectrumServer', () => mockScreen('Server'));
jest.mock('../screens/BasicSwap/CoinRateServices', () => mockScreen('Rates'));
jest.mock('../screens/BasicSwap/MbsxDebug', () => mockScreen('Debug'));
jest.mock('../components/BasicSwap/LegalPage', () => ({
  TermsOfService: mockScreen('Terms'),
  PrivacyPolicy: mockScreen('Privacy'),
  Disclaimer: mockScreen('Disclaimer'),
}));

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

const Outer = createStackNavigator();

it('publishes navigation when the swap stack mounts after its parent has already focused', async () => {
  const onScreenChange = jest.fn();
  function Screen() {
    const [ready, setReady] = React.useState(false);
    return (
      <View style={{flex: 1}}>
        <Text onPress={() => setReady(true)}>Start swaps</Text>
        {ready && <BasicSwapStack onScreenChange={onScreenChange} />}
      </View>
    );
  }
  const view = render(
    <NavigationContainer>
      <Outer.Navigator screenOptions={{headerShown: false, animation: 'none'}}>
        <Outer.Screen name="Swaps" component={Screen} />
      </Outer.Navigator>
    </NavigationContainer>,
  );
  fireEvent.press(view.getByText('Start swaps'));
  await waitFor(() =>
    expect(onScreenChange).toHaveBeenCalledWith(
      'CreateSwap',
      expect.anything(),
    ),
  );

  const navigation = onScreenChange.mock.lastCall![1] as SwapNavigation;
  act(() => navigation.dispatch(CommonActions.navigate('SwapList')));
  await waitFor(() =>
    expect(onScreenChange.mock.lastCall![0]).toBe('SwapList'),
  );
  expect(view.getByText('History screen')).toBeTruthy();

  act(() => navigation.dispatch(CommonActions.navigate('RequestList')));
  await waitFor(() =>
    expect(onScreenChange.mock.lastCall![0]).toBe('RequestList'),
  );
  expect(view.getByText('Requests screen')).toBeTruthy();
});
