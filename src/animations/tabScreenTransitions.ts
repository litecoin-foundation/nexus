import {Easing, Extrapolation, interpolate} from 'react-native-reanimated';

import {FADE_EASING} from './screenTransitions';

export const TAB_OPEN = {
  duration: 380,
  easing: Easing.bezier(0.32, 0, 0.24, 1),
};
export const TAB_CLOSE = {
  duration: 320,
  easing: Easing.bezier(0.4, 0, 0.6, 1),
};
// Shop and Swaps are peers: switching is quicker than opening from the wallet
export const TAB_SWITCH = {
  duration: 320,
  easing: Easing.linear,
};
export const TAB_HEADER_ARRIVAL = [0.12, 0.84];
export const TAB_HEADER_RISE = 10;

// Exchange opaque row recordings as the gradient starts to move. The
// native title, controls and Wallet chart already overlap at this point.
const ROW_HANDOFF = 0.38;

export const tabSwitchTravel = (progress: number) => {
  'worklet';
  return 1 - Math.pow(1 - Math.min(Math.max(progress, 0), 1), 5);
};

export const tabSwitchPresence = (
  page: 1 | 2,
  target: 1 | 2 | undefined,
  progress: number,
) => {
  'worklet';
  if (!target) return 1;
  const arrived = FADE_EASING(progress);
  return page === target ? arrived : 1 - arrived;
};

export const tabSwitchContent = (
  page: 1 | 2,
  target: 1 | 2 | undefined,
  progress: number,
) => {
  'worklet';
  if (!target) return 1;
  const arrived = FADE_EASING(progress);
  return page === target
    ? interpolate(arrived, [ROW_HANDOFF, 1], [0, 1], Extrapolation.CLAMP)
    : interpolate(arrived, [0, ROW_HANDOFF], [1, 0], Extrapolation.CLAMP);
};

export const tabSurfaceOpacity = (transition: number) => {
  'worklet';
  return interpolate(transition, [0, 0.55], [0, 1], Extrapolation.CLAMP);
};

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
  const travelled = fromTab
    ? tabSwitchTravel(transition)
    : interpolate(transition, [ROW_HANDOFF, 1], [0, 1], Extrapolation.CLAMP);
  return origin + (headerHeight - origin) * travelled;
};
