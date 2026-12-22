import {renderHook} from '@testing-library/react-native';
import {Skia} from 'react-native-skia';
import {makeCachedSkiaIcons} from './GlassTxRows';

jest.mock('react-native-skia', () => ({
  Skia: {
    Data: {fromURI: jest.fn(async () => ({}))},
    Image: {MakeFromEncodedAsync: jest.fn(async () => ({}))},
  },
}));
jest.mock('../store/hooks', () => ({}));
jest.mock('../reducers/settings', () => ({}));
jest.mock('../reducers/ticker', () => ({}));

it('shares an unlock preload with the first wallet render and subsequent mounts', async () => {
  const useIcons = makeCachedSkiaIcons({
    test: require('../assets/icons/sendtx.png'),
  });
  const loading = useIcons.preload();
  expect(useIcons.preload()).toBe(loading);
  const icons = await loading;
  expect(icons?.test).toBeDefined();
  const view = renderHook(useIcons);
  expect(view.result.current).toBe(icons);
  view.unmount();
  expect(renderHook(useIcons).result.current).toBe(icons);
  expect(Skia.Image.MakeFromEncodedAsync).toHaveBeenCalledTimes(1);
});
