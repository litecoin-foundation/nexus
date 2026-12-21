import {useContext} from 'react';
import {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useDerivedValue,
  type DerivedValue,
  type SharedValue,
} from 'react-native-reanimated';

import {MainTabSlideContext} from '../navigation/mainTabs';
import {
  tabContentOpacity,
  tabSwitchContent,
  tabSwitchPresence,
} from './tabScreenTransitions';

export const useTabPresence = (page: 1 | 2) => {
  const slide = useContext(MainTabSlideContext);
  const target = slide?.target;
  const progress = slide?.progress;
  return useDerivedValue(() =>
    tabSwitchPresence(page, target, progress?.value ?? 0),
  );
};

// Keep the outgoing background in place while the two sets of controls
// crossfade over it. Its gradient and both lists follow the incoming height.
export const useTabPage = (
  page: 1 | 2,
  transition: SharedValue<number>,
  headerHeight: DerivedValue<number>,
  surfaceOpacity: DerivedValue<number>,
) => {
  const slide = useContext(MainTabSlideContext);
  const sliding = !!slide;
  const target = slide?.target;
  const progress = slide?.progress;
  const incoming = target === page;
  const movingHeight = slide?.height;
  const presence = useTabPresence(page);
  const height = useDerivedValue(
    () => movingHeight?.value ?? headerHeight.value,
  );
  const appearance = useDerivedValue(() => (sliding ? 1 : transition.value));
  const contentOpacity = useDerivedValue(() =>
    sliding
      ? tabSwitchContent(page, target, progress?.value ?? 0)
      : tabContentOpacity(transition.value),
  );
  const fadeStyle = useAnimatedStyle(() => ({
    opacity: sliding ? 1 : surfaceOpacity.value,
  }));
  const gradientStyle = useAnimatedStyle(() => ({height: height.value}));
  const segmentsStyle = useAnimatedStyle(() => {
    const settled = interpolate(
      appearance.value,
      [0.16, 0.88],
      [0, 1],
      Extrapolation.CLAMP,
    );
    return {
      opacity: settled * presence.value,
      transform: [{translateY: (1 - settled) * -12}],
    };
  });
  return {
    sliding,
    incoming,
    presence,
    height,
    appearance,
    contentOpacity,
    fadeStyle,
    gradientStyle,
    segmentsStyle,
  };
};
