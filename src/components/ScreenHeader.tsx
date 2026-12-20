import React, {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import {
  Animated as RNAnimated,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import LinearGradient from 'react-native-linear-gradient';
import {BlurView} from 'expo-blur';
import {
  ParamListBase,
  useFocusEffect,
  useLocale,
  useNavigation,
} from '@react-navigation/native';
import {
  StackHeaderInterpolatedStyle,
  StackHeaderProps,
  StackHeaderStyleInterpolator,
  StackNavigationOptions,
  StackNavigationProp,
} from '@react-navigation/stack';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useTranslation} from 'react-i18next';

import TranslateText from './TranslateText';
import {BACK_ICON_RATIO, FLAT_PILL_COLOR} from './SearchHeader';
import {
  BACK_PILL_ASPECT,
  getGlassHeaderRects,
  GLASS_HEADER_PILL_HEIGHT_RATIO,
  GlassHeaderRects,
  HEADER_PILL_ASPECT,
} from './glassSearchLayout';
import {getHeaderRowHeight} from './useHeaderHeight';
import {SKIN_GRADIENT_COLORS, SKIN_GRADIENT_LOCATIONS} from './FoldedSkinView';
import {CARD_HEADER_RADIUS_RATIO} from '../animations/useNewMainAnims';
import {FADE_EASING, OPEN_MS} from '../animations/screenTransitions';
import {ScreenSizeContext} from '../context/screenSize';

// Width fractions
export const PADDING_HORIZONTAL_RATIO = 0.04;
const BUTTON_PADDING_RATIO = 0.04;
// Height fractions
const HEADER_GRADIENT_EXTEND_RATIO = 0.1;
const TITLE_FONT_RATIO = 0.02;
const TITLE_PADDING_LEFT_RATIO = 0.012;
const BUTTON_FONT_RATIO = 0.013;

const PRESSED_OPACITY = 0.7;

// NOTE: mirrors the PlasmaModal backdrop, which sits under the floating header
const DIM_COLOR = 'rgba(19,58,138, 0.6)';
const DIM_BLUR_INTENSITY = 14;
const DIM_IN_MS = 250;
const DIM_OUT_MS = 200;

const HANDOFF = 0.99;
const HANDOFF_STEP = 0.001;
// NOTE: FADE_EASING, and withTiming's default, for React Native's Animated
const NATIVE_FADE_EASING = Easing.inOut(Easing.quad);

export const ScreenHeaderNavigationOptions: StackNavigationOptions = {
  headerShown: true,
  headerTransparent: true,
  headerTitle: () => null,
  headerLeft: () => null,
  headerRight: () => null,
};

const clampProgress = (progress: RNAnimated.AnimatedInterpolation<number>) =>
  progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });

// Progress runs 0 → 1 while a screen arrives and 1 → 2 while the next one
// covers it. The card and back pill are the same on every screen, so the
// header below keeps drawing them until the top one is in, and only the
// titles cross-fade. The card is opaque and can stay drawn underneath; the
// pill is translucent, so exactly one of them shows at a time.
export const forFloatingScreenHeader: StackHeaderStyleInterpolator = ({
  current,
  next,
}) => {
  const progress = RNAnimated.add(
    clampProgress(current.progress),
    next ? clampProgress(next.progress) : 0,
  );
  const fade = {
    opacity: progress.interpolate({
      inputRange: [0, 1, 2],
      outputRange: [0, 1, 0],
    }),
  };
  const card = {
    opacity: progress.interpolate({
      inputRange: [HANDOFF - HANDOFF_STEP, HANDOFF],
      outputRange: [0, 1],
      extrapolate: 'clamp',
    }),
  };
  const backPill = {
    opacity: progress.interpolate({
      inputRange: [
        HANDOFF - HANDOFF_STEP,
        HANDOFF,
        1 + HANDOFF - HANDOFF_STEP,
        1 + HANDOFF,
      ],
      outputRange: [0, 1, 1, 0],
      extrapolate: 'clamp',
    }),
  };
  return {
    leftButtonStyle: backPill,
    backgroundStyle: card,
    titleStyle: fade,
    rightButtonStyle: fade,
  };
};

// For screens that call useFloatingScreenHeader. The navigator draws their
// header above every screen, so it stays in place between them.
export const FloatingScreenHeaderOptions: StackNavigationOptions = {
  ...ScreenHeaderNavigationOptions,
  headerMode: 'float',
  headerStyleInterpolator: forFloatingScreenHeader,
};

// NOTE: A card presented with ModalPresentationIOS is already pushed below the
// status bar by the navigator, so pass `modal` there to drop the top inset.
export const useScreenHeaderLayout = (modal = false) => {
  const {width, height} = useContext(ScreenSizeContext);
  const insets = useSafeAreaInsets();
  const paddingHorizontal = width * PADDING_HORIZONTAL_RATIO;
  const topInset = modal ? 0 : insets.top;
  const rowHeight = modal
    ? height * GLASS_HEADER_PILL_HEIGHT_RATIO + paddingHorizontal * 2
    : getHeaderRowHeight(width, height);
  const headerHeight = topInset + rowHeight;
  const rects = useMemo(
    () =>
      getGlassHeaderRects({
        screenWidth: width,
        screenHeight: height,
        topInset,
        rowHeight,
        paddingHorizontal,
        dropdownWidth: 0,
      }),
    [width, height, topInset, rowHeight, paddingHorizontal],
  );

  const cardHeight = rects.back.y + rects.back.height + paddingHorizontal;
  const titleLeft = rects.titleLeft + height * TITLE_PADDING_LEFT_RATIO;
  return {headerHeight, cardHeight, rects, paddingHorizontal, titleLeft};
};

export const useScreenHeaderArrival = () => {
  const arrival = useSharedValue(0);
  useFocusEffect(
    useCallback(() => {
      arrival.value = withTiming(1, {duration: OPEN_MS, easing: FADE_EASING});
    }, [arrival]),
  );
  return useAnimatedStyle(() => ({opacity: arrival.value}));
};

interface CardProps {
  // Omit the height to fill a header sized by its controls.
  cardHeight?: number;
  rounded?: boolean;
}

export const ScreenHeaderCard: React.FC<CardProps> = props => {
  const {cardHeight, rounded = true} = props;
  const {height} = useContext(ScreenSizeContext);
  const styles = useMemo(
    () => getCardStyles(height, cardHeight, rounded),
    [height, cardHeight, rounded],
  );
  return (
    <View style={styles.card} pointerEvents="none">
      <LinearGradient
        style={styles.gradient}
        colors={SKIN_GRADIENT_COLORS}
        locations={SKIN_GRADIENT_LOCATIONS}
      />
    </View>
  );
};

const getCardStyles = (
  screenHeight: number,
  cardHeight: number | undefined,
  rounded: boolean,
) => {
  const radius = rounded ? screenHeight * CARD_HEADER_RADIUS_RATIO : 0;
  const gradientExtension = screenHeight * HEADER_GRADIENT_EXTEND_RATIO;
  return StyleSheet.create({
    card: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: cardHeight,
      bottom: cardHeight === undefined ? 0 : undefined,
      zIndex: 1,
      borderBottomLeftRadius: radius,
      borderBottomRightRadius: radius,
      borderCurve: 'continuous',
      overflow: 'hidden',
    },
    gradient: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      ...(cardHeight === undefined
        ? {bottom: 0}
        : {height: cardHeight + gradientExtension}),
    },
  });
};

interface PillProps {
  onPress: () => void;
  style?: any;
  color?: string;
  accessibilityLabel?: string;
  // NOTE: the shorter back-arrow pill instead of an icon pill
  back?: boolean;
  children?: React.ReactNode;
}

export const ScreenHeaderPill: React.FC<PillProps> = props => {
  const {onPress, style, color, back, children, accessibilityLabel} = props;
  const {height} = useContext(ScreenSizeContext);
  const styles = useMemo(() => getPillStyles(height), [height]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({pressed}) => [
        styles.pill,
        back ? styles.backPill : null,
        color ? {backgroundColor: color} : null,
        style,
        pressed ? styles.pressed : null,
      ]}>
      {children}
    </Pressable>
  );
};

export const ScreenHeaderBackIcon: React.FC = () => {
  const {height} = useContext(ScreenSizeContext);
  const styles = useMemo(() => getPillStyles(height), [height]);
  return (
    <Image
      style={styles.backIcon}
      source={require('../assets/images/back-icon.png')}
    />
  );
};

const getPillStyles = (screenHeight: number) => {
  const pillHeight = screenHeight * GLASS_HEADER_PILL_HEIGHT_RATIO;
  return StyleSheet.create({
    pill: {
      width: pillHeight * HEADER_PILL_ASPECT,
      height: pillHeight,
      borderRadius: pillHeight / 2,
      backgroundColor: FLAT_PILL_COLOR,
      alignItems: 'center',
      justifyContent: 'center',
    },
    backPill: {
      width: pillHeight * BACK_PILL_ASPECT,
    },
    backIcon: {
      width: screenHeight * BACK_ICON_RATIO,
      height: screenHeight * BACK_ICON_RATIO,
      resizeMode: 'contain',
      tintColor: '#ffffff',
    },
    pressed: {
      opacity: PRESSED_OPACITY,
    },
  });
};

interface Props {
  rects: GlassHeaderRects;
  paddingHorizontal: number;
  titleKey?: string;
  titleDomain?: string;
  titleValue?: string;
  onBack?: () => void;
  // NOTE: for the first screen of a stack, where there's nothing to go back to
  hideBack?: boolean;
  rightTextKey?: string;
  rightTextDomain?: string;
  rightTextValue?: string;
  onRightPress?: () => void;
  // NOTE: plain text in the title's style, instead of a right button
  rightLabel?: string;
  fadeStyle?: any;
  interactive?: boolean;
  pillColor?: string;
  interpolated?: StackHeaderInterpolatedStyle;
}

const Layer: React.FC<{style?: any; children: React.ReactNode}> = ({
  style,
  children,
}) =>
  style ? (
    <RNAnimated.View
      style={[StyleSheet.absoluteFill, style]}
      pointerEvents="box-none">
      {children}
    </RNAnimated.View>
  ) : (
    <>{children}</>
  );

const ScreenHeader: React.FC<Props> = props => {
  const {
    rects,
    paddingHorizontal,
    titleKey,
    titleDomain,
    titleValue,
    onBack,
    hideBack = false,
    rightTextKey,
    rightTextDomain,
    rightTextValue,
    onRightPress,
    rightLabel,
    fadeStyle,
    interactive = true,
    pillColor,
    interpolated,
  } = props;

  const navigation = useNavigation();
  const goBack = useCallback(() => navigation.goBack(), [navigation]);

  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);
  const styles = useMemo(
    () => getStyles(SCREEN_WIDTH, SCREEN_HEIGHT),
    [SCREEN_WIDTH, SCREEN_HEIGHT],
  );
  const {t} = useTranslation(rightTextDomain);

  return (
    <Animated.View
      style={[styles.host, fadeStyle]}
      pointerEvents={interactive ? 'box-none' : 'none'}>
      <Layer style={interpolated?.leftButtonStyle}>
        {hideBack ? null : (
          <ScreenHeaderPill
            onPress={onBack ?? goBack}
            color={pillColor}
            style={[
              styles.absolute,
              {
                left: rects.back.x,
                top: rects.back.y,
                width: rects.back.width,
                height: rects.back.height,
              },
            ]}>
            <ScreenHeaderBackIcon />
          </ScreenHeaderPill>
        )}
      </Layer>

      <Layer style={interpolated?.titleStyle}>
        {titleKey || titleValue ? (
          <View
            style={[
              styles.title,
              {
                left: rects.titleLeft,
                top: rects.back.y,
                height: rects.back.height,
                right: paddingHorizontal,
              },
            ]}
            pointerEvents="none">
            <TranslateText
              textKey={titleKey}
              domain={titleDomain}
              textValue={titleValue}
              maxSizeInPixels={SCREEN_HEIGHT * TITLE_FONT_RATIO}
              textStyle={styles.titleText}
              numberOfLines={1}
            />
          </View>
        ) : null}
      </Layer>

      <Layer style={interpolated?.rightButtonStyle}>
        {rightLabel ? (
          <View
            style={[
              styles.rightLabel,
              {
                top: rects.back.y,
                height: rects.back.height,
                right: paddingHorizontal,
              },
            ]}
            pointerEvents="none">
            <TranslateText
              textValue={rightLabel}
              maxSizeInPixels={SCREEN_HEIGHT * TITLE_FONT_RATIO}
              textStyle={styles.titleText}
              numberOfLines={1}
            />
          </View>
        ) : null}

        {(rightTextKey || rightTextValue) && onRightPress ? (
          <ScreenHeaderPill
            onPress={onRightPress}
            color={pillColor}
            style={[
              styles.absolute,
              styles.rightButton,
              {
                right: paddingHorizontal,
                top: rects.dropdown.y,
                height: rects.dropdown.height,
              },
            ]}>
            <TranslateText
              textValue={(rightTextValue ?? t(rightTextKey!)).toUpperCase()}
              maxSizeInPixels={SCREEN_HEIGHT * TITLE_FONT_RATIO}
              textStyle={styles.rightButtonText}
              numberOfLines={1}
            />
          </ScreenHeaderPill>
        ) : null}
      </Layer>
    </Animated.View>
  );
};

const getStyles = (screenWidth: number, screenHeight: number) =>
  StyleSheet.create({
    host: {
      ...StyleSheet.absoluteFillObject,
      zIndex: 2,
    },
    absolute: {
      position: 'absolute',
    },
    title: {
      position: 'absolute',
      justifyContent: 'center',
      paddingLeft: screenHeight * TITLE_PADDING_LEFT_RATIO,
    },
    rightLabel: {
      position: 'absolute',
      justifyContent: 'center',
    },
    titleText: {
      color: '#ffffff',
      fontFamily: 'Satoshi Variable',
      fontSize: screenHeight * TITLE_FONT_RATIO,
      fontStyle: 'normal',
      fontWeight: '700',
    },
    rightButton: {
      width: undefined,
      paddingHorizontal: screenWidth * BUTTON_PADDING_RATIO,
    },
    rightButtonText: {
      color: '#ffffff',
      fontFamily: 'Satoshi Variable',
      fontSize: screenHeight * BUTTON_FONT_RATIO,
      fontStyle: 'normal',
      fontWeight: '700',
    },
  });

// NOTE: React Native's Animated only. The navigator re-renders this header on
// every navigation event, and a re-rendered Reanimated view can flash back to
// the style it mounted with.
type FloatingScreenHeaderContent = Omit<
  Props,
  'rects' | 'paddingHorizontal' | 'fadeStyle' | 'interpolated'
> & {
  // NOTE: fades the controls in when the header mounts, for a stack's first
  // screen; later screens fade in with their transition
  fadeIn?: boolean;
  // NOTE: set while a PlasmaModal is open on the screen
  dimmed?: boolean;
};

const useNativeFade = (
  visible: boolean,
  duration: number,
  initiallyVisible = visible,
) => {
  const opacity = useRef(
    new RNAnimated.Value(initiallyVisible ? 1 : 0),
  ).current;
  const shown = useRef(initiallyVisible);
  useEffect(() => {
    if (shown.current === visible) {
      return;
    }
    shown.current = visible;
    RNAnimated.timing(opacity, {
      toValue: visible ? 1 : 0,
      duration,
      easing: NATIVE_FADE_EASING,
      useNativeDriver: true,
    }).start();
  }, [opacity, visible, duration]);
  return opacity;
};

const FloatingScreenHeader: React.FC<
  StackHeaderProps & {content: FloatingScreenHeaderContent}
> = props => {
  const {progress, styleInterpolator, layout, content} = props;
  const {current, next} = progress;
  const {direction} = useLocale();
  const {height} = useContext(ScreenSizeContext);
  const {cardHeight, rects, paddingHorizontal} = useScreenHeaderLayout();
  const cardStyles = useMemo(
    () => getCardStyles(height, cardHeight, true),
    [height, cardHeight],
  );
  const interpolated = useMemo(
    () =>
      styleInterpolator({
        current: {progress: current},
        next: next && {progress: next},
        direction,
        layouts: {
          header: {width: layout.width, height: cardHeight},
          screen: layout,
        },
      }),
    [styleInterpolator, current, next, direction, layout, cardHeight],
  );
  const {dimmed, fadeIn = false, interactive = true, ...header} = content;
  const arrival = useNativeFade(true, OPEN_MS, !fadeIn);
  const dim = useNativeFade(dimmed ?? false, dimmed ? DIM_IN_MS : DIM_OUT_MS);

  return (
    <View style={{height: cardHeight}} pointerEvents="box-none">
      <RNAnimated.View
        style={[StyleSheet.absoluteFill, interpolated.backgroundStyle]}
        pointerEvents="none">
        <ScreenHeaderCard cardHeight={cardHeight} />
      </RNAnimated.View>
      <RNAnimated.View
        style={[StyleSheet.absoluteFill, {opacity: arrival}]}
        pointerEvents="box-none">
        <ScreenHeader
          {...header}
          rects={rects}
          paddingHorizontal={paddingHorizontal}
          interactive={interactive && !dimmed}
          interpolated={interpolated}
        />
      </RNAnimated.View>
      {dimmed === undefined ? null : (
        <RNAnimated.View
          style={[
            StyleSheet.absoluteFill,
            floatingStyles.dimLayer,
            interpolated.backgroundStyle,
          ]}
          pointerEvents="none">
          <RNAnimated.View
            style={[cardStyles.card, floatingStyles.dim, {opacity: dim}]}>
            <BlurView
              intensity={DIM_BLUR_INTENSITY}
              style={StyleSheet.absoluteFill}
            />
          </RNAnimated.View>
        </RNAnimated.View>
      )}
    </View>
  );
};

const sameContent = (
  a: FloatingScreenHeaderContent,
  b: FloatingScreenHeaderContent,
) => {
  const keys = Object.keys(a) as (keyof FloatingScreenHeaderContent)[];
  return (
    keys.length === Object.keys(b).length &&
    keys.every(key => a[key] === b[key])
  );
};

// Hands the header to the navigator, for a screen with
// FloatingScreenHeaderOptions.
export const useFloatingScreenHeader = (
  content: FloatingScreenHeaderContent,
) => {
  const navigation = useNavigation<StackNavigationProp<ParamListBase>>();
  const shown = useRef<FloatingScreenHeaderContent | undefined>(undefined);
  useLayoutEffect(() => {
    if (shown.current && sameContent(shown.current, content)) {
      return;
    }
    shown.current = content;
    navigation.setOptions({
      header: headerProps => (
        <FloatingScreenHeader {...headerProps} content={content} />
      ),
    });
  });
};

const floatingStyles = StyleSheet.create({
  dimLayer: {
    zIndex: 3,
  },
  dim: {
    backgroundColor: DIM_COLOR,
  },
});

export default React.memo(ScreenHeader);
