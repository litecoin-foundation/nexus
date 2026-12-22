import React, {useContext} from 'react';
import {StyleSheet} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';

import {CARD_FOLD_RADIUS_RATIO} from '../../animations/useNewMainAnims';
import {ScreenSizeContext} from '../../context/screenSize';
import {SKIN_GRADIENT_COLORS, SKIN_GRADIENT_LOCATIONS} from '../FoldedSkinView';

const ShopHeaderBackground: React.FC<{radiusRatio?: number}> = ({
  radiusRatio = CARD_FOLD_RADIUS_RATIO,
}) => {
  const {height} = useContext(ScreenSizeContext);
  const radius = height * radiusRatio;

  return (
    <LinearGradient
      pointerEvents="none"
      style={[
        styles.fill,
        {
          borderBottomLeftRadius: radius,
          borderBottomRightRadius: radius,
        },
      ]}
      colors={SKIN_GRADIENT_COLORS}
      locations={SKIN_GRADIENT_LOCATIONS}
    />
  );
};

const styles = StyleSheet.create({
  fill: {
    ...StyleSheet.absoluteFillObject,
    borderCurve: 'continuous',
  },
});

export default ShopHeaderBackground;
