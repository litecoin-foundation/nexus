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
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import {
  CommonActions,
  type CompositeScreenProps,
  StackActions,
  useFocusEffect,
} from '@react-navigation/native';
import type {StackScreenProps} from '@react-navigation/stack';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import LinearGradient from 'react-native-linear-gradient';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useDerivedValue,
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
import type {
  MainStackParamList,
  NewWalletStackParamList,
} from '../navigation/types';
import {useSwapSession} from '../components/BasicSwap/useSwapSession';
import StartingScreen from '../components/BasicSwap/StartingScreen';
import BridgeStatus from '../components/BasicSwap/BridgeStatus';
import AnchorDispute from '../components/BasicSwap/AnchorDispute';
import ScanBanner from '../components/BasicSwap/ScanBanner';
import TabScreenHeader from '../components/TabScreenHeader';
import SegmentedPills from '../components/ButtonsV2/SegmentedPills';
import {useScreenHeaderLayout} from '../components/ScreenHeader';
import {
  useGlassWalletFeed,
  SwapFormContext,
  useGlassSwapFeedPublisher,
  type GlassSwapFeed,
} from '../components/glassChromeFeeds';
import {getTabBarBandHeight} from '../components/glassTabBarLayout';
import {useSwapPicture} from '../components/BasicSwap/SwapSkiaRows';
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
import {useTabPage} from '../animations/useTabPage';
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
};

const NexusSwap = ({
  navigation,
  route,
}: CompositeScreenProps<
  StackScreenProps<MainStackParamList, 'NexusSwap'>,
  StackScreenProps<NewWalletStackParamList>
>) => {
  const {width, height} = useContext(ScreenSizeContext);
  const insets = useSafeAreaInsets();
  const wallet = useGlassWalletFeed();
  const {checkedConsent, retry} = useSwapSession();
  const error = useAppSelector(state => state.mbsx.error);
  const consentDue = useAppSelector(state => state.mbsx.consentDue);
  const canNavigate = checkedConsent && !consentDue;

  const [screen, setScreen] = useState<SwapRouteName>(
    route.params?.screen ?? 'CreateSwap',
  );
  const childNavigation = useRef<SwapNavigation | null>(null);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!checkedConsent) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setSettled(true));
    });
    return () => cancelAnimationFrame(frame);
  }, [checkedConsent]);
  const sectionIndex = SECTIONS.findIndex(section => section.key === screen);
  const showSections = canNavigate && sectionIndex !== -1;
  const {cardHeight} = useScreenHeaderLayout();
  const headerHeight =
    getShopHeaderHeight(width, height, insets.top) - getShopSearchBlock(height);
  const showForm = screen === 'CreateSwap' && canNavigate && !error;
  const bottomInset = showForm ? 0 : getTabBarBandHeight(height, insets.bottom);
  const desiredHeight =
    sectionIndex === -1 || (checkedConsent && consentDue)
      ? cardHeight
      : headerHeight;
  const targetHeight = useSharedValue(desiredHeight);
  const finishClose = useCallback(() => {
    navigation.popTo('MainScreen', {}, {merge: true});
  }, [navigation]);
  const {
    transition,
    headerHeight: transitionHeight,
    surfaceOpacity,
    presented,
    ownsHeader,
    close: closeSwap,
  } = useMainTabTransition(targetHeight, finishClose, settled);
  const {
    height: animatedHeaderHeight,
    contentOpacity: opacity,
    incoming,
    sliding,
    fadeStyle,
    gradientStyle,
    segmentsStyle,
  } = useTabPage(2, transition, transitionHeight, surfaceOpacity);

  // Lay out the stack at its resting size. Moving its bottom with the header
  // would resize the navigator and send a scroll-view layout event every frame.
  const offsetY = useDerivedValue(
    () => animatedHeaderHeight.value - desiredHeight,
  );
  const {picture, setRows} = useSwapPicture();
  const scrollY = useSharedValue(0);
  const viewportHeight = useSharedValue(0);
  const contentTop = useSharedValue(0);
  const form = useMemo(
    () => ({
      picture,
      setRows,
      scrollY,
      viewportHeight,
      contentTop,
      offsetY,
      opacity,
    }),
    [picture, setRows, scrollY, viewportHeight, contentTop, offsetY, opacity],
  );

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
      transition,
      headerHeight: transitionHeight,
      form: showForm ? form : null,
      onSelectSection,
    }),
    [
      presented,
      ownsHeader,
      transition,
      transitionHeight,
      form,
      showForm,
      onSelectSection,
    ],
  );
  useGlassSwapFeedPublisher(feed);

  const contentStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{translateY: offsetY.value}],
  }));
  const styles = useMemo(() => getStyles(width, height), [width, height]);
  const backPan = Gesture.Pan()
    .enabled(!sliding && (sectionIndex !== -1 || !canNavigate))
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
        pointerEvents={sliding ? 'box-only' : presented ? 'auto' : 'none'}>
        {!incoming ? (
          <>
            <View style={styles.sheet} />
            <Animated.View style={[styles.gradientCard, gradientStyle]}>
              <LinearGradient
                style={StyleSheet.absoluteFill}
                colors={SKIN_GRADIENT_COLORS}
                locations={SKIN_GRADIENT_LOCATIONS}
              />
            </Animated.View>
          </>
        ) : null}
        <Animated.View
          testID="nexus-swap-content"
          style={[
            styles.content,
            {
              top: desiredHeight,
              bottom: bottomInset,
              left: insets.left,
              right: insets.right,
            },
            contentStyle,
          ]}
          onTouchMove={wallet?.onContentActivity}>
          {canNavigate ? (
            <View style={styles.stack}>
              <ScrollView style={styles.notices} alwaysBounceVertical={false}>
                <BridgeStatus />
                <AnchorDispute />
                {!showForm ? <ScanBanner /> : null}
              </ScrollView>
              <SwapFormContext.Provider value={form}>
                <BasicSwapStack onScreenChange={onScreenChange} />
              </SwapFormContext.Provider>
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
          page={2}
          transition={transition}
          presented={presented}
          drawerOpen={false}
          title={canNavigate ? TITLES[screen] : 'Swaps'}
          onBack={onBack}
          onToggleDrawer={() =>
            navigation.navigate('NexusSwapStack', {screen: 'MbsxSettings'})
          }
          actionIcon={require('../assets/icons/settings-cog.png')}
          actionLabel="Swap settings"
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
