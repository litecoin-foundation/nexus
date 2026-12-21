import {BlurStyle, Skia} from 'react-native-skia';
import type {SkImage, SkSurface} from 'react-native-skia';

// BlurMask re-rasterizes the path and blurs it on the CPU on every canvas
// frame; pre-rendering the shadow once turns the per-frame cost into a plain
// textured quad. Entries live for the app's life — a handful of
// device-size-keyed images.
export type CapsuleShadow = {image: SkImage; pad: number};

const cache = new Map<string, CapsuleShadow | null>();

export const getCapsuleShadowImage = (
  width: number,
  height: number,
  radius: number,
  blurSigma: number,
  color: string,
): CapsuleShadow | null => {
  const key = `${width}:${height}:${radius}:${blurSigma}:${color}`;
  const hit = cache.get(key);
  if (hit !== undefined) {
    return hit;
  }
  const pad = Math.ceil(blurSigma * 3);
  // Keep this tiny, app-lifetime cache usable after a GPU device reset.
  let surface: SkSurface | undefined;
  try {
    surface = Skia.Surface.MakeRaster(
      Math.ceil(width + pad * 2),
      Math.ceil(height + pad * 2),
    );
    const paint = Skia.Paint();
    paint.setColor(Skia.Color(color));
    paint.setMaskFilter(
      Skia.MaskFilter.MakeBlur(BlurStyle.Normal, blurSigma, true),
    );
    surface
      .getCanvas()
      .drawRRect(
        Skia.RRectXY(Skia.XYWHRect(pad, pad, width, height), radius, radius),
        paint,
      );
    const entry = {image: surface.makeImageSnapshot(), pad};
    cache.set(key, entry);
    return entry;
  } catch {
    // Surface creation throws in v3. Leave out just the optional shadow.
    cache.set(key, null);
    return null;
  } finally {
    surface?.dispose();
  }
};
