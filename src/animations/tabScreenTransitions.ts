import {Easing, Extrapolation, interpolate} from 'react-native-reanimated';

export const TAB_OPEN = {
  duration: 380,
  easing: Easing.bezier(0.22, 1, 0.36, 1),
};
export const TAB_CLOSE = {
  duration: 300,
  easing: Easing.bezier(0.4, 0, 0.6, 1),
};
export const TAB_HEADER_ARRIVAL = [0.45, 0.8];
export const TAB_HEADER_RISE = 6;

export const tabSurfaceOpacity = (transition: number) => {
  'worklet';
  return interpolate(transition, [0, 0.35], [0, 1], Extrapolation.CLAMP);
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
    [fromTab ? 0 : 0.35, 1],
    [0, 1],
    Extrapolation.CLAMP,
  );
  return origin + (headerHeight - origin) * travelled;
};
