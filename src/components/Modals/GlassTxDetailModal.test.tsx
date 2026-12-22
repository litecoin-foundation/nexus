import React from 'react';
import {Keyboard, type View} from 'react-native';
import {act, render} from '@testing-library/react-native';
import type {SharedValue} from 'react-native-reanimated';
import type {IDisplayedTx} from '../../reducers/transaction';
import {prepareTxGlass} from './glassModalShader';
import GlassTxDetailModal from './GlassTxDetailModal';

const mockGPU = {isAvailable: true};
let mockRows = 0;
let mockGlass = 0;
let mockFinishClose: (() => void) | undefined;
jest.mock('react-native-skia', () => ({
  useGPU: () => mockGPU,
  useCanvasRef: () => require('react').useRef(null),
  Canvas: ({ref, children}: any) => {
    const isGlass = require('react')
      .Children.toArray(children)
      .some((child: React.ReactElement) => child.type === 'RoundedRect');
    require('react').useImperativeHandle(ref, () => ({
      getStats: () => ({frames: {presented: isGlass ? mockGlass : mockRows}}),
    }));
    return children;
  },
  Group: 'Group',
  Picture: 'Picture',
  Rect: 'Rect',
  RoundedRect: 'RoundedRect',
  LinearGradient: 'Gradient',
  Shader: 'Shader',
  ImageShader: 'ImageShader',
  Skia: {XYWHRect: jest.fn()},
  vec: jest.fn(),
}));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useSharedValue: (value: unknown) => require('react').useRef({value}).current,
  withTiming: (target: number, _: unknown, finish?: () => void) => {
    if (finish) mockFinishClose = finish;
    return target;
  },
}));
jest.mock('react-native-linear-gradient', () => 'Gradient');
jest.mock('react-native-gesture-handler', () => ({
  ...jest.requireActual('react-native-gesture-handler'),
  GestureDetector: ({children}: any) => children,
}));
jest.mock('../GlassTxRows', () => ({SHEET_BACKGROUND: '#f7f7f7'}));
jest.mock('../GlassTxTitleRow', () => ({useGlassTxTitleElements: () => null}));
jest.mock('../LiquidGlassBackdrop', () => ({}));
jest.mock('../glassTxRowOverlay', () => {
  const picture = {value: {}};
  return {
    useGlassTxRowOverlay: ({enabled}: any) => ({
      picture: enabled ? picture : null,
    }),
  };
});
jest.mock('../captureViewImage', () => ({
  captureViewImage: async () => ({image: {}, dispose: jest.fn()}),
}));
jest.mock('./PlasmaModal', () => ({SWIPE_CARDS_ANIM_DURATION: 200}));
jest.mock('./GlassTxDetailContent', () => 'DetailContent');
jest.mock('./glassModalShader', () => ({
  prepareTxGlass: jest.fn(async () => ({dispose: jest.fn()})),
}));

const presented = {value: false} as SharedValue<boolean>;
const offset = {value: 0} as SharedValue<number>;
const props = {
  close: jest.fn(),
  txsNum: 2,
  transaction: {renderIndex: 0} as IDisplayedTx,
  contentViewRef: {current: {} as View},
  swipeToPrevTx: jest.fn(),
  swipeToNextTx: jest.fn(),
  setTransactionIndex: jest.fn(),
  mainSheetsTranslationY: offset,
  txListScrollY: offset,
  listHeaderOffset: offset,
  presented,
};
const modal = (open: boolean) => (
  <GlassTxDetailModal {...props} isOpened={open} />
);
const advance = async (ms = 32) => {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Keyboard, 'addListener').mockReturnValue({
    remove: jest.fn(),
  } as unknown as ReturnType<typeof Keyboard.addListener>);
  mockRows = mockGlass = 0;
  mockFinishClose = undefined;
  presented.value = false;
});

afterEach(() => jest.restoreAllMocks());

it('waits for both surfaces and holds the glass through an interrupted close', async () => {
  const view = render(modal(true));
  await advance();
  await advance();
  expect(presented.value).toBe(false);
  mockRows = 1;
  await advance();
  expect(presented.value).toBe(false);
  mockGlass = 1;
  await advance();
  expect(presented.value).toBe(true);
  view.rerender(modal(false));
  expect(presented.value).toBe(true);
  const stale = mockFinishClose!;
  view.rerender(modal(true));
  act(() => stale());
  await advance();
  expect(prepareTxGlass).toHaveBeenCalledTimes(1);
  expect(presented.value).toBe(true);
  view.rerender(modal(false));
  act(() => mockFinishClose!());
  expect(presented.value).toBe(false);
  expect(view.toJSON()).toBeNull();
});

it('cancels an entrance before either surface presents', async () => {
  const view = render(modal(true));
  await advance();
  view.rerender(modal(false));
  act(() => mockFinishClose!());
  mockGlass = mockRows = 1;
  await advance(320);
  expect(presented.value).toBe(false);
  expect(view.toJSON()).toBeNull();
});

it('does not hang if Metal never presents the row layer', async () => {
  mockGlass = 1;
  render(modal(true));
  await advance();
  await advance(125);
  expect(presented.value).toBe(false);
  await advance(160);
  expect(presented.value).toBe(true);
});
