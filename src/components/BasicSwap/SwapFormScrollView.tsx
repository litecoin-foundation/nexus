import React, {useContext, useEffect, useRef, useState} from 'react';
import {Keyboard, Platform, StyleSheet, TextInput} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from 'react-native-reanimated';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import {ScreenSizeContext} from '../../context/screenSize';
import {colors} from '../../theme/basicswap';
import {SwapFormContext} from '../glassChromeFeeds';
import {getTabBarBandHeight} from '../glassTabBarLayout';
import {SwapLayout} from './SwapLayout';
import ScanBanner from './ScanBanner';
import {useKeyboardHeight} from './useKeyboardHeight';

const SwapFormScrollView = ({children}: React.PropsWithChildren) => {
  const {height} = useContext(ScreenSizeContext);
  const insets = useSafeAreaInsets();
  const form = useContext(SwapFormContext);
  const focused = useIsFocused();
  const keyboardHeight = useKeyboardHeight();
  const drawRows = focused && !keyboardHeight;
  const viewport = form?.viewportHeight;
  const localOffset = useSharedValue(0);
  const scrollY = form?.scrollY ?? localOffset;
  const scroll = useRef<Animated.ScrollView>(null);
  const [viewportHeight, setViewportHeight] = useState(0);

  const [androidOverlap, setAndroidOverlap] = useState(0);

  useEffect(() => {
    if (viewport) viewport.value = viewportHeight;
  }, [viewport, viewportHeight]);

  const onScroll = useAnimatedScrollHandler(
    {
      onScroll: event => {
        scrollY.value = event.contentOffset.y;
      },
    },
    [scrollY],
  );

  // iOS handles the focused input and keyboard inset natively. On Android
  // the app can be fixed-height or resized by the OS. Only the part still
  // covered by the keyboard needs extra scroll range.
  useEffect(() => {
    if (Platform.OS !== 'android' || !keyboardHeight) return;
    let active = true;
    const keyboardTop = Keyboard.metrics()?.screenY ?? height - keyboardHeight;
    scroll.current
      ?.getNativeScrollRef()
      ?.measureInWindow((_x, y, _width, h) => {
        if (!active) return;
        setAndroidOverlap(Math.max(0, y + h - keyboardTop));
        TextInput.State.currentlyFocusedInput()?.measureInWindow(
          (_left, top, _w, inputHeight) => {
            const covered = top + inputHeight + 16 - keyboardTop;
            if (active && covered > 0) {
              scroll.current?.scrollTo({
                y: scrollY.value + covered,
                animated: true,
              });
            }
          },
        );
      });
    return () => {
      active = false;
    };
  }, [height, keyboardHeight, viewportHeight, scrollY]);

  const clearance = keyboardHeight
    ? Platform.OS === 'android'
      ? androidOverlap
      : 0
    : getTabBarBandHeight(height, insets.bottom);

  return (
    <Animated.ScrollView
      testID="mbsx-form"
      ref={scroll}
      style={styles.scroller}
      contentInsetAdjustmentBehavior="never"
      automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{paddingBottom: clearance}}
      scrollIndicatorInsets={{bottom: clearance}}
      scrollEventThrottle={1}
      onScroll={onScroll}
      onLayout={event => setViewportHeight(event.nativeEvent.layout.height)}>
      {form && focused ? <ScanBanner inset /> : null}
      <SwapLayout
        testID="mbsx-form-content"
        publish={drawRows ? form?.setRows : undefined}
        onOrigin={y => {
          if (form) form.contentTop.value = y;
        }}
        style={styles.content}>
        {children}
      </SwapLayout>
    </Animated.ScrollView>
  );
};

const styles = StyleSheet.create({
  scroller: {flex: 1},
  content: {
    backgroundColor: colors.page,
    paddingHorizontal: '4%',
    paddingVertical: 16,
    gap: 12,
  },
});

export default SwapFormScrollView;
