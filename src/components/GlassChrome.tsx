import React, {useCallback, useContext, useEffect, useRef} from 'react';
import {StyleSheet} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import LiquidGlassTabBar from './LiquidGlassTabBar';
import {useGlassChromeFeeds} from './glassChromeFeeds';
import type {ShopRowModels} from './GiftCardShop/GlassShopRows';
import type {ShopLogoImages} from './GiftCardShop/shopLogoImages';
import {
  MainTabHeaderOriginContext,
  selectMainTab,
  type MainTabNavigation,
} from '../navigation/mainTabs';
import type {MainStackParamList} from '../navigation/types';
import {useAppSelector} from '../store/hooks';

// The persistent glass layer above the Main-screen navigator: one tab bar,
// one canvas, fed by whichever screens are publishing. Mounted once for the
// drawer's life, so the skia list caches survive screen changes; pushed
// stack screens cover it, App-level popups render above it.

// stable fallbacks for before the shop screen first mounts
const EMPTY_SHOP_MODELS: ShopRowModels = {
  models: [],
  rowTops: [],
  rowBottoms: [],
};
const EMPTY_LOGOS: ShopLogoImages = {};

interface Props {
  navigation: MainTabNavigation;
  routeName: keyof MainStackParamList;
}

const GlassChrome = ({navigation, routeName}: Props) => {
  const entryOrigin = useContext(MainTabHeaderOriginContext);
  const {wallet, shop, search, swap} = useGlassChromeFeeds();
  const isSwap = routeName === 'NexusSwap';
  const isShop = routeName === 'NexusShop';
  const idleSwapTransition = useSharedValue(0);
  const swapTransition = swap?.transition ?? idleSwapTransition;
  const isInternetReachable = useAppSelector(
    state => state.info!.isInternetReachable,
  );

  // the shop feed's shared values don't exist until its screen mounts; and
  // once seen, they must KEEP their identity through the feed-null teardown
  // commit — swapping them all rebuilds every canvas mapper at once, and a
  // rebuilt tree can draw one frame before its bindings attach. A dead
  // shop's values rest at the same readings as these fallbacks.
  const fallbackScrollY = useSharedValue(0);
  const fallbackTransition = useSharedValue(0);
  const fallbackHeaderHeight = useDerivedValue(() => 0);
  const shopValuesRef = useRef({
    scrollY: fallbackScrollY,
    transition: fallbackTransition,
    headerHeight: fallbackHeaderHeight,
  });
  if (shop) {
    shopValuesRef.current = {
      scrollY: shop.scrollY,
      transition: shop.transition,
      headerHeight: shop.headerHeight,
    };
  }
  const shopValues = shopValuesRef.current;

  // wallet overlays and the shop's account drawer render above the old
  // in-screen bar's spot; the hoisted chrome steps aside for them
  const suppressed =
    !wallet ||
    (!isSwap &&
      (wallet.barSuppressed || (isShop && (shop?.drawerOpen ?? false))));
  const chromeOpacity = useSharedValue(suppressed ? 0 : 1);
  useEffect(() => {
    chromeOpacity.value = withTiming(suppressed ? 0 : 1, {duration: 150});
  }, [suppressed, chromeOpacity]);

  // the search screen takes the sheet whole
  const searchTransition = search?.transition;
  const chromeStyle = useAnimatedStyle(() => ({
    opacity:
      chromeOpacity.value *
      (isSwap || !searchTransition
        ? 1
        : search?.presented
          ? 0
          : interpolate(
              searchTransition.value,
              [0.1, 0.9],
              [1, 0],
              Extrapolation.CLAMP,
            )),
  }));

  const onSelectSection = useCallback(
    (index: number) => {
      if (index === (isSwap ? 2 : isShop ? 1 : 0)) {
        if (index === 0) wallet?.onSelectSection(0);
        return;
      }
      if (isSwap && index === 0 && swap) swap.onSelectSection(0);
      else if (isShop && index === 0 && shop) shop.onSelectSection(0);
      else {
        const origin = isSwap
          ? swap?.headerHeight.value
          : isShop
            ? shop?.headerHeight.value
            : undefined;
        selectMainTab(navigation, index, origin ?? entryOrigin ?? undefined);
      }
    },
    [isSwap, isShop, swap, shop, wallet, navigation, entryOrigin],
  );

  if (!wallet) {
    return null;
  }

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, chromeStyle]}
      pointerEvents={suppressed || (!isSwap && !!search) ? 'none' : 'box-none'}
      aria-hidden={suppressed || (!isSwap && !!search)}>
      <LiquidGlassTabBar
        activeIndex={isSwap ? 2 : isShop ? 1 : 0}
        onSelectSection={onSelectSection}
        contentActivity={wallet.contentActivity}
        rowModels={wallet.rowModels}
        mainSheetsTranslationY={wallet.mainSheetsTranslationY}
        txListScrollY={wallet.txListScrollY}
        listHeaderOffset={wallet.listHeaderOffset}
        showTxList={wallet.showTxList}
        showWallet={!isSwap && !isShop}
        showSwap={isSwap && (swap?.canvasActive ?? false)}
        swapTransition={swapTransition}
        showShop={isShop && (shop?.canvasActive ?? false)}
        shopRowModels={shop?.rowModels ?? EMPTY_SHOP_MODELS}
        shopScrollY={shopValues.scrollY}
        shopLogos={shop?.logos ?? EMPTY_LOGOS}
        shopTransition={shopValues.transition}
        shopHeaderHeight={shopValues.headerHeight}
        activeSheet={isSwap || isShop ? 0 : wallet.activeSheet}
        cardSwapOpacity={wallet.cardSwapOpacity}
        shopDisabled={!isInternetReachable}
      />
    </Animated.View>
  );
};

export default GlassChrome;
