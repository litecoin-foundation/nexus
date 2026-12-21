import React from 'react';
import {render} from '@testing-library/react-native';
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

const scanAddress = (returnRoute: string, returnScreen: string) => {
  const navigation = {dispatch: jest.fn(), popTo: jest.fn()};
  render(
    <Scan
      navigation={navigation as any}
      route={{
        name: 'Scan',
        key: 'scan',
        params: {returnRoute, returnScreen},
      }}
    />,
  );
  jest
    .mocked(useCodeScanner)
    .mock.lastCall![0].onCodeScanned(
      [{value: 'scanned-address', type: 'qr'}],
      {} as any,
    );
  return navigation;
};

it('returns a scanned address to the existing Swaps form', () => {
  const navigation = scanAddress('NexusSwap', 'CreateSwap');
  const action = navigation.dispatch.mock.lastCall![0];
  expect(action.payload.name).toBe('Main');
  expect(action.payload.params.screen).toBe('NexusSwap');
  expect(action.payload.params.params).toMatchObject({
    screen: 'CreateSwap',
    params: {scanData: 'scanned-address'},
    merge: true,
  });
  expect(navigation.popTo).not.toHaveBeenCalled();
});

it('returns a scanned address to the wallet send form', () => {
  const navigation = scanAddress('Main', 'MainScreen');
  expect(navigation.popTo).toHaveBeenCalledWith(
    'Main',
    {screen: 'MainScreen', params: {scanData: 'scanned-address'}},
    {merge: true},
  );
  expect(navigation.dispatch).not.toHaveBeenCalled();
});
