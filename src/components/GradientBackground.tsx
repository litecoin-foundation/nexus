import React from 'react';
import {StyleProp, StyleSheet, View, ViewStyle} from 'react-native';
import Svg, {Defs, RadialGradient, Rect, Stop} from 'react-native-svg';

import {
  GRADIENT_COLORS,
  GRADIENT_POSITIONS,
  GRADIENT_RX_RATIO,
  GRADIENT_RY_RATIO,
} from './LiquidGlassBackdrop';

// Full-screen backdrop: a radial gradient centred just above the top edge,
// with an ellipse wide enough that the bands curve gently instead of running
// flat. The radii are fractions of the box, so every screen size keeps the
// same proportions. SVG rather than Skia: it paints on mount, so the screen
// never flashes black for a frame.
export const BACKDROP_COLORS = [
  '#000001',
  '#08208A',
  '#1249EA',
  '#60A2F9',
  '#B1D2FF',
];
const POSITIONS = [0, 0.285, 0.503, 0.756, 1];

const CENTER_Y = -0.05;
const RADIUS_X = 2.46;
const RADIUS_Y = 1.438;

// Squeezes the dark top and light bottom into thin bands so the mid blues
// fill more of the screen. Across the visible range the colours change
// 1 + k·cos(2πu) times as fast, u running 0 → 1 from centre to bottom edge.
const MIDTONE_STRETCH = 0.45;
const REMAP_SEGMENTS = 16;
const T_BOTTOM = (1 - CENTER_Y) / RADIUS_Y;

const BASE = BACKDROP_COLORS.map((color, i) => ({
  color,
  position: POSITIONS[i],
  rgb: [1, 3, 5].map(j => parseInt(color.slice(j, j + 2), 16)),
}));

const sampleBase = (t: number) => {
  const i = Math.max(
    1,
    BASE.findIndex(stop => stop.position >= t),
  );
  const from = BASE[i - 1];
  const to = BASE[i];
  const k = (t - from.position) / (to.position - from.position);
  const rgb = from.rgb.map((value, j) =>
    Math.round(value + (to.rgb[j] - value) * k),
  );
  return `rgb(${rgb.join(', ')})`;
};

const STOPS = [
  ...Array.from({length: REMAP_SEGMENTS + 1}, (_, i) => {
    const u = i / REMAP_SEGMENTS;
    const source =
      u + (MIDTONE_STRETCH * Math.sin(2 * Math.PI * u)) / (2 * Math.PI);
    return {offset: u * T_BOTTOM, color: sampleBase(source * T_BOTTOM)};
  }),
  ...BASE.filter(stop => stop.position > T_BOTTOM).map(stop => ({
    offset: stop.position,
    color: stop.color,
  })),
];

const Backdrop = React.memo(() => (
  <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
    <Defs>
      <RadialGradient
        id="screenBackdrop"
        gradientUnits="objectBoundingBox"
        cx={0.5}
        cy={CENTER_Y}
        rx={RADIUS_X}
        ry={RADIUS_Y}>
        {STOPS.map(stop => (
          <Stop key={stop.offset} offset={stop.offset} stopColor={stop.color} />
        ))}
      </RadialGradient>
    </Defs>
    <Rect width="100%" height="100%" fill="url(#screenBackdrop)" />
  </Svg>
));

// The Main wallet's card gradient, fitted to the strip above a sheet as the
// wallet's is to its card: black on the sheet's edge, lightening upwards.
const SheetBackdrop = React.memo(({sheetTop}: {sheetTop: number}) => (
  <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
    <Defs>
      <RadialGradient
        id="sheetBackdrop"
        gradientUnits="objectBoundingBox"
        cx={0.5}
        cy={sheetTop}
        rx={GRADIENT_RX_RATIO}
        ry={sheetTop * GRADIENT_RY_RATIO}>
        {GRADIENT_COLORS.map((color, i) => (
          <Stop key={color} offset={GRADIENT_POSITIONS[i]} stopColor={color} />
        ))}
      </RadialGradient>
    </Defs>
    <Rect width="100%" height="100%" fill="url(#sheetBackdrop)" />
  </Svg>
));

// The onboarding artboard's gradient: the black glows behind the logo. The
// iOS splash's BootSplashGradient image is a one-off render of it, centred on
// the splash's logo, so it won't follow changes here.
const LOGO_GLOW_CENTER_Y = 0.2798;
const LOGO_GLOW_RADIUS_X = 5.594;
const LOGO_GLOW_RADIUS_Y = 1.202;

const LogoBackdrop = React.memo(() => (
  <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
    <Defs>
      <RadialGradient
        id="logoBackdrop"
        gradientUnits="objectBoundingBox"
        cx={0.5}
        cy={LOGO_GLOW_CENTER_Y}
        rx={LOGO_GLOW_RADIUS_X}
        ry={LOGO_GLOW_RADIUS_Y}>
        {BASE.map(stop => (
          <Stop
            key={stop.position}
            offset={stop.position}
            stopColor={stop.color}
          />
        ))}
      </RadialGradient>
    </Defs>
    <Rect width="100%" height="100%" fill="url(#logoBackdrop)" />
  </Svg>
));

interface Props {
  style?: StyleProp<ViewStyle>;
  // Where a sheet covering most of the screen starts, as a fraction of the
  // box height. Swaps in the Main wallet's gradient above it.
  sheetTop?: number;
  // Swaps in the onboarding artboard's gradient, glowing behind a logo.
  logoGlow?: boolean;
  children?: React.ReactNode;
}

const GradientBackground: React.FC<Props> = ({
  style,
  sheetTop,
  logoGlow,
  children,
}) => (
  <View style={style}>
    {sheetTop !== undefined ? (
      <SheetBackdrop sheetTop={sheetTop} />
    ) : logoGlow ? (
      <LogoBackdrop />
    ) : (
      <Backdrop />
    )}
    {children}
  </View>
);

export default GradientBackground;
