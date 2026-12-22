import {act, renderHook} from '@testing-library/react-native';
import type {View} from 'react-native';
import type {CanvasRef, SkImage, SkRect} from 'react-native-skia';

import {captureViewImage, type ViewCapture} from '../captureViewImage';
import {useModalSnapshot} from './useModalSnapshot';

let mockGPU = {isAvailable: true};
jest.mock('react-native-skia', () => ({
  useGPU: () => mockGPU,
  Skia: {
    XYWHRect: (x: number, y: number, width: number, height: number) => ({
      x,
      y,
      width,
      height,
    }),
  },
}));
jest.mock('../captureViewImage', () => ({
  captureViewImage: jest.fn(),
}));

const capture = jest.mocked(captureViewImage);
const snapshot = () => ({image: {} as SkImage, dispose: jest.fn()});
const view = {current: {} as View};
const renderSnapshot = () =>
  renderHook((open: boolean) => useModalSnapshot(open, view), {
    initialProps: true,
  });

const nextFrame = async () => {
  await act(async () => {
    jest.advanceTimersByTime(20);
  });
};

const mountWithBackdrop = (makeImageSnapshot: jest.Mock, crop?: SkRect) => {
  const current = {
    size: {width: 420, height: 540},
    makeImageSnapshot,
  } as unknown as CanvasRef;
  const backdrop = {current};
  return renderHook(() => useModalSnapshot(true, view, backdrop, crop));
};

beforeEach(() => {
  jest.clearAllMocks();
  capture.mockReset();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('uses a point-sized crop of the wallet canvas for the selector', async () => {
  const image = {dispose: jest.fn()};
  const makeImageSnapshot = jest.fn(() => image);
  const crop = {x: 16, y: 74, width: 388, height: 177} as SkRect;
  const {result, unmount} = mountWithBackdrop(makeImageSnapshot, crop);
  await nextFrame();
  expect(makeImageSnapshot).toHaveBeenCalledWith(crop);
  expect(capture).not.toHaveBeenCalled();
  expect(result.current.snapshot).toBe(image);
  expect(result.current.snapshotBounds).toBe(crop);
  unmount();
  expect(image.dispose).toHaveBeenCalledTimes(1);
});

it('keeps the wallet backdrop at its own height when sampling transaction glass', async () => {
  const image = {dispose: jest.fn()};
  const {result} = mountWithBackdrop(jest.fn(() => image));
  await nextFrame();
  expect(result.current.snapshot).toBe(image);
  expect(result.current.snapshotBounds).toEqual({
    x: 0,
    y: 0,
    width: 420,
    height: 540,
  });
  expect(capture).not.toHaveBeenCalled();
});

it('uses the full native screen without a crop if the Skia canvas fails', async () => {
  const fullScreen = snapshot();
  capture.mockResolvedValueOnce(fullScreen);
  const {result, unmount} = mountWithBackdrop(
    jest.fn(() => {
      throw new Error('no canvas');
    }),
    {x: 16, y: 74, width: 388, height: 177} as SkRect,
  );
  await nextFrame();
  expect(capture).toHaveBeenCalledWith(view);
  expect(result.current.snapshot).toBe(fullScreen.image);
  expect(result.current.snapshotBounds).toBeUndefined();
  unmount();
  expect(fullScreen.dispose).toHaveBeenCalledTimes(1);
});

it('keeps the snapshot during a close and reopen, then releases it once', async () => {
  const image = snapshot();
  capture.mockResolvedValue(image);
  const {result, rerender, unmount} = renderSnapshot();
  expect(result.current.isMounted).toBe(false);
  await nextFrame();
  expect(result.current.isMounted).toBe(true);
  expect(result.current.snapshot).toBe(image.image);
  rerender(false);
  rerender(true);
  await nextFrame();
  expect(capture).toHaveBeenCalledTimes(1);
  expect(image.dispose).not.toHaveBeenCalled();
  rerender(false);
  act(() => result.current.release());
  expect(result.current.isMounted).toBe(false);
  unmount();
  expect(image.dispose).toHaveBeenCalledTimes(1);
});

it('cancels captures before the first frame', async () => {
  const {rerender} = renderSnapshot();
  rerender(false);
  await nextFrame();
  expect(capture).not.toHaveBeenCalled();
});

it('drops a late capture without replacing the next presentation', async () => {
  let finish!: (image: ViewCapture) => void;
  const current = snapshot();
  const stale = snapshot();
  capture
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce(current);
  const {result, rerender, unmount} = renderSnapshot();
  await nextFrame();
  rerender(false);
  rerender(true);
  await nextFrame();
  await act(async () => finish(stale));
  expect(result.current.snapshot).toBe(current.image);
  expect(stale.dispose).toHaveBeenCalledTimes(1);
  expect(current.dispose).not.toHaveBeenCalled();
  unmount();
  expect(current.dispose).toHaveBeenCalledTimes(1);
});

it('presents the fallback if the view cannot be captured', async () => {
  capture.mockRejectedValueOnce(new Error('snapshot unavailable'));
  const {result} = renderSnapshot();
  await nextFrame();
  expect(result.current.isMounted).toBe(true);
  expect(result.current.snapshot).toBeNull();
});

it('drops the lost device texture without capturing the visible overlay', async () => {
  const image = snapshot();
  capture.mockResolvedValueOnce(image);
  const {result, rerender} = renderSnapshot();
  await nextFrame();
  mockGPU = {isAvailable: true};
  rerender(true);
  await nextFrame();
  expect(result.current.isMounted).toBe(true);
  expect(result.current.snapshot).toBeNull();
  expect(image.dispose).toHaveBeenCalledTimes(1);
  expect(capture).toHaveBeenCalledTimes(1);
});

it('prepares glass once, releasing the source before the animated sheet closes', async () => {
  const source = {dispose: jest.fn()};
  const glass = {dispose: jest.fn()};
  const backdrop = {
    current: {
      size: {width: 375, height: 388},
      makeImageSnapshot: jest.fn(() => source),
    } as unknown as CanvasRef,
  };
  const prepare = jest.fn(async () => glass as unknown as SkImage);
  const {result, rerender, unmount} = renderHook(
    (open: boolean) =>
      useModalSnapshot(open, view, backdrop, undefined, prepare),
    {initialProps: true},
  );
  await nextFrame();
  expect(prepare).toHaveBeenCalledWith(source, {
    x: 0,
    y: 0,
    width: 375,
    height: 388,
  });
  expect(source.dispose).toHaveBeenCalledTimes(1);
  expect(result.current.snapshot).toBe(glass);
  rerender(false);
  rerender(true);
  await nextFrame();
  expect(prepare).toHaveBeenCalledTimes(1);
  expect(glass.dispose).not.toHaveBeenCalled();
  unmount();
  expect(glass.dispose).toHaveBeenCalledTimes(1);
});

it('keeps the capture alive through in-flight preparation and drops a cancelled result', async () => {
  const source = snapshot();
  capture.mockResolvedValueOnce(source);
  let finish!: (image: SkImage) => void;
  const prepare = () =>
    new Promise<SkImage>(resolve => {
      finish = resolve;
    });
  const {result, rerender} = renderHook(
    (open: boolean) =>
      useModalSnapshot(open, view, undefined, undefined, prepare),
    {initialProps: true},
  );
  await nextFrame();
  rerender(false);
  expect(source.dispose).not.toHaveBeenCalled();
  const glass = {dispose: jest.fn()};
  await act(async () => finish(glass as unknown as SkImage));
  expect(source.dispose).toHaveBeenCalledTimes(1);
  expect(glass.dispose).toHaveBeenCalledTimes(1);
  expect(result.current.isMounted).toBe(false);
});

it('shows the native card if preparing the texture fails', async () => {
  const source = snapshot();
  capture.mockResolvedValueOnce(source);
  const prepare = jest.fn().mockRejectedValue(new Error('no GPU memory'));
  const {result} = renderHook(() =>
    useModalSnapshot(true, view, undefined, undefined, prepare),
  );
  await nextFrame();
  expect(result.current.isMounted).toBe(true);
  expect(result.current.snapshot).toBeNull();
  expect(source.dispose).toHaveBeenCalledTimes(1);
});
