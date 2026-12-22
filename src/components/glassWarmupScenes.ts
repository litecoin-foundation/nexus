import {PixelRatio, Platform} from 'react-native';
import {
  FilterMode,
  MipmapMode,
  Skia,
  TileMode,
  type SkCanvas,
  type SkImage,
  type SkImageFilter,
  type SkSurface,
} from 'react-native-skia';
import {
  createWorkletRuntime,
  scheduleOnRN,
  scheduleOnRuntime,
  type WorkletRuntime,
} from 'react-native-worklets';

import {glassTabShader, makeGlassTabFilter} from './glassTabShader';
import {glassTabBarShader, makeGlassTabBarFilter} from './glassTabBarShader';
import {BAND_BLUR_SIGMA} from './glassTabBarLayout';
import {GLASS_BACKDROP_BLUR} from './nativeCardBackdropTexture';
import {EDGE_BLUR_LEVELS} from './ProgressiveEdgeBlur';
import {makeLiquidGlassFilter} from './Modals/liquidGlassShader';
import {
  makeGlassModalBlur,
  txGlassShader,
  TX_GLASS_SIGMA,
} from './Modals/glassModalShader';

// Graphite's launch record excludes runtime effects. Render small samples
// with the real filter children, without mounting a screen or reading wallet data.
const WIDTH = 128;
const HEIGHT = 96;
type Pass = 'wallet' | 'modals';

const backdrop = (canvas: SkCanvas, filter: SkImageFilter) => {
  'worklet';
  canvas.saveLayer(null, null, filter);
  canvas.restore();
};

const drawTabBar = (canvas: SkCanvas, scale: number, image?: SkImage) => {
  'worklet';
  // The bar runs in physical pixels, unlike the button cluster above.
  canvas.scale(1 / scale, 1 / scale);
  const sigma = GLASS_BACKDROP_BLUR * scale;
  backdrop(
    canvas,
    makeGlassTabBarFilter(
      Skia.RuntimeShaderBuilder(glassTabBarShader),
      Skia.ImageFilter.MakeBlur(sigma, sigma, TileMode.Clamp),
      [8, 48, 112, 40],
      scale,
      0.6,
      image
        ? Skia.ImageFilter.MakeOffset(
            0,
            2,
            Skia.ImageFilter.MakeImage(
              image,
              null,
              Skia.XYWHRect(0, 0, WIDTH * scale, HEIGHT * scale),
              FilterMode.Linear,
              MipmapMode.None,
            ),
          )
        : Skia.ImageFilter.MakeEmpty(),
      image ? 1 : 0,
    ),
  );
};

const drawWallet = (canvas: SkCanvas, scale: number) => {
  'worklet';
  backdrop(
    canvas,
    makeGlassTabFilter(
      Skia.RuntimeShaderBuilder(glassTabShader),
      Skia.ImageFilter.MakeBlur(4, 4, TileMode.Clamp),
      [
        [6, 8, 52, 32],
        [62, 8, 54, 32],
      ],
      16,
      1,
      0.5,
    ),
  );
  for (const level of EDGE_BLUR_LEVELS) {
    const sigma = BAND_BLUR_SIGMA * level;
    backdrop(canvas, Skia.ImageFilter.MakeBlur(sigma, sigma, TileMode.Mirror));
  }
  drawTabBar(canvas, scale);
};

const drawModals = (surface: SkSurface, scale: number) => {
  'worklet';
  const canvas = surface.getCanvas();
  backdrop(canvas, makeLiquidGlassFilter(WIDTH, HEIGHT, 18, 1));

  // Like prepareTxGlass, sample a one-texel-per-point blurred texture.
  const sample = surface.makeImageSnapshot();
  let blur: SkSurface | undefined;
  let image: SkImage | undefined;
  try {
    blur = Skia.Surface.MakeOffscreen(WIDTH, HEIGHT);
    const input = blur.getCanvas();
    input.clear(Skia.Color('transparent'));
    const filter = makeGlassModalBlur(
      sample,
      undefined,
      WIDTH,
      HEIGHT,
      '#f7f7f7',
      TX_GLASS_SIGMA,
      true,
    );
    backdrop(input, filter);
    blur.flush();
    image = blur.asImage();
    const child = image.makeShaderOptions(
      TileMode.Clamp,
      TileMode.Clamp,
      FilterMode.Linear,
      MipmapMode.None,
      Skia.Matrix().translate(-4, -8),
    );
    const paint = Skia.Paint();
    const uniforms = [0, 0, WIDTH, HEIGHT, 18, 1];
    paint.setShader(txGlassShader.makeShaderWithChildren(uniforms, [child]));
    canvas.drawRect(Skia.XYWHRect(0, 0, WIDTH, HEIGHT), paint);
    // Sheet transitions also use an image-backed tab bar.
    drawTabBar(canvas, scale, image);
  } finally {
    image?.dispose();
    blur?.dispose();
    sample.dispose();
  }
};

const drawPass = (pass: Pass, scale: number, p3: boolean) => {
  'worklet';
  const surface = Skia.Surface.MakeOffscreen(
    Math.ceil(WIDTH * scale),
    Math.ceil(HEIGHT * scale),
    {colorSpace: p3 ? 'display-p3' : 'srgb'},
  );
  try {
    const canvas = surface.getCanvas();
    canvas.scale(scale, scale);
    const paint = Skia.Paint();
    paint.setShader(
      Skia.Shader.MakeRadialGradient(
        Skia.Point(WIDTH / 2, HEIGHT),
        HEIGHT,
        [Skia.Color('#0a33aa'), Skia.Color('#69aaff')],
        null,
        TileMode.Clamp,
      ),
    );
    canvas.drawRect(Skia.XYWHRect(0, 0, WIDTH, HEIGHT), paint);
    if (pass === 'wallet') {
      drawWallet(canvas, scale);
    } else {
      drawModals(surface, scale);
    }
    // Submission compiles the pipelines on this worker. No CPU readback or
    // wait for GPU completion. Only the visible canvas can signal readiness.
    surface.flush();
  } finally {
    surface.dispose();
  }
};

// Skia returns a fresh GPU descriptor on every read. Its loss promise is
// stable until device replacement. Overlapping splash and unlock share work.
const queued = new WeakMap<Promise<unknown>, Set<Pass>>();
let worker: WorkletRuntime | undefined;
let pending = 0;
let releaseTimer: ReturnType<typeof setTimeout> | undefined;

const enqueue = (passes: Set<Pass>, pass: Pass) => {
  if (passes.has(pass)) return;
  passes.add(pass);
  clearTimeout(releaseTimer);
  pending++;
  const finish = (submitted: boolean) => {
    if (!submitted) passes.delete(pass);
    if (--pending) return;
    // Reuse the splash runtime for a quick unlock. Don't retain a second
    // Hermes instance if the user stays on the lock screen.
    if (pass === 'wallet' && submitted && !passes.has('modals')) {
      releaseTimer = setTimeout(() => {
        worker = undefined;
      }, 10000);
    } else {
      worker = undefined;
    }
  };
  try {
    worker ??= createWorkletRuntime({name: 'Glass warmup'});
    const scale = PixelRatio.get();
    const p3 = Platform.OS === 'ios';
    scheduleOnRuntime(worker, () => {
      'worklet';
      let submitted = false;
      try {
        const gpu = Skia.gpu;
        if (gpu.foreground && gpu.isAvailable) {
          drawPass(pass, scale, p3);
          submitted = true;
        }
      } catch (error) {
        if (__DEV__) console.warn('Glass warmup skipped', error);
      }
      scheduleOnRN(finish, submitted);
    });
  } catch (error) {
    finish(false);
    if (__DEV__) console.warn('Could not schedule glass warmup', error);
  }
};

export const warmGlass = (phase: 'splash' | 'unlock') => {
  const gpu = Skia.gpu;
  if (!gpu.isAvailable || !gpu.foreground) return;
  const passes = queued.get(gpu.lost) ?? new Set<Pass>();
  queued.set(gpu.lost, passes);
  enqueue(passes, 'wallet');
  if (phase === 'unlock') enqueue(passes, 'modals');
};
