import React, {useContext, useEffect, useMemo, useState} from 'react';
import {StyleSheet, View} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import Animated, {
  type DerivedValue,
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  SharedValue,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {
  ColorMatrix,
  FillType,
  Group,
  Image,
  LinearGradient,
  Path,
  PathOp,
  RoundedRect,
  Skia,
  StrokeCap,
  StrokeJoin,
  useImage,
  vec,
} from '@shopify/react-native-skia';
import type {SkImage, SkPath} from '@shopify/react-native-skia';

import {basicswapMarkPath} from '../assets/icons/basicswapLogo';
import GlassTxCanvas from './GlassTxCanvas';
import {
  BORDER_GRADIENT_COLORS,
  BORDER_GRADIENT_POSITIONS,
} from './LiquidGlassBackdrop';
import {GlassTxRowModels} from './GlassTxRows';
import type {ShopRowModels} from './GiftCardShop/GlassShopRows';
import type {ShopLogoImages} from './GiftCardShop/shopLogoImages';
import {
  BAR_HEIGHT_RATIO,
  BAR_WIDTH_RATIO,
  getBottomOffset,
  getTabBarHideDistance,
  PRESSED_SCALE,
  SCROLLING_SCALE,
  sheetHidesTabBar,
  THUMB_HEIGHT_RATIO,
  THUMB_SPRING,
  THUMB_WIDTH_RATIO,
} from './glassTabBarLayout';
import {getNewMainSheetPoints} from '../animations/useNewMainAnims';
import {ScreenSizeContext} from '../context/screenSize';

// Screen-fixed tab bar. The glass itself is drawn by GlassTxCanvas, which sits
// just below this overlay and owns every pixel the glass refracts; this
// component is only the rim, thumb, icons and gestures on top of it.

type IconKind = 'wallet' | 'shop' | 'swap';

const SECTIONS: {kind: IconKind; disabled: boolean}[] = [
  {kind: 'wallet', disabled: false},
  {kind: 'shop', disabled: false},
  {kind: 'swap', disabled: false},
];

const WHITE_ICON_MATRIX = [
  0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0,
];

// bar exit / return timings
const BAR_HIDE_MS = 250;
const BAR_RETURN_SPRING = {mass: 0.6, damping: 16, stiffness: 180};

// A thumb on a floating bar always drifts a little, so the pan waits for
// deliberate horizontal travel before it claims the touch as a drag.
const PAN_ACTIVATE_X = 14;
// How far off the bar a finger may land on release and still count as a
// press; past this it reads as sliding away to cancel.
const PRESS_SLOP = 24;
// Invisible padding on the touch view; the bar draws nothing here.
const HIT_PAD_Y = 10;

const buildWalletPaths = (cx: number, cy: number, s: number) => {
  const bodyW = s;
  const bodyH = s * 0.72;
  const r = s * 0.14;
  const rrect = Skia.RRectXY(
    Skia.XYWHRect(cx - bodyW / 2, cy - bodyH / 2, bodyW, bodyH),
    r,
    r,
  );
  const claspCx = cx + bodyW * 0.26;
  const claspR = s * 0.09;
  const filled = Skia.Path.Make();
  filled.addRRect(rrect);
  filled.addCircle(claspCx, cy, claspR);
  filled.setFillType(FillType.EvenOdd);
  const outline = Skia.Path.Make();
  outline.addRRect(rrect);
  outline.addCircle(claspCx, cy, claspR);
  return {filled, outline};
};

// BasicSwap's mark is a filled shape with lines about 5.5% of the icon, so it is
// filled, thickened by a stroke round its edge to the stroked icons' 8.5% line,
// and keeps that weight when selected.
const buildSwapPaths = (cx: number, cy: number, size: number) => {
  const mark = Skia.Path.MakeFromSVGString(basicswapMarkPath)!;
  const bounds = mark.computeTightBounds();
  const scale = (size * 20) / 24 / bounds.height;
  const transform = Skia.Matrix();
  transform.translate(
    cx - (bounds.width * scale) / 2,
    cy - (bounds.height * scale) / 2,
  );
  transform.scale(scale, scale);
  transform.translate(-bounds.x, -bounds.y);
  mark.transform(transform);
  const edge = Skia.Path.Stroke(mark, {
    width: size * 0.03,
    cap: StrokeCap.Round,
    join: StrokeJoin.Round,
  });
  const outline =
    (edge && Skia.Path.MakeFromOp(mark, edge, PathOp.Union)) ?? mark;
  return {filled: outline, outline, outlineFill: true};
};

interface TabIconProps {
  kind: IconKind;
  cx: number;
  cy: number;
  size: number;
  disabled: boolean;
  image?: SkImage | null;
  thumbCenter: SharedValue<number>;
  slotSpacing: number;
}

const TabIcon: React.FC<TabIconProps> = props => {
  const {kind, cx, cy, size, disabled, image, thumbCenter, slotSpacing} = props;

  const paths = useMemo((): {
    filled: SkPath | null;
    outline: SkPath;
    outlineFill?: boolean;
  } => {
    if (kind === 'wallet') {
      return buildWalletPaths(cx, cy, size);
    }
    if (kind === 'swap') {
      return buildSwapPaths(cx, cy, size);
    }
    return {filled: null, outline: Skia.Path.Make()};
  }, [kind, cx, cy, size]);

  // The icon under the thumb shows filled; everywhere else the outline.
  const filledOpacity = useDerivedValue(() =>
    disabled
      ? 0
      : interpolate(
          Math.abs(thumbCenter.value - cx),
          [0, slotSpacing * 0.5],
          [1, 0],
          Extrapolation.CLAMP,
        ),
  );
  const outlineOpacity = useDerivedValue(() =>
    disabled ? 0.35 : 1 - filledOpacity.value,
  );
  const iconOpacity = useDerivedValue(() => (disabled ? 0.35 : 1));

  if (kind === 'shop') {
    return (
      <Group opacity={iconOpacity}>
        <Image
          image={image ?? null}
          x={cx - size / 2}
          y={cy - size / 2}
          width={size}
          height={size}
          fit="contain">
          <ColorMatrix matrix={WHITE_ICON_MATRIX} />
        </Image>
      </Group>
    );
  }

  return (
    <>
      <Group opacity={outlineOpacity}>
        <Path
          path={paths.outline}
          style={paths.outlineFill ? 'fill' : 'stroke'}
          strokeWidth={size * 0.085}
          strokeCap="round"
          strokeJoin="round"
          color="#ffffff"
        />
      </Group>
      <Group opacity={filledOpacity}>
        {paths.filled ? (
          <Path path={paths.filled} style="fill" color="#ffffff" />
        ) : (
          <Path
            path={paths.outline}
            style="stroke"
            strokeWidth={size * 0.16}
            strokeCap="round"
            strokeJoin="round"
            color="#ffffff"
          />
        )}
      </Group>
    </>
  );
};

interface Props {
  activeIndex: number;
  onSelectSection: (index: number) => void;
  contentActivity: SharedValue<number>;
  rowModels: GlassTxRowModels;
  mainSheetsTranslationY: SharedValue<number>;
  txListScrollY: SharedValue<number>;
  listHeaderOffset: SharedValue<number>;
  showTxList: boolean;
  showWallet: boolean;
  showShop: boolean;
  showSwap: boolean;
  swapTransition: SharedValue<number>;
  shopRowModels: ShopRowModels;
  shopScrollY: SharedValue<number>;
  shopLogos: ShopLogoImages;
  shopTransition: SharedValue<number>;
  shopHeaderHeight: DerivedValue<number>;
  activeSheet: number;
  cardSwapOpacity: SharedValue<number>;
  shopDisabled: boolean;
}

const LiquidGlassTabBar: React.FC<Props> = props => {
  const {
    activeIndex,
    onSelectSection,
    contentActivity,
    rowModels,
    mainSheetsTranslationY,
    txListScrollY,
    listHeaderOffset,
    showTxList,
    showWallet,
    showShop,
    showSwap,
    swapTransition,
    shopRowModels,
    shopScrollY,
    shopLogos,
    shopTransition,
    shopHeaderHeight,
    activeSheet,
    cardSwapOpacity,
    shopDisabled,
  } = props;

  const insets = useSafeAreaInsets();
  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);
  const shopIcon = useImage(require('../assets/icons/shop.png'));
  const sections = useMemo(
    () =>
      SECTIONS.map(section =>
        section.kind === 'shop'
          ? {...section, disabled: shopDisabled}
          : section,
      ),
    [shopDisabled],
  );
  const styles = getStyles(SCREEN_WIDTH, SCREEN_HEIGHT, insets.bottom);

  const barWidth = SCREEN_WIDTH * BAR_WIDTH_RATIO;
  const barHeight = SCREEN_HEIGHT * BAR_HEIGHT_RATIO;
  const thumbWidth = SCREEN_WIDTH * THUMB_WIDTH_RATIO;
  const thumbHeight = SCREEN_HEIGHT * THUMB_HEIGHT_RATIO;
  const thumbInsetY = (barHeight - thumbHeight) / 2;
  const iconSize = SCREEN_HEIGHT * 0.028;
  const slotSpacing = barWidth / sections.length;
  const slotCenters = useMemo(
    () => sections.map((_, i) => slotSpacing * (i + 0.5)),
    [sections, slotSpacing],
  );
  // Clamp must contain the resting slot centers.
  const minCenter = Math.min(slotCenters[0], thumbWidth / 2 + thumbInsetY);
  const maxCenter = Math.max(
    slotCenters[sections.length - 1],
    barWidth - thumbWidth / 2 - thumbInsetY,
  );

  const thumbCenter = useSharedValue(
    slotCenters[activeIndex] ?? slotCenters[0],
  );
  const dragStart = useSharedValue(0);
  const pressScale = useSharedValue(1);
  // the touch view is the bar plus invisible padding
  const hitHeight = barHeight + HIT_PAD_Y * 2;
  // true once the touch became a drag; a drag settles in onEnd, not on release
  const dragging = useSharedValue(false);
  // guards against a second finger selecting again within one press
  const pressHandled = useSharedValue(false);
  const [selectionAttempt, setSelectionAttempt] = useState(0);

  // dives away when a card opens; the canvas moves its glass by the same
  // value so all bar layers move as one, refracting the live card beneath
  const hideDistance = getTabBarHideDistance(SCREEN_HEIGHT, insets.bottom);
  const barHidden = sheetHidesTabBar(activeSheet);
  const hiddenForCard = useSharedValue(barHidden ? 1 : 0);
  useEffect(() => {
    if (barHidden) {
      hiddenForCard.value = withTiming(1, {
        duration: BAR_HIDE_MS,
        easing: Easing.in(Easing.quad),
      });
    } else {
      hiddenForCard.value = withSpring(0, BAR_RETURN_SPRING);
    }
  }, [barHidden, hiddenForCard]);

  const {UNFOLD_SHEET_POINT, FOLD_SHEET_POINT} = getNewMainSheetPoints(
    SCREEN_HEIGHT,
    insets.top,
  );
  // dragging the sheet home brings the bar back in step with the fold
  const hideProgress = useDerivedValue(
    () =>
      hiddenForCard.value *
      interpolate(
        mainSheetsTranslationY.value,
        [UNFOLD_SHEET_POINT, FOLD_SHEET_POINT],
        [1, 0],
        Extrapolation.CLAMP,
      ),
  );
  const hideStyle = useAnimatedStyle(() => ({
    transform: [{translateY: hideProgress.value * hideDistance}],
  }));

  // Re-sync after rejected selections and window resizes.
  useEffect(() => {
    thumbCenter.value = withSpring(
      slotCenters[activeIndex] ?? slotCenters[0],
      THUMB_SPRING,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, selectionAttempt, slotSpacing]);

  const selectSection = (index: number) => {
    // Re-selecting wallet can fold an open card home.
    onSelectSection(index);
    setSelectionAttempt(n => n + 1);
  };

  const nearestEnabledSlot = (x: number): number => {
    'worklet';
    let best = 0;
    let bestDist = Number.MAX_VALUE;
    for (let i = 0; i < slotCenters.length; i++) {
      if (sections[i].disabled) {
        continue;
      }
      const dist = Math.abs(x - slotCenters[i]);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    return best;
  };

  // A press anywhere in a slot selects it; taps on the disabled placeholder
  // settle the thumb back where it rested without reporting a selection.
  const selectSlotAtX = (x: number, restingCenter: number) => {
    'worklet';
    const tapped = Math.min(
      Math.max(Math.floor(x / slotSpacing), 0),
      sections.length - 1,
    );
    if (sections[tapped].disabled) {
      thumbCenter.value = withSpring(restingCenter, THUMB_SPRING);
      return;
    }
    thumbCenter.value = withSpring(slotCenters[tapped], THUMB_SPRING);
    runOnJS(selectSection)(tapped);
  };

  // One gesture, no arbitration. A Tap paired with the Pan loses the press
  // every time the pan claims the touch, and Tap drops slow or sloppy presses
  // on its own duration and travel limits. Here the release itself selects:
  // touch events arrive whether or not the pan ever activates, so any press
  // that lifts over the bar counts, however brief, long or wobbly.
  const barGesture = Gesture.Pan()
    // Drift smaller than this stays a press instead of becoming a drag.
    .activeOffsetX([-PAN_ACTIVATE_X, PAN_ACTIVATE_X])
    .onBegin(() => {
      'worklet';
      dragging.value = false;
      pressHandled.value = false;
      pressScale.value = withSpring(PRESSED_SCALE, THUMB_SPRING);
    })
    .onTouchesUp((e, manager) => {
      'worklet';
      if (dragging.value || pressHandled.value) {
        return;
      }
      const touch = e.changedTouches[0];
      if (!touch) {
        return;
      }
      pressHandled.value = true;
      const offBar =
        touch.x < -PRESS_SLOP ||
        touch.x > barWidth + PRESS_SLOP ||
        touch.y < -PRESS_SLOP ||
        touch.y > hitHeight + PRESS_SLOP;
      if (!offBar) {
        selectSlotAtX(touch.x, thumbCenter.value);
      }
      // nothing left to drag; let the pan give the touch up
      manager.fail();
    })
    .onStart(() => {
      'worklet';
      dragging.value = true;
      dragStart.value = thumbCenter.value;
    })
    .onUpdate(e => {
      'worklet';
      thumbCenter.value = Math.min(
        Math.max(dragStart.value + e.translationX, minCenter),
        maxCenter,
      );
    })
    .onEnd(e => {
      'worklet';
      // A drag that never left its slot is a press that drifted: honour the
      // slot under the finger rather than snapping back to the start.
      if (Math.abs(thumbCenter.value - dragStart.value) < slotSpacing * 0.5) {
        selectSlotAtX(e.x, dragStart.value);
        return;
      }
      const target = nearestEnabledSlot(thumbCenter.value);
      thumbCenter.value = withSpring(slotCenters[target], THUMB_SPRING);
      runOnJS(selectSection)(target);
    })
    .onFinalize(() => {
      'worklet';
      pressScale.value = withSpring(1, THUMB_SPRING);
    });

  const animatedBarStyle = useAnimatedStyle(() => ({
    transform: [
      {
        scale:
          pressScale.value *
          interpolate(
            contentActivity.value,
            [0, 1],
            [1, SCROLLING_SCALE],
            Extrapolation.CLAMP,
          ),
      },
    ],
  }));

  const thumbX = useDerivedValue(() => thumbCenter.value - thumbWidth / 2);

  // Published into GlassTxCanvas rather than drawn in a <Canvas> of its own:
  // a second canvas costs a per-frame setJsiProperty hand-off on the UI thread
  // whatever it draws, and this one is a rim, a pill and three icons.
  // Bar-local coords; GlassTxCanvas applies the capsule transform.
  const barChrome = useMemo(
    () => (
      <>
        <RoundedRect
          x={0.25}
          y={0.25}
          width={barWidth - 0.5}
          height={barHeight - 0.5}
          r={(barHeight - 0.5) / 2}
          style="stroke"
          strokeWidth={0.5}>
          <LinearGradient
            start={vec(0, 0)}
            end={vec(0, barHeight)}
            colors={BORDER_GRADIENT_COLORS}
            positions={BORDER_GRADIENT_POSITIONS}
          />
        </RoundedRect>
        <RoundedRect
          x={thumbX}
          y={thumbInsetY}
          width={thumbWidth}
          height={thumbHeight}
          r={thumbHeight / 2}
          color="rgba(0, 0, 0, 0.32)"
        />
        {sections.map((section, i) => (
          <TabIcon
            key={section.kind}
            kind={section.kind}
            cx={slotCenters[i]}
            cy={barHeight / 2}
            size={iconSize}
            disabled={section.disabled}
            image={section.kind === 'shop' ? shopIcon : null}
            thumbCenter={thumbCenter}
            slotSpacing={slotSpacing}
          />
        ))}
      </>
    ),
    [
      barWidth,
      barHeight,
      thumbX,
      thumbInsetY,
      thumbWidth,
      thumbHeight,
      sections,
      slotCenters,
      iconSize,
      shopIcon,
      thumbCenter,
      slotSpacing,
    ],
  );

  return (
    <>
      <GlassTxCanvas
        rowModels={rowModels}
        mainSheetsTranslationY={mainSheetsTranslationY}
        txListScrollY={txListScrollY}
        listHeaderOffset={listHeaderOffset}
        showTxList={showTxList}
        showWallet={showWallet}
        showShop={showShop}
        showSwap={showSwap}
        swapTransition={swapTransition}
        shopRowModels={shopRowModels}
        shopScrollY={shopScrollY}
        shopLogos={shopLogos}
        shopTransition={shopTransition}
        shopHeaderHeight={shopHeaderHeight}
        cardSwapOpacity={cardSwapOpacity}
        contentActivity={contentActivity}
        pressScale={pressScale}
        hideProgress={hideProgress}
        barChrome={barChrome}
      />

      {/* Hit area only — the pixels come from GlassTxCanvas. Keeps the same
          transforms so the touch target tracks what is drawn. */}
      <Animated.View
        style={[styles.wrapper, hideStyle]}
        pointerEvents="box-none">
        <GestureDetector gesture={barGesture}>
          <Animated.View style={[styles.bar, animatedBarStyle]}>
            {sections.map((section, index) => (
              <View
                key={section.kind}
                testID={`main-tab-${section.kind}`}
                accessible
                accessibilityRole="tab"
                accessibilityLabel={['Wallet', 'Shop', 'Swaps'][index]}
                accessibilityState={{
                  selected: activeIndex === index,
                  disabled: section.disabled,
                }}
                onAccessibilityTap={() => selectSection(index)}
                accessibilityActions={[{name: 'activate'}]}
                onAccessibilityAction={event => {
                  if (event.nativeEvent.actionName === 'activate')
                    selectSection(index);
                }}
                style={styles.accessibleTab}
              />
            ))}
          </Animated.View>
        </GestureDetector>
      </Animated.View>
    </>
  );
};

const getStyles = (
  screenWidth: number,
  screenHeight: number,
  bottomInset: number,
) =>
  StyleSheet.create({
    wrapper: {
      position: 'absolute',
      left: 0,
      right: 0,
      // pulled down by the pad so the touch view stays centred on the capsule
      bottom: getBottomOffset(screenHeight, bottomInset) - HIT_PAD_Y,
      alignItems: 'center',
      zIndex: 3,
    },
    accessibleTab: {flex: 1, height: '100%'},
    bar: {
      flexDirection: 'row',
      width: screenWidth * BAR_WIDTH_RATIO,
      height: screenHeight * BAR_HEIGHT_RATIO + HIT_PAD_Y * 2,
    },
  });

export default React.memo(LiquidGlassTabBar);
