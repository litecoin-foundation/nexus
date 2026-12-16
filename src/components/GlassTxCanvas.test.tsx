import React from 'react';
import {render} from '@testing-library/react-native';
import {BackdropFilter, Blur, Picture} from '@shopify/react-native-skia';
import GlassTxCanvas from './GlassTxCanvas';
import {makeGlassTabBarFilter} from './glassTabBarShader';

// Keep the list recorder and the progressive blur mounted, replacing only
// native drawing primitives and the other tabs' resources.
jest.mock('@shopify/react-native-skia', () => ({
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
    PictureRecorder: () => {
      const canvas = {drawRRect: jest.fn()};
      return {
        beginRecording: () => canvas,
        finishRecordingAsPicture: () => canvas,
      };
    },
    Paint: () => ({setColor: jest.fn(), setAntiAlias: jest.fn()}),
    Color: (color: string) => color,
    RRectXY: (rect: object) => rect,
    RuntimeShaderBuilder: () => ({}),
    ImageFilter: {MakeBlur: jest.fn(), MakeEmpty: () => 'empty'},
  },
}));
jest.mock('./capsuleShadowImage', () => ({getCapsuleShadowImage: () => null}));
jest.mock('./cardUnderlay', () => ({
  useCardUnderlayValue: () => null,
  useNativeCardBackdrop: () => ({value: {filter: 'previous wallet card'}}),
}));
jest.mock('./GlassBalanceGraphics', () => ({useSatoshiFontMgr: () => ({})}));
jest.mock('./GlassTxRows', () => ({
  makeCachedSkiaIcons: () => () => new Proxy({}, {get: () => true}),
  SHEET_BACKGROUND: '#f7f7f7',
  GLASS_TX_LIST_TOP_RATIO: 0.1,
}));
jest.mock('./GlassTxSkiaRows', () => ({useGlassTxRowContext: () => null}));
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
  useShopRowContext: () => null,
}));
jest.mock('../animations/useNewMainAnims', () => ({
  getNewMainSheetPoints: () => ({UNFOLD_SHEET_POINT: 300}),
}));
jest.mock('./glassTabBarShader', () => ({
  makeGlassTabBarFilter: jest.fn(),
}));
jest.mock('./glassChromeFeeds', () => ({
  useGlassSwapFeed: () => ({form: mockForm}),
  useGlassRowsLayerPublisher: jest.fn(),
}));

const mockForm = {
  rows: [
    {
      height: 780,
      parts: [
        {
          x: 16,
          y: 514,
          width: 358,
          height: 46,
          shape: {kind: 'box', fill: '#fff', radius: 24},
        },
      ],
    },
  ],
  scrollY: {value: 187.5},
  contentTop: {value: 70},
  viewportHeight: {value: 630},
};
const zero = {value: 0};
const props = {
  showSwap: true,
  showWallet: false,
  showShop: false,
  showTxList: false,
  swapTransition: {value: 1},
  shopTransition: zero,
  shopHeaderHeight: zero,
  cardSwapOpacity: {value: 1},
  contentActivity: zero,
  pressScale: {value: 1},
  hideProgress: zero,
  mainSheetsTranslationY: zero,
  listHeaderOffset: zero,
  txListScrollY: zero,
  shopScrollY: zero,
} as React.ComponentProps<typeof GlassTxCanvas>;

it('draws the same unfiltered swap picture in the plain scene and all three frost levels before refraction', () => {
  const {root} = render(<GlassTxCanvas {...props} />);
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
