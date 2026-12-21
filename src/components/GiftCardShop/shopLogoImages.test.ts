import {act, renderHook} from '@testing-library/react-native';
import {Skia} from 'react-native-skia';
import {useShopLogoImages} from './shopLogoImages';

jest.mock('react-native-skia', () => ({
  Skia: {
    Data: {fromURI: jest.fn(async (uri: string) => uri)},
    Image: {
      MakeFromEncoded: jest.fn((uri: string) => {
        if (uri === 'bad.png') throw new Error('Invalid image');
        return {uri};
      }),
      MakeFromEncodedAsync: jest.fn(),
    },
  },
}));

it('caches deferred catalog images and keeps the initial for an invalid logo', async () => {
  const keys = ['good.png', 'bad.png'];
  const {result, unmount} = renderHook(() => useShopLogoImages(keys));
  await act(async () => {
    await jest.advanceTimersByTimeAsync(150);
  });
  expect(Skia.Image.MakeFromEncodedAsync).not.toHaveBeenCalled();
  expect(result.current).toEqual({
    'good.png': {kind: 'image', image: {uri: 'good.png'}},
  });
  unmount();
  const second = renderHook(() => useShopLogoImages(keys));
  expect(second.result.current['good.png']).toBe(result.current['good.png']);
  expect(Skia.Data.fromURI).toHaveBeenCalledTimes(2);
});
