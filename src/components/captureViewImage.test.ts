import {PixelRatio, type View} from 'react-native';
import {Skia, type SkImage} from 'react-native-skia';
import {importDevice} from 'react-native-webgpu';

import {captureViewImage} from './captureViewImage';

jest.mock('react-native-skia', () => ({
  Skia: {
    gpu: {isAvailable: true, foreground: true},
    getNativeDevice: () => BigInt(42),
    Image: {MakeFromGPUTexture: jest.fn()},
  },
}));
jest.mock('react-native-webgpu', () => ({
  GPUTextureUsage: {COPY_DST: 2, TEXTURE_BINDING: 4, RENDER_ATTACHMENT: 16},
  importDevice: jest.fn(),
}));

const texture = {destroy: jest.fn()};
const image = {dispose: jest.fn()};
const drawElementImageToTexture = jest.fn();
const device = {
  createTexture: jest.fn(() => texture),
  queue: {drawElementImageToTexture},
};
const getBoundingClientRect = jest.fn(() => ({width: 101.5, height: 200}));
const ref = {current: {getBoundingClientRect} as unknown as View};
const wrap = jest.mocked(Skia.Image.MakeFromGPUTexture);

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(importDevice).mockReturnValue(device as unknown as GPUDevice);
  wrap.mockReturnValue(image as unknown as SkImage);
});

it('captures in device pixels directly into a sampleable texture', async () => {
  const capture = await captureViewImage(ref);
  const size = [101.5, 200].map(n => PixelRatio.getPixelSizeForLayoutSize(n));
  expect(importDevice).toHaveBeenCalledWith(BigInt(42));
  expect(device.createTexture).toHaveBeenCalledWith({
    size,
    format: 'rgba8unorm',
    usage: 0x16, // COPY_DST | RENDER_ATTACHMENT | TEXTURE_BINDING
  });
  expect(drawElementImageToTexture).toHaveBeenCalledWith(
    {source: ref.current, afterScreenUpdates: true},
    {texture, size, premultipliedAlpha: true},
  );
  expect(wrap).toHaveBeenCalledWith(texture);
  expect(capture.image).toBe(image);
  expect(texture.destroy).not.toHaveBeenCalled();
  capture.dispose();
  expect(image.dispose.mock.invocationCallOrder[0]).toBeLessThan(
    texture.destroy.mock.invocationCallOrder[0],
  );
});

it('uses the settled card layout without remeasuring or flushing UIKit', async () => {
  const capture = await captureViewImage(ref, {width: 100.25, height: 70.75});
  const size = [100.25, 70.75].map(n =>
    PixelRatio.getPixelSizeForLayoutSize(n),
  );
  expect(getBoundingClientRect).not.toHaveBeenCalled();
  expect(device.createTexture).toHaveBeenCalledWith(
    expect.objectContaining({size}),
  );
  expect(drawElementImageToTexture).toHaveBeenCalledWith(
    {source: ref.current, afterScreenUpdates: false},
    {texture, size, premultipliedAlpha: true},
  );
  capture.dispose();
});

it('skips missing views and empty layouts before allocating', async () => {
  await expect(captureViewImage({current: null})).rejects.toThrow();
  await expect(captureViewImage(ref, {width: 0, height: 70})).rejects.toThrow();
  expect(importDevice).not.toHaveBeenCalled();
});

it('destroys incomplete textures if capture or Skia wrapping fails', async () => {
  drawElementImageToTexture.mockRejectedValueOnce(new Error('missing view'));
  await expect(captureViewImage(ref)).rejects.toThrow('missing view');
  expect(wrap).not.toHaveBeenCalled();
  expect(texture.destroy).toHaveBeenCalledTimes(1);
  wrap.mockImplementationOnce(() => {
    throw new Error('device lost');
  });
  await expect(captureViewImage(ref)).rejects.toThrow('device lost');
  expect(texture.destroy).toHaveBeenCalledTimes(2);
});
