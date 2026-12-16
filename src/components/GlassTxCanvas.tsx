import React, {useContext, useEffect, useMemo, useState} from 'react';
import {PixelRatio, StyleSheet} from 'react-native';
import {
  BackdropFilter,
  Canvas,
  FilterMode,
  Group,
  Image,
  ImageFilter,
  MipmapMode,
  Picture,
  Rect,
  Skia,
  TileMode,
} from '@shopify/react-native-skia';
import {
  type DerivedValue,
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  SharedValue,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import {useSwapIcons} from './BasicSwap/SwapSkiaRows';
import ProgressiveEdgeBlur from './ProgressiveEdgeBlur';
import {useCardUnderlayValue, useNativeCardBackdrop} from './cardUnderlay';
import {getCapsuleShadowImage} from './capsuleShadowImage';
import {
  getShopListTop,
  getShopSearchBlock,
  ShopRowModels,
} from './GiftCardShop/GlassShopRows';
import {shopRowCallbacks, useShopRowContext} from './GiftCardShop/ShopSkiaRows';
import type {ShopLogoImages} from './GiftCardShop/shopLogoImages';
import {glassTabBarShader, makeGlassTabBarFilter} from './glassTabBarShader';
import {GLASS_BACKDROP_BLUR} from './nativeCardBackdropTexture';
import {
  DRAG_STRIP_HEIGHT_RATIO,
  GlassTxRowModels,
  GLASS_TX_LIST_TOP_RATIO,
  TX_TITLE_ROW_HEIGHT_RATIO,
  SHEET_BACKGROUND,
} from './GlassTxRows';
import {
  BAND_BLUR_HEIGHT_RATIO,
  BAND_BLUR_SIGMA,
  BAR_HEIGHT_RATIO,
  BAR_WIDTH_RATIO,
  getBottomOffset,
  getTabBarBandHeight,
  getTabBarHideDistance,
  SCROLLING_SCALE,
} from './glassTabBarLayout';
import {glassTxRowCallbacks, useGlassTxRowContext} from './GlassTxSkiaRows';
import {
  sheetTopClip,
  titleTopInCanvas,
  useGlassTxTitleElements,
} from './GlassTxTitleRow';
import {
  useGlassRowsLayerPublisher,
  type GlassSwapFeed,
} from './glassChromeFeeds';
import {
  TAB_HEADER_RISE,
  tabContentOpacity,
  walletRowsOpacity,
} from '../animations/tabScreenTransitions';
import {useTabOffset} from '../animations/useTabPage';
import {MainTabSlideContext} from '../navigation/mainTabs';
import {getNewMainSheetPoints} from '../animations/useNewMainAnims';
import {ScreenSizeContext} from '../context/screenSize';
import {emptyPicture, useSkiaList} from './SkiaList';

// BackdropFilter samples this canvas's rows; native cards supply cached textures
// as a separate shader input. Keeping rows and glass in one screen-fixed canvas
// avoids shaping and rasterising a second copy inside the sheet. The rows
// follow the sheet's translation on the UI thread, clipped to the list viewport.

const GLASS_DARKEN = 0.6;

// drawn past the screen bottom so layout rounding can't leave a hairline gap
const BOTTOM_OVERSCAN = 4;

// stable identity keeps the Skia list row cache intact
const EMPTY_ROWS: GlassTxRowModels['models'] = [];
const EMPTY_SHOP_ROWS: ShopRowModels['models'] = [];

// The spring that snaps the sheet open has no clamp, so a hard flick can carry
// it above UNFOLD_SHEET_POINT for a frame or two. The canvas starts that much
// higher than the resting list top; nothing can be drawn above its own edge,
// and without the margin the first row would be sliced during the overshoot.
export const SHEET_OVERSHOOT_RATIO = 0.1;

// canvas top: above the higher of the tx list (with overshoot) and the shop
// list; shared so the tx detail modal can mirror the same viewport
export const getGlassCanvasTop = (
  screenWidth: number,
  screenHeight: number,
  topInset: number,
) => {
  const {UNFOLD_SHEET_POINT} = getNewMainSheetPoints(screenHeight, topInset);
  return Math.min(
    UNFOLD_SHEET_POINT +
      screenHeight * GLASS_TX_LIST_TOP_RATIO -
      screenHeight * SHEET_OVERSHOOT_RATIO,
    // the search block comes off the list top on the sections without a
    // search pill; the rows rise by it, and nothing draws above the canvas
    getShopListTop(screenWidth, screenHeight, topInset) -
      getShopSearchBlock(screenHeight) -
      screenHeight * 0.01,
  );
};

// Canvas y of the first row: the sheet's position, plus the chrome above the
// list, plus the pinned sync header. The row transform and the clip must agree
// on this, so they share it — but they have to pass the values in rather than
// read them here. Reanimated derives a mapper's inputs from the updater's OWN
// closure and does not look inside a function it captures, so a shared value
// read in here would never mark the mapper dirty.
export const rowsTopInCanvas = (
  sheetY: number,
  listTopInSheet: number,
  canvasTop: number,
  headerOffset: number,
) => {
  'worklet';
  return sheetY + listTopInSheet - canvasTop + headerOffset;
};

interface Props {
  rowModels: GlassTxRowModels;
  // Sheet position and list scroll, both written on the UI thread.
  mainSheetsTranslationY: SharedValue<number>;
  txListScrollY: SharedValue<number>;
  listHeaderOffset: SharedValue<number>;
  // False while a card is open — the band shows the card's underlay instead.
  showTxList: boolean;
  showWallet: boolean;
  // Shop rows follow the animated bottom edge of the gradient header.
  showShop: boolean;
  swapForm: GlassSwapFeed['form'];
  shopRowModels: ShopRowModels;
  shopScrollY: SharedValue<number>;
  shopHeaderHeight: DerivedValue<number>;
  shopLogos: ShopLogoImages;
  tabTransition: SharedValue<number>;
  // The card swap fade, shared with the native card views.
  cardSwapOpacity: SharedValue<number>;
  // Tab bar shrink (content activity) and press feedback.
  contentActivity: SharedValue<number>;
  pressScale: SharedValue<number>;
  // 0 resting, 1 hidden; drives the capsule, shadow and frost
  hideProgress: SharedValue<number>;
  // The bar's rim, thumb and icons, in bar-local coords. Drawn here rather
  // than in their own <Canvas>: every extra canvas costs a per-frame
  // setJsiProperty hand-off on the UI thread (~4ms), regardless of content.
  barChrome?: React.ReactNode;
}

const GlassTxCanvas: React.FC<Props> = props => {
  const {
    rowModels,
    mainSheetsTranslationY,
    txListScrollY,
    listHeaderOffset,
    showTxList,
    showWallet,
    showShop,
    swapForm,
    shopRowModels,
    shopScrollY,
    shopHeaderHeight,
    shopLogos,
    tabTransition,
    cardSwapOpacity,
    contentActivity,
    pressScale,
    hideProgress,
    barChrome,
  } = props;

  const insets = useSafeAreaInsets();
  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);
  const pixelRatio = PixelRatio.get();
  const glassPixelTransform = useMemo(
    () => [{scale: 1 / pixelRatio}],
    [pixelRatio],
  );

  // The canvas is pinned just above the higher of its two list viewports —
  // the tx list at the unfolded sheet, or the shop list under its shorter
  // gradient header — and runs to the screen bottom, so it spans the rows
  // and the tab bar band in every mode.
  const listTopInSheet = SCREEN_HEIGHT * GLASS_TX_LIST_TOP_RATIO;
  const canvasTop = getGlassCanvasTop(SCREEN_WIDTH, SCREEN_HEIGHT, insets.top);
  const canvasHeight = SCREEN_HEIGHT - canvasTop;

  const bandHeight = getTabBarBandHeight(SCREEN_HEIGHT, insets.bottom);
  const bandTop = canvasHeight - bandHeight;
  const bandBottom = canvasHeight + BOTTOM_OVERSCAN;
  const bottomOffset = getBottomOffset(SCREEN_HEIGHT, insets.bottom);
  const barWidth = SCREEN_WIDTH * BAR_WIDTH_RATIO;
  const barHeight = SCREEN_HEIGHT * BAR_HEIGHT_RATIO;
  const barTop = canvasHeight - bottomOffset - barHeight;
  const barShadow = getCapsuleShadowImage(
    barWidth,
    barHeight,
    barHeight / 2,
    6,
    'rgba(0, 0, 0, 0.1)',
  );

  // rows fade + drift in when returning home, fade out before the incoming
  // card becomes visible
  const [rowsMounted, setRowsMounted] = useState(showTxList);
  const rowsOpacity = useSharedValue(showTxList ? 1 : 0);
  const rowsDrift = useSharedValue(0);
  useEffect(() => {
    if (showTxList) {
      setRowsMounted(true);
      if (!rowsMounted) {
        rowsOpacity.value = 0;
        rowsDrift.value = 12;
        rowsDrift.value = withTiming(0, {
          duration: 300,
          easing: Easing.out(Easing.cubic),
        });
      }
      rowsOpacity.value = withTiming(1, {duration: 250});
      return;
    }
    if (rowsMounted) {
      rowsOpacity.value = withTiming(0, {duration: 120}, finished => {
        if (finished) {
          runOnJS(setRowsMounted)(false);
        }
      });
    }
  }, [showTxList, rowsMounted, rowsOpacity, rowsDrift]);

  // records visible rows into a UI-thread picture while scrolling
  // tx details retain declarative static rows
  const rowContext = useGlassTxRowContext();
  const rowsReady = rowsMounted && rowContext !== null;
  const skiaList = useSkiaList({
    ...glassTxRowCallbacks,
    data: rowsReady ? rowModels.models : EMPTY_ROWS,
    context: rowContext,
    scrollY: txListScrollY,
    headerOffset: listHeaderOffset,
    viewportHeight: canvasHeight,
    enabled: rowsReady,
  });

  // both draw passes reuse the recorded picture
  const rowsNode: React.ReactNode = rowsReady ? (
    <Picture picture={skiaList.picture} />
  ) : null;

  // Sheet colour from the last row down; the recording stops at the final row.
  // Collapsed at zero rows so an empty list still shows its empty state.
  const emptyRect = useMemo(() => Skia.XYWHRect(0, 0, 0, 0), []);
  const rowsTail = useDerivedValue(() => {
    const top = skiaList.contentHeight.value;
    if (top <= 0) {
      return emptyRect;
    }
    return Skia.XYWHRect(0, top, SCREEN_WIDTH, SCREEN_HEIGHT);
  });
  const rowsTailNode = <Rect rect={rowsTail} color={SHEET_BACKGROUND} />;

  // ...and so do the wallet's overlays, which fade this canvas out. Recording
  // keeps running underneath, so they inherit a live, already-shaped list.
  const rowsLayer = useMemo(
    () => ({picture: skiaList.picture, contentHeight: skiaList.contentHeight}),
    [skiaList.picture, skiaList.contentHeight],
  );
  useGlassRowsLayerPublisher(rowsLayer);

  const slide = useContext(MainTabSlideContext);
  const sliding = !!slide;
  const movingHeight = slide?.height;
  const shopX = useTabOffset(1);
  const swapX = useTabOffset(2);
  // Keep the wallet's cached rows through the return animation. A zero-area
  // clip skips them while a secondary tab owns the sheet.
  const walletCover = useDerivedValue(() =>
    showWallet ? 0 : sliding ? 1 : 1 - walletRowsOpacity(tabTransition.value),
  );
  const walletMotion = useDerivedValue(() => [
    {translateY: TAB_HEADER_RISE * walletCover.value},
  ]);
  const walletClip = useDerivedValue(() =>
    walletCover.value < 1
      ? Skia.XYWHRect(0, 0, SCREEN_WIDTH, bandBottom)
      : emptyRect,
  );

  // Shop rows share the same page offset as the native hit targets.
  const fixedHeaderOffset = useSharedValue(0);
  const shopContext = useShopRowContext(shopLogos);
  const shopReady = showShop && shopContext !== null;
  const shopList = useSkiaList({
    ...shopRowCallbacks,
    data: shopReady ? shopRowModels.models : EMPTY_SHOP_ROWS,
    context: shopContext,
    scrollY: shopScrollY,
    headerOffset: fixedHeaderOffset,
    viewportHeight: canvasHeight,
    enabled: shopReady,
  });
  const shopNode: React.ReactNode = shopReady ? (
    <Picture picture={shopList.picture} />
  ) : null;

  // SkPictures replay their own paints, so a parent opacity alone can't
  // fade their text. Tint the sheet just as we do for the swap recording.
  const shopCover = useDerivedValue(() =>
    sliding ? 0 : 1 - tabContentOpacity(tabTransition.value),
  );
  const shopRowsTop = useDerivedValue(
    () => (movingHeight?.value ?? shopHeaderHeight.value) - canvasTop,
  );
  const shopScrollTransform = useDerivedValue(() => [
    {translateX: shopX.value},
    {translateY: shopRowsTop.value - shopScrollY.value},
  ]);
  const shopMainClip = useDerivedValue(() => {
    if (shopCover.value === 1) return emptyRect;
    const top = Math.max(0, shopRowsTop.value);
    return Skia.XYWHRect(
      shopX.value,
      top,
      SCREEN_WIDTH,
      Math.max(0, bandBottom - top),
    );
  });

  // Warm the same icon cache as the form before the first visit to Swaps.
  useSwapIcons();
  // The form records directly into a shared picture. Neither a new quote nor
  // a header ownership change should reconcile this canvas during tab entry.
  const blank = useMemo(emptyPicture, []);
  const recording = swapForm?.picture;
  const swapPicture = useDerivedValue(() => recording?.value ?? blank);
  const swapScrollY = swapForm?.scrollY;
  const swapViewportHeight = swapForm?.viewportHeight;
  const swapContentTop = swapForm?.contentTop;
  const swapOffsetY = swapForm?.offsetY;
  const swapOpacity = swapForm?.opacity;
  // Pictures paint with their own alpha. Fade over the opaque sheet with
  // a solid fill, without allocating an offscreen layer for each blur pass.
  const swapCover = useDerivedValue(() => 1 - (swapOpacity?.value ?? 0));
  const swapViewportTop = useDerivedValue(
    () =>
      canvasHeight -
      (swapViewportHeight?.value ?? 0) +
      (swapOffsetY?.value ?? 0),
  );
  const swapRowsTop = useDerivedValue(
    () =>
      swapViewportTop.value +
      (swapContentTop?.value ?? 0) -
      (swapScrollY?.value ?? 0),
  );
  const swapScrollTransform = useDerivedValue(() => [
    {translateX: insets.left + swapX.value},
    {translateY: swapRowsTop.value},
  ]);
  // Replay the scrolling form only behind the glass. Above the band, the
  // native form owns the fixed action and must stay visible during scroll.
  const swapClip = useDerivedValue(() => {
    if (!recording?.value || !swapViewportHeight?.value || !swapOpacity?.value)
      return emptyRect;
    const top = Math.max(bandTop, swapViewportTop.value, swapRowsTop.value);
    return Skia.XYWHRect(
      swapX.value,
      top,
      SCREEN_WIDTH,
      Math.max(0, bandBottom - top),
    );
  });

  // The heading rides the sheet only — no list scroll, no sync-header offset.
  const titleElements = useGlassTxTitleElements();
  const titleTransform = useDerivedValue(() => [
    {
      translateY: titleTopInCanvas(
        mainSheetsTranslationY.value,
        SCREEN_HEIGHT,
        canvasTop,
      ),
    },
  ]);
  // The wallet heading is clipped to its sheet's rounded top edge.
  const sheetClip = useDerivedValue(() => {
    return sheetTopClip(
      titleTopInCanvas(mainSheetsTranslationY.value, SCREEN_HEIGHT, canvasTop),
      SCREEN_WIDTH,
      SCREEN_HEIGHT,
    );
  });

  // List-content coordinates -> canvas coordinates.
  const contentTransform = useDerivedValue(() => [
    {
      translateY:
        rowsTopInCanvas(
          mainSheetsTranslationY.value,
          listTopInSheet,
          canvasTop,
          listHeaderOffset.value,
        ) -
        txListScrollY.value +
        rowsDrift.value,
    },
  ]);

  // A continuous plain pass through the bottom band avoids a raster seam
  // between separately clipped copies of the same rows.
  const listClip = useDerivedValue(() => {
    const rowsTop = Math.max(
      0,
      rowsTopInCanvas(
        mainSheetsTranslationY.value,
        listTopInSheet,
        canvasTop,
        listHeaderOffset.value,
      ),
    );
    return Skia.XYWHRect(
      0,
      rowsTop,
      SCREEN_WIDTH,
      Math.max(0, bandBottom - rowsTop),
    );
  });

  const bandClip = useMemo(
    () => Skia.XYWHRect(0, bandTop, SCREEN_WIDTH, bandBottom - bandTop),
    [bandTop, SCREEN_WIDTH, bandBottom],
  );

  // Keep the blur tree mounted across form updates, but give it no pixels
  // to filter before the first measurement or during native editing.
  const frostClip = useDerivedValue(() =>
    showWallet || showShop || walletCover.value < 1 || swapClip.value.height > 0
      ? bandClip
      : emptyRect,
  );

  // only the capsule and its shadow slide, the band stays put
  const hideDistance = getTabBarHideDistance(SCREEN_HEIGHT, insets.bottom);
  const hideTransform = useDerivedValue(() => [
    {translateY: hideProgress.value * hideDistance},
  ]);

  // frost arrives and leaves with the bar
  const frostOpacity = useDerivedValue(() =>
    interpolate(hideProgress.value, [0, 1], [1, 0], Extrapolation.CLAMP),
  );

  // open card's skia content, drawn here so the glass refracts it live
  const underlayEntry = useCardUnderlayValue();
  const nativeBackdrop = useNativeCardBackdrop();
  const underlay = underlayEntry?.node ?? null;
  const underlayCoversCard = underlayEntry?.coversCard === true;
  const cardTopInSheet = SCREEN_HEIGHT * DRAG_STRIP_HEIGHT_RATIO;
  // card coordinates -> canvas coordinates
  const underlayTransform = useDerivedValue(() => [
    {translateY: mainSheetsTranslationY.value + cardTopInSheet - canvasTop},
  ]);
  // The plain underlay runs through the band once, including translucent
  // content. Only the gradient-masked frost draws another copy.
  const underlayClip = useDerivedValue(() => {
    const top = Math.max(
      0,
      mainSheetsTranslationY.value + cardTopInSheet - canvasTop,
    );
    return Skia.XYWHRect(
      swapX.value,
      top,
      SCREEN_WIDTH,
      Math.max(0, bandBottom - top),
    );
  });
  const underlayContent = underlay ? (
    <Group opacity={cardSwapOpacity}>
      <Group transform={underlayTransform}>{underlay}</Group>
    </Group>
  ) : null;

  // Reuse the shader builder and canvas blur; the prepared card texture only
  // needs its offset and opacity updated during transitions.
  const shaderBuilder = useMemo(
    () => Skia.RuntimeShaderBuilder(glassTabBarShader),
    [],
  );
  const glassBlurChild = useMemo(
    () =>
      Skia.ImageFilter.MakeBlur(
        GLASS_BACKDROP_BLUR * pixelRatio,
        GLASS_BACKDROP_BLUR * pixelRatio,
        TileMode.Clamp,
      ),
    [pixelRatio],
  );
  const emptyGlassFilter = useMemo(() => Skia.ImageFilter.MakeEmpty(), []);
  const glassFilter = useDerivedValue(() => {
    const scale =
      pressScale.value *
      interpolate(
        contentActivity.value,
        [0, 1],
        [1, SCROLLING_SCALE],
        Extrapolation.CLAMP,
      );
    const width = barWidth * scale;
    const height = barHeight * scale;
    const x = (SCREEN_WIDTH - width) / 2;
    const y =
      barTop + (barHeight - height) / 2 + hideProgress.value * hideDistance;
    if (y - 1 / pixelRatio >= bandBottom) {
      // The bar stays mounted while a card is open. Skip its entire filter
      // once offscreen, including when the prepared backdrop is published.
      return emptyGlassFilter;
    }
    const capsule = [x, y, width, height];
    const snapshot =
      showWallet && !underlayCoversCard ? nativeBackdrop.value : null;
    const opacity = snapshot
      ? Math.min(1, Math.max(0, cardSwapOpacity.value))
      : 0;
    const nativeImage =
      snapshot && opacity > 0
        ? Skia.ImageFilter.MakeOffset(
            0,
            (mainSheetsTranslationY.value + cardTopInSheet - canvasTop) *
              pixelRatio,
            snapshot.filter,
          )
        : emptyGlassFilter;
    return makeGlassTabBarFilter(
      shaderBuilder,
      glassBlurChild,
      capsule,
      pixelRatio,
      GLASS_DARKEN,
      nativeImage,
      opacity,
    );
  });

  // Same rect the glass filter uses, as a transform from bar-local coords.
  const barTransform = useDerivedValue(() => {
    const scale =
      pressScale.value *
      interpolate(
        contentActivity.value,
        [0, 1],
        [1, SCROLLING_SCALE],
        Extrapolation.CLAMP,
      );
    return [
      {translateX: (SCREEN_WIDTH - barWidth * scale) / 2},
      {
        translateY:
          barTop +
          (barHeight - barHeight * scale) / 2 +
          hideProgress.value * hideDistance,
      },
      {scale},
    ];
  });

  // the glass needs opaque pixels beneath it: rows on the wallet, the card's
  // underlay while a card is open. a full-card underlay gets a solid backing;
  // rows bring theirs inside the fade so it never pops; partial underlays
  // leave the band clear or they'd cover the native card sliding through it
  const fullCardUnderlay = underlay !== null && underlayCoversCard;
  const sceneContent = (
    <>
      {!showWallet && (!swapForm || showShop) ? (
        <Rect rect={bandClip} color={SHEET_BACKGROUND} />
      ) : null}
      {showWallet && fullCardUnderlay ? (
        <Rect rect={bandClip} color={SHEET_BACKGROUND} />
      ) : null}
      {!sliding && rowsMounted ? (
        <Group clip={walletClip} opacity={rowsOpacity} transform={walletMotion}>
          {rowsNode ? (
            <>
              {!fullCardUnderlay ? (
                <Rect rect={bandClip} color={SHEET_BACKGROUND} />
              ) : null}
              <Group clip={listClip}>
                <Group transform={contentTransform}>
                  {rowsNode}
                  {rowsTailNode}
                </Group>
                <Rect
                  rect={listClip}
                  color={SHEET_BACKGROUND}
                  opacity={walletCover}
                />
              </Group>
            </>
          ) : null}
          {titleElements ? (
            <Group clip={sheetClip}>
              <Group transform={titleTransform}>
                {titleElements}
                <Rect
                  x={0}
                  y={0}
                  width={SCREEN_WIDTH}
                  height={SCREEN_HEIGHT * TX_TITLE_ROW_HEIGHT_RATIO}
                  color={SHEET_BACKGROUND}
                  opacity={walletCover}
                />
              </Group>
            </Group>
          ) : null}
        </Group>
      ) : null}
      {shopNode ? (
        <Group clip={shopMainClip}>
          <Group transform={shopScrollTransform}>{shopNode}</Group>
          <Rect
            rect={shopMainClip}
            color={SHEET_BACKGROUND}
            opacity={shopCover}
          />
        </Group>
      ) : null}
      {swapForm ? (
        <Group clip={swapClip}>
          <Rect rect={swapClip} color={SHEET_BACKGROUND} />
          <Group transform={swapScrollTransform}>
            <Picture picture={swapPicture} />
          </Group>
          <Rect rect={swapClip} color={SHEET_BACKGROUND} opacity={swapCover} />
        </Group>
      ) : null}
      {showWallet && underlayContent ? (
        <Group clip={underlayClip}>{underlayContent}</Group>
      ) : null}
    </>
  );

  const hasContent =
    !!swapForm || showShop || rowsMounted || (showWallet && !!underlayContent);
  const styles = getStyles(SCREEN_WIDTH, canvasTop, bandBottom);

  return (
    <Canvas style={styles.canvas} pointerEvents="none">
      {sceneContent}
      <Group clip={frostClip}>
        {hasContent ? (
          // frost is skipped over the flat band, blurred flat is flat
          <Group opacity={frostOpacity}>
            <ProgressiveEdgeBlur
              width={SCREEN_WIDTH}
              top={bandTop}
              bottom={bandBottom}
              blurHeight={bandHeight * BAND_BLUR_HEIGHT_RATIO}
              maxBlur={BAND_BLUR_SIGMA}>
              {sceneContent}
            </ProgressiveEdgeBlur>
          </Group>
        ) : null}
      </Group>
      {/* Let the shadow fade above the frost band instead of cutting it off
          at a screen-wide horizontal boundary. */}
      <Group transform={hideTransform}>
        {barShadow ? (
          <Image
            image={barShadow.image}
            x={(SCREEN_WIDTH - barWidth) / 2 - barShadow.pad}
            y={barTop + 2 - barShadow.pad}
            width={barWidth + barShadow.pad * 2}
            height={barHeight + barShadow.pad * 2}
            fit="fill"
            sampling={{filter: FilterMode.Linear, mipmap: MipmapMode.None}}
          />
        ) : null}
      </Group>
      {/* Runtime image filters otherwise rasterize at one pixel per point.
          Cancel the canvas density transform for this backdrop layer; its
          uniforms, blur and crop use physical pixels. Keep the canvas origin
          so the sampled backdrop and capsule stay aligned while animating. */}
      <Group transform={glassPixelTransform}>
        <BackdropFilter filter={<ImageFilter filter={glassFilter} />} />
      </Group>
      {barChrome ? <Group transform={barTransform}>{barChrome}</Group> : null}
    </Canvas>
  );
};

const getStyles = (screenWidth: number, top: number, height: number) =>
  StyleSheet.create({
    canvas: {
      position: 'absolute',
      top,
      left: 0,
      width: screenWidth,
      height,
      zIndex: 3,
    },
  });

// A parent render makes Skia rebuild this whole tree, so unrelated screen
// state must not reach the canvas when its own inputs are unchanged.
export default React.memo(GlassTxCanvas);
