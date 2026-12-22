import React, {useMemo} from 'react';
import type {ReactNode} from 'react';
import {
  Blur,
  ColorMatrix,
  Group,
  LinearGradient,
  Paint,
  Rect,
  Skia,
  vec,
} from 'react-native-skia';

// Adapted from react-native-edge-fade's native blur pipeline (MIT): render
// independent Gaussian levels, then mask each result after it has been blurred.
// https://github.com/AmatoGiulio/react-native-edge-fade
export const EDGE_BLUR_LEVELS = [0.35, 0.65, 1] as const;
const LEVEL_BOUNDS = [0.35, 0.65, 1] as const;
const MASK_STOP_COUNT = 32;

const FROST_SATURATION = 0.9;
const FROST_LIFT = 1.03;
const LUMA_RED = 0.2126;
const LUMA_GREEN = 0.7152;
const LUMA_BLUE = 0.0722;

const FROST_COLOR_MATRIX = (() => {
  const inverseSaturation = 1 - FROST_SATURATION;
  const red = LUMA_RED * inverseSaturation;
  const green = LUMA_GREEN * inverseSaturation;
  const blue = LUMA_BLUE * inverseSaturation;

  return [
    (red + FROST_SATURATION) * FROST_LIFT,
    green * FROST_LIFT,
    blue * FROST_LIFT,
    0,
    0,
    red * FROST_LIFT,
    (green + FROST_SATURATION) * FROST_LIFT,
    blue * FROST_LIFT,
    0,
    0,
    red * FROST_LIFT,
    green * FROST_LIFT,
    (blue + FROST_SATURATION) * FROST_LIFT,
    0,
    0,
    0,
    0,
    0,
    1,
    0,
  ];
})();

const MASK_POSITIONS = Array.from(
  {length: MASK_STOP_COUNT},
  (_, index) => index / (MASK_STOP_COUNT - 1),
);

const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);

const smootherstep = (value: number) =>
  value * value * value * (value * (value * 6 - 15) + 10);

const buildLevelMask = (level: number) => {
  const lowerBound = level === 0 ? 0 : LEVEL_BOUNDS[level - 1];
  const upperBound = LEVEL_BOUNDS[level];
  const range = upperBound - lowerBound;

  const weights = MASK_POSITIONS.map(position => {
    // Zero slope at both ends keeps the first blur level from appearing
    // abruptly and lets the strength build continuously toward the edge.
    const presence = smootherstep(position);
    const progress = clamp01((presence - lowerBound) / range);
    return level === 0 ? progress : progress * progress * (3 - 2 * progress);
  });
  // The mask is interpolated between stops. Include the final zero stop
  // before the ramp so that its very first nonzero pixels survive the clip.
  return {
    start: MASK_POSITIONS[weights.lastIndexOf(0)],
    colors: weights.map(weight => `rgba(255, 255, 255, ${weight})`),
  };
};

const LEVEL_MASKS = EDGE_BLUR_LEVELS.map((_, level) => buildLevelMask(level));

interface Props {
  // The content to frost, in canvas coordinates. The caller draws it plainly
  // first; this only adds the blurred, gradient-masked copies on top, so the
  // source must already be opaque across the band (a transparent source
  // blurs to dark premultiplied-alpha fringes).
  children?: ReactNode;
  width: number;
  // Band to frost, in canvas coordinates.
  top: number;
  bottom: number;
  blurHeight: number;
  maxBlur: number;
}

const ProgressiveEdgeBlur: React.FC<Props> = props => {
  const {children, width, top, bottom, blurHeight, maxBlur} = props;
  const maskStart = useMemo(
    () => vec(0, bottom - blurHeight),
    [blurHeight, bottom],
  );
  const maskEnd = useMemo(() => vec(0, bottom), [bottom]);

  return (
    <>
      {EDGE_BLUR_LEVELS.map((fraction, level) => {
        // Each stronger blur starts lower. Keep 3σ of input for sampling.
        const mask = LEVEL_MASKS[level];
        const clipTop = Math.max(
          top,
          bottom - blurHeight * (1 - mask.start) - maxBlur * fraction * 3,
        );
        return (
          <Group
            key={fraction}
            clip={Skia.XYWHRect(0, clipTop, width, bottom - clipTop)}>
            <Group layer>
              <Group
                layer={
                  <Paint>
                    <Blur blur={maxBlur * fraction} mode="mirror" />
                    <ColorMatrix matrix={FROST_COLOR_MATRIX} />
                  </Paint>
                }>
                {children}
              </Group>
              <Rect
                x={0}
                y={top}
                width={width}
                height={bottom - top}
                blendMode="dstIn"
                dither>
                <LinearGradient
                  start={maskStart}
                  end={maskEnd}
                  colors={mask.colors}
                  positions={MASK_POSITIONS}
                  mode="clamp"
                />
              </Rect>
            </Group>
          </Group>
        );
      })}
    </>
  );
};

export default ProgressiveEdgeBlur;
