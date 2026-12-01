import React from 'react';
import {render} from '@testing-library/react-native';
import {CommonActions, StackRouter} from '@react-navigation/routers';
import {useCodeScanner} from 'react-native-vision-camera';

import Scan from './Scan';

jest.mock('react-native-vision-camera', () => ({
  Camera: {
    getCameraPermissionStatus: jest.fn(() => Promise.resolve('granted')),
  },
  useCameraDevice: () => null,
  useCameraPermission: () => ({
    hasPermission: false,
    requestPermission: jest.fn(),
  }),
  useCodeScanner: jest.fn(),
}));
jest.mock('../components/ScreenHeader', () => ({
  __esModule: true,
  default: () => null,
  ScreenHeaderCard: () => null,
  useScreenHeaderArrival: () => ({}),
  useScreenHeaderLayout: () => ({
    cardHeight: 100,
    rects: {},
    paddingHorizontal: 16,
  }),
}));

it('returns a scanned swap address to the existing Swaps tab and preserves its coin', () => {
  const navigation = {dispatch: jest.fn(), popTo: jest.fn()};
  render(
    <Scan
      navigation={navigation as any}
      route={{
        name: 'Scan',
        key: 'scan',
        params: {returnRoute: 'NexusSwap', returnScreen: 'CoinAddresses'},
      }}
    />,
  );
  jest
    .mocked(useCodeScanner)
    .mock.lastCall![0].onCodeScanned(
      [{value: 'scanned-address', type: 'qr'}],
      {} as any,
    );
  const action = navigation.dispatch.mock.lastCall![0];
  expect(action.payload.name).toBe('Main');
  expect(action.payload.params.screen).toBe('NexusSwap');
  const destination = action.payload.params.params;
  expect(destination.screen).toBe('CoinAddresses');

  const router = StackRouter({initialRouteName: 'CreateSwap'});
  const options = {
    routeNames: ['CreateSwap', 'CoinAddresses'],
    routeParamList: {},
    routeGetIdList: {},
  };
  const state = router.getRehydratedState(
    router.getStateForAction(
      router.getInitialState(options),
      CommonActions.navigate('CoinAddresses', {coin: 'XMR'}),
      options,
    )!,
    options,
  );
  const returned = router.getRehydratedState(
    router.getStateForAction(
      state,
      CommonActions.navigate({
        name: destination.screen,
        params: destination.params,
        merge: destination.merge,
      }),
      options,
    )!,
    options,
  );
  expect(returned.routes[returned.index].params).toEqual({
    coin: 'XMR',
    scanData: 'scanned-address',
  });
  expect(navigation.popTo).not.toHaveBeenCalled();
});
