import {Easing, Extrapolation, interpolate} from 'react-native-reanimated';

export const TAB_OPEN = {
  duration: 380,
  easing: Easing.bezier(0.32, 0, 0.24, 1),
};
export const TAB_CLOSE = {
  duration: 320,
  easing: Easing.bezier(0.4, 0, 0.6, 1),
};
export const TAB_HEADER_ARRIVAL = [0.12, 0.84];
export const TAB_HEADER_RISE = 10;

// Shop and Swaps travel edge to edge over one continuous gradient. While
// the new screen publishes its first feed, keep the old one exactly in place.
export const tabSlideX = (
  page: 1 | 2,
  target: 1 | 2 | undefined,
  progress: number,
  width: number,
) => {
  'worklet';
  if (!target) return 0;
  const position = target === 2 ? 1 + progress : 2 - progress;
  return (page - position) * width;
};

export const tabSurfaceOpacity = (transition: number) => {
  'worklet';
  return interpolate(transition, [0, 0.55], [0, 1], Extrapolation.CLAMP);
};

// Exchange opaque row recordings as the gradient starts to move. The
// native title, controls and Wallet chart already overlap at this point.
const ROW_HANDOFF = 0.38;
export const tabContentOpacity = (transition: number) => {
  'worklet';
  return interpolate(
    transition,
    [ROW_HANDOFF, 0.96],
    [0, 1],
    Extrapolation.CLAMP,
  );
};

export const walletRowsOpacity = (transition: number) => {
  'worklet';
  return interpolate(transition, [0, ROW_HANDOFF], [1, 0], Extrapolation.CLAMP);
};

export const tabGradientHeight = (
  transition: number,
  origin: number,
  headerHeight: number,
  fromTab = false,
) => {
  'worklet';
  const travelled = interpolate(
    transition,
    [fromTab ? 0 : ROW_HANDOFF, 1],
    [0, 1],
    Extrapolation.CLAMP,
  );
  return origin + (headerHeight - origin) * travelled;
};
