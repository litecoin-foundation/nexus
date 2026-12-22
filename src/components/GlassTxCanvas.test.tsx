import React from 'react';
import {useAnimatedReaction, type SharedValue} from 'react-native-reanimated';
import {render, renderHook} from '@testing-library/react-native';
import {BackdropFilter, Blur, Picture, Rect, Skia} from 'react-native-skia';
import {useSkiaList} from './SkiaList';
import GlassTxCanvas from './GlassTxCanvas';
import ProgressiveEdgeBlur from './ProgressiveEdgeBlur';
import {getTabBarBandHeight} from './glassTabBarLayout';
import {MainTabSlideContext, type TabSlide} from '../navigation/mainTabs';
import {ScreenSizeContext} from '../context/screenSize';
import {useShopRowContext} from './GiftCardShop/ShopSkiaRows';
import {glassTxRowCallbacks, useGlassTxRowContext} from './GlassTxSkiaRows';
import type {GlassTxRowModels} from './GlassTxRows';
import {useSwapPicture, type SwapFormRow} from './BasicSwap/SwapSkiaRows';
import {buildParagraph} from './GlassBalanceGraphics';
import {makeGlassTabBarFilter} from './glassTabBarShader';

// Keep the list recorder and the progressive blur mounted, replacing only
// native drawing primitives and the other tabs' resources.
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useSharedValue: (value: unknown) => require('react').useRef({value}).current,
  useAnimatedReaction: jest.fn(),
  interpolate: (n: number, [lo, hi]: number[], [from, to]: number[]) =>
    from + (to - from) * Math.max(0, Math.min(1, (n - lo) / (hi - lo))),
}));
jest.mock('react-native-skia', () => ({
  Canvas: 'Canvas',
  Group: 'Group',
  Picture: 'Picture',
  Rect: 'Rect',
  BackdropFilter: 'BackdropFilter',
  ImageFilter: 'ImageFilter',
  Paint: 'Paint',
  Blur: 'Blur',
  ColorMatrix: 'ColorMatrix',
  LinearGradient: 'LinearGradient',
  TileMode: {Clamp: 0},
  vec: (x: number, y: number) => ({x, y}),
  Skia: {
    XYWHRect: (x: number, y: number, width: number, height: number) => ({
      x,
      y,
      width,
      height,
    }),
    Picture: {MakeEmpty: () => ({})},
    PictureRecorder: jest.fn(() => {
      let canvas: {drawRRect: jest.Mock};
      return {
        beginRecording: () => {
          canvas = {drawRRect: jest.fn()};
          return canvas;
        },
        finishRecordingAsPicture: () => canvas,
      };
    }),
    Paint: () => ({setColor: jest.fn(), setAntiAlias: jest.fn()}),
    Color: (color: string) => color,
    RRectXY: (rect: object) => rect,
    RuntimeShaderBuilder: () => ({}),
    ImageFilter: {
      MakeBlur: jest.fn(),
      MakeEmpty: () => 'empty',
      MakeOffset: jest.fn(),
    },
  },
}));
jest.mock('./capsuleShadowImage', () => ({getCapsuleShadowImage: () => null}));
jest.mock('./cardUnderlay', () => ({
  useCardUnderlayValue: () => null,
  useNativeCardBackdrop: () => ({value: {filter: 'previous wallet card'}}),
}));
jest.mock('./GlassBalanceGraphics', () => ({
  useSatoshiFontMgr: () => ({}),
  buildParagraph: jest.fn(() => ({
    getLongestLine: () => 80,
    getHeight: () => 16,
    paint: jest.fn(),
  })),
}));
jest.mock('./GlassTxRows', () => ({
  makeCachedSkiaIcons: () => () => new Proxy({}, {get: () => true}),
  SHEET_BACKGROUND: '#f7f7f7',
  GLASS_TX_LIST_TOP_RATIO: 0.1,
}));
jest.mock('./GlassTxSkiaRows', () => ({
  useGlassTxRowContext: jest.fn(() => null),
  glassTxRowCallbacks: {
    keyExtractor: () => 'tx',
    measureItem: () => 50,
    buildItem: jest.fn(() => ({})),
    drawItem: jest.fn(),
  },
}));
jest.mock('./GlassTxTitleRow', () => ({
  useGlassTxTitleElements: () => null,
  titleTopInCanvas: () => 0,
  sheetTopClip: () => ({}),
}));
jest.mock('./GiftCardShop/GlassShopRows', () => ({
  getShopListTop: () => 180,
  getShopSearchBlock: () => 10,
}));
jest.mock('./GiftCardShop/ShopSkiaRows', () => ({
  useShopRowContext: jest.fn(() => null),
}));
jest.mock('../animations/useNewMainAnims', () => ({
  getNewMainSheetPoints: () => ({UNFOLD_SHEET_POINT: 300}),
}));
jest.mock('./glassTabBarShader', () => ({
  makeGlassTabBarFilter: jest.fn(),
}));

const rows: SwapFormRow[] = [
  {
    height: 780,
    parts: [
      {
        x: 16,
        y: 514,
        width: 358,
        height: 46,
        shape: {kind: 'box', fill: '#fff', radius: 24, stroke: 0, opacity: 1},
      },
    ],
  },
];
const makeForm = (offset = 0, opacity = 1) => {
  const {result} = renderHook(useSwapPicture);
  result.current.setRows(rows);
  return {
    ...result.current,
    scrollY: {value: 187.5},
    contentTop: {value: 70},
    viewportHeight: {value: 630},
    offsetY: {value: offset},
    opacity: {value: opacity},
  } as NonNullable<React.ComponentProps<typeof GlassTxCanvas>['swapForm']>;
};
const shared = (value: number) => ({value}) as SharedValue<number>;
const zero = shared(0);
const props = {
  rowModels: {models: [], rowTops: [], rowBottoms: []},
  shopRowModels: {models: [], rowTops: [], rowBottoms: []},
  swapForm: null,
  shopLogos: {},
  showWallet: false,
  showShop: false,
  showTxList: false,
  tabTransition: zero,
  shopHeaderHeight: zero,
  cardSwapOpacity: shared(1),
  contentActivity: zero,
  pressScale: shared(1),
  hideProgress: zero,
  mainSheetsTranslationY: zero,
  listHeaderOffset: zero,
  txListScrollY: zero,
  shopScrollY: zero,
} satisfies React.ComponentProps<typeof GlassTxCanvas>;

it('replays the recorded window while scrolling and skips unseen rows on long jumps', () => {
  const scrollY = shared(0);
  let scroll: () => void;
  jest.mocked(useAnimatedReaction).mockImplementationOnce((prepare, react) => {
    scroll = () => react(prepare(), null);
  });
  const drawItem = jest.fn();
  const keyExtractor = jest.fn(String);
  jest.mocked(Skia.PictureRecorder).mockClear();
  const {result} = renderHook(() =>
    useSkiaList({
      data: Array.from({length: 1000}, (_, i) => i),
      context: null,
      scrollY,
      headerOffset: zero,
      viewportHeight: 300,
      overscan: 200,
      cacheLimit: 12,
      enabled: true,
      keyExtractor,
      measureItem: () => 50,
      buildItem: item => item,
      drawItem,
    }),
  );
  const first = result.current.picture.value;
  drawItem.mockClear();
  scrollY.value = 90;
  scroll!();
  expect(result.current.picture.value).toBe(first);
  expect(drawItem).not.toHaveBeenCalled();

  keyExtractor.mockClear();
  scrollY.value = 40000;
  scroll!();
  expect(result.current.picture.value).not.toBe(first);
  expect(drawItem.mock.calls.map(call => call[1])).toContain(800);
  expect(keyExtractor.mock.calls.length).toBeLessThan(100);
  expect(Skia.PictureRecorder).toHaveBeenCalledTimes(1);
});

it('draws the same unfiltered swap picture in the plain scene and all three frost levels before refraction', () => {
  const form = makeForm();
  const {root} = render(<GlassTxCanvas {...props} swapForm={form} />);
  const draws = root.findAll(
    node =>
      node.type === Picture ||
      node.props.layer?.props?.children?.[0]?.type === Blur ||
      node.type === BackdropFilter,
  );
  expect(draws.map(node => (node.props.layer ? 'Blur' : node.type))).toEqual([
    'Picture',
    'Blur',
    'Picture',
    'Blur',
    'Picture',
    'Blur',
    'Picture',
    'BackdropFilter',
  ]);
  const picture = draws[0].props.picture;
  for (const draw of draws.filter(node => node.type === Picture)) {
    expect(draw.props.picture).toBe(picture);
  }
  expect(picture.value).toBe(form.picture.value);
  expect(picture.value.drawRRect).toHaveBeenCalledWith(
    {x: 16, y: 514, width: 358, height: 46},
    expect.anything(),
  );
  const y = draws[0].parent!.props.transform.value[1].translateY;
  expect(y).toBeCloseTo(root.props.style.height - 4 - 630 + 70 - 187.5);
  expect(jest.mocked(makeGlassTabBarFilter).mock.lastCall?.slice(-2)).toEqual([
    'empty',
    0,
  ]);
});

it('tracks the same header shift as the native form, including the scan notice and fractional scroll', () => {
  const form = makeForm(35);
  const size = {
    height: 850,
    width: 400,
    isDeviceRotated: false,
    testDeviceHeaderHeight: 103,
  };
  const {root} = render(
    <ScreenSizeContext.Provider value={size}>
      <GlassTxCanvas {...props} swapForm={form} />
    </ScreenSizeContext.Provider>,
  );
  const group = root.findAllByType(Picture)[0].parent!;
  const viewportY = root.props.style.height - 4 - 630 + 35;
  expect(group.props.transform.value[1].translateY).toBeCloseTo(
    viewportY + 70 - 187.5,
  );
  // Native controls, including the pinned button, must remain uncovered.
  expect(group.parent!.props.clip.value.y).toBeCloseTo(
    root.props.style.height - 4 - getTabBarBandHeight(size.height, 0),
  );
});

it('fades the recorded content with the native form without adding another blur layer', () => {
  const form = makeForm(0, 0.25);
  const {root} = render(<GlassTxCanvas {...props} swapForm={form} />);
  const pictureGroup = root.findAllByType(Picture)[0].parent!.parent!;
  const rects = pictureGroup.findAllByType(Rect);
  expect(rects[rects.length - 1].props.opacity.value).toBe(0.75);
});

it('limits the stronger frost passes to the visible ramp plus their sampling margin', () => {
  const {UNSAFE_root} = render(
    <ProgressiveEdgeBlur
      width={375}
      top={0}
      bottom={100}
      blurHeight={80}
      maxBlur={8}
    />,
  );
  const clips = UNSAFE_root.findAll(node => !!node.props.clip).map(
    node => node.props.clip,
  );
  expect(clips).toHaveLength(3);
  expect(clips[0].y).toBeCloseTo(20 - 3 * 8 * 0.35);
  expect(clips[1].y).toBeGreaterThan(clips[0].y);
  expect(clips[2].y).toBeGreaterThan(clips[1].y);
  for (const clip of clips) expect(clip.y + clip.height).toBeCloseTo(100);
});

it('clips all frost passes and skips refraction when the tab bar is hidden', () => {
  const form = makeForm();
  jest.mocked(makeGlassTabBarFilter).mockClear();
  const {root} = render(
    <GlassTxCanvas {...props} swapForm={form} hideProgress={shared(1)} />,
  );
  const frost = root.findByType(ProgressiveEdgeBlur).parent!.parent!;
  expect(frost.props.clip.value.height).toBe(0);
  expect(makeGlassTabBarFilter).not.toHaveBeenCalled();
});

it('clears the previous recording and exposes native controls when editing', () => {
  const form = makeForm();
  form.setRows([]);
  expect(form.picture.value).toBeNull();
  const {root} = render(<GlassTxCanvas {...props} swapForm={form} />);
  expect(
    root.findAllByType(Picture)[0].parent!.parent!.props.clip.value.height,
  ).toBe(0);
});

it('reuses unchanged labels across status updates and reshapes resized controls', () => {
  const {result} = renderHook(useSwapPicture);
  const shape = {
    kind: 'text' as const,
    text: 'Send',
    size: 16,
    color: '#333',
    weight: 700,
    single: true,
    right: false,
    middle: false,
  };
  const draw = (status: string, width: number) =>
    result.current.setRows([
      {height: 60, parts: [{x: 4, y: 8, width, height: 20, shape}]},
      {
        height: 32,
        parts: [
          {x: 4, y: 8, width: 180, height: 20, shape: {...shape, text: status}},
        ],
      },
    ]);
  jest.mocked(buildParagraph).mockClear();
  draw('Starting swaps…', 150);
  const first = result.current.picture.value;
  draw('Connecting…', 150);
  expect(result.current.picture.value).not.toBe(first);
  draw('Enter an amount', 130);
  expect(jest.mocked(buildParagraph).mock.calls.map(call => call[1])).toEqual([
    'Send',
    'Starting swaps…',
    'Connecting…',
    'Send',
    'Enter an amount',
  ]);
});

it.each([1, 2] as const)(
  'exchanges both recordings in place towards tab %s across all frost levels',
  target => {
    const form = makeForm();
    const slide = {
      target,
      progress: {value: 0.19},
      height: {value: 196},
    } as TabSlide;
    jest.mocked(useShopRowContext).mockReturnValueOnce({} as any);
    const size = {width: 400, height: 850} as React.ContextType<
      typeof ScreenSizeContext
    >;
    const {root} = render(
      <ScreenSizeContext.Provider value={size}>
        <MainTabSlideContext.Provider value={slide}>
          <GlassTxCanvas {...props} showShop swapForm={form} />
        </MainTabSlideContext.Provider>
      </ScreenSizeContext.Provider>,
    );
    const pictures = root.findAllByType(Picture);
    expect(pictures).toHaveLength(8);
    for (const [i, picture] of pictures.entries()) {
      const moves: {translateX?: number}[] =
        picture.parent!.props.transform.value;
      expect(moves.some(move => move.translateX)).toBe(false);
      const group = picture.parent!.parent!;
      expect(group.props.clip.value.x).toBe(0);
      if (i % 2) continue;
      if (target === 2) {
        expect(group.props.clip.value.height).toBeGreaterThan(0);
        expect(
          group.findAllByType(Rect).at(-1)!.props.opacity.value,
        ).toBeCloseTo(0.5);
      } else {
        expect(group.props.clip.value.height).toBe(0);
      }
    }
  },
);

it('moves and fades Wallet rows before the route pops, then clips them under the incoming sheet', () => {
  jest.mocked(useGlassTxRowContext).mockReturnValue({} as any);
  const canvas = (value: number) => (
    <GlassTxCanvas
      {...props}
      showTxList
      swapForm={null}
      tabTransition={shared(value)}
    />
  );
  const view = render(canvas(0.19));
  const walletGroup = () =>
    view.root.findAllByType(Picture)[0].parent!.parent!.parent!;
  expect(walletGroup().props.clip.value.height).toBeGreaterThan(0);
  expect(walletGroup().props.transform.value[0].translateY).toBe(5);
  expect(
    walletGroup().findAllByType(Rect).at(-1)!.props.opacity.value,
  ).toBeCloseTo(0.5);
  view.rerender(canvas(0.7));
  expect(walletGroup().props.clip.value.height).toBe(0);
  jest.mocked(useGlassTxRowContext).mockReturnValue(null);
});

it('replays cached wallet text after a card swap but rebuilds changed rows', () => {
  jest.mocked(useGlassTxRowContext).mockReturnValue({} as any);
  const build = jest.mocked(glassTxRowCallbacks.buildItem).mockClear();
  const initialRows = {
    models: [{}],
    rowTops: [0],
    rowBottoms: [50],
  } as GlassTxRowModels;
  const wallet = (showTxList: boolean, rowModels = initialRows) => (
    <GlassTxCanvas
      {...props}
      showWallet
      showTxList={showTxList}
      rowModels={rowModels}
    />
  );
  const view = render(wallet(true));
  expect(build).toHaveBeenCalledTimes(1);
  view.rerender(wallet(false));
  expect(view.root.findAllByType(Picture)).toHaveLength(0);
  view.rerender(wallet(true));
  expect(view.root.findAllByType(Picture)).not.toHaveLength(0);
  expect(build).toHaveBeenCalledTimes(1);
  const refreshed = {...initialRows, models: [...initialRows.models]};
  view.rerender(wallet(false));
  view.rerender(wallet(false, refreshed));
  expect(build).toHaveBeenCalledTimes(1);
  view.rerender(wallet(true, refreshed));
  expect(build).toHaveBeenCalledTimes(2);
  jest.mocked(useGlassTxRowContext).mockReturnValue(null);
});

it('fades and then clips the entire wallet picture during a card swap', () => {
  jest.mocked(useGlassTxRowContext).mockReturnValue({} as any);
  const canvas = (opacity: number) => (
    <GlassTxCanvas
      {...props}
      showWallet
      showTxList
      cardSwapOpacity={shared(opacity)}
    />
  );
  const view = render(canvas(0.25));
  const groups = () =>
    view.root.findAllByType(Picture).map(picture => picture.parent!.parent!);
  expect(groups()).toHaveLength(4);
  for (const group of groups()) {
    expect(group.findAllByType(Rect).at(-1)!.props.opacity.value).toBe(0.75);
  }
  view.rerender(canvas(0));
  for (const group of groups()) {
    expect(group.parent!.props.clip.value.height).toBe(0);
  }
  jest.mocked(useGlassTxRowContext).mockReturnValue(null);
});
