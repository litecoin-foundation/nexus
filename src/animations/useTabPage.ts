import {useContext} from 'react';
import {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useDerivedValue,
  type DerivedValue,
  type SharedValue,
} from 'react-native-reanimated';

import {ScreenSizeContext} from '../context/screenSize';
import {MainTabSlideContext} from '../navigation/mainTabs';
import {tabSlideX} from './tabScreenTransitions';

export const useTabOffset = (page: 1 | 2) => {
  const {width} = useContext(ScreenSizeContext);
  const slide = useContext(MainTabSlideContext);
  const target = slide?.target;
  const progress = slide?.progress;
  return useDerivedValue(() =>
    tabSlideX(page, target, progress?.value ?? 0, width),
  );
};

// Keep the outgoing background in place while both sets of controls move
// across it. Its gradient and both scroll views follow the incoming height.
export const useTabPage = (
  page: 1 | 2,
  transition: SharedValue<number>,
  headerHeight: DerivedValue<number>,
  surfaceOpacity: DerivedValue<number>,
) => {
  const slide = useContext(MainTabSlideContext);
  const sliding = !!slide;
  const incoming = slide?.target === page;
  const movingHeight = slide?.height;
  const offsetX = useTabOffset(page);
  const height = useDerivedValue(
    () => movingHeight?.value ?? headerHeight.value,
  );
  const appearance = useDerivedValue(() => (sliding ? 1 : transition.value));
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
      opacity: settled,
      transform: [
        {translateX: offsetX.value},
        {translateY: (1 - settled) * -12},
      ],
    };
  });
  return {
    sliding,
    incoming,
    offsetX,
    height,
    appearance,
    fadeStyle,
    gradientStyle,
    segmentsStyle,
  };
};
