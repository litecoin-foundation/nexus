import React, {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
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
  MainTabSlideContext,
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
  const sliding = !!useContext(MainTabSlideContext);
  const activeTab = isSwap ? swap : isShop ? shop : null;
  const activeIndex = isSwap ? 2 : isShop ? 1 : 0;
  const returning = activeTab?.presented === false;
  const [queuedIndex, setQueuedIndex] = useState<number | null>(null);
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
    headerHeight: fallbackHeaderHeight,
  });
  if (shop) {
    shopValuesRef.current = {
      scrollY: shop.scrollY,
      headerHeight: shop.headerHeight,
    };
  }
  const shopValues = shopValuesRef.current;
  // Keep both recordings through the switch, then drop the old models
  // with the route before its feed clears.
  const visibleShop = isShop || sliding ? shop : null;
  const visibleSwap = isSwap || sliding ? swap : null;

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

  // Only the wallet hands its rows off to an overlay. A Shop or Swaps
  // route above it owns the same bar independently.
  const isWallet = !isSwap && !isShop;
  const walletOpacity = isWallet ? wallet?.walletChromeOpacity : undefined;
  const hidden =
    suppressed || (!isSwap && !!search) || (isWallet && !!wallet?.overlayOpen);
  const searchTransition = search?.transition;
  const chromeStyle = useAnimatedStyle(() => {
    const opacity = chromeOpacity.value * (walletOpacity?.value ?? 1);
    if (isSwap || !searchTransition) return {opacity};
    return {
      opacity: search?.presented
        ? 0
        : opacity *
          interpolate(
            searchTransition.value,
            [0.1, 0.9],
            [1, 0],
            Extrapolation.CLAMP,
          ),
    };
  });

  const onSelectSection = useCallback(
    (index: number) => {
      // Retarget the thumb immediately and honour only the latest tap
      // once the outgoing route has actually left the stack.
      if (sliding || returning) {
        setQueuedIndex(index);
        return;
      }
      if (index === activeIndex) {
        if (index === 0) wallet?.onSelectSection(0);
        return;
      }
      if (index === 0 && activeTab) {
        activeTab.onSelectSection(0);
        return;
      }
      const origin = activeTab?.headerHeight.value ?? entryOrigin ?? undefined;
      selectMainTab(navigation, index, origin);
    },
    [
      activeIndex,
      activeTab,
      sliding,
      returning,
      wallet,
      navigation,
      entryOrigin,
    ],
  );

  useEffect(() => {
    if (queuedIndex === null || sliding || returning) return;
    setQueuedIndex(null);
    if (queuedIndex !== activeIndex) onSelectSection(queuedIndex);
  }, [queuedIndex, activeIndex, sliding, returning, onSelectSection]);

  if (!wallet) {
    return null;
  }

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, chromeStyle]}
      pointerEvents={hidden ? 'none' : 'box-none'}
      aria-hidden={hidden}>
      <LiquidGlassTabBar
        activeIndex={queuedIndex ?? (returning ? 0 : activeIndex)}
        onSelectSection={onSelectSection}
        contentActivity={wallet.contentActivity}
        rowModels={wallet.rowModels}
        mainSheetsTranslationY={wallet.mainSheetsTranslationY}
        txListScrollY={wallet.txListScrollY}
        listHeaderOffset={wallet.listHeaderOffset}
        showTxList={wallet.showTxList}
        showWallet={!isSwap && !isShop}
        swapForm={visibleSwap?.form ?? null}
        showShop={!!visibleShop}
        shopRowModels={visibleShop?.rowModels ?? EMPTY_SHOP_MODELS}
        shopScrollY={shopValues.scrollY}
        shopLogos={visibleShop?.logos ?? EMPTY_LOGOS}
        tabTransition={activeTab?.transition ?? fallbackTransition}
        shopHeaderHeight={shopValues.headerHeight}
        activeSheet={isSwap || isShop ? 0 : wallet.activeSheet}
        cardSwapOpacity={wallet.cardSwapOpacity}
        shopDisabled={!isInternetReachable}
      />
    </Animated.View>
  );
};

export default GlassChrome;
