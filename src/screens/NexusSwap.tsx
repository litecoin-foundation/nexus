import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import {
  CommonActions,
  StackActions,
  useFocusEffect,
} from '@react-navigation/native';
import type {StackScreenProps} from '@react-navigation/stack';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import LinearGradient from 'react-native-linear-gradient';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import {ScreenSizeContext} from '../context/screenSize';
import {useAppSelector} from '../store/hooks';
import BasicSwapStack, {
  type SwapNavigation,
  type SwapRouteName,
} from '../navigation/BasicSwapStack';
import {selectMainTab} from '../navigation/mainTabs';
import type {MainStackParamList} from '../navigation/types';
import {useSwapSession} from '../components/BasicSwap/useSwapSession';
import {useKeyboardHeight} from '../components/BasicSwap/useKeyboardHeight';
import StartingScreen from '../components/BasicSwap/StartingScreen';
import BridgeStatus from '../components/BasicSwap/BridgeStatus';
import AnchorDispute from '../components/BasicSwap/AnchorDispute';
import ScanBanner from '../components/BasicSwap/ScanBanner';
import TorIndicator from '../components/BasicSwap/TorIndicator';
import TabScreenHeader from '../components/TabScreenHeader';
import SegmentedPills from '../components/ButtonsV2/SegmentedPills';
import {useScreenHeaderLayout} from '../components/ScreenHeader';
import {
  useGlassWalletFeed,
  useGlassSwapFeedPublisher,
  type GlassSwapFeed,
} from '../components/glassChromeFeeds';
import {getTabBarBandHeight} from '../components/glassTabBarLayout';
import {
  SKIN_GRADIENT_COLORS,
  SKIN_GRADIENT_LOCATIONS,
} from '../components/FoldedSkinView';
import {SHEET_BACKGROUND} from '../components/GlassTxRows';
import {
  getShopHeaderHeight,
  getShopSearchBlock,
  getShopSegmentsTop,
  SHOP_HEADER_INSET_RATIO,
} from '../components/GiftCardShop/GlassShopRows';
import {CARD_FOLD_RADIUS_RATIO} from '../animations/useNewMainAnims';
import {TAB_OPEN} from '../animations/tabScreenTransitions';
import {useMainTabTransition} from '../animations/useMainTabTransition';

const SECTIONS = [
  {key: 'CreateSwap', title: 'Swap'},
  {key: 'SwapList', title: 'History'},
  {key: 'RequestList', title: 'Requests'},
] as const;

const TITLES: Record<SwapRouteName, string> = {
  CreateSwap: 'Swaps',
  SwapList: 'Swaps',
  RequestList: 'Swaps',
  SwapDetail: 'Swap',
  RequestDetail: 'Request',
  PayInDetail: 'Pay-in',
  AddressList: 'Saved addresses',
  CoinAddresses: 'Addresses',
  MbsxSettings: 'Swap settings',
  ElectrumServers: 'Electrum servers',
  ElectrumServer: 'Electrum server',
  CoinRateServices: 'Coin rate services',
  MbsxTerms: 'Terms and Conditions',
  MbsxPrivacy: 'Privacy Policy',
  MbsxDebug: 'Swap diagnostics',
};

const NexusSwap = ({
  navigation,
  route,
}: StackScreenProps<MainStackParamList, 'NexusSwap'>) => {
  const {width, height} = useContext(ScreenSizeContext);
  const insets = useSafeAreaInsets();
  const wallet = useGlassWalletFeed();
  const {checkedConsent, retry} = useSwapSession();
  const running = useAppSelector(state => state.mbsx.running);
  const error = useAppSelector(state => state.mbsx.error);
  const firstStart = useAppSelector(state => state.mbsx.firstStart);
  const consentDue = useAppSelector(state => state.mbsx.consentDue);
  const canNavigate =
    checkedConsent && !consentDue && !firstStart && (running || !!error);
  // Keep forms and navigation in place while the native engine reconnects.
  const [contentMounted, setContentMounted] = useState(canNavigate);
  useEffect(() => {
    if (canNavigate) setContentMounted(true);
  }, [canNavigate]);

  const [screen, setScreen] = useState<SwapRouteName>(
    route.params?.screen ?? 'CreateSwap',
  );
  const childNavigation = useRef<SwapNavigation | null>(null);
  const sectionIndex = SECTIONS.findIndex(section => section.key === screen);
  const showSections = canNavigate && sectionIndex !== -1;
  const {cardHeight} = useScreenHeaderLayout();
  const headerHeight =
    getShopHeaderHeight(width, height, insets.top) - getShopSearchBlock(height);
  const bottomBandHeight = getTabBarBandHeight(height, insets.bottom);
  const keyboardHeight = useKeyboardHeight(true);
  // Android resizes the activity. On iOS the keyboard covers the full window.
  const bottomClearance =
    keyboardHeight > 0
      ? Platform.OS === 'ios'
        ? keyboardHeight
        : 0
      : bottomBandHeight;
  const desiredHeight = sectionIndex === -1 ? cardHeight : headerHeight;
  const targetHeight = useSharedValue(desiredHeight);
  const finishClose = useCallback(() => {
    navigation.popTo('MainScreen', {}, {merge: true});
  }, [navigation]);
  const {
    transition,
    headerHeight: animatedHeaderHeight,
    surfaceOpacity,
    beneathCut,
    presented,
    ownsHeader,
    canvasActive,
    close: closeSwap,
  } = useMainTabTransition(targetHeight, finishClose);
  useEffect(() => {
    targetHeight.value =
      transition.value < 1
        ? desiredHeight
        : withTiming(desiredHeight, {
            duration: 240,
            easing: TAB_OPEN.easing,
          });
  }, [desiredHeight, targetHeight, transition]);

  const onScreenChange = useCallback(
    (name: SwapRouteName, child: SwapNavigation) => {
      childNavigation.current = child;
      setScreen(name);
    },
    [],
  );

  const onBack = useCallback(() => {
    if (
      canNavigate &&
      sectionIndex === -1 &&
      childNavigation.current?.canGoBack()
    ) {
      childNavigation.current.goBack();
    } else {
      closeSwap();
    }
  }, [canNavigate, sectionIndex, closeSwap]);

  useFocusEffect(
    useCallback(() => {
      // Child stack routes get the first opportunity to handle their own Back.
      const subscription = BackHandler.addEventListener(
        'hardwareBackPress',
        () => {
          onBack();
          return true;
        },
      );
      return () => subscription.remove();
    }, [onBack]),
  );

  const onSelectSection = useCallback(
    (index: number) => {
      if (index === 0) closeSwap();
      else selectMainTab(navigation, index);
    },
    [closeSwap, navigation],
  );

  const selectSection = useCallback((index: number) => {
    const child = childNavigation.current;
    if (!child) return;
    const target = SECTIONS[index].key;
    if (child.getState().routes.some(entry => entry.name === target)) {
      child.dispatch(StackActions.popTo(target, undefined, {merge: true}));
    } else {
      child.dispatch(CommonActions.navigate(target));
    }
  }, []);

  const feed = useMemo<GlassSwapFeed>(
    () => ({
      presented,
      ownsHeader,
      canvasActive,
      transition,
      headerHeight: animatedHeaderHeight,
      onSelectSection,
    }),
    [
      presented,
      ownsHeader,
      canvasActive,
      transition,
      animatedHeaderHeight,
      onSelectSection,
    ],
  );
  useGlassSwapFeedPublisher(feed);

  const fadeStyle = useAnimatedStyle(() => ({opacity: surfaceOpacity.value}));
  const gradientStyle = useAnimatedStyle(() => ({
    height: animatedHeaderHeight.value,
  }));
  const contentStyle = useAnimatedStyle(() => {
    return {
      opacity: beneathCut.value
        ? 0
        : interpolate(
            transition.value,
            [0.45, 0.75],
            [0, 1],
            Extrapolation.CLAMP,
          ),
      top: animatedHeaderHeight.value,
    };
  });
  const segmentsStyle = useAnimatedStyle(() => {
    const settled = interpolate(
      transition.value,
      [0.45, 0.75],
      [0, 1],
      Extrapolation.CLAMP,
    );
    return {opacity: settled, transform: [{translateY: (1 - settled) * -12}]};
  });
  const styles = useMemo(() => getStyles(width, height), [width, height]);
  const backPan = Gesture.Pan()
    .enabled(sectionIndex !== -1 || !canNavigate)
    .onTouchesDown((event, manager) => {
      if (event.allTouches[0].x > 32) manager.fail();
    })
    .activeOffsetX(12)
    .failOffsetY([-16, 16])
    .onUpdate(event => {
      'worklet';
      transition.value =
        1 -
        Math.min(Math.max(event.translationX / (width * 0.75), 0), 1) * 0.999;
    })
    .onEnd(event => {
      'worklet';
      if (transition.value < 0.65 || event.velocityX > 500) {
        runOnJS(closeSwap)();
      } else {
        transition.value = withTiming(1, {
          duration: 220,
          easing: Easing.out(Easing.quad),
        });
      }
    });

  return (
    <GestureDetector gesture={backPan}>
      <Animated.View
        testID="nexus-swaps"
        style={[StyleSheet.absoluteFill, fadeStyle]}
        pointerEvents={presented ? 'auto' : 'none'}>
        <View style={styles.sheet} />
        <Animated.View style={[styles.gradientCard, gradientStyle]}>
          <LinearGradient
            style={StyleSheet.absoluteFill}
            colors={SKIN_GRADIENT_COLORS}
            locations={SKIN_GRADIENT_LOCATIONS}
          />
        </Animated.View>
        <Animated.View
          testID="nexus-swap-content"
          style={[
            styles.content,
            {
              bottom: bottomClearance,
              left: insets.left,
              right: insets.right,
            },
            contentStyle,
          ]}
          onTouchMove={wallet?.onContentActivity}>
          {contentMounted || canNavigate ? (
            <View
              style={styles.stack}
              pointerEvents={canNavigate ? 'auto' : 'none'}
              accessibilityElementsHidden={!canNavigate}
              importantForAccessibility={
                canNavigate ? 'auto' : 'no-hide-descendants'
              }>
              <ScrollView style={styles.notices} alwaysBounceVertical={false}>
                <BridgeStatus />
                <AnchorDispute />
                <ScanBanner />
              </ScrollView>
              <BasicSwapStack onScreenChange={onScreenChange} />
            </View>
          ) : null}
          {!checkedConsent ? (
            <View style={styles.loading}>
              <ActivityIndicator
                color="#1162E6"
                accessibilityLabel="Loading swaps"
              />
            </View>
          ) : (
            <StartingScreen onRetry={retry} />
          )}
        </Animated.View>
        {showSections ? (
          <Animated.View
            style={[
              styles.segments,
              {top: getShopSegmentsTop(width, height, insets.top)},
              segmentsStyle,
            ]}>
            <SegmentedPills
              segments={[...SECTIONS]}
              activeIndex={sectionIndex}
              onSelect={selectSection}
              width={width * (1 - SHOP_HEADER_INSET_RATIO * 2)}
            />
          </Animated.View>
        ) : null}
        <TabScreenHeader
          transition={transition}
          presented={presented}
          drawerOpen={false}
          title={canNavigate ? TITLES[screen] : 'Swaps'}
          onBack={onBack}
          onToggleDrawer={() =>
            childNavigation.current?.dispatch(
              CommonActions.navigate('MbsxSettings'),
            )
          }
          actionIcon={require('../assets/icons/settings-cog.png')}
          actionLabel="Swap settings"
          actionAccessory={<TorIndicator />}
          actionVisible={canNavigate && sectionIndex !== -1}
        />
      </Animated.View>
    </GestureDetector>
  );
};

const getStyles = (width: number, height: number) =>
  StyleSheet.create({
    sheet: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: SHEET_BACKGROUND,
    },
    gradientCard: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      borderBottomLeftRadius: height * CARD_FOLD_RADIUS_RATIO,
      borderBottomRightRadius: height * CARD_FOLD_RADIUS_RATIO,
      borderCurve: 'continuous',
      overflow: 'hidden',
    },
    content: {position: 'absolute', overflow: 'hidden'},
    segments: {position: 'absolute', left: width * SHOP_HEADER_INSET_RATIO},
    stack: {flex: 1},
    loading: {
      ...StyleSheet.absoluteFillObject,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: SHEET_BACKGROUND,
    },
    notices: {flexGrow: 0, maxHeight: height * 0.18},
  });

export default NexusSwap;
