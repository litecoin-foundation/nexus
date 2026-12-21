/// <reference types="@webgpu/types" />
import type {RefObject} from 'react';
import {PixelRatio, type View} from 'react-native';
import {Skia} from 'react-native-skia';
import {GPUTextureUsage, importDevice} from 'react-native-webgpu';

// Skia samples the texture directly. Its owner must keep it alive until the
// last canvas using the image has unmounted, or the offscreen draw is flushed.
export const captureViewImage = async (
  ref: RefObject<View | null>,
  layout?: {width: number; height: number},
) => {
  const view = ref.current;
  const gpu = Skia.gpu;
  if (!view || !gpu.isAvailable || !gpu.foreground) {
    throw new Error('View capture is unavailable');
  }
  const {width, height} = layout ?? view.getBoundingClientRect();
  const w = PixelRatio.getPixelSizeForLayoutSize(width);
  const h = PixelRatio.getPixelSizeForLayoutSize(height);
  if (!(w > 0 && h > 0)) {
    throw new Error('View has no layout yet');
  }

  const device = importDevice(Skia.getNativeDevice());
  const size: [number, number] = [w, h];
  const texture = device.createTexture({
    size,
    format: 'rgba8unorm',
    // RENDER_ATTACHMENT lets the platform draw without a CPU readback.
    usage:
      // eslint-disable-next-line no-bitwise
      GPUTextureUsage.COPY_DST |
      GPUTextureUsage.RENDER_ATTACHMENT |
      GPUTextureUsage.TEXTURE_BINDING,
  });
  try {
    await device.queue.drawElementImageToTexture(
      // Cards pass their settled layout. Only newly opened modals need a flush.
      {source: view, afterScreenUpdates: !layout},
      {texture, size, premultipliedAlpha: true},
    );
    const image = Skia.Image.MakeFromGPUTexture(texture);
    return {
      image,
      dispose() {
        image.dispose();
        texture.destroy();
      },
    };
  } catch (error) {
    texture.destroy();
    throw error;
  }
};

export type ViewCapture = Awaited<ReturnType<typeof captureViewImage>>;
