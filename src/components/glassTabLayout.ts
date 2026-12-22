import {
  Extrapolation,
  interpolate,
  type SharedValue,
  useDerivedValue,
} from 'react-native-reanimated';

import {
  getGlassTopHalfRhythm,
  GLASS_TAB_BUTTON_HEIGHT_RATIO,
} from './glassTopHalfLayout';

// Shared tab geometry for the touch overlay and glass shader.

export const GLASS_TAB_CORNER_RADIUS = 26;
export {
  GLASS_TAB_BUTTON_HEIGHT_RATIO,
  GLASS_TAB_CLUSTER_HEIGHT_RATIO,
} from './glassTopHalfLayout';

export const GLASS_TAB_IDS = [1, 2, 4, 5];

// The compact controls stay unchanged through most of the sheet travel. The
// Trade control only starts birthing Sell near the end of expansion.
const TRADE_SPLIT_START = 0.76;
const TRADE_SPLIT_END = 0.98;

// Horizontal slots only; both rows take their topOffset from the shared
// top-half rhythm so the cluster keeps equal gaps above and below it.
const FOLDED_ROW = {
  width: 0.2773,
  lefts: [0.0587, 0.3627, 0.6667],
};

const UNFOLDED_ROW = {
  width: 0.145,
  lefts: [0.185, 0.3467, 0.5083, 0.67],
};

interface GlassTabRect {
  left: number;
  width: number;
  topOffset: number;
}

export interface GlassTabLayout {
  folded: GlassTabRect;
  unfolded: GlassTabRect;
}

export const getGlassTabLayouts = (
  screenWidth: number,
  screenHeight: number,
  topInset: number,
): GlassTabLayout[] => {
  const {foldedClusterTopOffset, unfoldedClusterTopOffset} =
    getGlassTopHalfRhythm(screenHeight, topInset);
  const compactWidth = FOLDED_ROW.width * screenWidth;
  const compactTradeLeft = FOLDED_ROW.lefts[0] * screenWidth;
  const buttonHeight = GLASS_TAB_BUTTON_HEIGHT_RATIO * screenHeight;
  // Sell is born as a zero-size droplet just inside Trade's right edge.
  const sellSeedCenter = compactTradeLeft + compactWidth - buttonHeight * 0.55;
  const foldedRects = [
    {left: compactTradeLeft, width: compactWidth},
    {left: sellSeedCenter, width: 0},
    {left: FOLDED_ROW.lefts[1] * screenWidth, width: compactWidth},
    {left: FOLDED_ROW.lefts[2] * screenWidth, width: compactWidth},
  ];

  return foldedRects.map((foldedRect, i) => ({
    folded: {
      ...foldedRect,
      topOffset: foldedClusterTopOffset,
    },
    unfolded: {
      left: UNFOLDED_ROW.lefts[i] * screenWidth,
      width: UNFOLDED_ROW.width * screenWidth,
      topOffset: unfoldedClusterTopOffset,
    },
  }));
};

const smootherstep = (value: number) => {
  'worklet';
  return value * value * value * (value * (value * 6 - 15) + 10);
};

export const glassTabExpansionProgressAt = (
  sheetY: number,
  unfoldPoint: number,
  foldPoint: number,
) => {
  'worklet';
  return interpolate(
    sheetY,
    [unfoldPoint, foldPoint],
    [1, 0],
    Extrapolation.CLAMP,
  );
};

export const glassTabSplitProgress = (expansion: number) => {
  'worklet';
  const linear = Math.min(
    Math.max(
      (expansion - TRADE_SPLIT_START) / (TRADE_SPLIT_END - TRADE_SPLIT_START),
      0,
    ),
    1,
  );
  return smootherstep(linear);
};

// All pills share the same vertical rhythm. The horizontal slots change
// only while Trade splits, near the end of the slide.
export const useGlassTabMotion = (
  sheetY: SharedValue<number>,
  unfoldPoint: number,
  foldPoint: number,
  first: GlassTabLayout,
) => {
  const expansion = useDerivedValue(() =>
    glassTabExpansionProgressAt(sheetY.value, unfoldPoint, foldPoint),
  );
  const split = useDerivedValue(() => glassTabSplitProgress(expansion.value));
  const top = useDerivedValue(
    () =>
      sheetY.value +
      interpolate(
        expansion.value,
        [0, 1],
        [first.folded.topOffset, first.unfolded.topOffset],
      ),
  );
  return {expansion, split, top};
};

export const glassTabSlotAt = (layout: GlassTabLayout, split: number) => {
  'worklet';
  return {
    x: interpolate(split, [0, 1], [layout.folded.left, layout.unfolded.left]),
    width: interpolate(
      split,
      [0, 1],
      [layout.folded.width, layout.unfolded.width],
    ),
  };
};
