import {FilterMode, MipmapMode, Skia, TileMode} from 'react-native-skia';
import type {SkImage, SkImageFilter} from 'react-native-skia';

export const GLASS_BACKDROP_BLUR = 1;

export type PreparedCardBackdrop = {
  image: SkImage;
  filter: SkImageFilter;
  width: number;
  height: number;
  pixelRatio: number;
};

// Blur once while the card is settled. The moving glass only samples the
// prepared GPU texture and the original view capture can be released.
export const prepareNativeCardBackdrop = (
  source: SkImage,
  width: number,
  height: number,
  pixelRatio: number,
): PreparedCardBackdrop => {
  const bounds = Skia.XYWHRect(
    0,
    0,
    Math.ceil(width * pixelRatio),
    Math.ceil(height * pixelRatio),
  );
  const surface = Skia.Surface.MakeOffscreen(bounds.width, bounds.height);
  try {
    const paint = Skia.Paint();
    const sigma = GLASS_BACKDROP_BLUR * pixelRatio;
    paint.setImageFilter(
      Skia.ImageFilter.MakeBlur(sigma, sigma, TileMode.Clamp),
    );
    const canvas = surface.getCanvas();
    canvas.clear(Skia.Color('transparent'));
    canvas.drawImageRect(
      source,
      Skia.XYWHRect(0, 0, source.width(), source.height()),
      bounds,
      paint,
    );
    surface.flush();
    // The surface is never drawn into again. Share its texture without a copy.
    const image = surface.asImage();
    return {
      image,
      filter: Skia.ImageFilter.MakeImage(
        image,
        null,
        Skia.XYWHRect(0, 0, width * pixelRatio, height * pixelRatio),
        FilterMode.Linear,
        MipmapMode.None,
      ),
      width,
      height,
      pixelRatio,
    };
  } finally {
    surface.dispose();
  }
};
