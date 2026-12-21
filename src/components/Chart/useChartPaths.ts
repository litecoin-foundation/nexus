import {useEffect, useMemo} from 'react';
import {useSharedValue, withDelay, withTiming} from 'react-native-reanimated';
import {Skia} from 'react-native-skia';

// Keep the D3 paths and their animation together. Changes to unrelated chart
// state should neither parse the SVG again nor restart the reveal.
export const useChartPaths = ({line, area}: {line: string; area: string}) => {
  const paths = useMemo(() => {
    if (line && area) {
      try {
        return {
          linePath: Skia.Path.MakeFromSVGString(line),
          areaPath: Skia.Path.MakeFromSVGString(area),
        };
      } catch {
        // A malformed price sample can produce an invalid coordinate.
      }
    }
    return {linePath: null, areaPath: null};
  }, [line, area]);

  const animatedDashOffset = useSharedValue(2400);
  const animatedGradientOpacity = useSharedValue(0);
  useEffect(() => {
    if (!paths.linePath) {
      return;
    }
    animatedDashOffset.value = 2400;
    animatedGradientOpacity.value = 0;
    animatedDashOffset.value = withTiming(0, {duration: 1000});
    animatedGradientOpacity.value = withDelay(
      500,
      withTiming(1, {duration: 500}),
    );
  }, [paths, animatedDashOffset, animatedGradientOpacity]);

  return {...paths, animatedDashOffset, animatedGradientOpacity};
};
