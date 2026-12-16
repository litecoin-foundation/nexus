import React, {useContext} from 'react';
import {
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import {ScreenSizeContext} from '../../context/screenSize';
import {colors} from '../../theme/basicswap';
import {GAP_RATIO} from '../ButtonsV2/fixedBottomStyle';
import {getTabBarBandHeight} from '../glassTabBarLayout';

type Props = React.PropsWithChildren<{
  aboveTabs?: boolean;
  keyboardHeight?: number;
  notice?: React.ReactNode;
}>;

// The tab stack ends at the top of the glass band. Full-screen routes
// extend to the system navigation area. Reserve each inset only once.
const SwapFooter = ({
  aboveTabs,
  keyboardHeight = 0,
  notice,
  children,
}: Props) => {
  const {width, height} = useContext(ScreenSizeContext);
  const {bottom} = useSafeAreaInsets();
  const window = useWindowDimensions();
  const gutter = width * GAP_RATIO;
  const tabInset = aboveTabs ? getTabBarBandHeight(height, bottom) : 0;
  const keyboardOverlap =
    Platform.OS === 'android' && keyboardHeight
      ? Math.max(
          0,
          window.height -
            (Keyboard.metrics()?.screenY ?? height - keyboardHeight),
        )
      : keyboardHeight;
  const paddingBottom = keyboardHeight
    ? Math.max(0, keyboardOverlap - tabInset) + 12
    : aboveTabs
      ? 12
      : Math.max(gutter, bottom);

  return (
    <View
      testID="mbsx-footer"
      style={[styles.footer, {paddingHorizontal: gutter, paddingBottom}]}>
      {notice ? (
        <ScrollView
          style={[styles.notice, {maxHeight: (height - keyboardHeight) * 0.3}]}
          keyboardShouldPersistTaps="handled"
          alwaysBounceVertical={false}>
          {notice}
        </ScrollView>
      ) : null}
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  footer: {
    backgroundColor: colors.page,
    paddingTop: 8,
    gap: 10,
  },
  notice: {flexGrow: 0},
});

export default SwapFooter;
