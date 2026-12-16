import React, {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {Keyboard, Platform, StyleSheet, TextInput} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import Animated, {
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import {MainTabSlideContext} from '../../navigation/mainTabs';
import {ScreenSizeContext} from '../../context/screenSize';
import {colors} from '../../theme/basicswap';
import {BUTTON_HEIGHT_RATIO} from '../ButtonsV2/BlueButtonV2';
import {SwapFormContext} from '../glassChromeFeeds';
import {getTabBarBandHeight} from '../glassTabBarLayout';
import {SwapLayout} from './SwapLayout';
import ScanBanner from './ScanBanner';
import {useKeyboardHeight} from './useKeyboardHeight';

const ACTION_GAP = 12;

type Props = React.PropsWithChildren<{action: React.ReactElement}>;

const SwapFormScrollView = ({children, action}: Props) => {
  const {height} = useContext(ScreenSizeContext);
  const insets = useSafeAreaInsets();
  const form = useContext(SwapFormContext);
  const focused = useIsFocused();
  // The navigator blurs Swaps at the start of its slide to Shop. Keep the
  // banner and recording aligned until the page has actually left the glass.
  const visible = useContext(MainTabSlideContext)?.target === 1 || focused;
  const keyboardHeight = useKeyboardHeight();
  const drawRows = visible && !keyboardHeight;
  const viewport = form?.viewportHeight;
  const localOffset = useSharedValue(0);
  const scrollY = form?.scrollY ?? localOffset;
  const scroll = useRef<Animated.ScrollView>(null);
  const [androidHeight, setAndroidHeight] = useState(0);
  const [androidOverlap, setAndroidOverlap] = useState(0);
  const buttonHeight = height * BUTTON_HEIGHT_RATIO;

  // The page follows the header as tabs slide. Keep the button level with
  // the glass bar, which moves horizontally but never follows the header.
  const headerShift = form?.offsetY;
  const pinnedStyle = useAnimatedStyle(() => ({
    transform: [{translateY: -(headerShift?.value ?? 0)}],
  }));

  const onScroll = useAnimatedScrollHandler(
    {
      onScroll: event => {
        scrollY.value = event.contentOffset.y;
      },
    },
    [scrollY],
  );

  // Android can resize the window itself. Only reserve the part of the
  // scroll view still covered by the keyboard.
  useEffect(() => {
    if (Platform.OS !== 'android' || !keyboardHeight || !focused) return;
    let active = true;
    const keyboardTop = Keyboard.metrics()?.screenY ?? height - keyboardHeight;
    scroll.current
      ?.getNativeScrollRef()
      ?.measureInWindow((_x, y, _width, h) => {
        if (active) setAndroidOverlap(Math.max(0, y + h - keyboardTop));
      });
    return () => {
      active = false;
    };
  }, [height, keyboardHeight, androidHeight, focused]);

  // Native keyboard avoidance stops at the keyboard. Leave room for the
  // pinned button as well, including when focus moves to another field.
  const revealInput = useCallback(() => {
    if (!focused || !keyboardHeight) return;
    const keyboardTop = Keyboard.metrics()?.screenY ?? height - keyboardHeight;
    const input = TextInput.State.currentlyFocusedInput();
    input?.measureInWindow((_x, y, _width, h) => {
      const covered = y + h + buttonHeight + ACTION_GAP + 16 - keyboardTop;
      if (covered > 0 && input === TextInput.State.currentlyFocusedInput()) {
        scroll.current?.scrollTo({y: scrollY.value + covered, animated: true});
      }
    });
  }, [focused, keyboardHeight, height, buttonHeight, scrollY]);

  useEffect(() => {
    if (!focused || !keyboardHeight) return;
    if (Platform.OS === 'ios') {
      const listener = Keyboard.addListener('keyboardDidShow', revealInput);
      return () => listener?.remove();
    }
    revealInput();
  }, [focused, keyboardHeight, androidOverlap, revealInput]);

  const bottom = keyboardHeight
    ? Platform.OS === 'android'
      ? androidOverlap
      : keyboardHeight
    : getTabBarBandHeight(height, insets.bottom);
  // On iOS the scroll view already includes the keyboard in its native inset.
  const clearance =
    buttonHeight +
    ACTION_GAP +
    (keyboardHeight && Platform.OS === 'ios' ? 0 : bottom);

  return (
    <>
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
        onFocus={revealInput}
        onLayout={event => {
          const h = event.nativeEvent.layout.height;
          if (viewport) viewport.value = h;
          if (Platform.OS === 'android')
            setAndroidHeight(keyboardHeight ? h : 0);
        }}>
        {form && visible ? <ScanBanner inset /> : null}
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
      <Animated.View
        testID="mbsx-footer"
        style={[styles.action, {bottom: bottom + ACTION_GAP}, pinnedStyle]}>
        {action}
      </Animated.View>
    </>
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
  action: {
    position: 'absolute',
    left: '4%',
    right: '4%',
    borderRadius: 999,
    backgroundColor: colors.page,
  },
});

export default SwapFormScrollView;
